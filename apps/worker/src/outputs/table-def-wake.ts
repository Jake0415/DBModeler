// 테이블 정의서 깨우기(T-P2-702 조정자 결정 ②) — api가 queued 행을 넣은 트랜잭션의 pg_notify(EXPORT_QUEUE_CHANNEL, id)를 LISTEN으로 받아
// 작업(outputs.table_def)을 바로 넣는다. intake/wake.ts(outbox 깨우기)와 같은 방식 — 채널만 다르다(그 파일은 채널이 고정이라 따로 둔다).
import pg from 'pg';
import { EXPORT_QUEUE_CHANNEL } from '@neodb/domain';

export interface ChannelWake { stop(): Promise<void> }

/** LISTEN 연결 — 끊기면 지수 지연(1초 ~ 30초)으로 다시 붙는다. 가까운 알림은 debounceMs로 묶는다. 붙자마자 한 번(끊긴 동안 쌓인 행) */
export function startExportWake(o: { url: string; onWake: () => Promise<unknown> | void; log?: { warn(m: string, f?: Record<string, unknown>): void }; debounceMs?: number; channel?: string; /** 로그 문구 앞말(기본 ‘테이블 정의서’ — 판정 투영 깨우기도 이 함수를 쓴다) */ label?: string; appName?: string }): ChannelWake {
  const label = o.label ?? '테이블 정의서';
  const channel = o.channel ?? EXPORT_QUEUE_CHANNEL;
  let client: pg.Client | null = null;
  let stopped = false, retry = 0, timer: NodeJS.Timeout | null = null, again: NodeJS.Timeout | null = null;
  const fire = () => {
    if (timer || stopped) return;
    timer = setTimeout(() => { timer = null; Promise.resolve(o.onWake()).catch((e) => o.log?.warn(`${label} 깨우기 실패`, { err: String(e) })); }, o.debounceMs ?? 250);
  };
  const reconnect = () => {
    if (stopped || again) return;
    const cur = client;
    client = null;
    cur?.removeAllListeners();
    cur?.end().catch(() => {});
    again = setTimeout(() => { again = null; void connect(); }, Math.min(30_000, 1000 * 2 ** retry++));
  };
  const connect = async () => {
    if (stopped) return;
    const c = new pg.Client({ connectionString: o.url, application_name: o.appName ?? 'neodb-worker-export-wake' });
    client = c;
    c.on('notification', (n) => { if (n.channel === channel) fire(); });
    c.on('error', () => reconnect());
    c.on('end', () => reconnect());
    try {
      await c.connect();
      await c.query(`LISTEN ${pg.escapeIdentifier(channel)}`);
      retry = 0;
      fire();
    } catch (e) {
      o.log?.warn(`${label} 깨우기 LISTEN 연결 실패 — 다시 시도`, { err: String(e) });
      reconnect();
    }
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
