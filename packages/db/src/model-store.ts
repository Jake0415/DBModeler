import { and, asc, desc, eq, gt } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { ydocCheckpoints, ydocUpdates } from './schema-model-store.js';

/**
 * 모델 저장 표 도우미(T-P2-402b — collab 내구 저장 T-P2-403이 쓴다). 설계 §13.1.
 * 넣기는 덧붙이기만 — 앱 계정에 UPDATE · DELETE가 없다(0007). 재시작 재생 = latestCheckpoint + updatesAfter(그 순번 뒤).
 */
export type ModelStoreDb = Db | DbTx;
export type YdocUpdateRow = typeof ydocUpdates.$inferInsert;
export type YdocUpdate = typeof ydocUpdates.$inferSelect;
export type YdocCheckpoint = typeof ydocCheckpoints.$inferSelect;

/** 갱신 여러 행을 한 문장으로 넣는다(빈 목록은 아무것도 안 함). 같은 순번이 이미 있으면 예외 — seqConflict로 가린다 */
export async function appendYdocUpdates(db: ModelStoreDb, rows: readonly YdocUpdateRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(ydocUpdates).values([...rows]);
}

/** 갱신 순번 경합(같은 (area_id, ver, seq) 두 번째 — 기본 키 위반)만 참. 다른 고유 · 외래 키 · 검사 위반은 거짓. drizzle이 감싼 cause도 본다 */
export function seqConflict(err: unknown): boolean {
  for (const e of [err, (err as { cause?: unknown } | null | undefined)?.cause]) {
    const x = e && typeof e === 'object' ? (e as { code?: string; constraint?: string }) : undefined;
    if (x?.code === '23505' && x.constraint === 'ydoc_updates_pkey') return true;
  }
  return false;
}

/** 그 버전의 마지막 체크포인트(순번이 가장 큰 것, 같은 순번이면 종류 이름순 첫째) — 없으면 null */
export async function latestCheckpoint(db: ModelStoreDb, areaId: string, ver: number): Promise<YdocCheckpoint | null> {
  const [row] = await db.select().from(ydocCheckpoints)
    .where(and(eq(ydocCheckpoints.areaId, areaId), eq(ydocCheckpoints.ver, ver)))
    .orderBy(desc(ydocCheckpoints.seq), asc(ydocCheckpoints.kind))
    .limit(1);
  return row ?? null;
}

/** 그 순번 **뒤**의 갱신을 순번 오름차순으로 */
export async function updatesAfter(db: ModelStoreDb, areaId: string, ver: number, seq: number): Promise<YdocUpdate[]> {
  return db.select().from(ydocUpdates)
    .where(and(eq(ydocUpdates.areaId, areaId), eq(ydocUpdates.ver, ver), gt(ydocUpdates.seq, seq)))
    .orderBy(asc(ydocUpdates.seq));
}
