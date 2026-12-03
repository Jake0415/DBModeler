import { Client } from 'pg';
import { SESS_REV_CHANNEL, decodeSessRev, type SessRevEvent } from '../../src/common/sess-rev.listener.js';

/**
 * 시험용 귀 — 제품 수신기와 별개로 `LISTEN iam_sess_rev`를 건 연결 하나.
 * ‘다른 프로세스가 받는 것’을 그대로 본다(커밋된 알림만 온다).
 */
export class Ear {
  readonly events: SessRevEvent[] = [];
  private waiters: Array<() => void> = [];
  private constructor(private readonly client: Client) {}

  static async open(url: string): Promise<Ear> {
    const client = new Client({ connectionString: url });
    await client.connect();
    const ear = new Ear(client);
    client.on('notification', (m) => {
      if (m.channel !== SESS_REV_CHANNEL) return;
      const e = decodeSessRev(m.payload);
      if (!e) return;
      ear.events.push(e);
      for (const w of ear.waiters.splice(0)) w();
    });
    await client.query(`LISTEN ${SESS_REV_CHANNEL}`);
    return ear;
  }

  /** 조건에 맞는 알림이 올 때까지(상한 ms). 이미 왔으면 바로 */
  async waitFor(pred: (e: SessRevEvent) => boolean, ms = 10_000): Promise<SessRevEvent> {
    const until = Date.now() + ms;
    for (;;) {
      const hit = this.events.find(pred);
      if (hit) return hit;
      const left = until - Date.now();
      if (left <= 0) throw new Error(`알림이 오지 않았습니다(${ms}ms)`);
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, left);
        this.waiters.push(() => { clearTimeout(t); resolve(); });
      });
    }
  }
  of(userId: string): SessRevEvent[] { return this.events.filter((e) => e.userId === userId); }
  async close() { await this.client.end(); }
}
