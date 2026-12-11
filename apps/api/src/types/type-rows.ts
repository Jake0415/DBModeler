import { asc } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import type { LogicalType } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';

const LT = schema.logicalTypes;
type Row = Pick<typeof LT.$inferSelect, 'ab' | 'name' | 'arg' | 'kind' | 'dbms' | 'scope' | 'status' | 'phys' | 'description' | 'movedTo'>;

/** 표 행 → 논리 타입. 옮긴 곳(movedTo)을 싣는다 — 축약명으로 찾는 곳은 rules logicalTypeOf로 새 타입에 잇는다(D-110 1) */
export const toLogicalType = (r: Row): LogicalType => ({
  ab: r.ab, name: r.name, arg: r.arg, kind: r.kind, scope: r.scope, status: r.status, ...(r.dbms ? { dbms: r.dbms } : {}),
  ...(r.phys ? { phys: r.phys as NonNullable<LogicalType['phys']> } : {}), description: r.description, ...(r.movedTo ? { movedTo: r.movedTo } : {}),
});

/** 논리 타입 전부(사용 중지 포함) — 축약명 순 */
export async function loadLogicalTypes(db: Db | DbTx): Promise<LogicalType[]> {
  return (await db.select().from(LT).orderBy(asc(LT.ab))).map(toLogicalType);
}
