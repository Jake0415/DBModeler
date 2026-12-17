import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, getTableName, lt, ne, or, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { AUTH_POLICY_DEFAULTS, PW_DAYS_ENV, pwDaysFromEnv, type Actor, type ErrorCode, type Role } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { runWithDeadline } from '../common/request-deadline.js';
import { sendEventsSignal } from '../notify/signal.js';
import { SESS_REV_CHANNEL, SessRevListener, encodeSessRev, todayStr, userDenied } from '../common/sess-rev.listener.js';

// 사람 단위 무효의 이유 · 오늘 날짜는 회수 수신(이유 판정 — F-1242)과 같은 함수를 쓴다
export { todayStr, userDenied };

export const SESSION_COOKIE = 'neodb_sid';
/**
 * SESSION_IDLE_MIN → 유휴 분 — 정수 5 ~ 480(계약 SessionTiming idleMin 범위), 숫자가 아니면 30.
 * 세션 판정과 /auth/me 응답이 이 한 값을 쓴다(TP4302-09 — 응답만 보정하면 화면과 서버 만료가 어긋난다).
 */
export const idleMinOf = (raw: string | undefined): number => {
  const v = Number(raw ?? 30);
  return Number.isFinite(v) ? Math.min(480, Math.max(5, Math.floor(v))) : 30;
};
/** 유휴 만료(분) — 세션 판정의 값. /auth/me 세션 남은 시간(SessionTiming idleMin)도 이 값(T-P4-302) */
export const IDLE_MIN = idleMinOf(process.env.SESSION_IDLE_MIN);
/**
 * 비밀번호 기한 일수 — 환경 변수 NEODB_PW_DAYS가 있으면 그것(개발 · 시험이 당긴다, D-123 ⑥과 같은 방식), 없으면 행 값(기본 90).
 * 행 값은 화면에서 바꾸지 않는다(AuthPolicyBody에 칸이 없다) — 설치 때 정하는 설정값.
 */
export function effectivePwDays(row: { pwDays: number }, env: Readonly<Record<string, string | undefined>> = process.env): number {
  const raw = env[PW_DAYS_ENV];
  return raw !== undefined && raw.trim() !== '' ? pwDaysFromEnv(raw) : row.pwDays;
}
const ABS_HOURS = Number(process.env.SESSION_ABSOLUTE_HOURS ?? 12);
/** 이 프로세스가 기억하는 세션 수 상한(빠른 거부용 — 넘으면 오래된 것부터 잊고 DB 검사로 돌아간다) */
const SEEN_MAX = 20_000;

const sha = (t: string) => createHash('sha256').update(t).digest('hex');

export interface SessionInfo {
  actor: Actor;
  sessionId: string;
  pwChangeOnly: boolean;
  /** 이 세션을 만든 때의 users.sess_rev */
  rev: number;
  /** 세션 계정의 소속 · 메일 — GET /auth/me만 싣는다. 응답 · 감사로 넘어가는 actor에는 넣지 않는다 */
  profile: { org: string; mail: string };
  /** 세션 절대 만료(iam.sessions.expires_at) — /auth/me 세션 남은 시간(SessionTiming absoluteExpiresAt, T-P4-302) */
  expiresAt: Date;
  /** 세션 계정의 인증 방식 · 비밀번호 바꾼 때 · 임시 여부 — /auth/me 비밀번호 기한(T-P4-302). 세션 판정 문장이 함께 읽은 값(설계 §13.6 — DB 한 번) */
  account: { auth: UserRow['auth']; pwAt: Date | null; pwTemp: boolean };
  /** 인증 정책 행(iam.auth_policy id 1)의 비밀번호 기한 · 알림 분 — 행이 없으면 기본값. 세션 판정 문장의 하위 질의(같은 스냅샷 · DB 한 번) */
  policy: { pwDays: number; warnMin: number };
}
/** 트랜잭션 핸들 — 업무 변경과 세션 변경을 한 트랜잭션으로 묶을 때 넘긴다(설계 §13.5) */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export interface SessionOpts { pwChangeOnly?: boolean; ip?: string; ua?: string }
/**
 * 비밀번호 변경 결과 — 바꿨으면 새 세션 토큰. 거절이면 아무것도 바뀌지 않았다:
 * stale = 검증한 뒤 재발급 · 다른 변경 · 회수가 끼어들었다 / temp-expired = 임시 비밀번호의 기한이 지났거나 없다
 */
export type PwChange = { token: string } | { refused: 'stale' | 'temp-expired' };
/** 세션을 쓸 수 없는 이유 = 가드가 보내는 401 코드(판정 ①) */
export type SessionDenied = Extract<ErrorCode, 'AUTH_REQUIRED' | 'SESSION_EXPIRED' | 'SESSION_REVOKED'>;
/** 세션 판정 — 쓸 수 있으면 session, 아니면 이유 */
export type Resolved = { session: SessionInfo } | { reason: SessionDenied };
/** 로그인 성공 처리 결과 — 거절이면 아무것도 바뀌지 않았다: locked = 검증한 뒤 잠겼다(판정 ⑤) / stale = 회수 · 중지가 끼어들었다 */
export type LoginStart = { token: string } | { refused: 'locked'; lockUntil: Date } | { refused: 'stale' };

const U = schema.users, UR = schema.userRoles, US = schema.userSystems, P = schema.authPolicy;
/** 세션의 시각 값 — 절대 만료 · 마지막 사용(ms) */
export interface PeekState { expiresAt: number; lastSeen: number }
/** until = 이 프로세스가 마지막으로 읽은 그 계정의 사용 기한 — 빠른 거부가 ‘기한 지남’과 회수를 가르는 데만 쓴다 */
interface Seen extends PeekState { userId: string; rev: number; until: string | null }
/** 시각만으로 아직 살아 있는 세션인가 — 세션 만료 판정(절대 · 유휴)의 단 하나의 식. 가드(resolve) · 쓰기 직전 재확인(마이페이지 lockMe — TP4MPG6-01)이 함께 쓴다 */
export const liveAt = (k: PeekState, now: number) => k.expiresAt >= now && now - k.lastSeen <= IDLE_MIN * 60 * 1000;
type UserRow = typeof U.$inferSelect;
const name = sql.identifier;
/** 바깥 문장의 사용자 행 — 조인 문장에서도, 사용자만 읽는 문장에서도 풀리게 테이블 이름으로 가리킨다 */
const OUTER_USER_ID = sql`${name(getTableName(U))}.${name(U.id.name)}`;
/**
 * 그 사용자의 역할 · 담당 시스템 — 사용자 행을 읽는 **같은 문장** 안의 하위 질의다(같은 스냅샷).
 * 따로 읽으면 세션 검사와 역할 조회 사이에 ‘역할 부여 + 회수’가 커밋될 때 옛 세션에 새 권한이 붙는다.
 */
const ROLES_OF_USER = sql<Role[]>`coalesce((select array_agg(r.${name(UR.role.name)}) from ${UR} r where r.${name(UR.userId.name)} = ${OUTER_USER_ID}), '{}')`;
/**
 * 인증 정책(한 행 — id 1)의 비밀번호 기한 · 알림 분 — 세션 판정과 **같은 문장**의 하위 질의(설계 §13.6: /auth/me 한 번에 DB 한 번).
 * 행이 없으면 null → 기본값(AUTH_POLICY_DEFAULTS — readPolicy와 같은 규칙).
 */
const POLICY_OF_SESSION = sql<{ pwDays: number; warnMin: number } | null>`(select json_build_object('pwDays', p.${name(P.pwDays.name)}, 'warnMin', p.${name(P.warnMin.name)}) from ${P} p where p.${name(P.id.name)} = 1)`;
const SYSTEMS_OF_USER = sql<string[]>`coalesce((select array_agg(y.${name(US.systemCode.name)}) from ${US} y where y.${name(US.userId.name)} = ${OUTER_USER_ID}), '{}')`;
/** 사람 단위 무효(중지 · 사용 기한 지남) — 상태 기반 회수의 조건. 대상 조회와 조건부 UPDATE가 같은 식을 쓴다 */
const stateRevoked = (today: string) => or(eq(U.status, 'stopped'), lt(U.until, today));
/**
 * 임시 비밀번호는 기한 안에서만 소비한다(14 §8 — 24시간). 기한이 없으면(NULL) 쓸 수 없다. 임시가 아니면 기한과 상관없다.
 * 시계는 DB의 지금(clock_timestamp)이다 — now()는 트랜잭션을 연 때라, 잠금을 기다린 시간이 빠진다.
 */
const TEMP_PW_USABLE = sql`(not ${U.pwTemp} or (${U.pwTempUntil} is not null and ${U.pwTempUntil} > clock_timestamp()))`;

const toActor = (u: UserRow, roles: Role[], systems: string[]): Actor => ({
  id: u.id, name: u.name, roles, systems, status: u.status, kind: u.kind,
  until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp,
});

/** 기관 기준 오늘 (YYYY-MM-DD) — 서버 시간대 기준. 운영에서 기관 시간대를 설정값으로 */

@Injectable()
export class SessionService {
  /**
   * 이 프로세스가 처리해 본 세션: 세션 ID → (사용자 · 만든 때의 rev · 절대 만료 · 이 프로세스가 아는 마지막 사용 시각).
   * 회수 알림이 온 세션을 DB를 읽지 않고 **거부**하는 데만 쓴다 — 통과는 언제나 DB 검사가 정한다.
   * lastSeen은 DB에 있던(또는 이 프로세스가 쓴) 값이라 DB 값보다 늦지 않다 — 이것으로 유휴 만료면 DB로도 만료다.
   */
  private readonly seen = new Map<string, Seen>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SessRevListener) private readonly revs: Pick<SessRevListener, 'isRevoked' | 'observe'> & Partial<Pick<SessRevListener, 'whyRevoked'>>,
  ) {}

  /** 새 세션 — 언제나 새 무작위 토큰(세션 ID 교체). 원문은 쿠키에만, DB에는 SHA-256 */
  async create(userId: string, rev: number, opts: SessionOpts = {}, tx: Db | Tx = this.db): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await tx.insert(schema.sessions).values({
      id: sha(token), userId, rev, pwChangeOnly: !!opts.pwChangeOnly,
      expiresAt: new Date(Date.now() + ABS_HOURS * 3600 * 1000), ip: opts.ip, ua: opts.ua?.slice(0, 300),
    });
    return token;
  }

  /** 이 세션을 지우고 그 사람의 열린 SSE 연결이 세션을 다시 보게 한다(모든 프로세스, 커밋될 때 — T-P3-702) */
  async destroy(token: string, tx: Tx): Promise<void> {
    await this.destroyId(sha(token), tx);
  }

  /** 세션 행 ID(토큰의 SHA-256)로 지운다 — SSO 시작 때 흐름에 묶어 둔 기존 세션(TP4302-04) */
  async destroyId(id: string, tx: Tx): Promise<void> {
    this.seen.delete(id);
    const [s] = await tx.delete(schema.sessions).where(eq(schema.sessions.id, id)).returning({ userId: schema.sessions.userId });
    if (s) await sendEventsSignal(tx, { t: 'session', userId: s.userId });
  }

  /** 지금 비밀번호 기한 일수(NEODB_PW_DAYS → iam.auth_policy 행 → 기본 90) — 가드의 기한 지남 문구(SESSION_PASSWORD_EXPIRED {days}) */
  async pwDays(): Promise<number> {
    const [r] = await this.db.select({ d: schema.authPolicy.pwDays }).from(schema.authPolicy).where(eq(schema.authPolicy.id, 1));
    return effectivePwDays({ pwDays: r?.d ?? AUTH_POLICY_DEFAULTS.pwDays });
  }

  /** SSO 시작 때 실려 온 세션 쿠키 → 세션 행 ID(토큰 원문이 아니라 해시 — 흐름 쿠키에 묶는다, TP4302-04) */
  sessionIdOf(token: string | undefined): string | null {
    return token ? sha(token) : null;
  }

  /** 로그아웃 */
  async logout(token: string): Promise<void> {
    await this.db.transaction((tx) => this.destroy(token, tx));
  }

  /**
   * 매 요청 — 유휴 · 절대 만료 · 회수(rev) · 계정 상태 · 사용 기한을 함께 본다.
   * 1) 회수 알림을 이미 받은 세션은 DB를 읽지 않고 거부한다(다른 프로세스의 회수가 바로 듣는다).
   * 2) 그 밖에는 DB로 확인한다 — 알림이 늦거나 수신 연결이 끊겨 있어도 DB가 최종 판정이다.
   *    세션 · 사용자 · 역할 · 담당 시스템을 **한 문장**으로 읽어, 세션이 유효한지와 무엇을 할 수 있는지를 같은 시점의 값으로 정한다.
   * 거부면 이유(판정 ①): 쿠키 없음 AUTH_REQUIRED · 회수 · 중지 SESSION_REVOKED · 유휴 · 절대 만료 · 계정 사용 기한 지남(BH-_shell-060) SESSION_EXPIRED.
   * 기한 지남도 그 사람의 세션을 모두 회수하는 것은 같다 — 이유만 다르다. 회수된 뒤 다시 온 요청은 기억한 사용 기한으로 이유를 가른다.
   * 세션 행이 없으면(만료 청소 · 위조 · 로그아웃 · 회수로 지워짐) 언제나 SESSION_EXPIRED — 지운 뒤의 사용자 rev로 삭제 원인을 짐작하지 않는다(판정 ① · TPF138-05).
   * 회수 알림을 받은 기억으로 거부하는 것도 그 세션이 시각으로 아직 살아 있을 때만이다 — 만료로 청소된 뒤에 온 회수를 회수로 답하지 않는다.
   * 행이 지워진 뒤에는 회수 · 만료를 구분할 수 없다(판정 ①에서 받아들인 한계 — F-176).
   */
  async resolve(token: string | undefined, o: {
    /** false면 마지막 사용 시각을 늘리지 않는다(passive-session.ts) */ touch?: boolean;
    /** 이 트랜잭션에서 읽고 쓴다(요청 마감 안 — 아래 deadlineAt). 없으면 요청 풀 */ db?: Db | Tx;
    /**
     * 요청 마감(ms 시각, TP6201-RR1-03 — @RequestDeadline 핸들러의 가드): 한 트랜잭션에서 확인하고, 마감이 오면 DeadlineError로 거절하며
     * 진행 중 질의를 서버에서 취소한다(common/request-deadline.ts runWithDeadline). 마감 전에 끝나면 결과는 같다.
     */
    deadlineAt?: number;
  } = {}): Promise<Resolved> {
    if (!token) return { reason: 'AUTH_REQUIRED' };
    if (o.deadlineAt != null && !o.db) {
      const { deadlineAt, ...rest } = o;
      return runWithDeadline(this.db, deadlineAt, (tx) => this.resolve(token, { ...rest, db: tx }));
    }
    const db = o.db ?? this.db;
    const id = sha(token);
    const known = this.seen.get(id);
    if (known && this.revs.isRevoked(known.userId, known.rev) && liveAt(known, Date.now())) {
      // 세션 행은 회수 트랜잭션이 이미 지웠다. 기억은 남겨 둔다 — 같은 쿠키가 다시 와도 회수로 답한다(SEEN_MAX · 만료 시각으로 한정)
      // 이유는 회수 알림을 확인한 DB 읽기가 정한 것이 먼저(F-1242 — 기한을 과거로 바꾼 직후 다른 인스턴스가 먼저 회수해도 만료로), 모르면 기억한 사용 기한으로
      return { reason: this.revs.whyRevoked?.(known.userId, known.rev) ?? (known.until && known.until < todayStr() ? 'SESSION_EXPIRED' : 'SESSION_REVOKED') };
    }
    const [row] = await db.select({ s: schema.sessions, u: U, roles: ROLES_OF_USER, systems: SYSTEMS_OF_USER, policy: POLICY_OF_SESSION })
      .from(schema.sessions).innerJoin(U, eq(schema.sessions.userId, U.id)).where(eq(schema.sessions.id, id));
    if (!row) {
      this.seen.delete(id);
      return { reason: 'SESSION_EXPIRED' };
    }
    const { s, u } = row, now = Date.now(), today = todayStr();
    this.revs.observe(u.id, u.sessRev); // 방금 읽은(커밋된) 값 — 수신 연결이 다시 붙을 때 이 사용자를 다시 읽는다

    // 사람 단위 무효(중지 · 기한 지남) — 이 세션만이 아니라 그 사람의 세션 전부다. 회수(증가)를 거쳐 모든 프로세스에 알린다
    const denied = userDenied(u, today);
    if (denied) {
      const until = denied === 'SESSION_EXPIRED' ? u.until : null; // 중지면 기한도 지났어도 회수로 답한다
      this.remember(id, u.id, s, until); // 행이 지워진 뒤 같은 쿠키가 와도 같은 이유로 답하게
      this.noteUntil(u.id, until); // 그 사람의 다른 세션도
      await db.transaction(async (tx) => {
        // 읽은 뒤에 상황이 바뀌었으면(재활성화 · 기한 연장 · 이미 회수됨) 회수하지 않는다 — 그 사이 새로 로그인한 세션을 지우면 안 된다.
        // 그때는 무효 상태에서 쓰인 이 세션 하나만 끝낸다(이 요청은 어느 쪽이든 401이다)
        if ((await this.revokeIfStill(tx, u.id, u.sessRev, today)) === null) await tx.delete(schema.sessions).where(eq(schema.sessions.id, id));
      });
      return { reason: denied };
    }
    // 세션 단위 무효(절대 · 유휴 만료, 이미 회수된 rev) — 이 세션 행만 지운다
    const revoked = s.rev !== u.sessRev;
    if (!liveAt({ expiresAt: s.expiresAt.getTime(), lastSeen: s.lastSeen.getTime() }, now) || revoked) {
      if (revoked) this.remember(id, u.id, s, u.until); else this.seen.delete(id);
      await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
      return { reason: revoked ? 'SESSION_REVOKED' : 'SESSION_EXPIRED' };
    }
    let lastSeen = s.lastSeen;
    if (o.touch !== false && now - s.lastSeen.getTime() > 60 * 1000) {
      lastSeen = new Date(now);
      await db.update(schema.sessions).set({ lastSeen }).where(eq(schema.sessions.id, id));
    }
    this.remember(id, u.id, { ...s, lastSeen }, u.until);
    return { session: { actor: toActor(u, row.roles, row.systems), sessionId: id, pwChangeOnly: s.pwChangeOnly, rev: s.rev, profile: { org: u.org, mail: u.mail }, expiresAt: s.expiresAt,
      account: { auth: u.auth, pwAt: u.pwAt, pwTemp: u.pwTemp },
      policy: { pwDays: row.policy?.pwDays ?? AUTH_POLICY_DEFAULTS.pwDays, warnMin: row.policy?.warnMin ?? AUTH_POLICY_DEFAULTS.warnMin } } };
  }

  /**
   * 열려 있는 연결(SSE — T-P3-702)의 세션이 아직 살아 있는가 — 읽기만 한다(유휴 시각을 늘리지도, 행을 지우지도 않는다).
   * known = 이 연결이 앞서 확인한 시각 값. 세션 행이 없어졌을 때 그 값으로도 이미 만료면 만료 청소, 아니면 로그아웃(AUTH_REQUIRED)으로 본다.
   */
  async peek(c: { userId: string; sessionId: string; rev: number }, known: PeekState | null): Promise<PeekState | { reason: SessionDenied }> {
    const [row] = await this.db.select({ rev: U.sessRev, status: U.status, until: U.until, s: schema.sessions })
      .from(U).leftJoin(schema.sessions, eq(schema.sessions.id, c.sessionId)).where(eq(U.id, c.userId));
    const now = Date.now();
    const denied = row ? userDenied(row, todayStr()) : 'SESSION_REVOKED';
    if (!row || denied || row.rev !== c.rev) return { reason: denied ?? 'SESSION_REVOKED' };
    if (!row.s) return { reason: known && !liveAt(known, now) ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED' };
    const st: PeekState = { expiresAt: row.s.expiresAt.getTime(), lastSeen: row.s.lastSeen.getTime() };
    return liveAt(st, now) ? st : { reason: 'SESSION_EXPIRED' };
  }

  /** 이 프로세스가 기억하는 그 사람의 모든 세션에 방금 읽은 사용 기한을 적는다 — 사람 단위 무효를 처음 볼 때 한 번 */
  private noteUntil(userId: string, until: string | null) {
    for (const k of this.seen.values()) if (k.userId === userId) k.until = until;
  }

  private remember(id: string, userId: string, s: { rev: number; expiresAt: Date; lastSeen: Date }, until: string | null) {
    this.seen.delete(id);
    this.seen.set(id, { userId, rev: s.rev, until,expiresAt: s.expiresAt.getTime(), lastSeen: s.lastSeen.getTime() });
    if (this.seen.size > SEEN_MAX) this.seen.delete(this.seen.keys().next().value as string);
  }

  /** DB 행 → 권한 판정용 Actor. 사용자 · 역할 · 담당 시스템을 한 문장(한 시점)으로 읽는다 */
  async actorOf(userId: string): Promise<Actor> {
    const [row] = await this.db.select({ u: U, roles: ROLES_OF_USER, systems: SYSTEMS_OF_USER }).from(U).where(eq(U.id, userId));
    if (!row) throw new Error('user not found');
    return toActor(row.u, row.roles, row.systems);
  }

  /**
   * 로그인 성공 처리(비밀번호 검증 뒤) — 실패 횟수 초기화 · 요청에 실려 온 옛 세션 ID 무효 · 새 세션 ID를 한 트랜잭션 안에서.
   * snap = 비밀번호를 검증한 시점의 사용자 행. 그 사이 회수(rev) · 중지가 끼어들었으면 null —
   * 세션을 만들지 않고, 중지를 ‘사용 중’으로 되돌리지도 않는다.
   * 검증한 뒤 다른 요청의 실패로 잠겼으면(잠금 시각이 아직 미래) 잠금을 풀지 않고 locked — 맞는 비밀번호 요청이 잠기기 전 행을 읽고
   * 잠금을 풀어 버리는 경쟁을 막는다(F-111 · 판정 ⑤).
   */
  async startLogin(tx: Tx, snap: { id: string; sessRev: number }, opts: SessionOpts & { oldToken?: string }): Promise<LoginStart> {
    const lockedNow = and(eq(U.status, 'locked'), sql`${U.lockUntil} is not null and ${U.lockUntil} > clock_timestamp()`);
    const [ok] = await tx.update(U).set({ fails: 0, lockUntil: null, status: 'active' })
      .where(and(eq(U.id, snap.id), eq(U.sessRev, snap.sessRev), ne(U.status, 'stopped'), sql`not (${lockedNow})`))
      .returning({ id: U.id });
    if (!ok) {
      // 0행 — 왜인지는 지금 행으로 가린다. 잠김이면 잠금 응답, 그 밖(회수 · 중지 · 없음)은 계정 상태를 드러내지 않는 실패
      const [cur] = await tx.select({ lockUntil: U.lockUntil }).from(U).where(and(eq(U.id, snap.id), eq(U.sessRev, snap.sessRev), lockedNow));
      return cur?.lockUntil ? { refused: 'locked', lockUntil: cur.lockUntil } : { refused: 'stale' };
    }
    if (opts.oldToken) await this.destroy(opts.oldToken, tx);
    return { token: await this.create(snap.id, snap.sessRev, opts, tx) };
  }

  /**
   * SSO 로그인 성공 처리(T-P4-302 — IdP가 본인 확인을 마친 뒤) — 요청에 실려 온 옛 세션 ID 무효 · 새 세션 ID를 한 트랜잭션 안에서.
   * 비밀번호 로그인(startLogin)과 달리 **로컬 비밀번호 실패 횟수 · 잠금은 건드리지 않는다**(목업 login.html 69줄 ‘로컬 잠금은 그대로’ — rules ssoAccountState).
   * 사용자 행을 잠그고 다시 읽어, 앞서 읽은 뒤 회수(rev) · 중지 · 사용 기한 지남이 끼어들었으면 세션을 만들지 않는다(stale).
   */
  async startSsoLogin(tx: Tx, snap: { id: string; sessRev: number }, opts: SessionOpts & { oldToken?: string; oldSessionId?: string | null }): Promise<{ token: string } | { refused: 'stale' }> {
    const [cur] = await tx.select({ rev: U.sessRev, status: U.status, until: U.until }).from(U).where(eq(U.id, snap.id)).for('no key update');
    if (!cur || cur.rev !== snap.sessRev || userDenied(cur, todayStr()) !== null) return { refused: 'stale' };
    if (opts.oldToken) await this.destroy(opts.oldToken, tx);
    // 시작 때 실려 온 기존 세션 — IdP 사이트의 POST(SAML ACS)에는 SameSite=Lax 세션 쿠키가 실리지 않는다(TP4302-04)
    if (opts.oldSessionId && (!opts.oldToken || sha(opts.oldToken) !== opts.oldSessionId)) await this.destroyId(opts.oldSessionId, tx);
    return { token: await this.create(snap.id, snap.sessRev, opts, tx) };
  }

  /**
   * 로그인 실패 기록(F-111 · TP105-06) — 한 문장의 원자적 증가: fails = fails + 1, 다섯 번째부터 잠금(그 뒤 틀릴 때마다 잠금 연장).
   * 감사와 같은 트랜잭션(tx)으로 부른다 — 감사 저장이 실패하면 증가 · 잠금도 롤백된다(TPF138-02).
   * snap = 비밀번호를 확인한 때 읽은 행. 그 사이 커밋된 관리 작업은 덮어쓰지 않는다 — 아래가 하나라도 다르면 0행(null, 기록도 감사도 하지 않는다):
   * 비밀번호 버전(pw_hash — 초기화 · 변경마다 바뀐다) · 세션 rev(중지 · 초기화 · 회수마다 오른다) · 중지 아님 · 읽을 때 잠김이었으면 지금도 잠김(잠금 해제) · fails가 읽은 값 아래로 내려가지 않음(해제 · 초기화가 0으로).
   * 동시에 틀린 요청끼리는 서로를 막지 않는다(읽을 때 사용 중이었으면 그 사이 잠김이 돼도 센다). 돌려주는 값 = 증가한 뒤의 fails · 잠겼는가.
   */
  async recordLoginFailure(tx: Tx, snap: { id: string; pwHash: string | null; status: string; fails: number; sessRev: number }, lockFails: number, lockMin: number): Promise<{ fails: number; locked: boolean } | null> {
    const next = sql`${U.fails} + 1`;
    const lock = sql`${next} >= ${lockFails}`;
    const [row] = await tx.update(U).set({
      fails: next,
      status: sql`case when ${lock} then 'locked' else ${U.status} end`,
      lockUntil: sql`case when ${lock} then clock_timestamp() + make_interval(mins => ${lockMin}) else ${U.lockUntil} end`,
    }).where(and(
      eq(U.id, snap.id), eq(U.auth, 'local'), ne(U.status, 'stopped'),
      eq(U.sessRev, snap.sessRev), // 중지 · 초기화 · 회수마다 오른다 — 중지 → 다시 사용으로 상태 · 횟수가 읽은 값으로 돌아와도 0행(TPF138-04)
      sql`${U.pwHash} is not distinct from ${snap.pwHash}`,
      sql`${U.fails} >= ${snap.fails}`,
      ...(snap.status === 'locked' ? [eq(U.status, 'locked')] : []),
    )).returning({ fails: U.fails, status: U.status });
    return row ? { fails: row.fails, locked: row.fails >= lockFails } : null;
  }

  /**
   * 비밀번호 변경(임시 비밀번호 소비 포함, 14 §8) — 발급 버전 확인 · 기한 확인 · 소비 · 회수 · 새 세션 ID를 한 트랜잭션 안에서.
   * snap = 지금 비밀번호를 검증한 시점의 행. 사용자 행을 잠근 뒤 그 해시(발급할 때마다 달라진다)와 rev가 그대로일 때만 바꾼다:
   * 그 사이 재발급 · 다른 변경 · 회수가 끼어들었으면 stale — 같은 임시 비밀번호는 한 번만 소비된다.
   * 임시 비밀번호의 기한은 **여기서 다시** 본다 — 앞선 확인 뒤 해싱 · 잠금 대기 사이에 지났을 수 있다. 지났거나 없으면 temp-expired.
   * 거절이면 아무것도 바뀌지 않는다(비밀번호 · rev · 세션 그대로).
   */
  async changePassword(tx: Tx, snap: { id: string; pwHash: string | null; sessRev: number }, nextHash: string, opts: SessionOpts): Promise<PwChange> {
    if (!snap.pwHash) return { refused: 'stale' };
    // 잠그고 읽는다 — 여기서 커밋까지 다른 트랜잭션은 이 사용자 행을 바꾸지 못한다(UPDATE가 잡는 것과 같은 잠금)
    const [cur] = await tx.select({ pwHash: U.pwHash, sessRev: U.sessRev }).from(U).where(eq(U.id, snap.id)).for('no key update');
    if (!cur || cur.pwHash !== snap.pwHash || cur.sessRev !== snap.sessRev) return { refused: 'stale' };
    const [ok] = await tx.update(U).set({ pwHash: nextHash, pwTemp: false, pwTempUntil: null, pwAt: new Date() })
      .where(and(eq(U.id, snap.id), eq(U.pwHash, snap.pwHash), eq(U.sessRev, snap.sessRev), TEMP_PW_USABLE))
      .returning({ id: U.id });
    if (!ok) return { refused: 'temp-expired' }; // 잠근 행의 해시 · rev는 맞았다 — 남은 조건은 기한뿐이다
    const rev = await this.bump(tx, snap.id); // 다른 세션(다른 기기 · 변경 전용 세션)을 모두 끝낸다
    if (rev === null) return { refused: 'stale' };
    return { token: await this.create(snap.id, rev, { ip: opts.ip, ua: opts.ua }, tx) };
  }

  /**
   * 회수의 한 곳 — 권한 회수 · 중지 · 기한 지남 · 비밀번호 초기화/변경은 모두 여기를 거친다. 그 사람의 열린 세션이 모두 끝난다.
   * sess_rev를 DB 안에서 +1(경쟁해도 합쳐지지 않음) → 같은 트랜잭션의 pg_notify(커밋될 때만 모든 프로세스에 전달) → 세션 행 삭제.
   * 업무 변경과 함께 커밋 · 롤백하려면 그 트랜잭션(tx)을 넘긴다. 돌려주는 값은 새 rev(없는 사용자는 null).
   */
  async revokeAll(userId: string, tx?: Tx): Promise<number | null> {
    return tx ? this.bump(tx, userId) : this.db.transaction((t) => this.bump(t, userId));
  }

  /**
   * 기한이 지났거나 중지된 사용자 가운데 세션이 남아 있는 사람을 모두 회수한다 — 요청이 없어도 전파되게 주기적으로 부른다(SessionSweeper).
   * 대상을 고른 뒤 사용자마다 조건부 회수(revokeIfStill)를 거친다 — 요청 경로의 상태 기반 회수와 같은 길이다.
   * 고른 뒤 재활성화 · 기한 연장 · 다른 회수가 끼어든 사용자는 건드리지 않고, 여러 프로세스가 겹쳐 훑어도 한 번만 오른다.
   * 세션이 남은 사람만 고르므로 다시 불러도 더 오르지 않는다. 회수한 사용자 ID를 돌려준다.
   */
  async revokeExpired(today = todayStr()): Promise<string[]> {
    const found = await this.db.select({ id: U.id, rev: U.sessRev, status: U.status, until: U.until }).from(U).where(and(
      stateRevoked(today),
      exists(this.db.select({ one: sql`1` }).from(schema.sessions).where(eq(schema.sessions.userId, U.id))),
    ));
    const done: string[] = [];
    for (const f of found) {
      if ((await this.db.transaction((tx) => this.revokeIfStill(tx, f.id, f.rev, today))) === null) continue;
      this.noteUntil(f.id, userDenied(f, today) === 'SESSION_EXPIRED' ? f.until : null);
      done.push(f.id);
    }
    return done;
  }

  /**
   * 상태 기반 회수(중지 · 기한 지남) — 사람이 시킨 회수(revokeAll)와 달리 ‘앞서 읽은 상태’가 근거다.
   * 읽은 뒤에 재활성화 · 기한 연장과 새 로그인이 끼어들 수 있으므로, 사용자 행을 잠그는 UPDATE가
   * **지금도 회수 조건이고 rev가 본 값 그대로일 때만** 올린다. 아니면 0행 — 아무도 회수하지 않는다(null).
   */
  private async revokeIfStill(tx: Tx, userId: string, seenRev: number, today: string): Promise<number | null> {
    const [row] = await tx.update(U).set({ sessRev: sql`${U.sessRev} + 1` })
      .where(and(eq(U.id, userId), eq(U.sessRev, seenRev), stateRevoked(today)))
      .returning({ rev: U.sessRev });
    if (!row) return null;
    await this.announce(tx, userId, row.rev);
    return row.rev;
  }

  private async bump(tx: Tx, userId: string): Promise<number | null> {
    const [row] = await tx.update(schema.users).set({ sessRev: sql`${schema.users.sessRev} + 1` })
      .where(eq(schema.users.id, userId)).returning({ rev: schema.users.sessRev });
    if (!row) return null;
    await this.announce(tx, userId, row.rev);
    return row.rev;
  }

  /** 증가와 같은 트랜잭션에서: 알림 예약(커밋 때 나간다) + 그 사람의 세션 행 삭제 */
  private async announce(tx: Tx, userId: string, rev: number): Promise<void> {
    await tx.execute(sql`select pg_notify(${SESS_REV_CHANNEL}, ${encodeSessRev({ userId, rev })})`);
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  }
}
