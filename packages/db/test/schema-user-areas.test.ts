import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { userAreas } from '../src/schema.js';

// T-P2-605a — iam.user_areas 정의(마이그레이션 0010이 여기서 생성). DB 동작 · 권한은 integration/user-areas.integration.ts.
describe('iam.user_areas 정의', () => {
  it('[FB-7] iam 스키마 · 칸 · 기본 키(user_id, area_id) · 색인 area_id · 외래 키(사용자 CASCADE · 영역 기본 동작)', () => {
    const c = getTableConfig(userAreas);
    expect(c.schema).toBe('iam');
    expect(c.columns.map((x) => `${x.name}${x.notNull ? '!' : ''}`)).toEqual(['user_id!', 'area_id!', 'by!', 'at!']);
    expect(c.primaryKeys.map((p) => p.columns.map((x) => x.name))).toEqual([['user_id', 'area_id']]);
    expect(c.indexes.map((i) => i.config.name)).toEqual(['user_areas_area_idx']);
    const fks = c.foreignKeys.map((f) => {
      const r = f.reference();
      return `${r.columns[0]!.name} → ${getTableConfig(r.foreignTable).schema}.${getTableConfig(r.foreignTable).name} ${f.onDelete ?? 'no action'}`;
    });
    expect(fks.sort()).toEqual(['area_id → catalog.areas no action', 'user_id → iam.users cascade']);
  });
});
