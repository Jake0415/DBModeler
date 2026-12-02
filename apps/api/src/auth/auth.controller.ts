import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiOkResponse } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hash, verify } from '@node-rs/argon2';
import { desc, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { ROLE_NAME, type Actor } from '@neodb/domain';
import { PERMS, canUser } from '@neodb/rules';
import { AuditService } from '../common/audit.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { Errors } from '../common/error-meta.js';
import { bad, unauth } from '../common/errors.js';
import { ref } from '../openapi/schemas.js';
import { Can, CurrentActor, Public, PwChangeAllowed, baseCtx } from './guards.js';
import { SessionOnly } from './perm-meta.js';
import { SESSION_COOKIE, SessionService, todayStr } from './session.service.js';

const LOCK_FAILS = 5, LOCK_MIN = 10;
const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };
const TEMP_EXPIRED = '임시 비밀번호의 유효 시간(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요';
/**
 * 임시 비밀번호를 지금 쓸 수 없는가 — 기한이 지났거나(같은 시각 포함) 기한이 없다(14 §8: 24시간).
 * 이것은 빨리 거절하려는 앞선 확인이다. 소비할 때의 최종 판정은 SessionService.changePassword가 사용자 행을 잠근 뒤 DB에서 다시 한다.
 */
const tempExpired = (u: { pwTemp: boolean; pwTempUntil: Date | null }) => u.pwTemp && (!u.pwTempUntil || u.pwTempUntil.getTime() <= Date.now());

/** 비밀번호 규칙 — 목업 pwProblems와 같은 기준(9자 이상 · 영문 · 숫자 · 특수문자 · ID/이름 포함 금지) */
export function pwProblems(id: string, pw: string, name: string): string[] {
  const p: string[] = [];
  if (pw.length < 9) p.push('9자 이상');
  if (!/[A-Za-z]/.test(pw)) p.push('영문 포함');
  if (!/[0-9]/.test(pw)) p.push('숫자 포함');
  if (!/[!-/:-@[-`{-~]/.test(pw)) p.push('특수문자 포함');
  if (pw.toLowerCase().includes(id.toLowerCase()) || (name && pw.includes(name))) p.push('ID · 이름 포함 금지');
  return p;
}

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
    const fail = () => unauth('ID 또는 비밀번호가 맞지 않습니다');
    if (!id || !pw) throw fail();
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, id));
    const ok = !!u?.pwHash && u.auth === 'local' && (await verify(u.pwHash, pw));
    if (!u || !ok) {
      if (u && u.auth === 'local' && u.status !== 'stopped') {
        const fails = u.fails + 1, lock = fails >= LOCK_FAILS;
        await this.db.update(schema.users).set({ fails, ...(lock ? { status: 'locked' as const, lockUntil: new Date(Date.now() + LOCK_MIN * 60 * 1000) } : {}) }).where(eq(schema.users.id, id));
        await this.audit.write({ actorId: id, actorName: u.name, act: lock ? '로그인 잠김' : '로그인 실패', kind: 'admin', result: 'denied', ip: req.ip });
      }
      throw fail();
    }
    if (u.status === 'locked' && u.lockUntil && u.lockUntil.getTime() > Date.now()) throw unauth(`비밀번호를 여러 번 틀려 계정이 잠겼습니다. ${Math.ceil((u.lockUntil.getTime() - Date.now()) / 60000)}분 뒤 다시 시도하세요`);
    if (u.status === 'stopped') throw unauth('사용이 중지된 계정입니다. 관리자에게 문의하세요');
    if (u.until && u.until < todayStr()) throw unauth(`사용 기한(${u.until})이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요`);
    if (tempExpired(u)) throw unauth(TEMP_EXPIRED);
    // 실패 횟수 초기화 · 옛 세션 ID 무효 · 새 세션 · 감사를 한 트랜잭션으로
    const token = await this.db.transaction(async (tx) => {
      const t = await this.sessions.startLogin(tx, u, { pwChangeOnly: u.pwTemp, oldToken: req.cookies?.[SESSION_COOKIE], ip: req.ip, ua: req.headers['user-agent'] });
      if (t) await this.audit.write({ actorId: u.id, actorName: u.name, act: '로그인', kind: 'admin', ip: req.ip }, tx);
      return t;
    });
    if (!token) throw fail(); // 검증한 뒤 회수 · 중지가 끼어들었다 — 세션을 주지 않는다
    res.setCookie(SESSION_COOKIE, token, cookieOpts);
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
    if (!u || u.sessRev !== req.session!.rev) throw unauth();
    if (!u.pwHash || !(await verify(u.pwHash, String(body?.current ?? '')))) throw bad('wrong_password', '비밀번호를 바꾸지 않았습니다. 지금 비밀번호가 맞지 않습니다', 'current');
    // 임시 비밀번호는 24시간 — 변경 전용 세션이 살아 있어도 지나면 소비하지 못한다(14 §8)
    if (tempExpired(u)) throw unauth(TEMP_EXPIRED);
    const next = String(body?.next ?? '');
    const probs = pwProblems(u.id, next, u.name);
    if (probs.length) throw bad('weak_password', `비밀번호를 바꾸지 않았습니다. ${probs.join(' · ')} 조건을 지키세요`, 'next');
    if (await verify(u.pwHash, next)) throw bad('same_password', '비밀번호를 바꾸지 않았습니다. 지금과 다른 비밀번호를 입력하세요', 'next');
    const nextHash = await hash(next);
    const done = await this.db.transaction(async (tx) => {
      const r = await this.sessions.changePassword(tx, u, nextHash, { ip: req.ip, ua: req.headers['user-agent'] });
      if ('token' in r) await this.audit.write({ actorId: u.id, actorName: u.name, act: '비밀번호 변경', kind: 'admin', ip: req.ip }, tx);
      return r;
    });
    // 거절이면 아무것도 바꾸지 않았다 — 위의 기한 확인 뒤(해싱 · 잠금 대기 사이)에 기한이 지났거나, 검증한 뒤 재발급 · 다른 변경 · 회수가 끼어들었다
    if ('refused' in done) throw done.refused === 'temp-expired' ? unauth(TEMP_EXPIRED) : unauth();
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

/** 권한 가드 동작 확인용 — 감사 로그 목록(B0은 최근 50건). B1에서 audit 모듈로 옮긴다 */
@Controller('audit')
export class AuditController {
  constructor(@InjectDb() private readonly db: Db) {}
  @Can('audit.view')
  @ApiOkResponse({ description: '감사 로그 최근 50건', schema: { type: 'array', items: ref('AuditEvent') } })
  @Get()
  async listEvents() {
    const rows = await this.db.select().from(schema.auditEvents).orderBy(desc(schema.auditEvents.id)).limit(50);
    // JSON의 ID는 문자열(05 §1) — DB 순번(bigserial)은 숫자로 오므로 문자열로 바꿔 보낸다
    return rows.map((r) => ({ ...r, id: String(r.id) }));
  }
}
