import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DEFAULT_LOGICAL_TYPES, TYPE_LIMITS, TYPE_LOG_ACTS, TYPE_LOG_BUMPS, TYPE_REQUEST_STATES, TYPE_RULE_BASE_VER } from '@neodb/domain';
import { typeAbbrError, typeRulesError, defaultTypeRules } from '@neodb/rules';
import { TYPE_LOG_ACTS_DB, TYPE_LOG_KEEPS_DB, TYPE_REQUEST_STATES_DB, typeLog, typeRequests } from '../src/schema-types.js';
import { TEST_LOGICAL_TYPES } from '../src/type-seed.js';
import { TYPE_RULE_BASE_VER_DB } from '../src/type-store.js';

// T-P3-401 마이그레이션 0031 — 값 목록 · 표 자리 · 지우는 문장 없음. DB 동작은 integration/p3-401.integration.ts
const sql = readFileSync(new URL('../migrations/0031_p3_401_types.sql', import.meta.url), 'utf8');

describe('0031 타입 규칙 변경 기록 · 타입 요청', () => {
  it('값 목록 · 시작 판 · 글자 수가 domain과 같다', () => {
    expect(TYPE_LOG_ACTS_DB).toEqual(TYPE_LOG_ACTS);
    expect(TYPE_LOG_KEEPS_DB).toEqual(TYPE_LOG_ACTS.filter((a) => !TYPE_LOG_BUMPS.includes(a)));
    expect(TYPE_REQUEST_STATES_DB).toEqual(TYPE_REQUEST_STATES);
    expect(TYPE_RULE_BASE_VER_DB).toBe(TYPE_RULE_BASE_VER);
    expect(sql).toContain(`coalesce(max(ver), ${TYPE_RULE_BASE_VER})`);
    expect(sql).toContain(`NEW.act NOT IN (${TYPE_LOG_KEEPS_DB.map((a) => `'${a}'`).join(', ')})`);
    expect(sql).toContain(`"phys")) between 1 and ${TYPE_LIMITS.phys}`);
    expect(sql).toContain(`"place") <= ${TYPE_LIMITS.where}`);
    expect(sql).toContain(`"why")) between 1 and ${TYPE_LIMITS.why}`);
    expect([typeLog, typeRequests].map((t) => getTableConfig(t).schema)).toEqual(['types', 'types']);
  });

  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP|INSERT INTO)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });

  it('[F-673] 시험 시드 — 길이를 받는 표준 외 타입이 있고, 등록 검사 · 규칙 검사를 통과한다. 운영 시드(목업 8개)는 그대로', () => {
    expect(TEST_LOGICAL_TYPES.filter((t) => t.arg === 'n' && t.kind !== ('std' as string)).length).toBeGreaterThan(0);
    for (const t of TEST_LOGICAL_TYPES) {
      expect(typeAbbrError(t.ab, t.kind, DEFAULT_LOGICAL_TYPES)).toBe('');
      const rules = defaultTypeRules(t.dbms, t);
      expect(rules).toHaveLength(1);
      expect(typeRulesError(rules, t)).toBe('');
    }
    expect(DEFAULT_LOGICAL_TYPES).toHaveLength(8);
  });
});
