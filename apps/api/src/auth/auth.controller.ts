import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiOkResponse } from '@nestjs/swagger';
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hash, verify } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { PASSWORD_PROBLEM_SEPARATOR, ROLE_NAME, passwordProblems, type Actor } from '@neodb/domain';
import { PERMS, canUser } from '@neodb/rules';
import { AuditService } from '../common/audit.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { Errors } from '../common/error-meta.js';
import { fail } from '../common/errors.js';
import { ref } from '../openapi/schemas.js';
import { CurrentActor, Public, PwChangeAllowed, baseCtx } from './guards.js';
import { SessionOnly } from './perm-meta.js';
import { SESSION_COOKIE, SessionService, todayStr } from './session.service.js';

/** 목업 app.js 58줄 AUTH0 — lockFails 5 · lockMin 10 */
const LOCK_FAILS = 5, LOCK_MIN = 10;
const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };
/** 잠김 — 남은 분(올림, 목업 login.html 90줄). 화면(authError.ts)은 자리 값을 detail에서 읽는다 — 비밀번호 확인을 통과한 분기에서만 쓴다 */
const locked = (until: Date) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
  return fail('AUTH_ACCOUNT_LOCKED', { minutes }, { detail: { minutes } });
};
/**
 * 계정이 없거나 SSO · 비밀번호 없는 계정일 때 검증할 해시 — 저장된 해시와 같은 함수 · 같은 매개변수(hash 기본값 argon2id m=19456 t=2 p=1).
 * 실패 응답의 처리 시간으로 계정 유무를 드러내지 않는다(14 §8 시도 제한 — TPF138-01). 프로세스마다 한 번 만든다.
 */
let dummyHash: Promise<string> | undefined;
const dummy = () => (dummyHash ??= hash(randomBytes(32).toString('base64url')));
/** 가드를 지난 뒤 회수가 끼어들었다(다른 요청이 먼저 바꿈 · 관리자 재발급 · 회수) — 판정 ③ */
const staleSession = () => fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
/**
 * 임시 비밀번호를 지금 쓸 수 없는가 — 기한이 지났거나(같은 시각 포함) 기한이 없다(14 §8: 24시간).
 * 이것은 빨리 거절하려는 앞선 확인이다. 소비할 때의 최종 판정은 SessionService.changePassword가 사용자 행을 잠근 뒤 DB에서 다시 한다.
 */
const tempExpired = (u: { pwTemp: boolean; pwTempUntil: Date | null }) => u.pwTemp && (!u.pwTempUntil || u.pwTempUntil.getTime() <= Date.now());

@Controller('auth')
export class AuthController {
  constructor(@InjectDb() private readonly db: Db, private readonly sessions: SessionService, private readonly audit: AuditService) {}

  /**
   * 로그인 — 비밀번호를 먼저 확인한다. 틀리면 없는 ID · 잠김 · 중지 · Admin 여부와 상관없이 같은 문구(14 §8).
   * 성공하면 언제나 새 세션 ID를 주고, 요청에 실려 온 옛 세션 ID는 무효로 한다(세션 고정 방지, 설계 §13.6).
   */
  @Public()
  @Errors('AUTH_INVALID_CREDENTIALS', 'AUTH_ACCOUNT_LOCKED', 'AUTH_ACCOUNT_STOPPED', 'AUTH_ACCOUNT_EXPIRED', 'AUTH_TEMP_PASSWORD_EXPIRED')
  @ApiBody({ schema: ref('LoginRequest') })
  @ApiOkResponse({ description: '로그인함 — 세션 쿠키를 함께 보낸다', schema: ref('LoginResult') })
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { id?: string; password?: string }, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const id = String(body?.id ?? '').trim().toLowerCase(), pw = String(body?.password ?? '');
    // 빈 칸 · 없는 ID · 틀린 비밀번호 · 검증 뒤 회수/중지 — 모두 같은 코드 · 문구(계정 상태를 드러내지 않는다, 목업 login.html 74줄)
    const invalid = () => fail('AUTH_INVALID_CREDENTIALS');
    if (!id || !pw) throw invalid();
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, id));
    // 없는 ID · SSO · 비밀번호 없는 계정도 같은 Argon2 검증을 거친다(TPF138-01) — 결과는 버리고 실패로
    const stored = u?.auth === 'local' ? u.pwHash : null;
    const ok = (await verify(stored ?? (await dummy()), pw)) && stored !== null;
    if (!u || !ok) {
      // 실패 기록 — 원자적 증가(F-111) · 읽은 비밀번호 버전 · 상태 조건(TP105-06)과 감사를 한 트랜잭션으로(TPF138-02, §13.5 · §13.6).
      // 없는 ID · SSO · 중지 계정도 같은 조건부 UPDATE를 보낸다(조건에 걸려 0행 — TPF138-01). 0행이면 아무것도 쓰지 않고 감사도 없이 응답은 그대로
      await this.db.transaction(async (tx) => {
        const hit = await this.sessions.recordLoginFailure(tx, u ?? { id, pwHash: null, status: 'active', fails: 0, sessRev: -1 }, LOCK_FAILS, LOCK_MIN);
        if (hit && u) await this.audit.write({ actorId: id, actorName: u.name, act: hit.locked ? '로그인 잠김' : '로그인 실패', kind: 'admin', result: 'denied', ip: req.ip }, tx);
      });
      throw invalid();
    }
    if (u.status === 'locked' && u.lockUntil && u.lockUntil.getTime() > Date.now()) throw locked(u.lockUntil);
    if (u.status === 'stopped') throw fail('AUTH_ACCOUNT_STOPPED');
    if (u.until && u.until < todayStr()) throw fail('AUTH_ACCOUNT_EXPIRED', { until: u.until }, { detail: { until: u.until } });
    if (tempExpired(u)) throw fail('AUTH_TEMP_PASSWORD_EXPIRED');
    // 실패 횟수 초기화 · 옛 세션 ID 무효 · 새 세션 · 감사를 한 트랜잭션으로
    const done = await this.db.transaction(async (tx) => {
      const t = await this.sessions.startLogin(tx, u, { pwChangeOnly: u.pwTemp, oldToken: req.cookies?.[SESSION_COOKIE], ip: req.ip, ua: req.headers['user-agent'] });
      if ('token' in t) await this.audit.write({ actorId: u.id, actorName: u.name, act: '로그인', kind: 'admin', ip: req.ip }, tx);
      return t;
    });
    // 거절이면 세션을 주지 않는다 — 검증한 뒤 다른 요청의 실패로 잠겼거나(판정 ⑤) 회수 · 중지가 끼어들었다
    if ('refused' in done) throw done.refused === 'locked' ? locked(done.lockUntil) : invalid();
    res.setCookie(SESSION_COOKIE, done.token, cookieOpts);
    return { ok: true, pwChangeRequired: u.pwTemp };
  }

  @PwChangeAllowed()
  @SessionOnly()
  @ApiOkResponse({ description: '로그아웃함 — 세션 쿠키를 지운다', schema: ref('Ok') })
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await this.sessions.destroy(token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  /**
   * 내 비밀번호 바꾸기 — 임시 비밀번호 전용 세션에서도 된다. 바꾸면 옛 세션 ID(이 기기 포함)는 모두 끝나고 새 세션 ID를 준다.
   * 비밀번호 쓰기 · 임시 비밀번호 소비 · 회수(sess_rev 증가 + 알림) · 새 세션 · 감사는 한 트랜잭션이다(설계 §13.6).
   */
  @PwChangeAllowed()
  @SessionOnly()
  @Errors('AUTH_TEMP_PASSWORD_EXPIRED', 'AUTH_PASSWORD_MISMATCH', 'AUTH_PASSWORD_WEAK', 'AUTH_PASSWORD_SAME')
  @ApiBody({ schema: ref('ChangePasswordRequest') })
  @ApiOkResponse({ description: '비밀번호를 바꿈 — 다른 세션은 끝나고 새 세션 쿠키를 보낸다', schema: ref('Ok') })
  @Post('password')
  @HttpCode(200)
  async changePassword(@CurrentActor() me: Actor, @Body() body: { current?: string; next?: string }, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, me.id));
    // 가드를 지난 뒤에 회수됐으면(다른 요청이 먼저 바꿈 · 관리자 재발급) 이 세션은 이미 끝난 것이다
    if (!u || u.sessRev !== req.session!.rev) throw staleSession();
    if (!u.pwHash || !(await verify(u.pwHash, String(body?.current ?? '')))) throw fail('AUTH_PASSWORD_MISMATCH', undefined, { field: 'current' });
    // 임시 비밀번호는 24시간 — 변경 전용 세션이 살아 있어도 지나면 소비하지 못한다(14 §8)
    if (tempExpired(u)) throw fail('AUTH_TEMP_PASSWORD_EXPIRED');
    const next = String(body?.next ?? '');
    // 비밀번호 규칙은 화면과 같은 domain 함수 한 곳(F-175) — 목업 pwProblems(app.js 63줄)
    const probs = passwordProblems(next, { id: u.id });
    if (probs.length) {
      throw fail('AUTH_PASSWORD_WEAK', { problems: probs.map((p) => p.text).join(PASSWORD_PROBLEM_SEPARATOR) }, { field: 'next', detail: { rules: probs.map((p) => p.rule) } });
    }
    if (await verify(u.pwHash, next)) throw fail('AUTH_PASSWORD_SAME', undefined, { field: 'next' });
    const nextHash = await hash(next);
    const done = await this.db.transaction(async (tx) => {
      const r = await this.sessions.changePassword(tx, u, nextHash, { ip: req.ip, ua: req.headers['user-agent'] });
      if ('token' in r) await this.audit.write({ actorId: u.id, actorName: u.name, act: '비밀번호 변경', kind: 'admin', ip: req.ip }, tx);
      return r;
    });
    // 거절이면 아무것도 바꾸지 않았다 — 위의 기한 확인 뒤(해싱 · 잠금 대기 사이)에 기한이 지났거나, 검증한 뒤 재발급 · 다른 변경 · 회수가 끼어들었다
    if ('refused' in done) throw done.refused === 'temp-expired' ? fail('AUTH_TEMP_PASSWORD_EXPIRED') : staleSession();
    res.setCookie(SESSION_COOKIE, done.token, cookieOpts);
    return { ok: true };
  }

  /** 나 — 역할 · 담당 · 할 수 있는 일(권한표 기준). 화면은 이것으로 메뉴 · 버튼을 정한다 */
  @PwChangeAllowed()
  @SessionOnly()
  @ApiOkResponse({ description: '나 — 역할 · 담당 · 할 수 있는 일', schema: ref('Me') })
  @Get('me')
  getMe(@CurrentActor() me: Actor) {
    const c = baseCtx();
    return {
      id: me.id, name: me.name, roles: me.roles, roleNames: me.roles.map((r) => ROLE_NAME[r]), systems: me.systems,
      kind: me.kind, until: me.until ?? null, pwChangeRequired: !!me.pwTemp,
      can: PERMS.filter((p) => canUser(c, me, p.id)).map((p) => p.id),
    };
  }
}
