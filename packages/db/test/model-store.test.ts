import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { MODEL_BATCH_KINDS, MODEL_CHECKPOINT_KINDS } from '@neodb/domain';
import { seqConflict } from '../src/model-store.js';
import {
  MODEL_BATCH_KINDS_DB, MODEL_CHECKPOINT_KINDS_DB, changeBatches, itemChanges, ydocCheckpoints, ydocUpdates,
} from '../src/schema-model-store.js';

// T-P2-402b 모델 저장 표 계약(drizzle 정의 — 마이그레이션 0007이 여기서 생성). DB 동작은 integration/model-store.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const pkCols = (t: PgTable) => cfg(t).primaryKeys[0]?.columns.map((c) => c.name);
const idx = (t: PgTable) => Object.fromEntries(cfg(t).indexes.map((i) => [i.config.name, i.config]));
const idxCols = (t: PgTable, name: string) => idx(t)[name]?.columns.map((c) => (c as { name: string }).name);

describe('모델 저장 표 정의', () => {
  it('[ARCH-13.1] 네 표 모두 model 스키마', () => {
    for (const t of [ydocUpdates, ydocCheckpoints, itemChanges, changeBatches]) expect(cfg(t).schema).toBe('model');
  });

  it('[ARCH-13.1] 검사 목록이 @neodb/domain 값 목록과 같다', () => {
    expect(MODEL_CHECKPOINT_KINDS_DB).toEqual(MODEL_CHECKPOINT_KINDS);
    expect(MODEL_BATCH_KINDS_DB).toEqual(MODEL_BATCH_KINDS);
  });

  it('[ARCH-13.1] 기본 키 — 갱신 (area_id, ver, seq) · 체크포인트 (+kind) · 항목 변경 (area_id, ver, item_key, seq) · 묶음 id', () => {
    expect(pkCols(ydocUpdates)).toEqual(['area_id', 'ver', 'seq']);
    expect(pkCols(ydocCheckpoints)).toEqual(['area_id', 'ver', 'seq', 'kind']);
    expect(pkCols(itemChanges)).toEqual(['area_id', 'ver', 'item_key', 'seq']);
    expect(cfg(changeBatches).columns.find((c) => c.name === 'id')?.primary).toBe(true);
  });

  it('[ARCH-13.1] 색인 — 마지막 체크포인트 · 항목 변경 구간 · 묶음 시각', () => {
    expect(idxCols(ydocCheckpoints, 'ydoc_checkpoints_latest_idx')).toEqual(['area_id', 'ver', 'seq']);
    expect(idxCols(itemChanges, 'item_changes_seq_idx')).toEqual(['area_id', 'ver', 'seq']);
    expect(idxCols(changeBatches, 'change_batches_at_idx')).toEqual(['area_id', 'ver', 'at']);
  });

  it('[ARCH-13.1] 칸 — 갱신 bytea · 체크포인트 state · schema_ver · 묶음 배열 기본 {}', () => {
    const col = (t: PgTable, n: string) => cfg(t).columns.find((c) => c.name === n);
    expect(col(ydocUpdates, 'update')?.getSQLType()).toBe('bytea');
    expect(col(ydocUpdates, 'update')?.notNull).toBe(true);
    expect(col(ydocUpdates, 'user_id')?.notNull).toBe(false);
    expect(col(ydocCheckpoints, 'state')?.getSQLType()).toBe('bytea');
    expect(col(ydocCheckpoints, 'schema_ver')?.notNull).toBe(true);
    expect(col(changeBatches, 'seq_to')?.notNull).toBe(false);
    expect(col(changeBatches, 'created_ids')?.notNull).toBe(true);
    expect(col(changeBatches, 'linked_rel_ids')?.hasDefault).toBe(true);
  });
});

describe('seqConflict', () => {
  const pgErr = (code: string, constraint?: string) => Object.assign(new Error('x'), { code, constraint });

  it('[ARCH-13.1] 갱신 기본 키 위반만 참 — drizzle이 감싼 cause도 본다', () => {
    expect(seqConflict(pgErr('23505', 'ydoc_updates_pkey'))).toBe(true);
    expect(seqConflict(Object.assign(new Error('wrap'), { cause: pgErr('23505', 'ydoc_updates_pkey') }))).toBe(true);
  });

  it('[ARCH-13.1] 다른 고유 위반 · 외래 키 위반 · 검사 위반 · 오류 아님은 거짓', () => {
    expect(seqConflict(pgErr('23505', 'item_changes_pkey'))).toBe(false);
    expect(seqConflict(pgErr('23505', 'ydoc_checkpoints_pkey'))).toBe(false);
    expect(seqConflict(pgErr('23503', 'ydoc_updates_version_fk'))).toBe(false);
    expect(seqConflict(pgErr('23514', 'ydoc_updates_seq_ck'))).toBe(false);
    expect(seqConflict(new Error('plain'))).toBe(false);
    expect(seqConflict(null)).toBe(false);
    expect(seqConflict('23505')).toBe(false);
  });
});

describe('작업본 시점 · 되돌리기 칸(T-P2-406k · 0015)', () => {
  const col = (t: PgTable, n: string) => cfg(t).columns.find((c) => c.name === n);
  const checks = (t: PgTable) => cfg(t).checks.map((c) => c.name);

  it('[ARCH-13.1][W-4] 체크포인트 stats jsonb null 허용 + 객체 검사', () => {
    expect(col(ydocCheckpoints, 'stats')?.getSQLType()).toBe('jsonb');
    expect(col(ydocCheckpoints, 'stats')?.notNull).toBe(false);
    expect(checks(ydocCheckpoints)).toContain('ydoc_checkpoints_stats_ck');
  });

  it('[ARCH-13.1][W-5] 묶음 request_key text null 허용 + 길이 검사 + 부분 고유 색인', () => {
    expect(col(changeBatches, 'request_key')?.getSQLType()).toBe('text');
    expect(col(changeBatches, 'request_key')?.notNull).toBe(false);
    expect(checks(changeBatches)).toContain('change_batches_request_key_ck');
    const i = idx(changeBatches).change_batches_request_key_uq;
    expect(i?.unique).toBe(true);
    expect(idxCols(changeBatches, 'change_batches_request_key_uq')).toEqual(['request_key']);
    expect(i?.where).toBeDefined();
  });
});
