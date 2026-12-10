import { and, eq } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { physBases } from './schema-phys-basis.js';

/** 물리 반영 기준 저장 · 읽기(T-P3-011) — 쓰기는 collab이 [물리에 반영] 트랜잭션에서(013), 읽기는 api(014) */
export interface PhysBasisRow { areaId: string; ver: number; hash: string; body: Record<string, unknown>; by: string }

/** 저장 — 같은 (영역, 해시)가 이미 있으면 그대로 둔다(같은 모델). 새로 넣었으면 true */
export async function savePhysBasis(db: Db | DbTx, row: PhysBasisRow): Promise<boolean> {
  const r = await db.insert(physBases).values(row).onConflictDoNothing().returning({ hash: physBases.hash });
  return r.length > 0;
}

/** 문서 pm.hash의 스냅샷 본문 — 없으면 null(검사는 syncBasis none) */
export async function readPhysBasis(db: Db | DbTx, areaId: string, hash: string): Promise<Record<string, unknown> | null> {
  const [r] = await db.select({ body: physBases.body }).from(physBases).where(and(eq(physBases.areaId, areaId), eq(physBases.hash, hash)));
  return r?.body ?? null;
}
