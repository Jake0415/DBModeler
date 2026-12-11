import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { COMMON_APPLY_STATES, COMMON_BATCH_NO_RE, COMMON_BATCH_STATUSES, COMMON_CHANGES, COMMON_DOC_KEY, COMMON_KINDS, COMMON_VALUE_KEYS, COMMON_VER_RE } from '@neodb/domain';
import { COMMON_APPLY_STATES_DB, COMMON_BATCH_STATUSES_DB, COMMON_CHANGES_DB, COMMON_KINDS_DB } from '../src/schema-common.js';

// T-P3-601 마이그레이션 0034 — 값 목록 · 지우는 문장 없음. DB 동작은 integration/p3-601.integration.ts
const sql = readFileSync(new URL('../migrations/0034_p3_601_common.sql', import.meta.url), 'utf8');

describe('0034 공통표준 새 판 · 저장한 분석', () => {
  it('값 목록이 domain과 같다', () => {
    expect([COMMON_BATCH_STATUSES_DB, COMMON_APPLY_STATES_DB, COMMON_KINDS_DB, COMMON_CHANGES_DB]).toEqual([COMMON_BATCH_STATUSES, COMMON_APPLY_STATES, COMMON_KINDS, COMMON_CHANGES]);
    expect(sql).toContain(`'${COMMON_DOC_KEY}'`);
    expect([COMMON_VER_RE.test('2026.05'), COMMON_VER_RE.test('2026.13'), COMMON_BATCH_NO_RE.test('CE-2026-0001')]).toEqual([true, false, true]);
  });
  it('보관하는 값의 열쇠 = domain COMMON_VALUE_KEYS', () => {
    const fn = sql.slice(sql.indexOf('FUNCTION dict.archive_edition'));
    for (const keys of Object.values(COMMON_VALUE_KEYS)) for (const k of keys) expect(fn, k).toContain(`'${k}'`);
  });
  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    expect(sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });
});
