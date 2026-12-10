import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { DICT_BATCH_KINDS, DICT_BATCH_MODES, DICT_BATCH_STATUSES, DICT_ROW_CHOICES, DICT_ROW_STATES, DICT_BATCH_HELD_STATES } from '@neodb/domain';
import {
  DICT_BATCH_HOLD_REASONS_DB, DICT_BATCH_KINDS_DB, DICT_BATCH_MODES_DB, DICT_BATCH_STATUSES_DB, DICT_ROW_CHOICES_DB, DICT_ROW_STATES_DB, dictBaselineItems, dictBaselines,
  dictBatchHolds, dictBatchRows, dictBatches,
} from '../src/schema-dict-batch.js';
import { documents } from '../src/schema-appr.js';

// T-P3-101 사전 엑셀 일괄 스키마(drizzle 정의 — 마이그레이션 0023이 여기서 생성). DB 동작은 integration/dict-batch.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const col = (t: PgTable, n: string) => cfg(t).columns.find((c) => c.name === n);
const checks = (t: PgTable) => cfg(t).checks.map((c) => c.name).sort();
const idx = (t: PgTable) => Object.fromEntries(cfg(t).indexes.map((i) => [i.config.name, i.config.columns.map((c) => (c as { name: string }).name)]));
const fks = (t: PgTable) => Object.fromEntries(cfg(t).foreignKeys.map((f) => {
  const r = f.reference();
  return [f.getName(), { cols: r.columns.map((c) => c.name), to: `${cfg(r.foreignTable).schema}.${cfg(r.foreignTable).name}`, onDelete: f.onDelete }];
}));

describe('사전 엑셀 일괄 표 정의(intake)', () => {
  it('[ST-R04] 다섯 표 — 묶음 · 행 · 보류 · 기준본 · 기준본 항목, 모두 intake 스키마', () => {
    const ts = [dictBatches, dictBatchRows, dictBatchHolds, dictBaselines, dictBaselineItems];
    expect(ts.map((t) => `${cfg(t).schema}.${cfg(t).name}`)).toEqual(['intake.dict_batches', 'intake.dict_batch_rows', 'intake.dict_batch_holds', 'intake.dict_baselines', 'intake.dict_baseline_items']);
  });

  it('[ST-R04] 검사 목록이 @neodb/domain 값 목록과 같다', () => {
    expect(DICT_BATCH_KINDS_DB).toEqual(DICT_BATCH_KINDS);
    expect(DICT_BATCH_MODES_DB).toEqual(DICT_BATCH_MODES);
    expect(DICT_BATCH_STATUSES_DB).toEqual(DICT_BATCH_STATUSES);
    expect(DICT_ROW_STATES_DB).toEqual(DICT_ROW_STATES);
    expect(DICT_ROW_CHOICES_DB).toEqual(DICT_ROW_CHOICES);
    expect(DICT_BATCH_HOLD_REASONS_DB).toEqual(DICT_BATCH_HELD_STATES);
  });

  it('[ST-R04] 묶음 한 행 — 진행률(rows_done / rows_total) · 집계 · 입력 지문 · 임시 저장 만료 · 이어서 묶음', () => {
    for (const n of ['no', 'kind', 'mode', 'status', 'rows_total', 'rows_done', 'counts', 'error_code', 'rev', 'fix_rev', 'by', 'expires_at', 'file_name', 'file_key', 'file_sha256', 'file_bytes',
      'file_type', 'encoding', 'header_map', 'baseline_id', 'check_ver', 'dict_rev', 'token', 'parent_id', 'hold_next', 'last_step', 'basket_n', 'round_trip_at']) expect(col(dictBatches, n), n).toBeDefined();
    expect(col(dictBatches, 'no')?.isUnique).toBe(true);
    expect(col(dictBatches, 'rev')?.default).toBe(1);
    expect(col(dictBatches, 'rows_done')?.default).toBe(0);
    expect(col(dictBatches, 'counts')?.getSQLType()).toBe('jsonb');
    expect(checks(dictBatches)).toEqual([
      'dict_batches_bytes_ck', 'dict_batches_encoding_ck', 'dict_batches_file_type_ck', 'dict_batches_kind_ck', 'dict_batches_mode_ck', 'dict_batches_no_ck', 'dict_batches_rows_ck',
      'dict_batches_sha256_ck', 'dict_batches_status_ck', 'dict_batches_step_ck', 'dict_batches_token_ck',
    ]);
    expect(idx(dictBatches)).toMatchObject({ dict_batches_by_idx: ['by', 'created_at'], dict_batches_status_idx: ['status', 'expires_at'] });
    expect(fks(dictBatches)).toMatchObject({
      dict_batches_by_fk: { to: 'iam.users' }, dict_batches_baseline_fk: { cols: ['baseline_id'], to: 'intake.dict_baselines' }, dict_batches_parent_fk: { cols: ['parent_id'], to: 'intake.dict_batches' },
    });
  });

  it('[ST-R04] 행 — COPY 가능한 평평한 칸(값 칸은 text), (batch_id, n) 기본 키 · 분류별 쪽 색인', () => {
    for (const n of ['name', 'abbr', 'eng', 'dom', 'dg', 'type', 'len', 'scale', 'descr', 'grp', 'v', 'nm', 'ord']) expect(col(dictBatchRows, n)?.getSQLType(), n).toBe('text');
    for (const n of ['r', 'item_id', 'item_ver', 'st', 'rule', 'bad', 'why', 'doc', 'warn', 'word', 'choice', 'pick', 'unuse_why', 'fixed', 'old', 'three', 'cands', 'probs']) expect(col(dictBatchRows, n), n).toBeDefined();
    expect(cfg(dictBatchRows).primaryKeys[0]?.getName()).toBe('dict_batch_rows_pkey');
    expect(idx(dictBatchRows)).toMatchObject({ dict_batch_rows_st_idx: ['batch_id', 'st', 'n'] });
    expect(checks(dictBatchRows)).toEqual(['dict_batch_rows_choice_ck', 'dict_batch_rows_n_ck', 'dict_batch_rows_pick_ck', 'dict_batch_rows_st_ck']);
    expect(fks(dictBatchRows)).toMatchObject({ dict_batch_rows_batch_fk: { to: 'intake.dict_batches', onDelete: 'cascade' } });
  });

  it('[ST-R04] 보류 — 기다리는 신청 · 단어, 풀리면 released_at · 이어서 묶음', () => {
    for (const n of ['batch_id', 'n', 'reason', 'wait_doc', 'wait_word', 'released_at', 'next_batch_id']) expect(col(dictBatchHolds, n), n).toBeDefined();
    expect(idx(dictBatchHolds)).toMatchObject({ dict_batch_holds_doc_idx: ['wait_doc'] });
    expect(checks(dictBatchHolds)).toEqual(['dict_batch_holds_reason_ck', 'dict_batch_holds_wait_ck']);
    expect(fks(dictBatchHolds)).toMatchObject({ dict_batch_holds_row_fk: { cols: ['batch_id', 'n'], to: 'intake.dict_batch_rows', onDelete: 'cascade' } });
  });

  it('[MD-08] 기준본 — 편집용 내려받기 기록(범위 · 시각 · 항목 ID · 버전)', () => {
    for (const n of ['id', 'kind', 'scope', 'by', 'at', 'items_n', 'file_name']) expect(col(dictBaselines, n), n).toBeDefined();
    expect(checks(dictBaselines)).toEqual(['dict_baselines_id_ck', 'dict_baselines_kind_ck']);
    expect(cfg(dictBaselineItems).primaryKeys[0]?.getName()).toBe('dict_baseline_items_pkey');
    expect(fks(dictBaselineItems)).toMatchObject({ dict_baseline_items_baseline_fk: { to: 'intake.dict_baselines', onDelete: 'cascade' } });
  });

  it('[MD-08] 엑셀 일괄 결재 문서 — appr.documents.batch_id · batch_part(사전 문서만, 둘이 함께)', () => {
    expect(col(documents, 'batch_id')?.notNull).toBe(false);
    expect(col(documents, 'batch_part')?.notNull).toBe(false);
    expect(fks(documents)).toMatchObject({ documents_batch_fk: { cols: ['batch_id'], to: 'intake.dict_batches' } });
    expect(checks(documents)).toContain('documents_batch_ck');
  });
});
