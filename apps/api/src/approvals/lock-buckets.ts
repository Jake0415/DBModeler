import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';

/**
 * 업무 글자 잠금의 버킷(T-P3-112 · F-1016) — 글자마다 권고 잠금을 하나씩 잡으면 10만 항목 신청이 PostgreSQL 잠금 표(max_locks_per_transaction)를 넘긴다.
 * 글자를 hashtext로 LOCK_BUCKETS개 버킷에 묶어, 한 트랜잭션이 잡는 잠금을 항목 수와 관계없이 LOCK_BUCKETS개까지로 한다.
 *   - 같은 글자는 늘 같은 버킷이라 서로 막는 관계는 그대로다. 다른 글자가 같은 버킷이면 헛 대기만 생긴다(판정은 잠금 뒤에 DB를 읽어 한다).
 *   - 버킷 번호 중복 없이 오름차순으로 한 문장에서 잡는다 — 한 트랜잭션은 한 구역(class)을 한 번에만 잡아야 교착이 없다.
 *   - 두 정수 권고 잠금(class, 버킷) — 한 정수 잠금(신청번호 · 정책 · 채번 등)과 키 공간이 겹치지 않는다. class는 worker TABLE_DEF_LEASE_CLASS(7020)와도 다르다.
 *   - 예약(RESERVE)과 반영(APPLY)은 구역을 나눈다: 실행 취소는 예약 버킷 → 문서 행, 반영은 문서 행 → 반영 버킷 순서라 한 구역이면 교착한다.
 */
export const LOCK_BUCKETS = 512;
export const RESERVE_LOCK_CLASS = 7112;
export const APPLY_LOCK_CLASS = 7113;

export async function lockBuckets(tx: DbTx, lockClass: number, texts: readonly string[]): Promise<void> {
  if (!texts.length) return;
  await tx.execute(sql`select count(pg_advisory_xact_lock(${lockClass}::int, s.b)) from (select distinct hashtext(t) & ${LOCK_BUCKETS - 1}::int as b from unnest(${sql.param([...texts])}::text[]) t order by b) s`);
}
