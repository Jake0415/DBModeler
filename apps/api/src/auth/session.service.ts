import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, lt, ne, or, sql } from 'drizzle-orm';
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
   * 2) 그 밖에는 전과 같이 DB로 확인한다 — 알림이 늦거나 수신 연결이 끊겨 있어도 DB가 최종 판정이다.
   */
  async resolve(token: string | undefined): Promise<SessionInfo | null> {
    if (!token) return null;
    const id = sha(token);
    const known = this.seen.get(id);
    if (known && this.revs.isRevoked(known.userId, known.rev)) {
      this.seen.delete(id); // 세션 행은 회수 트랜잭션이 이미 지웠다
      return null;
    }
    const rows = await this.db.select().from(schema.sessions).innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id)).where(eq(schema.sessions.id, id));
    const row = rows[0];
    if (!row) { this.seen.delete(id); return null; }
    const s = row.sessions, u = row.users, now = Date.now();
    this.revs.observe(u.id, u.sessRev); // 방금 읽은(커밋된) 값 — 수신 연결이 다시 붙을 때 이 사용자를 다시 읽는다

    // 사람 단위 무효(중지 · 기한 지남) — 이 세션만이 아니라 그 사람의 세션 전부다. 회수(증가)를 거쳐 모든 프로세스에 알린다
    if (u.status === 'stopped' || (u.until && u.until < todayStr())) {
      this.seen.delete(id);
      await this.revokeAll(u.id);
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
    return { actor: await this.actorOf(u.id), sessionId: id, pwChangeOnly: s.pwChangeOnly, rev: s.rev };
  }

  private remember(id: string, userId: string, rev: number) {
    this.seen.delete(id);
    this.seen.set(id, { userId, rev });
    if (this.seen.size > SEEN_MAX) this.seen.delete(this.seen.keys().next().value as string);
  }

  /** DB 행 → 권한 판정용 Actor */
  async actorOf(userId: string): Promise<Actor> {
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, userId));
    if (!u) throw new Error('user not found');
    const roles = (await this.db.select().from(schema.userRoles).where(eq(schema.userRoles.userId, userId))).map((r) => r.role as Role);
    const systems = (await this.db.select().from(schema.userSystems).where(eq(schema.userSystems.userId, userId))).map((r) => r.systemCode);
    return {
      id: u.id, name: u.name, roles, systems, status: u.status, kind: u.kind,
      until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp,
    };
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
   * 비밀번호 변경(임시 비밀번호 소비 포함, 14 §8) — 발급 버전 확인 · 소비 · 회수 · 새 세션 ID를 한 트랜잭션 안에서.
   * snap = 지금 비밀번호를 검증한 시점의 행. 그 해시(발급할 때마다 달라진다)와 rev가 그대로일 때만 바꾼다:
   * 그 사이 재발급 · 다른 변경 · 회수가 끼어들었으면 null(아무것도 바뀌지 않는다) — 같은 임시 비밀번호는 한 번만 소비된다.
   */
  async changePassword(tx: Tx, snap: { id: string; pwHash: string | null; sessRev: number }, nextHash: string, opts: SessionOpts): Promise<string | null> {
    if (!snap.pwHash) return null;
    const [ok] = await tx.update(schema.users).set({ pwHash: nextHash, pwTemp: false, pwTempUntil: null, pwAt: new Date() })
      .where(and(eq(schema.users.id, snap.id), eq(schema.users.pwHash, snap.pwHash), eq(schema.users.sessRev, snap.sessRev)))
      .returning({ id: schema.users.id });
    if (!ok) return null;
    const rev = await this.bump(tx, snap.id); // 다른 세션(다른 기기 · 변경 전용 세션)을 모두 끝낸다
    if (rev === null) return null;
    return this.create(snap.id, rev, { ip: opts.ip, ua: opts.ua }, tx);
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
   * 세션이 남은 사람만 올리므로 다시 불러도 더 오르지 않는다. 회수한 사용자 ID를 돌려준다.
   */
  async revokeExpired(today = todayStr()): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(schema.users).set({ sessRev: sql`${schema.users.sessRev} + 1` })
        .where(and(
          or(eq(schema.users.status, 'stopped'), lt(schema.users.until, today)),
          exists(tx.select({ one: sql`1` }).from(schema.sessions).where(eq(schema.sessions.userId, schema.users.id))),
        ))
        .returning({ id: schema.users.id, rev: schema.users.sessRev });
      for (const r of rows) await this.announce(tx, r.id, r.rev);
      return rows.map((r) => r.id);
    });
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
