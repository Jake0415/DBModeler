// outbox 즉시 깨우기(D-038 ④) — api가 outbox를 넣는 트랜잭션에서 pg_notify(OUTBOX_WAKE_CHANNEL)를 보내면 worker가 LISTEN으로 받아
// 전달 작업(outbox.dispatch)을 바로 넣는다. 1분 cron 예약은 안전망으로 그대로(알림을 놓쳐도 1분 안에 전달).
import pg from 'pg';

/** api(model-imports upload.service)와 같은 이름 */
export const OUTBOX_WAKE_CHANNEL = 'neodb_outbox_wake';

export interface OutboxWake { stop(): Promise<void> }

/**
 * LISTEN 연결 — 끊기면 지수 지연(1초 ~ 30초)으로 다시 붙는다. onWake는 알림마다(가까운 알림은 250ms로 묶음) 부른다.
 */
export function startOutboxWake(o: { url: string; onWake: () => Promise<unknown> | void; log?: { warn(m: string, f?: Record<string, unknown>): void }; debounceMs?: number }): OutboxWake {
  let client: pg.Client | null = null;
  let stopped = false, retry = 0, timer: NodeJS.Timeout | null = null, again: NodeJS.Timeout | null = null;
  const fire = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; Promise.resolve(o.onWake()).catch((e) => o.log?.warn('outbox 깨우기 실패', { err: String(e) })); }, o.debounceMs ?? 250);
  };
  const connect = async () => {
    if (stopped) return;
    const c = new pg.Client({ connectionString: o.url, application_name: 'neodb-worker-wake' });
    client = c;
    c.on('notification', (n) => { if (n.channel === OUTBOX_WAKE_CHANNEL) fire(); });
    c.on('error', () => reconnect());
    c.on('end', () => reconnect());
    try {
      await c.connect();
      await c.query(`LISTEN ${OUTBOX_WAKE_CHANNEL}`);
      retry = 0;
      fire(); // 붙자마자 한 번 — 끊긴 동안 쌓인 행
    } catch (e) {
      o.log?.warn('outbox 깨우기 LISTEN 연결 실패 — 다시 시도', { err: String(e) });
      reconnect();
    }
  };
  const reconnect = () => {
    if (stopped || again) return;
    const cur = client;
    client = null;
    cur?.removeAllListeners();
    cur?.end().catch(() => {});
    again = setTimeout(() => { again = null; void connect(); }, Math.min(30_000, 1000 * 2 ** retry++));
  };
  void connect();
  return {
    stop: async () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (again) clearTimeout(again);
      const c = client;
      client = null;
      c?.removeAllListeners();
      await c?.end().catch(() => {});
    },
  };
}
