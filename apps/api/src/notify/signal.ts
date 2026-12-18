import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { SSE_CHANGED, SSE_DICT_ID } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';

/**
 * 프로세스 사이 신호(T-P3-702) — SSE read · changed · 세션 끝남을 모든 api 프로세스에 알린다. 알림 자체의 신호(neodb_notify)는 @neodb/domain 계약이다.
 * 신호일 뿐이다: 채널에는 DB에 붙을 수 있으면 누구나 쓸 수 있으므로 받는 쪽은 값을 믿지 않고 DB에서 다시 판정한다.
 * changed는 worker(apps/worker notify/signal.ts — 같은 채널 · 같은 모양)가 보낸다.
 */
export const EVENTS_CHANNEL = 'neodb_events';
/** pg_stat_activity에서 SSE 수신 연결을 알아보는 이름 */
export const EVENTS_APP_NAME = 'neodb-api:events';
/** SSE 수신 전용 DB 연결을 만드는 함수(common/db.provider.ts) */
export const EVENTS_CONNECT = Symbol('EVENTS_CONNECT');

export type ChangedWhat = (typeof SSE_CHANGED)[number];
export type EventsSignal =
  | { t: 'changed'; what: ChangedWhat; id: string }
  /** 그 사람의 알림이 읽음으로 바뀜 */
  | { t: 'read'; userId: string }
  /** 그 사람의 세션 하나가 끝남(로그아웃 · 같은 브라우저의 새 로그인) — 연결마다 세션을 다시 본다 */
  | { t: 'session'; userId: string };

export function decodeEventsSignal(payload: string): EventsSignal | null {
  let v: Record<string, unknown>;
  try { v = JSON.parse(payload) as Record<string, unknown>; } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200;
  // 사전 바뀜(F-1159)은 식별자 없는 고정 id만 — 항목을 실은 신호는 버린다(내용 없이 종류만)
  if (v.t === 'changed' && (SSE_CHANGED as readonly unknown[]).includes(v.what) && str(v.id) && (v.what !== 'dict' || v.id === SSE_DICT_ID)) return { t: 'changed', what: v.what as ChangedWhat, id: v.id };
  if ((v.t === 'read' || v.t === 'session') && str(v.userId)) return { t: v.t, userId: v.userId };
  return null;
}

/** 트랜잭션 안이면 커밋될 때만 나간다 */
export async function sendEventsSignal(q: Db | DbTx, s: EventsSignal): Promise<void> {
  await q.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(s)})`);
}
