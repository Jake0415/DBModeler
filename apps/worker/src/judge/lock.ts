// 사전 신청 알림 ↔ 짓기 쓰기 직렬화(T-P2-502 수정 3 — TP2502-R1-01 · R2-01). 트랜잭션 범위 권고 잠금, 고정 키 하나('judge.dict').
// 알림(appr.notify)은 커밋된 역참조(judge_refs)로 잠글 머리를 고르는데, 진행 중인 짓기의 새 역참조 · 새 머리(첫 구축)는 커밋 전이라 보이지 않는다.
//  - 짓기 쓰기 트랜잭션: 맨 처음(버전 · 머리 잠금 · 워터마크 재조회보다 먼저) 공유 잠금 — 커밋까지 유지. 짓기끼리는 서로 막지 않는다.
//  - 알림: 역참조로 머리를 고르기 전에 배타 잠금 — 그 전에 공유 잠금을 쥔(= 워터마크를 이미 확인했거나 확인할) 짓기가 모두 커밋된 뒤에야 고른다.
// 그러면 전이 하나에 대해 ① 알림이 잠금을 잡기 전에 커밋된 짓기 → 알림이 커밋된 역참조 · 머리를 보고 stale로 표시하고,
// ② 알림이 잠금을 놓은 뒤 쓰기를 시작한 짓기 → 워터마크 재조회가 그 전이(알림보다 먼저 커밋됨)를 보고 스스로 stale로 남긴다. 사이에 빠지는 짓기가 없다.
// 잠금 순서(교착 방지): 권고 잠금 → 버전 FOR SHARE → 머리 FOR UPDATE — 짓기(writeJudgeRows) · 알림 모두 같다.
import type { DbTx } from '@neodb/db';
import { sql } from 'drizzle-orm';

export const JUDGE_DICT_LOCK = 'judge.dict';

/** 짓기 쓰기 트랜잭션의 첫 문장 — 공유 권고 잠금(트랜잭션 끝까지) */
export async function lockJudgeDictShared(tx: DbTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${JUDGE_DICT_LOCK}, 0))`);
}

/** 알림 트랜잭션의 첫 문장 — 배타 권고 잠금(트랜잭션 끝까지). 진행 중인 짓기 쓰기가 모두 커밋될 때까지 기다린다 */
export async function lockJudgeDictExclusive(tx: DbTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JUDGE_DICT_LOCK}, 0))`);
}
