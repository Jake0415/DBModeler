import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DDL_DIALECTS, INTAKE_BATCH_KINDS, MODEL_BATCH_KINDS } from '@neodb/domain';
import { INTAKE_BATCH_KINDS_DB, intakeBatches } from '../src/schema-intake.js';
import { MODEL_BATCH_KINDS_DB } from '../src/schema-model-store.js';

// T-P5-101 마이그레이션 0043 — DDL 가져오기 묶음(kind ddl · 방언 dbms) · 엔터티 영역 이동 변경 묶음(kind move). 지우는 문장 없음
const FILE = new URL('../migrations/0043_p5_101_ddl_move.sql', import.meta.url);
const sql = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const journal = JSON.parse(readFileSync(new URL('../migrations/meta/_journal.json', import.meta.url), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
const checks = () => Object.fromEntries(getTableConfig(intakeBatches).checks.map((c) => [c.name, c]));

describe('0043 DDL 가져오기 · 영역 이동', () => {
  it('[RV-R03] 묶음 종류에 ddl — domain INTAKE_BATCH_KINDS와 같고, 방언 칸 dbms(빈 값 허용 · ddl이면 필수 · 4종)', () => {
    expect(INTAKE_BATCH_KINDS_DB).toEqual(INTAKE_BATCH_KINDS);
    expect([...INTAKE_BATCH_KINDS_DB]).toContain('ddl');
    const dbms = getTableConfig(intakeBatches).columns.find((c) => c.name === 'dbms');
    expect(dbms?.notNull).toBe(false);
    expect(Object.keys(checks())).toEqual(expect.arrayContaining(['batches_kind_ck', 'batches_dbms_ck']));
    expect(sql).toContain(`in (${DDL_DIALECTS.map((d) => `'${d}'`).join(', ')})`);
    expect(sql).toMatch(/"kind" <> 'ddl' or "intake"\."batches"\."dbms" is not null/);
  });

  it('[ERD-06] 변경 묶음 종류에 move — domain MODEL_BATCH_KINDS와 같다', () => {
    expect(MODEL_BATCH_KINDS_DB).toEqual(MODEL_BATCH_KINDS);
    expect([...MODEL_BATCH_KINDS]).toContain('move');
    expect(sql).toContain(`'import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move'`);
  });

  it('번호 0043 · 저널 다음 차례 · 지우는 문장이 없다 · 되돌리기를 머리에 적는다', () => {
    expect(journal.entries.find((e: { idx: number }) => e.idx === 43)).toMatchObject({ idx: 43, tag: '0043_p5_101_ddl_move' }); // 다음 번호는 0044(T-P5-208)
    expect(sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|INSERT INTO|UPDATE)\b/i);
    expect(sql).toMatch(/^-- 되돌리기/m);
  });
});
