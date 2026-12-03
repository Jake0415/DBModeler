import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, getTableName, lt, ne, or, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Actor, Role } from '@neodb/domain';
import { InjectDb, type Db } from '../common/db.provider.js';
import { SESS_REV_CHANNEL, SessRevListener, encodeSessRev } from '../common/sess-rev.listener.js';

export const SESSION_COOKIE = 'neodb_sid';
const IDLE_MIN = Number(process.env.SESSION_IDLE_MIN ?? 30);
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
}
/** 트랜잭션 핸들 — 업무 변경과 세션 변경을 한 트랜잭션으로 묶을 때 넘긴다(설계 §13.5) */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export interface SessionOpts { pwChangeOnly?: boolean; ip?: string; ua?: string }
/**
 * 비밀번호 변경 결과 — 바꿨으면 새 세션 토큰. 거절이면 아무것도 바뀌지 않았다:
 * stale = 검증한 뒤 재발급 · 다른 변경 · 회수가 끼어들었다 / temp-expired = 임시 비밀번호의 기한이 지났거나 없다
 */
export type PwChange = { token: string } | { refused: 'stale' | 'temp-expired' };

const U = schema.users, UR = schema.userRoles, US = schema.userSystems;
type UserRow = typeof U.$inferSelect;
const name = sql.identifier;
/** 바깥 문장의 사용자 행 — 조인 문장에서도, 사용자만 읽는 문장에서도 풀리게 테이블 이름으로 가리킨다 */
const OUTER_USER_ID = sql`${name(getTableName(U))}.${name(U.id.name)}`;
/**
 * 그 사용자의 역할 · 담당 시스템 — 사용자 행을 읽는 **같은 문장** 안의 하위 질의다(같은 스냅샷).
 * 따로 읽으면 세션 검사와 역할 조회 사이에 ‘역할 부여 + 회수’가 커밋될 때 옛 세션에 새 권한이 붙는다.
 */
const ROLES_OF_USER = sql<Role[]>`coalesce((select array_agg(r.${name(UR.role.name)}) from ${UR} r where r.${name(UR.userId.name)} = ${OUTER_USER_ID}), '{}')`;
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
export const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

@Injectable()
export class SessionService {
  /**
   * 이 프로세스가 처리해 본 세션: 세션 ID → (사용자 · 만든 때의 rev). 세션 행의 이 두 값은 바뀌지 않는다.
   * 회수 알림이 온 세션을 DB를 읽지 않고 **거부**하는 데만 쓴다 — 통과는 언제나 DB 검사가 정한다.
   */
  private readonly seen = new Map<string, { userId: string; rev: number }>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SessRevListener) private readonly revs: Pick<SessRevListener, 'isRevoked' | 'observe'>,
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

  async destroy(token: string, tx: Db | Tx = this.db): Promise<void> {
    const id = sha(token);
    this.seen.delete(id);
    await tx.delete(schema.sessions).where(eq(schema.sessions.id, id));
  }

  /**
   * 매 요청 — 유휴 · 절대 만료 · 회수(rev) · 계정 상태 · 사용 기한을 함께 본다.
   * 1) 회수 알림을 이미 받은 세션은 DB를 읽지 않고 거부한다(다른 프로세스의 회수가 바로 듣는다).
   * 2) 그 밖에는 DB로 확인한다 — 알림이 늦거나 수신 연결이 끊겨 있어도 DB가 최종 판정이다.
   *    세션 · 사용자 · 역할 · 담당 시스템을 **한 문장**으로 읽어, 세션이 유효한지와 무엇을 할 수 있는지를 같은 시점의 값으로 정한다.
   */
  async resolve(token: string | undefined): Promise<SessionInfo | null> {
    if (!token) return null;
    const id = sha(token);
    const known = this.seen.get(id);
    if (known && this.revs.isRevoked(known.userId, known.rev)) {
      this.seen.delete(id); // 세션 행은 회수 트랜잭션이 이미 지웠다
      return null;
    }
    const [row] = await this.db.select({ s: schema.sessions, u: U, roles: ROLES_OF_USER, systems: SYSTEMS_OF_USER })
      .from(schema.sessions).innerJoin(U, eq(schema.sessions.userId, U.id)).where(eq(schema.sessions.id, id));
    if (!row) { this.seen.delete(id); return null; }
    const { s, u } = row, now = Date.now(), today = todayStr();
    this.revs.observe(u.id, u.sessRev); // 방금 읽은(커밋된) 값 — 수신 연결이 다시 붙을 때 이 사용자를 다시 읽는다

    // 사람 단위 무효(중지 · 기한 지남) — 이 세션만이 아니라 그 사람의 세션 전부다. 회수(증가)를 거쳐 모든 프로세스에 알린다
    if (u.status === 'stopped' || (u.until && u.until < today)) {
      this.seen.delete(id);
      await this.db.transaction(async (tx) => {
        // 읽은 뒤에 상황이 바뀌었으면(재활성화 · 기한 연장 · 이미 회수됨) 회수하지 않는다 — 그 사이 새로 로그인한 세션을 지우면 안 된다.
        // 그때는 무효 상태에서 쓰인 이 세션 하나만 끝낸다(이 요청은 어느 쪽이든 401이다)
        if ((await this.revokeIfStill(tx, u.id, u.sessRev, today)) === null) await tx.delete(schema.sessions).where(eq(schema.sessions.id, id));
      });
      return null;
    }
    // 세션 단위 무효(절대 · 유휴 만료, 이미 회수된 rev) — 이 세션 행만 지운다
    const idleOver = now - s.lastSeen.getTime() > IDLE_MIN * 60 * 1000;
    if (s.expiresAt.getTime() < now || idleOver || s.rev !== u.sessRev) {
      this.seen.delete(id);
      await this.db.delete(schema.sessions).where(eq(schema.sessions.id, id));
      return null;
    }
    if (now - s.lastSeen.getTime() > 60 * 1000) await this.db.update(schema.sessions).set({ lastSeen: new Date() }).where(eq(schema.sessions.id, id));
    this.remember(id, u.id, s.rev);
    return { actor: toActor(u, row.roles, row.systems), sessionId: id, pwChangeOnly: s.pwChangeOnly, rev: s.rev };
  }

  private remember(id: string, userId: string, rev: number) {
    this.seen.delete(id);
    this.seen.set(id, { userId, rev });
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
   */
  async startLogin(tx: Tx, snap: { id: string; sessRev: number }, opts: SessionOpts & { oldToken?: string }): Promise<string | null> {
    const [ok] = await tx.update(schema.users).set({ fails: 0, lockUntil: null, status: 'active' })
      .where(and(eq(schema.users.id, snap.id), eq(schema.users.sessRev, snap.sessRev), ne(schema.users.status, 'stopped')))
      .returning({ id: schema.users.id });
    if (!ok) return null;
    if (opts.oldToken) await this.destroy(opts.oldToken, tx);
    return this.create(snap.id, snap.sessRev, opts, tx);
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
    const found = await this.db.select({ id: U.id, rev: U.sessRev }).from(U).where(and(
      stateRevoked(today),
      exists(this.db.select({ one: sql`1` }).from(schema.sessions).where(eq(schema.sessions.userId, U.id))),
    ));
    const done: string[] = [];
    for (const f of found) {
      if ((await this.db.transaction((tx) => this.revokeIfStill(tx, f.id, f.rev, today))) !== null) done.push(f.id);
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
