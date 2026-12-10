import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { ERD_RENDER_META_KEYS } from '@neodb/domain';
import { APPR_ACTS_DB, docHistory, docItems } from '../src/schema-appr.js';
import { ERD_RENDER_META_TYPES_DB, outputExports } from '../src/schema-outputs.js';

// T-P3-004 — 결재 이력 undo(BH-approvals-132) · doc_items 항목 색인(F-366) · ERD 렌더 메타 조임(F-1014). DB 동작은 integration/p3-004.integration.ts.
const dir = new URL('../migrations/', import.meta.url);
const sql = readdirSync(dir).filter((f) => /^0025_.*\.sql$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

describe('0025 — 결재 · 산출물 계약 보강', () => {
  it('[BH-approvals-132] 이력 act 검사 제약에 undo — 0025가 제약을 다시 만든다', () => {
    expect(APPR_ACTS_DB).toContain('undo');
    expect(sql).toMatch(/DROP CONSTRAINT "doc_history_act_ck"/);
    expect(sql).toMatch(/ADD CONSTRAINT "doc_history_act_ck" CHECK \("appr"\."doc_history"\."act" in \([^)]*'undo'[^)]*\)\)/);
  });

  it('[BH-approvals-131] 이력 처리 id op_id(uuid · NULL 허용 — 기존 행 NULL) — 반려 표시 + 승인을 한 처리로 묶는다(TP3004-R1-02)', () => {
    const c = getTableConfig(docHistory).columns.find((x) => x.name === 'op_id');
    expect(c?.getSQLType()).toBe('uuid');
    expect(c?.notNull).toBe(false);
    expect(c?.hasDefault).toBe(false);
    expect(sql).toMatch(/ALTER TABLE "appr"\."doc_history" ADD COLUMN "op_id" uuid;/);
  });

  it('[F-366] doc_items (kind, item_id) 색인 — 항목별 변경 내역 · 진행 중 신청 찾기(item_id 있는 행만)', () => {
    const i = getTableConfig(docItems).indexes.find((x) => x.config.name === 'doc_items_item_idx');
    expect(i?.config.columns.map((c) => (c as { name: string }).name)).toEqual(['kind', 'item_id']);
    expect(i?.config.where).toBeDefined();
    expect(sql).toMatch(/CREATE INDEX "doc_items_item_idx" ON "appr"\."doc_items" USING btree \("kind","item_id"\) WHERE "appr"\."doc_items"\."item_id" is not null/);
  });

  it('[F-1014] ERD 렌더 메타 — 완료 ERD만 · JSON 객체 · 필수 칸 모두 · 쪽 수 1 이상, 새 메타 기록 · 완료 전환만 검사(트리거 — TP3004-03)', () => {
    expect(ERD_RENDER_META_KEYS).toEqual(['pages', 'paper', 'orient', 'widthMm', 'heightMm', 'widthPx', 'heightPx', 'rendererVer']);
    expect(Object.keys(ERD_RENDER_META_TYPES_DB)).toEqual([...ERD_RENDER_META_KEYS]);
    // 표 CHECK는 OLD를 볼 수 없어 기존 메타를 그대로 두는 갱신까지 막는다 → 0025는 CHECK를 지우고 트리거로 검사(오류 모양은 CHECK와 같게)
    expect(getTableConfig(outputExports).checks.map((c) => c.name)).not.toContain('exports_erd_meta_ck');
    expect(sql).toMatch(/DROP CONSTRAINT "exports_erd_meta_ck"/);
    const body = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n'); // 머리 주석의 되돌리기 문장은 빼고
    expect(body).not.toMatch(/ADD CONSTRAINT "exports_erd_meta_ck"/);
    expect(sql).toMatch(/CREATE TRIGGER exports_erd_meta BEFORE INSERT OR UPDATE ON outputs\.exports/);
    expect(sql).toMatch(/ERRCODE = 'check_violation', CONSTRAINT = 'exports_erd_meta_ck'/);
    expect(sql).toMatch(/OLD\.render_meta/);
    for (const [k, ts] of Object.entries(ERD_RENDER_META_TYPES_DB)) expect(sql).toContain(`jsonb_typeof(m->'${k}') in (${ts.map((t) => `'${t}'`).join(', ')})`);
    expect(sql).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i);
  });
});

// T-P3-004 수정 3(TP3004-R2-01) — 한 처리 id는 결정(승인 · 반려) 하나에만. DB 동작은 integration/p3-004-op.integration.ts.
describe('0026 — 결정 행 처리 id 한 번', () => {
  const sql26 = readdirSync(dir).filter((f) => /^0026_.*\.sql$/.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

  it('[BH-approvals-131] (doc_id, op_id) 부분 유일 색인 — op_id 있는 결정 행(approve · reject)만', () => {
    const i = getTableConfig(docHistory).indexes.find((x) => x.config.name === 'doc_history_op_uq');
    expect(i?.config.unique).toBe(true);
    expect(i?.config.columns.map((c) => (c as { name: string }).name)).toEqual(['doc_id', 'op_id']);
    expect(i?.config.where).toBeDefined();
    expect(sql26).toMatch(
      /CREATE UNIQUE INDEX "doc_history_op_uq" ON "appr"\."doc_history" USING btree \("doc_id","op_id"\) WHERE "appr"\."doc_history"\."op_id" is not null and "appr"\."doc_history"\."act" in \('approve', 'reject'\)/,
    );
  });

  it('[BH-approvals-131] 수정 2 전 0025를 적용한 DB에도 op_id 칸을 맞춘다(IF NOT EXISTS — 새 DB는 그대로)', () => {
    expect(sql26).toMatch(/ALTER TABLE "appr"\."doc_history" ADD COLUMN IF NOT EXISTS "op_id" uuid;/);
    expect(sql26.indexOf('ADD COLUMN IF NOT EXISTS')).toBeLessThan(sql26.indexOf('CREATE UNIQUE INDEX'));
  });

  it('[BH-approvals-131] 색인 전에 기존 중복(같은 문서 · 같은 op_id 결정 행)을 찾아 건수와 함께 멈춘다(RAISE EXCEPTION — 지우지 않음)', () => {
    const chk = sql26.indexOf('RAISE EXCEPTION');
    expect(chk).toBeGreaterThan(-1);
    expect(chk).toBeLessThan(sql26.indexOf('CREATE UNIQUE INDEX'));
    expect(sql26).toMatch(/having count\(\*\) > 1/i);
    expect(sql26).toMatch(/doc_history_op_uq/);
  });

  it('[BH-approvals-131] 지우는 문장 없음(칸 보강 · 색인 하나만 추가)', () => {
    const body = sql26.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|DROP INDEX|UPDATE)\b/i);
  });
});
