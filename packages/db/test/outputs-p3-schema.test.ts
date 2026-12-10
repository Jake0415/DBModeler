import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { EXPORT_FORMATS, EXPORT_KINDS, EXPORT_KIND_FORMATS, EXPORT_PICK_MAX, EXPORT_REASON_MAX } from '@neodb/domain';
import { EXPORT_FORMATS_DB, EXPORT_KIND_FORMATS_DB, EXPORT_KINDS_DB, EXPORT_LEGACY_KINDS_DB, EXPORT_UPDATABLE_COLS, outputExports } from '../src/schema.js';

// T-P3-501 — outputs.exports 나머지 종류 · 형식 · 선택한 테이블(F-808) · 개인정보 사유(R-14) · ERD 렌더 메타. DB 동작은 integration/outputs-p3.integration.ts.
const cfg = getTableConfig(outputExports);
const col = (n: string) => cfg.columns.find((c) => c.name === n);
const checks = cfg.checks.map((c) => c.name);
const dir = new URL('../migrations/', import.meta.url);
const mig = readdirSync(dir).filter((f) => /^0024_.*\.sql$/.test(f));

describe('outputs.exports — T-P3-501 칸', () => {
  it('[OUT-R04] 종류 · 형식 · 종류-형식 짝이 @neodb/domain과 같다', () => {
    expect(EXPORT_KINDS_DB).toEqual(EXPORT_KINDS);
    expect(EXPORT_FORMATS_DB).toEqual(EXPORT_FORMATS);
    expect(EXPORT_KIND_FORMATS_DB).toEqual(EXPORT_KIND_FORMATS.map(([k, f]) => `${k}:${f}`));
    // 형식 칸을 비워 둘 수 있는 종류 = T-P3-501 전에 있던 종류(기존 행 · 기존 API 코드 — 비우면 그 종류의 첫 형식)
    expect(EXPORT_LEGACY_KINDS_DB).toEqual(['ddl', 'table_def']);
  });

  it('[OUT-R04][F-808] 칸 — format · entity_ids(선택한 테이블, 기본 빈 배열) · render_meta(ERD 결과, worker가 채움)', () => {
    expect(col('format')?.notNull).toBe(false);
    expect(col('entity_ids')?.notNull).toBe(true);
    expect(col('entity_ids')?.hasDefault).toBe(true);
    expect(col('render_meta')?.notNull).toBe(false);
    expect(EXPORT_UPDATABLE_COLS).toEqual(['status', 'file_key', 'file_sha256', 'bytes', 'line_count', 'render_meta']);
  });

  it('[OUT-R04][R-14] 검사 제약 — 형식 짝 · 선택 상한 · 개인정보 목록 사유 · 사유 길이 · ERD 완료면 렌더 메타', () => {
    expect(checks).toEqual(expect.arrayContaining(['exports_format_ck', 'exports_entity_ids_ck', 'exports_pii_kind_reason_ck', 'exports_reason_len_ck', 'exports_erd_meta_ck']));
    const sql = mig.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(sql).toContain(`cardinality("outputs"."exports"."entity_ids") <= ${EXPORT_PICK_MAX}`);
    expect(sql).toContain(`length("outputs"."exports"."reason") <= ${EXPORT_REASON_MAX}`);
  });

  it('[OUT-R04] 마이그레이션 0024 — 기존 행은 채우지 않음(끝난 행 고정) · 고정 칸에 format · entity_ids · 앱 계정 UPDATE(render_meta)', () => {
    expect(mig).toHaveLength(1);
    const sql = readFileSync(new URL(mig[0]!, dir), 'utf8');
    expect(sql).not.toMatch(/UPDATE outputs\.exports/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION outputs\.exports_guard\(\)/);
    expect(sql).toMatch(/NEW\.format, NEW\.entity_ids/);
    expect(sql).toMatch(/GRANT UPDATE \(render_meta\) ON outputs\.exports TO neodb_app/);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM/i);
  });
});
