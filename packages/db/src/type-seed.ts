import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { logicalTypes } from './schema.js';

/**
 * 시험 전용 타입(F-673 · T-P3-401) — 길이 인자를 받는 표준 외 타입. 기본 타입(목업 TYPES0 8개)에는 길이를 받는 추가 타입이 없어
 * 모델 화면의 길이 칸 전환(BH-model-279 · 281)을 시험할 수 없다. **운영 시드에는 넣지 않는다** — 시험 계정 시드(db:seed:test)만 부른다.
 */
export const TEST_LOGICAL_TYPES = [
  { ab: 'NV', name: '다국어 문자(가변)', arg: 'n', kind: 'dbms', dbms: 'Oracle', scope: '공통', status: '사용', phys: { Oracle: 'NVARCHAR2(n)' }, description: '여러 나라 글자를 담는 글 — 시험용', why: '시험 시드', createdBy: '시험 시드' },
] as const satisfies ReadonlyArray<typeof logicalTypes.$inferInsert>;

/** 넣은 행 수. 있는 행은 건드리지 않는다 — 시험이 고친 값 · 같은 축약명의 다른 타입을 덮지 않음 */
export async function seedTestTypes(db: Db | DbTx): Promise<number> {
  return (await db.insert(logicalTypes).values([...TEST_LOGICAL_TYPES]).onConflictDoNothing().returning({ ab: logicalTypes.ab })).length;
}
