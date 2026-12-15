import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { IMPORT_ISSUE_LEVELS, IMPORT_TARGETS, INTAKE_BATCH_KINDS, INTAKE_STATUSES } from '@neodb/domain';
import {
  IMPORT_ISSUE_LEVELS_DB, IMPORT_TARGETS_DB, INTAKE_BATCH_KINDS_DB, INTAKE_STATUSES_DB, intakeBatchIssues, intakeBatches, intakeModelDrafts,
} from '../src/schema-intake.js';

// T-P2-301 intake 스키마(drizzle 정의 — 마이그레이션 0008이 여기서 생성). DB 동작은 integration/intake.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const col = (t: PgTable, n: string) => cfg(t).columns.find((c) => c.name === n);
const idxCols = (t: PgTable, name: string) => cfg(t).indexes.find((i) => i.config.name === name)?.config.columns.map((c) => (c as { name: string }).name);
const checks = (t: PgTable) => cfg(t).checks.map((c) => c.name).sort();
const fks = (t: PgTable) => Object.fromEntries(cfg(t).foreignKeys.map((f) => {
  const r = f.reference();
  return [f.getName(), { cols: r.columns.map((c) => c.name), to: `${cfg(r.foreignTable).schema}.${cfg(r.foreignTable).name}`, onDelete: f.onDelete }];
}));

describe('intake 표 정의', () => {
  it('[ARCH-13.7] 세 표 모두 intake 스키마', () => {
    for (const t of [intakeBatches, intakeBatchIssues, intakeModelDrafts]) expect(cfg(t).schema).toBe('intake');
    expect([cfg(intakeBatches).name, cfg(intakeBatchIssues).name, cfg(intakeModelDrafts).name]).toEqual(['batches', 'batch_issues', 'model_drafts']);
  });

  it('[ARCH-13.7] 검사 목록이 @neodb/domain 값 목록과 같다', () => {
    expect(INTAKE_BATCH_KINDS_DB).toEqual(INTAKE_BATCH_KINDS);
    expect(INTAKE_STATUSES_DB).toEqual(INTAKE_STATUSES);
    expect(IMPORT_TARGETS_DB).toEqual(IMPORT_TARGETS);
    expect(IMPORT_ISSUE_LEVELS_DB).toEqual(IMPORT_ISSUE_LEVELS);
  });

  it('[ARCH-13.7] 묶음 — 입력 근거 칸(파일 이름 · 키 · 해시 · 크기 · 기준 버전 · 순번 · 근거 · 선택) · 대상 기본 new_area · rev 기본 1', () => {
    for (const n of ['file_name', 'file_key', 'file_sha256', 'file_bytes', 'base_ver', 'base_seq', 'basis', 'choices']) expect(col(intakeBatches, n), n).toBeDefined();
    expect(col(intakeBatches, 'target')?.default).toBe('new_area');
    expect(col(intakeBatches, 'rev')?.default).toBe(1);
    expect(col(intakeBatches, 'area_id')?.notNull).toBe(false);
    expect(col(intakeBatches, 'base_ver')?.notNull).toBe(false);
    expect(col(intakeBatches, 'file_sha256')?.notNull).toBe(true);
    expect(col(intakeBatches, 'basis')?.getSQLType()).toBe('jsonb');
    expect(col(intakeBatches, 'change_batch_id')?.isUnique).toBe(true);
    expect(checks(intakeBatches)).toEqual([
      'batches_area_name_ck', 'batches_bytes_ck', 'batches_dbms_ck', 'batches_kind_ck', 'batches_progress_ck', 'batches_sha256_ck', 'batches_status_ck', 'batches_target_ck',
    ]);
  });

  it('[ARCH-13.7] 외래 키 — 시스템 · 사람은 no action, 영역 · 변경 묶음은 영역 영구 삭제를 막지 않게 set null, 문제 · 초안은 묶음과 함께 지움(cascade)', () => {
    expect(fks(intakeBatches)).toEqual({
      batches_system_fk: { cols: ['system_code'], to: 'catalog.systems', onDelete: 'no action' },
      batches_area_fk: { cols: ['area_id'], to: 'catalog.areas', onDelete: 'set null' },
      batches_by_fk: { cols: ['by'], to: 'iam.users', onDelete: 'no action' },
      batches_change_batch_fk: { cols: ['change_batch_id'], to: 'model.change_batches', onDelete: 'set null' },
    });
    expect(fks(intakeBatchIssues)).toEqual({ batch_issues_batch_fk: { cols: ['batch_id'], to: 'intake.batches', onDelete: 'cascade' } });
    expect(fks(intakeModelDrafts)).toEqual({ model_drafts_batch_fk: { cols: ['batch_id'], to: 'intake.batches', onDelete: 'cascade' } });
  });

  it('[ARCH-13.7] 색인 — 시스템 · 영역별 가져오기 이력(최근 먼저) · 문제 단계별', () => {
    expect(idxCols(intakeBatches, 'batches_system_idx')).toEqual(['system_code', 'created_at']);
    expect(idxCols(intakeBatches, 'batches_area_idx')).toEqual(['area_id', 'created_at']);
    expect(idxCols(intakeBatchIssues, 'batch_issues_lv_idx')).toEqual(['batch_id', 'lv', 'n']);
    expect(cfg(intakeBatchIssues).primaryKeys[0]?.columns.map((c) => c.name)).toEqual(['batch_id', 'n']);
    expect(col(intakeModelDrafts, 'batch_id')?.primary).toBe(true);
  });
});
