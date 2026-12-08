// 버전 상태 알림 수신(T-P2-602c 할 일 4) — LISTEN model_version_state 전용 연결 하나(auth/revocation.ts와 같은 꼴).
// 알림은 신호일 뿐(@neodb/domain decodeModelVersionStateNotice 주석) — 받는 쪽(service.ts)은 그 버전 행을 DB에서 다시 읽는다.
// 다시 붙으면 LISTEN을 건 뒤 onReconnect(적재된 문서마다 DB 상태를 다시 읽음)를 부른다 — 끊긴 사이 놓친 알림 대신.
import type { Pool, PoolClient } from 'pg';
import { MODEL_VERSION_STATE_CHANNEL } from '@neodb/domain';

export class StateListener {
  private client: PoolClient | null = null;
  private stopped = false;
  private retry: NodeJS.Timeout | null = null;
  alive = false;

  constructor(
    private readonly pool: Pool,
    private readonly onPayload: (payload: string) => void,
    private readonly onConnected: () => void,
    private readonly retryMs = 1000,
  ) {}

  async start(): Promise<void> {
    await this.connect();
  }

  private async connect(): Promise<void> {
    const c = await this.pool.connect();
    c.on('notification', (m) => { if (m.channel === MODEL_VERSION_STATE_CHANNEL) this.onPayload(m.payload ?? ''); });
    c.on('error', () => this.lost(c));
    c.on('end', () => this.lost(c));
    try {
      await c.query(`LISTEN ${MODEL_VERSION_STATE_CHANNEL}`);
    } catch (e) {
      c.release(true);
      throw e;
    }
    if (this.stopped) { c.release(true); return; }
    this.client = c;
    this.alive = true;
    this.onConnected();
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

  /** 이 연결을 끊는다(다시 붙기 — 운영 점검 · 시험) */
  drop(): void {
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
      await c.query(`UNLISTEN ${MODEL_VERSION_STATE_CHANNEL}`).catch(() => undefined);
      c.release();
    }
  }
}
