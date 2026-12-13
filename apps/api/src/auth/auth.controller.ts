import { Body, Controller, Get, HttpCode, type OnModuleInit, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hash, verify } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { auditRow, schema, type DbTx } from '@neodb/db';
import { BREAK_GLASS_AUDIT_ACT, ERRORS, PASSWORD_PROBLEM_SEPARATOR, ROLE_NAME, breakGlassOutbox, parseBreakGlass, passwordProblems, type Actor, type AuthMode, type ErrorCode } from '@neodb/domain';
import { PERMS, breakGlassCheck, canUser, passwordAge, passwordLoginGate, pwChangeReason } from '@neodb/rules';
import { AuditService } from '../common/audit.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { Errors } from '../common/error-meta.js';
import { AppError, fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { ref } from '../openapi/schemas.js';
import { effectivePwDays, readPolicy, readPolicyForSession, sessionTiming, type PolicyRow } from './auth-policy.js';
import { breakGlassUsers } from './auth-policy.service.js';
import { AUTH_SSO_OPS } from './auth-sso-contract.js';
import { CurrentActor, Public, PwChangeAllowed, baseCtx } from './guards.js';
import { SessionOnly } from './perm-meta.js';
import { SESSION_COOKIE, SessionService, todayStr } from './session.service.js';

/** 목업 app.js 58줄 AUTH0 — lockFails 5 · lockMin 10 */
const LOCK_FAILS = 5, LOCK_MIN = 10;
const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production' };
/**
 * 잠김 — 남은 분(올림, 목업 login.html 90줄). 화면(authError.ts)은 자리 값을 detail에서 읽는다 — 비밀번호 확인을 통과한 분기에서만 쓴다.
 * lock_until은 DB 시계(clock_timestamp() + 10분), 남은 분은 API 시계라 DB가 몇 ms라도 앞서면 방금 잠긴 행이 11분이 된다(F-479) — 잠금 시간을 넘지 않게 자른다.
 */
const locked = (until: Date) => {
  const minutes = Math.min(LOCK_MIN, Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000)));
  return fail('AUTH_ACCOUNT_LOCKED', { minutes }, { detail: { minutes } });
};
/**
 * 로그인 실패 응답(AUTH_INVALID_CREDENTIALS)의 최소 응답 시간(ms) — 요청을 받은 때부터 이 시간이 지난 뒤에 응답한다(14 §8 시도 제한 — TPF138-01 ②).
 * 실제 로컬 계정의 실패에만 붙는 실패 횟수 UPDATE + 감사 INSERT 비용을 이 안에 감춘다. 바닥보다 오래 걸린 실패는 더 기다리지 않는다.
 * 기본값 근거: 통합 시험 login.timing.test.ts 실측(바닥 없음, n=15) — 세 갈래 중앙값 13 ~ 14ms · 최대 19ms(틀린 비밀번호 = 검증 + 실패 기록 + 감사).
 * 운영의 느린 DB · 부하를 감안해 10배 이상 여유로 250ms. 바닥이 있으면 갈래 사이 중앙값 차이 약 3ms(같은 측정).
 * 운영 하드웨어 · DB 거리에 맞춰 AUTH_FAIL_FLOOR_MS로 바꾼다(0이면 바닥 없음). 잘못된 값이면 기본값.
 */
const FAIL_FLOOR_DEFAULT_MS = 250;
const failFloorMs = () => {
  const v = Number(process.env.AUTH_FAIL_FLOOR_MS ?? FAIL_FLOOR_DEFAULT_MS);
  return Number.isFinite(v) && v >= 0 ? v : FAIL_FLOOR_DEFAULT_MS;
};
/** 비상 로그인인데 SSO만 모드가 아님(계약 authBreakGlass 409 예 — 문구 그대로) */
const BREAK_GLASS_OFF_TEXT = '로그인하지 않았습니다. 지금은 SSO만 모드가 아닙니다. ID · 비밀번호로 로그인하세요';
/** 가드를 지난 뒤 회수가 끼어들었다(다른 요청이 먼저 바꿈 · 관리자 재발급 · 회수) — 판정 ③ */
const staleSession = () => fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
/**
 * 임시 비밀번호를 지금 쓸 수 없는가 — 기한이 지났거나(같은 시각 포함) 기한이 없다(14 §8: 24시간).
 * 이것은 빨리 거절하려는 앞선 확인이다. 소비할 때의 최종 판정은 SessionService.changePassword가 사용자 행을 잠근 뒤 DB에서 다시 한다.
 */
const tempExpired = (u: { pwTemp: boolean; pwTempUntil: Date | null }) => u.pwTemp && (!u.pwTempUntil || u.pwTempUntil.getTime() <= Date.now());
/** 비상 로그인 판정 결과(정책 · rules breakGlassCheck · passwordLoginGate) */
interface BreakGlassJudge { policy: PolicyRow; bg: ReturnType<typeof breakGlassCheck>; gate: ReturnType<typeof passwordLoginGate> }

@Controller('auth')
export class AuthController implements OnModuleInit {
  /**
   * 계정이 없거나 SSO · 비밀번호 없는 계정일 때 검증할 해시 — 저장된 해시와 같은 함수 · 같은 매개변수(hash 기본값 argon2id m=19456 t=2 p=1).
   * 실패 응답의 처리 시간으로 계정 유무를 드러내지 않는다(14 §8 — TPF138-01). 기동 때(요청을 받기 전, onModuleInit) 만든다 —
   * 만들지 못하면 기동이 실패한다: 같은 Argon2로 저장된 비밀번호도 검증할 수 없으니 반쯤 준비된 채로 요청을 받지 않는다(fail-fast).
   */
  private dummyHash: string | undefined;
  private readonly failFloorMs = failFloorMs();

  constructor(@InjectDb() private readonly db: Db, private readonly sessions: SessionService, private readonly audit: AuditService) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash(randomBytes(32).toString('base64url'));
  }

  private dummy(): string {
    if (this.dummyHash === undefined) throw new Error('login dummy hash not prepared'); // onModuleInit 전 — Nest 기동 순서상 오지 않는다
    return this.dummyHash;
  }

  /** 실패 응답 — 요청을 받은 때(start)부터 바닥 시간이 지날 때까지 기다린 뒤 같은 오류를 돌려준다 */
  private async invalidAfterFloor(start: number) {
    const wait = start + this.failFloorMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    return fail('AUTH_INVALID_CREDENTIALS');
  }

  /**
   * 로그인 — 비밀번호를 먼저 확인한다. 틀리면 없는 ID · 잠김 · 중지 · Admin 여부와 상관없이 같은 문구(14 §8).
   * 성공하면 언제나 새 세션 ID를 주고, 요청에 실려 온 옛 세션 ID는 무효로 한다(세션 고정 방지, 설계 §13.6).
   */
  @Public()
  @Errors('AUTH_INVALID_CREDENTIALS', 'AUTH_ACCOUNT_LOCKED', 'AUTH_ACCOUNT_STOPPED', 'AUTH_ACCOUNT_EXPIRED', 'AUTH_TEMP_PASSWORD_EXPIRED', 'AUTH_SSO_ONLY')
  @ApiBody({ schema: ref('LoginRequest') })
  @ApiOkResponse({ description: '로그인함 — 세션 쿠키를 함께 보낸다', schema: ref('LoginResult') })
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { id?: string; password?: string }, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const start = Date.now();
    const u = await this.checkPassword(body?.id, body?.password, req, start);
    // 인증 방식(T-P4-302 — rules passwordLoginGate): SSO만이면 비밀번호가 맞아도 일반 로그인은 거절(비상 로그인은 /auth/break-glass)
    const ssoOnly = (mode: AuthMode) => passwordLoginGate(mode, { breakGlass: false, eligible: false }) !== 'ok';
    if (ssoOnly((await readPolicy(this.db)).mode)) throw fail('AUTH_SSO_ONLY');
    // 실패 횟수 초기화 · 옛 세션 ID 무효 · 새 세션 · 감사를 한 트랜잭션으로
    const done = await this.db.transaction(async (tx) => {
      // 세션 만들기 직전 — 정책 저장과 같은 잠금으로 다시 읽어 모드를 다시 본다(TP4302-05)
      const policy = await readPolicyForSession(tx);
      if (ssoOnly(policy.mode)) return { refused: 'sso_only' as const };
      // 비밀번호 기한(BH-login-029) — 지났으면 변경 전용 세션(임시 비밀번호와 같은 길)
      const pwDays = effectivePwDays(policy);
      const reason = pwChangeReason(u, new Date(), pwDays);
      const t = await this.sessions.startLogin(tx, u, { pwChangeOnly: reason !== null, oldToken: req.cookies?.[SESSION_COOKIE], ip: req.ip, ua: req.headers['user-agent'] });
      if ('token' in t) await this.audit.write({ actorId: u.id, actorName: u.name, act: '로그인', kind: 'admin', ip: req.ip }, tx);
      return { ...t, reason, pwDays };
    });
    // 거절이면 세션을 주지 않는다 — 그 사이 SSO만으로 바뀌었거나, 검증한 뒤 다른 요청의 실패로 잠겼거나(판정 ⑤) 회수 · 중지가 끼어들었다
    if ('refused' in done) {
      if (done.refused === 'sso_only') throw fail('AUTH_SSO_ONLY');
      throw done.refused === 'locked' ? locked(done.lockUntil) : await this.invalidAfterFloor(start);
    }
    res.setCookie(SESSION_COOKIE, done.token, cookieOpts);
    return { ok: true, pwChangeRequired: done.reason !== null, pwChangeReason: done.reason, pwDays: done.pwDays };
  }

  /**
   * 비상 로그인 판정 — 정책 · 사용자 행(지금 유효한 잠김만, TP4302-01)으로 rules breakGlassCheck · passwordLoginGate.
   * 트랜잭션 밖(빠른 거절)과 세션 만들기 직전(정책 공유 잠금 → 사용자 행 FOR NO KEY UPDATE, TP4302-05 · R01) 두 번 같은 식으로 본다.
   */
  private async breakGlassJudge(q: Db | DbTx, userId: string, ip: string | null, inTx: boolean): Promise<BreakGlassJudge | null> {
    const policy = inTx ? await readPolicyForSession(q as DbTx) : await readPolicy(q);
    // 트랜잭션 안은 startLogin의 UPDATE와 같은 잠금으로 먼저 잡는다(정책 공유 잠금 다음 — TP4302-R01)
    const [who] = await breakGlassUsers(q, [userId], Date.now(), inTx ? 'no key update' : false);
    if (!who) return null; // 검증한 뒤 지워졌다
    const bg = breakGlassCheck(who, policy.breakGlassNets, ip, new Date(), todayStr());
    return { policy, bg, gate: passwordLoginGate(policy.mode, { breakGlass: true, eligible: bg.ok }) };
  }

  /** 비상 로그인 거절 응답 — SSO만이 아니면 409, 자격 없음은 403(이유는 감사에만 — 감사를 못 남겨도 거절은 그대로) */
  private async breakGlassDeny(j: BreakGlassJudge, u: { id: string; name: string }, why: string, ip: string | undefined): Promise<never> {
    if (j.gate === 'break_glass_off') throw new AppError(409, 'CONFLICT_STATE', BREAK_GLASS_OFF_TEXT, undefined, { reason: 'break_glass_off' });
    await this.audit.write({ actorId: u.id, actorName: u.name, act: '비상 로그인 거절', target: `${u.name} (${u.id})`, why: `${j.bg.ok ? '' : j.bg.why} · ${why}`, kind: 'admin', result: 'denied', ip }).catch(() => undefined);
    throw fail('AUTH_SSO_ONLY');
  }

  /**
   * 관리자 비상 로그인(T-P4-302 — 계약 authBreakGlass, BH-login-024 ~ 027). 순서는 일반 로그인과 같다 — 비밀번호를 먼저 확인하고
   * (틀리면 401 AUTH_INVALID_CREDENTIALS · 실패 횟수 · 잠김 그대로) 맞은 뒤에 잠김 · 중지 · 기한 지남 · 임시 비밀번호 기한을 본다.
   * 그다음 rules passwordLoginGate(모드, { breakGlass, eligible: rules breakGlassCheck }) — SSO만이 아니면 409 break_glass_off, 자격이 없으면 403 AUTH_SSO_ONLY
   * (이유는 감사 ‘비상 로그인 거절’에만). 성공 = 세션 + 같은 트랜잭션의 감사 ‘관리자 비상 로그인’(사유) + outbox auth.break_glass(다른 Admin 공지 — worker 303).
   * 감사를 못 남기면 로그인도 하지 않는다(500 SERVER_AUDIT_FAILED).
   */
  @Public()
  @Errors(...(AUTH_SSO_OPS.authBreakGlass.errors as readonly ErrorCode[]))
  @ApiOperation({ tags: ['auth'], summary: AUTH_SSO_OPS.authBreakGlass.summary, description: AUTH_SSO_OPS.authBreakGlass.description })
  @ApiBody({ required: true, schema: ref('BreakGlassBody') })
  @ApiOkResponse({ description: AUTH_SSO_OPS.authBreakGlass.ok.description, schema: ref('BreakGlassResult'), headers: AUTH_SSO_OPS.authBreakGlass.ok.headers as never })
  @Post('break-glass')
  @HttpCode(200)
  async breakGlass(@Body() body: unknown, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const start = Date.now();
    const p = parseBreakGlass(body);
    if (!p.ok) throw new AppError(ERRORS[p.code].status, p.code, p.message, p.field);
    const u = await this.checkPassword(p.value.id, p.value.password, req, start);
    const ip = req.ip ?? null;
    const first = await this.breakGlassJudge(this.db, u.id, ip, false);
    if (!first) throw await this.invalidAfterFloor(start);
    if (first.gate !== 'ok') await this.breakGlassDeny(first, u, p.value.why, req.ip);
    const done = await this.db.transaction(async (tx) => {
      // 세션 만들기 직전 — 정책 저장과 같은 잠금으로 모드 · 비상 접속 자격(허용 경로 · 잠김 · 역할)을 다시 본다(TP4302-05)
      const j = await this.breakGlassJudge(tx, u.id, ip, true);
      if (!j) return { refused: 'stale' as const };
      if (j.gate !== 'ok') return { denied: j };
      const reason = pwChangeReason(u, new Date(), effectivePwDays(j.policy));
      const t = await this.sessions.startLogin(tx, u, { pwChangeOnly: reason !== null, oldToken: req.cookies?.[SESSION_COOKIE], ip: req.ip, ua: req.headers['user-agent'] });
      if (!('token' in t)) return t;
      let auditId: number;
      try {
        const [a] = await tx.insert(schema.auditEvents).values(auditRow({
          actor: { id: u.id, name: u.name }, act: BREAK_GLASS_AUDIT_ACT, target: `${u.name} (${u.id})`, why: p.value.why, kind: 'admin', result: 'ok', ip: req.ip ?? null,
        })).returning({ id: schema.auditEvents.id });
        auditId = a!.id;
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '로그인하' });
      }
      await putOutbox(tx, breakGlassOutbox({ userId: u.id, name: u.name, why: p.value.why, auditId: String(auditId), at: new Date().toISOString() }));
      return { ...t, reason };
    });
    // 트랜잭션 안 재확인에서 거절 — 아무것도 쓰지 않았다. 거절 감사는 밖에서(일반 거절과 같은 길)
    if ('denied' in done && done.denied) return this.breakGlassDeny(done.denied, u, p.value.why, req.ip);
    if ('refused' in done) throw done.refused === 'locked' ? locked(done.lockUntil) : await this.invalidAfterFloor(start);
    res.setCookie(SESSION_COOKIE, done.token, cookieOpts);
    return { ok: true, pwChangeRequired: done.reason !== null, pwChangeReason: done.reason };
  }

  /**
   * 비밀번호 확인 — 로그인 · 비상 로그인이 같이 쓴다. 틀리면 실패 기록 · 감사 · 같은 문구(바닥 시간 뒤), 맞으면 잠김 · 중지 · 기한 지남 · 임시 비밀번호 기한을 본다.
   * 돌려주는 값 = 검증한 시점의 사용자 행(세션을 만들 때 rev · 비밀번호 버전 비교에 쓴다).
   */
  private async checkPassword(rawId: unknown, rawPw: unknown, req: FastifyRequest, start: number) {
    const id = String(rawId ?? '').trim().toLowerCase(), pw = String(rawPw ?? '');
    // 빈 칸 · 없는 ID · 틀린 비밀번호 · 검증 뒤 회수/중지 — 모두 같은 코드 · 문구 · 응답 시간 바닥(계정 상태를 드러내지 않는다, 목업 login.html 74줄 · 14 §8)
    const invalid = () => this.invalidAfterFloor(start);
    if (!id || !pw) throw await invalid();
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, id));
    // 없는 ID · SSO · 비밀번호 없는 계정도 같은 Argon2 검증을 거친다(TPF138-01) — 결과는 버리고 실패로
    const stored = u?.auth === 'local' ? u.pwHash : null;
    const ok = (await verify(stored ?? this.dummy(), pw)) && stored !== null;
    if (!u || !ok) {
      // 실패 기록 — 원자적 증가(F-111) · 읽은 비밀번호 버전 · 상태 조건(TP105-06)과 감사를 한 트랜잭션으로(TPF138-02, §13.5 · §13.6).
      // 없는 ID · SSO · 중지 계정도 같은 조건부 UPDATE를 보낸다(조건에 걸려 0행 — TPF138-01). 0행이면 아무것도 쓰지 않고 감사도 없이 응답은 그대로
      await this.db.transaction(async (tx) => {
        const hit = await this.sessions.recordLoginFailure(tx, u ?? { id, pwHash: null, status: 'active', fails: 0, sessRev: -1 }, LOCK_FAILS, LOCK_MIN);
        if (hit && u) {
          // 잠김은 목업 login.html 84줄 그대로 — act ‘계정 잠김’ · 대상 ‘이름 (아이디)’ · 사유 ‘비밀번호 N회 실패’(BH-login-011)
          const lock = hit.locked ? { act: '계정 잠김', target: `${u.name} (${u.id})`, why: `비밀번호 ${LOCK_FAILS}회 실패` } : { act: '로그인 실패' };
          await this.audit.write({ actorId: id, actorName: u.name, ...lock, kind: 'admin', result: 'denied', ip: req.ip }, tx);
        }
      });
      throw await invalid();
    }
    if (u.status === 'locked' && u.lockUntil && u.lockUntil.getTime() > Date.now()) throw locked(u.lockUntil);
    if (u.status === 'stopped') throw fail('AUTH_ACCOUNT_STOPPED');
    if (u.until && u.until < todayStr()) throw fail('AUTH_ACCOUNT_EXPIRED', { until: u.until }, { detail: { until: u.until } });
    if (tempExpired(u)) throw fail('AUTH_TEMP_PASSWORD_EXPIRED');
    return u;
  }

  @PwChangeAllowed()
  @SessionOnly()
  @ApiOkResponse({ description: '로그아웃함 — 세션 쿠키를 지운다', schema: ref('Ok') })
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await this.sessions.logout(token);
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
  async getMe(@CurrentActor() me: Actor, @Req() req: FastifyRequest) {
    const c = baseCtx();
    // 소속 · 메일은 세션 계정 자기 것만(입력으로 다른 계정을 고를 수 없다) — 사용자 메뉴 머리(app.js 3721). 세션 판정이 읽은 값이라 DB를 더 다녀오지 않는다
    const { org, mail } = req.session!.profile;
    // T-P4-302 MeAuthFields — 계정 인증 · 세션 남은 시간 값 · 비밀번호 기한(rules pwChangeReason · passwordAge)
    const [u] = await this.db.select({ auth: schema.users.auth, pwAt: schema.users.pwAt, pwTemp: schema.users.pwTemp }).from(schema.users).where(eq(schema.users.id, me.id));
    const policy = await readPolicy(this.db);
    const pwDays = effectivePwDays(policy), now = new Date();
    const acct = u ?? { auth: 'local' as const, pwAt: null, pwTemp: !!me.pwTemp };
    const reason = pwChangeReason(acct, now, pwDays);
    return {
      org, mail,
      id: me.id, name: me.name, roles: me.roles, roleNames: me.roles.map((r) => ROLE_NAME[r]), systems: me.systems,
      kind: me.kind, until: me.until ?? null, pwChangeRequired: !!me.pwTemp || req.session!.pwChangeOnly || reason !== null,
      can: PERMS.filter((p) => canUser(c, me, p.id)).map((p) => p.id),
      auth: acct.auth, session: sessionTiming(policy, req.session!.expiresAt), pwChangeReason: reason,
      pwAgeDays: acct.auth === 'sso' ? null : passwordAge(acct.pwAt, now, pwDays).ageDays, pwDays,
    };
  }
}
