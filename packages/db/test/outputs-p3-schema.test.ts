import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { EXPORT_FORMATS, EXPORT_KINDS, EXPORT_KIND_FORMATS, EXPORT_PICK_MAX, EXPORT_REASON_MAX } from '@neodb/domain';
import { ERD_RENDER_NONCE_RE } from '@neodb/domain';
import { ERD_RENDER_CONSUME_SQL, consumeErdRenderNonce } from '../src/index.js';
import { EXPORT_FORMATS_DB, EXPORT_INTERNAL_COLUMNS, EXPORT_KIND_FORMATS_DB, EXPORT_KINDS_DB, EXPORT_LEGACY_KINDS_DB, EXPORT_UPDATABLE_COLS, outputExports } from '../src/schema.js';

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
    // TP3501-01 렌더 일회 토큰 nonce — 발급 때 넣고 첫 소비 때 비운다(API에 내보내지 않음)
    expect(col('render_nonce')?.notNull).toBe(false);
    expect(EXPORT_INTERNAL_COLUMNS).toContain('render_nonce');
    expect(EXPORT_UPDATABLE_COLS).toEqual(['status', 'file_key', 'file_sha256', 'bytes', 'line_count', 'render_meta', 'render_nonce']);
  });

  it('[OUT-R04][R-14] 검사 제약 — 형식 짝 · 선택 상한 · 개인정보 목록 사유 · 사유 길이 · ERD 완료면 렌더 메타', () => {
    expect(checks).toEqual(expect.arrayContaining(['exports_format_ck', 'exports_entity_ids_ck', 'exports_pii_kind_reason_ck', 'exports_render_nonce_ck']));
    // TP3004-03 — ERD 렌더 메타는 표 CHECK가 아니라 트리거(0025 outputs.exports_erd_meta — 새 메타 기록 · 완료 전환만, p3-004-schema 시험)
    expect(checks).not.toContain('exports_erd_meta_ck');
    const sql = mig.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(sql).toContain(`cardinality("outputs"."exports"."entity_ids") <= ${EXPORT_PICK_MAX}`);
    // TP3501-03 — 사유 길이는 새 행(INSERT)만: 표 CHECK로 두면 0009가 허용한 긴 옛 사유 때문에 적용 · 상태 전이(UPDATE)가 막힌다
    expect(checks).not.toContain('exports_reason_len_ck');
    expect(sql).toMatch(/BEFORE INSERT ON outputs\.exports FOR EACH ROW EXECUTE FUNCTION outputs\.exports_reason_len\(\)/);
    expect(sql).toContain(`length(NEW.reason) > ${EXPORT_REASON_MAX}`);
    expect(sql).toMatch(/CONSTRAINT = 'exports_reason_len_ck'/);
  });

  it('[TP3501-01] 렌더 nonce — DB 모양 = domain ERD_RENDER_NONCE_RE · 소비는 id · nonce · running 한 줄 UPDATE', () => {
    const sql = mig.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(sql).toContain(`'${ERD_RENDER_NONCE_RE.source}'`);
    expect(ERD_RENDER_CONSUME_SQL).toMatch(/^update outputs\.exports set render_nonce = null where id = \$1 and render_nonce = \$2 and status = 'running'/);
  });

  it('[TP3501-01] consumeErdRenderNonce — 1행일 때만 true(DB 동작은 integration/outputs-p3)', async () => {
    const calls: unknown[][] = [];
    const fake = (n: number | null) => ({ query: async (t: string, v: unknown[]) => { calls.push([t, v]); return { rowCount: n }; } });
    expect(await consumeErdRenderNonce(fake(1), 'id-1', 'nonce')).toBe(true);
    expect(await consumeErdRenderNonce(fake(0), 'id-1', 'nonce')).toBe(false);
    expect(await consumeErdRenderNonce(fake(null), 'id-1', 'nonce')).toBe(false);
    expect(calls[0]).toEqual([ERD_RENDER_CONSUME_SQL, ['id-1', 'nonce']]);
  });

  it('[OUT-R04] 마이그레이션 0024 — 기존 행은 채우지 않음(끝난 행 고정) · 고정 칸에 format · entity_ids · 앱 계정 UPDATE(render_meta)', () => {
    expect(mig).toHaveLength(1);
    const sql = readFileSync(new URL(mig[0]!, dir), 'utf8');
    expect(sql).not.toMatch(/UPDATE outputs\.exports/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION outputs\.exports_guard\(\)/);
    expect(sql).toMatch(/NEW\.format, NEW\.entity_ids/);
    expect(sql).toMatch(/GRANT UPDATE \(render_meta, render_nonce\) ON outputs\.exports TO neodb_app/);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM/i);
  });
});
