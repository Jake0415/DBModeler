import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { CAND_CLOSED, CAND_KINDS, CAND_LIMITS, DICT_ITEM_OPS, DICT_KINDS } from '@neodb/domain';
import { CAND_CLOSED_DB, CAND_KINDS_DB, candidatePlaces, candidates } from '../src/schema-candidates.js';
import { itemDiags, publicationItems, publications, purgeLog } from '../src/schema-publications.js';

// T-P3-201 마이그레이션 0029 — 값 목록 · 표 자리 · 지우는 문장 없음. DB 동작은 integration/p3-201.integration.ts
const dir = new URL('../migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => /^0029_.*\.sql$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

describe('0029 후보 큐 · 공표', () => {
  it('[MD-42] 값 목록이 domain과 같다', () => {
    expect(CAND_KINDS_DB).toEqual(CAND_KINDS);
    expect(CAND_CLOSED_DB).toEqual(CAND_CLOSED);
    const list = (xs: readonly string[]) => `in (${xs.map((x) => `'${x}'`).join(', ')})`;
    for (const t of ['publication_items', 'purge_log', 'item_diags']) expect(sql).toContain(`"dict"."${t}"."kind" ${list(DICT_KINDS)}`);
    expect(sql).toContain(`"dict"."publication_items"."act" ${list(DICT_ITEM_OPS)}`);
    expect(sql).toContain(`between 1 and ${CAND_LIMITS.name} and`);
  });

  it('모두 dict 스키마에 있다', () => {
    for (const t of [candidates, candidatePlaces, publications, publicationItems, purgeLog, itemDiags]) expect(getTableConfig(t).schema).toBe('dict');
  });

  it('지우는 문장이 없다 · 되돌리기를 머리에 적는다 · 앱 계정에 준 권한', () => {
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|DROP SCHEMA)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
    expect(sql).toMatch(/GRANT SELECT, INSERT ON dict\.candidate_places, dict\.publications, dict\.publication_items, dict\.purge_log TO neodb_app/);
  });
});
