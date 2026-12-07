// 회수 전파(§13.6) — api가 회수 트랜잭션에서 pg_notify('iam_sess_rev', {userId, rev})를 보낸다(apps/api/src/common/sess-rev.listener.ts와 같은 채널).
// collab은 전용 연결 하나로 LISTEN하고, 알림은 ‘이 사용자를 다시 읽어라’는 신호로만 쓴다 — payload의 rev는 믿지 않고 DB에서 읽은 값만 쓴다.
// 다시 붙으면 LISTEN을 건 뒤 추적하던 사용자를 모두 DB에서 다시 읽는다(끊긴 사이 놓친 회수 · 역할 · 담당 변경).
// 읽은 결과는 onChange로 서버에 넘긴다 — 서버가 그 사용자의 열린 연결을 session-revoked로 닫거나, 역할 · 담당이 바뀌었으면 다음 판정에 반영한다.
import type { Pool, PoolClient } from 'pg';
import { USER_COLUMNS, userFromRow, type UserRow } from './session.js';

export const SESS_REV_CHANNEL = 'iam_sess_rev';

/** 사용자의 지금 상태 — user = null이면 삭제된 사용자(그 사람의 세션은 모두 끝남) */
export interface UserState { userId: string; user: UserRow | null }

export class RevocationListener {
  private client: PoolClient | null = null;
  private readonly tracked = new Set<string>();
  private readonly chains = new Map<string, Promise<void>>();
  private stopped = false;
  private retry: NodeJS.Timeout | null = null;
  alive = false;

  constructor(
    private readonly pool: Pool,
    private readonly onChange: (s: UserState) => void,
    private readonly retryMs = 1000,
  ) {}

  async start(): Promise<void> {
    await this.connect();
  }

  /** 이 사용자의 알림을 받는다(연결 때) */
  track(userId: string): void {
    this.tracked.add(userId);
  }

  private async connect(): Promise<void> {
    const c = await this.pool.connect();
    c.on('notification', (m) => {
      if (m.channel !== SESS_REV_CHANNEL || !m.payload) return;
      let userId: unknown;
      try { userId = (JSON.parse(m.payload) as { userId?: unknown }).userId; } catch { return; }
      if (typeof userId === 'string' && userId.length > 0 && userId.length <= 200) this.refresh(userId);
    });
    c.on('error', () => this.lost(c));
    c.on('end', () => this.lost(c));
    try {
      await c.query(`LISTEN ${SESS_REV_CHANNEL}`);
    } catch (e) {
      c.release(true);
      throw e;
    }
    this.client = c;
    this.alive = true;
    // 끊긴 사이에 놓친 것 — 추적하던 사용자를 모두 다시 읽는다
    for (const u of this.tracked) this.refresh(u);
  }

  private lost(c: PoolClient): void {
    if (this.client !== c) return;
    this.client = null;
    this.alive = false;
    try { c.release(true); } catch { /* 이미 놓음 */ }
    this.schedule();
  }

  private schedule(): void {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect().catch(() => this.schedule());
    }, this.retryMs);
    this.retry.unref();
  }

  /** 사용자마다 차례로 DB에서 다시 읽는다(나중에 시작한 읽기가 먼저 끝나 옛 값으로 덮지 않게) */
  refresh(userId: string): Promise<void> {
    const next = (this.chains.get(userId) ?? Promise.resolve()).then(async () => {
      const r = await this.pool.query(`select ${USER_COLUMNS} from iam.users u where u.id = $1`, [userId]);
      const row = r.rows[0] as Record<string, unknown> | undefined;
      this.onChange({ userId, user: row ? userFromRow(row) : null });
    }).catch(() => undefined);
    this.chains.set(userId, next);
    return next;
  }

  /** 시험 · 상태 확인용: 이 연결을 끊는다(다시 붙기 시험) */
  dropForTest(): void {
    const c = this.client;
    if (c) this.lost(c);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    const c = this.client;
    this.client = null;
    this.alive = false;
    if (c) {
      await c.query(`UNLISTEN ${SESS_REV_CHANNEL}`).catch(() => undefined);
      c.release();
    }
  }
}
