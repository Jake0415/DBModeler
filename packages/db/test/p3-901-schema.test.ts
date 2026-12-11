import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { CODE_LIMITS, CODE_OWN_TYPES } from '@neodb/domain';
import { DICT_AFTER_FIELDS } from '@neodb/rules';
import { CODE_OWN_TYPES_DB, codes } from '../src/schema-dict.js';

// T-P3-901 마이그레이션 0033 — 값 목록 · 지우는 문장 없음. DB 동작은 integration/p3-901.integration.ts
const sql = readFileSync(new URL('../migrations/0033_p3_901_codes.sql', import.meta.url), 'utf8');

describe('0033 코드 자체 규격', () => {
  it('값 목록 · 길이 상한이 domain과 같다', () => {
    expect(CODE_OWN_TYPES_DB).toEqual(CODE_OWN_TYPES);
    expect(sql).toContain(`in (${CODE_OWN_TYPES.map((k) => `'${k}'`).join(', ')})`);
    expect(sql).toContain(`between 1 and ${CODE_LIMITS.ownLength}`);
  });
  it('[MD-30] 신청 값 칸은 모두 사전 표의 열이다(반영이 그대로 쓴다)', () => {
    for (const f of Object.keys(DICT_AFTER_FIELDS.code)) expect(Object.keys(codes), f).toContain(f);
    expect(getTableConfig(codes).checks.map((c) => c.name)).toContain('codes_own_ck');
  });
  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    expect(sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP|INSERT INTO|UPDATE)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });
});
