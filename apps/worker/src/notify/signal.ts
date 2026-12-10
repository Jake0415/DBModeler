// 화면 갱신 신호(T-P3-702) — worker가 업무 사건을 처리한 트랜잭션에서 보내면 api 프로세스마다 LISTEN해 SSE changed로 바꾼다.
// 신호일 뿐이다: 받는 쪽은 열람 판정을 DB로 다시 한다. apps/api notify/signal.ts와 같은 문자열 · 모양(두 앱의 시험이 고정 — JUDGE_WAKE_CHANNEL과 같은 방식).
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { SSE_CHANGED } from '@neodb/domain';

export const EVENTS_CHANNEL = 'neodb_events';
export type ChangedWhat = (typeof SSE_CHANGED)[number];
export const encodeChanged = (what: ChangedWhat, id: string): string => JSON.stringify({ t: 'changed', what, id });

/** 커밋될 때만 나간다 */
export async function signalChanged(tx: DbTx, what: ChangedWhat, id: string): Promise<void> {
  await tx.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${encodeChanged(what, id)})`);
}
