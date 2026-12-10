import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { ERD_RENDER_META_KEYS } from '@neodb/domain';
import { APPR_ACTS_DB, docItems } from '../src/schema-appr.js';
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

  it('[F-366] doc_items (kind, item_id) 색인 — 항목별 변경 내역 · 진행 중 신청 찾기(item_id 있는 행만)', () => {
    const i = getTableConfig(docItems).indexes.find((x) => x.config.name === 'doc_items_item_idx');
    expect(i?.config.columns.map((c) => (c as { name: string }).name)).toEqual(['kind', 'item_id']);
    expect(i?.config.where).toBeDefined();
    expect(sql).toMatch(/CREATE INDEX "doc_items_item_idx" ON "appr"\."doc_items" USING btree \("kind","item_id"\) WHERE "appr"\."doc_items"\."item_id" is not null/);
  });

  it('[F-1014] ERD 렌더 메타 — 완료 ERD만 · JSON 객체 · 필수 칸 모두 · 쪽 수 1 이상, 기존 행은 검사하지 않음(NOT VALID)', () => {
    expect(ERD_RENDER_META_KEYS).toEqual(['pages', 'paper', 'orient', 'widthMm', 'heightMm', 'widthPx', 'heightPx', 'rendererVer']);
    expect(Object.keys(ERD_RENDER_META_TYPES_DB)).toEqual([...ERD_RENDER_META_KEYS]);
    // drizzle 정의의 제약 이름이 그대로(0025 SQL은 이 정의에서 생성 — NOT VALID만 손으로 붙임)
    expect(getTableConfig(outputExports).checks.map((c) => c.name)).toContain('exports_erd_meta_ck');
    expect(sql).toMatch(/DROP CONSTRAINT "exports_erd_meta_ck"/);
    expect(sql).toMatch(/ADD CONSTRAINT "exports_erd_meta_ck" CHECK[\s\S]*NOT VALID/);
    for (const k of ERD_RENDER_META_KEYS) expect(sql).toContain(`'${k}'`);
    expect(sql).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i);
  });
});
