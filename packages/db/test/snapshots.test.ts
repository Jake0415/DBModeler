import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { MODEL_SNAPSHOT_ORIGINS, DBMS_LIST, DDL_DOWNLOADABLE_BASIS, DDL_PRESETS, EXPORT_KINDS, EXPORT_STATUSES, MODEL_VERSION_STATES } from '@neodb/domain';
// 표 정의는 schema.ts에서 읽는다(schema-catalog ↔ schema.ts 순환 — 진입을 schema.ts로, 앱의 index.ts와 같은 순서)
import {
  DDL_PRESETS_DB, EXPORT_API_COLUMNS, EXPORT_BASIS_KINDS_DB, EXPORT_DBMS_DB, EXPORT_INTERNAL_COLUMNS, EXPORT_KINDS_DB, EXPORT_STATUSES_DB, EXPORT_UPDATABLE_COLS,
  SNAPSHOT_ORIGINS_DB, changeBatches, documents, itemChanges, modelVersions, outputExports, snapshots, ydocUpdates,
} from '../src/schema.js';

// T-P2-601 스냅샷 · 고정 칸 · 산출물 기록 정의(drizzle — 마이그레이션 0009가 여기서 생성). DB 동작은 integration/snapshots.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const colNames = (t: PgTable) => cfg(t).columns.map((c) => c.name);
const checks = (t: PgTable) => cfg(t).checks.map((c) => c.name).sort();
const fks = (t: PgTable) => cfg(t).foreignKeys.map((f) => {
  const r = f.reference();
  return `${f.getName()}: ${r.columns.map((c) => c.name).join(',')} → ${cfg(r.foreignTable).schema}.${cfg(r.foreignTable).name}(${r.foreignColumns.map((c) => c.name).join(',')})`;
}).sort();

describe('0011 표 정의(T-P2-602a)', () => {
  it('[ARCH-13.3] model.snapshots.check_ver — 검수 기준 판 칸 · 검사 제약(601 제약 이름 그대로)', () => {
    expect(checks(snapshots)).toEqual(expect.arrayContaining(['snapshots_base_ck', 'snapshots_check_ver_ck', 'snapshots_origin_ck']));
    expect(cfg(snapshots).columns.find((c) => c.name === 'check_ver')).toMatchObject({ notNull: false, columnType: 'PgInteger' });
  });

  it('[F-379] 묶음 외래 키 3곳 = (area_id, ver, id) 복합 참조 · 대상 고유 제약', () => {
    expect(cfg(changeBatches).uniqueConstraints.map((u) => u.getName())).toContain('change_batches_id_area_ver_uq');
    expect(fks(changeBatches)).toContain('change_batches_undone_by_fk: area_id,ver,undone_by → model.change_batches(area_id,ver,id)');
    expect(fks(itemChanges)).toContain('item_changes_batch_fk: area_id,ver,batch_id → model.change_batches(area_id,ver,id)');
    expect(fks(ydocUpdates)).toContain('ydoc_updates_batch_fk: area_id,ver,batch_id → model.change_batches(area_id,ver,id)');
  });

  it('[F-379] 0011 SQL — 고유 제약을 외래 키보다 먼저 · 데이터를 지우는 문장 없음', () => {
    const sqlText = readFileSync(new URL('../migrations/0011_snapshot_check_ver.sql', import.meta.url), 'utf8');
    expect(sqlText.indexOf('change_batches_id_area_ver_uq" UNIQUE')).toBeLessThan(sqlText.indexOf('ADD CONSTRAINT "change_batches_undone_by_fk"'));
    const statements = sqlText.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n'); // 머리 주석의 설명 글은 빼고 문장만 본다
    expect(statements).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/i);
  });
});

describe('0009 표 정의', () => {
  it('[RP-R01] model_versions 고정 칸 여섯 + snapshot_id · 검사 제약 세 개', () => {
    expect(colNames(modelVersions)).toEqual(expect.arrayContaining(['frozen_seq', 'frozen_hash', 'frozen_at', 'frozen_by', 'freeze_key', 'freeze_expires_at', 'snapshot_id']));
    expect(checks(modelVersions)).toEqual(expect.arrayContaining(['model_versions_freeze_ck', 'model_versions_freeze_edit_ck', 'model_versions_snapshot_ck']));
    expect(MODEL_VERSION_STATES).toEqual(['edit', 'review', 'confirmed']);
  });

  it('[RP-R01] model.snapshots — 칸 · 고유 · 외래 키', () => {
    expect(cfg(snapshots).schema).toBe('model');
    expect(colNames(snapshots)).toEqual(['id', 'area_id', 'ver', 'hash', 'body', 'seq', 'type_rules_ver', 'naming_template_id', 'naming_template_ver', 'base_ver', 'base_hash', 'origin', 'check_ver', 'schema_name', 'by', 'at']); // schema_name = 0019(T-P2-G6F18)
    // [TP2601-03] 신청마다 새 행 — (영역, 버전, 해시) 고유 없음
    expect(cfg(snapshots).uniqueConstraints.map((u) => u.getName()).sort()).toEqual(['snapshots_id_area_ver_uq', 'snapshots_id_hash_uq']);
    expect(SNAPSHOT_ORIGINS_DB).toEqual(MODEL_SNAPSHOT_ORIGINS);
    expect(fks(snapshots)).toEqual([
      'snapshots_naming_fk: naming_template_id,naming_template_ver → catalog.naming_templates(id,ver)',
      'snapshots_version_fk: area_id,ver → model.model_versions(area_id,ver)',
    ]);
  });

  it('[RP-R01] appr.documents — snapshot_id · snapshot_hash 복합 외래 키 · model만 필수 검사', () => {
    expect(fks(documents)).toContain('documents_snapshot_fk: snapshot_id,snapshot_hash → model.snapshots(id,hash)');
    expect(checks(documents)).toContain('documents_snapshot_ck');
  });

  it('[RP-R01][OUT-R02] outputs.exports — 값 목록이 @neodb/domain과 같다(기준 = 내려받을 수 있는 기준만)', () => {
    expect(cfg(outputExports).schema).toBe('outputs');
    expect(EXPORT_KINDS_DB).toEqual(EXPORT_KINDS);
    expect(EXPORT_STATUSES_DB).toEqual(EXPORT_STATUSES);
    expect(DDL_PRESETS_DB).toEqual(DDL_PRESETS);
    expect(EXPORT_BASIS_KINDS_DB).toEqual(DDL_DOWNLOADABLE_BASIS);
    expect(EXPORT_DBMS_DB).toEqual(DBMS_LIST);
    expect(fks(outputExports)).toEqual([
      'exports_doc_fk: doc_id → appr.documents(id)',
      'exports_snapshot_fk: snapshot_id,snapshot_hash → model.snapshots(id,hash)',
    ]);
    for (const c of EXPORT_UPDATABLE_COLS) expect(colNames(outputExports)).toContain(c);
  });

  it('[RP-R01][OUT-R02] 701 Export 스키마 칸 ↔ exports 칸 대응 표 — API 칸은 모두 대응이 있고, 표 칸은 대응 또는 내부 칸', () => {
    const frag = JSON.parse(readFileSync(new URL('../../api-client/contract/fragments/outputs.openapi.json', import.meta.url), 'utf8')) as {
      components: { schemas: { Export: { properties: Record<string, unknown>; required: string[] } } };
    };
    const api = Object.keys(frag.components.schemas.Export.properties).sort();
    expect(Object.keys(EXPORT_API_COLUMNS).sort()).toEqual(api);
    const cols = colNames(outputExports);
    const mapped = Object.values(EXPORT_API_COLUMNS).flat();
    for (const c of mapped) expect(cols, c).toContain(c);
    expect([...cols].sort()).toEqual([...new Set([...mapped, ...EXPORT_INTERNAL_COLUMNS])].sort());
    // [F-439] byName은 표 칸이 아니라 by → iam 사용자 이름 조인으로 얻는 파생 값(원천 칸 by)
    expect(EXPORT_API_COLUMNS.byName).toEqual(['by']);
  });

  it('[RP-R01][TP2601-R1-01] 0009 채우기 — area::uuid 변환은 모두 CASE WHEN 형식 검사 THEN … END 안(AND 평가 순서에 기대지 않음)', () => {
    const sql0009 = readFileSync(new URL('../migrations/0009_snapshots_exports.sql', import.meta.url), 'utf8');
    const casts = [...sql0009.matchAll(/"area"::uuid/g)].map((m) => sql0009.slice(Math.max(0, m.index - 120), m.index + 20));
    expect(casts.length).toBeGreaterThanOrEqual(2);
    for (const c of casts) expect(c, c).toMatch(/CASE WHEN d\."area" ~\* '[^']+' THEN d\."area"::uuid/);
  });
});
