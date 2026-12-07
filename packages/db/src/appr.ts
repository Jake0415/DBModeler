import { desc } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { itemReservations, orgPolicies, outboxEvents, OUTBOX_TOPICS_DB } from './schema-appr.js';

/**
 * 결재 · 예약 · outbox DB 도우미(T-P2-201) — 실행 흐름(상태 머신 · 최종 승인 트랜잭션)은 202 · 203이 이것을 같은 트랜잭션 핸들로 부른다.
 * 입력 모양은 @neodb/domain(OutboxWrite · ReservationKey · ApprovalPolicy)과 같은 구조 타입(worktree 접합 때문에 import 없이 — schema.ts와 같은 처리).
 */

export type OutboxTopicDb = (typeof OUTBOX_TOPICS_DB)[number];

export interface OutboxWriteInput {
  bizKey: string;
  topic: OutboxTopicDb;
  payload: Record<string, unknown>;
}

/**
 * outbox 행 쓰기 — tx는 업무 변경을 커밋하는 트랜잭션(DbTx — 루트 DB는 타입 오류): 업무가 롤백되면 행도 없다(§13.5).
 * 같은 업무 키가 이미 있으면 쓰지 않고 written: false(중복 억제 — 재시도 · 두 번 누름).
 */
export async function writeOutbox(tx: DbTx, e: OutboxWriteInput): Promise<{ written: boolean; id: number | null }> {
  const rows = await tx
    .insert(outboxEvents)
    .values({ bizKey: e.bizKey, topic: e.topic, payload: e.payload })
    .onConflictDoNothing({ target: outboxEvents.bizKey })
    .returning({ id: outboxEvents.id });
  return { written: rows.length > 0, id: rows[0]?.id ?? null };
}

export type ReservationKeyDb =
  | { res: 'edit'; kind: (typeof itemReservations.$inferInsert)['kind']; itemId: string; expectedVer: number }
  | { res: 'new'; kind: (typeof itemReservations.$inferInsert)['kind']; nameKey: string; abbrKey: string };

/** 예약 키(@neodb/rules reservationKeys) → dict.item_reservations 행 */
export function reservationRow(docId: string, itemKey: string, k: ReservationKeyDb): typeof itemReservations.$inferInsert {
  return k.res === 'edit'
    ? { docId, itemKey, res: 'edit', kind: k.kind, itemId: k.itemId, expectedVer: k.expectedVer, nameKey: null, abbrKey: null }
    : { docId, itemKey, res: 'new', kind: k.kind, itemId: null, expectedVer: null, nameKey: k.nameKey, abbrKey: k.abbrKey };
}

/** 예약 넣기 — 같은 트랜잭션(문서 · 항목과 함께). 충돌은 예외(reservationConflict로 가린다) */
export async function insertReservations(tx: DbTx, rows: Array<typeof itemReservations.$inferInsert>): Promise<void> {
  if (rows.length) await tx.insert(itemReservations).values(rows);
}

/**
 * 예약 실패 가리기 — duplicate = 다른 진행 중 신청이 같은 항목(409 CONFLICT_DUPLICATE), stale = 수정 항목의 버전이 기대와 다름(409 CONFLICT_STALE_REVISION).
 * 그 밖은 null(그대로 던진다). drizzle이 감싼 오류는 cause까지 본다.
 */
export function reservationConflict(err: unknown): 'duplicate' | 'stale' | null {
  const pick = (e: unknown): { code?: string; constraint?: string } | undefined => (e && typeof e === 'object' ? (e as { code?: string; constraint?: string }) : undefined);
  for (const e of [pick(err), pick((err as { cause?: unknown } | undefined)?.cause)]) {
    if (!e?.code) continue;
    if (e.code === '23505' && (e.constraint === 'item_reservations_edit_uq' || e.constraint === 'item_reservations_new_uq')) return 'duplicate';
    if (e.code === '23514' && e.constraint === 'item_reservations_expected_ver') return 'stale';
  }
  return null;
}

/** 진행 중 같은 key 문서 가리기 — 23505 documents_key_open_uq → 409 CONFLICT_DUPLICATE */
export function isOpenDocKeyConflict(err: unknown): boolean {
  for (const e of [err, (err as { cause?: unknown } | undefined)?.cause]) {
    const x = e as { code?: string; constraint?: string } | undefined;
    if (x?.code === '23505' && x.constraint === 'documents_key_open_uq') return true;
  }
  return false;
}

export interface ApprovalPolicyRow {
  ver: number;
  finalDict: boolean;
  selfAppr: boolean;
}

/** 최신 결재 정책 판(없으면 undefined — @neodb/rules orgPolicyOf가 기본 정책) */
export async function latestApprovalPolicy(db: Db | DbTx): Promise<ApprovalPolicyRow | undefined> {
  const [row] = await db.select({ ver: orgPolicies.ver, finalDict: orgPolicies.finalDict, selfAppr: orgPolicies.selfAppr }).from(orgPolicies).orderBy(desc(orgPolicies.ver)).limit(1);
  return row;
}
