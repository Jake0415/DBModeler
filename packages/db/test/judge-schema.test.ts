import { describe, expect, it } from 'vitest';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { JUDGE_GEN_KINDS, JUDGE_HEAD_STATES, JUDGE_ITEM_REF_KINDS, JUDGE_REF_KINDS, JUDGE_SRC_KINDS, STD_JUDGE_CODES, STD_JUDGE_STATES, STD_REASONS, STD_STATUSES } from '@neodb/domain';
import {
  JUDGE_GEN_KINDS_DB, JUDGE_HEAD_STATES_DB, JUDGE_ITEM_REF_KINDS_DB, JUDGE_REF_KINDS_DB, JUDGE_SRC_KINDS_DB, STD_JUDGE_CODES_DB, STD_JUDGE_STATES_DB, STD_REASONS_DB,
  STD_STATUSES_DB, attrIdx, entityIdx, judgeDirty, judgeGens, judgeGone, judgeHeads, judgeRefs,
} from '../src/schema-judge.js';

// T-P2-501 판정 투영 표 계약(drizzle 정의 — 마이그레이션 0013이 여기서 생성). DB 동작(트리거 · 신선도 · 권한)은 integration/judge.integration.ts.
const cfg = (t: PgTable) => getTableConfig(t);
const pkCols = (t: PgTable) => cfg(t).primaryKeys[0]?.columns.map((c) => c.name);
const fk = (t: PgTable, name: string) => cfg(t).foreignKeys.find((f) => f.getName() === name);

describe('판정 투영 표 정의', () => {
  it('[ARCH-13.3] 일곱 표 모두 model 스키마 · §4.2 이름(entity_idx · attr_idx) 그대로 · 지운 항목 묘비(judge_gone — TP2501-02)', () => {
    expect([judgeGens, judgeDirty, judgeHeads, attrIdx, entityIdx, judgeRefs, judgeGone].map((t) => `${cfg(t).schema}.${cfg(t).name}`)).toEqual([
      'model.judge_gens', 'model.judge_dirty', 'model.judge_heads', 'model.attr_idx', 'model.entity_idx', 'model.judge_refs', 'model.judge_gone',
    ]);
  });

  it('[ARCH-13.3] 검사 목록이 @neodb/domain 값 목록과 같다(세대 · 머리 상태 · 원본 · 참조 종류 · 판정 상태 · 코드 · 표준 상태)', () => {
    expect(JUDGE_GEN_KINDS_DB).toEqual(JUDGE_GEN_KINDS);
    expect(JUDGE_HEAD_STATES_DB).toEqual(JUDGE_HEAD_STATES);
    expect(JUDGE_SRC_KINDS_DB).toEqual(JUDGE_SRC_KINDS);
    expect(JUDGE_REF_KINDS_DB).toEqual(JUDGE_REF_KINDS);
    expect(JUDGE_ITEM_REF_KINDS_DB).toEqual(JUDGE_ITEM_REF_KINDS);
    expect(STD_JUDGE_STATES_DB).toEqual(STD_JUDGE_STATES);
    expect(STD_JUDGE_CODES_DB).toEqual(STD_JUDGE_CODES);
    expect(STD_STATUSES_DB).toEqual(STD_STATUSES);
  });

  it('[MD-53][MD-54] 사유 칸 검사 목록 = domain STD_REASONS(컬럼 12 + 엔터티 3)', () => {
    expect(STD_REASONS_DB).toEqual(STD_REASONS);
    expect(cfg(attrIdx).checks.map((c) => c.name)).toContain('attr_idx_reason_ck');
    expect(cfg(entityIdx).checks.map((c) => c.name)).toContain('entity_idx_reason_ck');
  });

  it('[ARCH-13.3] 기본 키 · 외래 키 — 머리 (area, ver) → model_versions cascade, 행 · 색인 → 머리 cascade, 엔터티 → 시스템', () => {
    expect(pkCols(judgeGens) ?? cfg(judgeGens).columns.filter((c) => c.primary).map((c) => c.name)).toEqual(['kind']);
    expect(pkCols(judgeDirty)).toEqual(['kind', 'gen', 'ref_kind', 'ref_key']);
    expect(pkCols(judgeHeads)).toEqual(['area_id', 'ver']);
    expect(pkCols(attrIdx)).toEqual(['area_id', 'ver', 'item_id']);
    expect(pkCols(entityIdx)).toEqual(['area_id', 'ver', 'item_id']);
    expect(pkCols(judgeRefs)).toEqual(['area_id', 'ver', 'item_id', 'ref_kind', 'ref_key']);
    expect(fk(judgeHeads, 'judge_heads_version_fk')?.onDelete).toBe('cascade');
    expect(pkCols(judgeGone)).toEqual(['area_id', 'ver', 'item_id']);
    for (const [t, n] of [[attrIdx, 'attr_idx_head_fk'], [entityIdx, 'entity_idx_head_fk'], [judgeRefs, 'judge_refs_head_fk'], [judgeGone, 'judge_gone_head_fk']] as const) expect(fk(t, n)?.onDelete, n).toBe('cascade');
    expect(fk(entityIdx, 'entity_idx_system_fk')?.reference().foreignTable).toBeDefined();
  });

  it('[ARCH-13.3] 색인 — 상태별 · 이름 · 물리명 trigram · 시스템 테이블명(F-518) · 역참조 (ref_kind, ref_key)', () => {
    const names = (t: PgTable) => cfg(t).indexes.map((i) => i.config.name);
    expect(names(attrIdx)).toEqual(['attr_idx_st_idx', 'attr_idx_name_trgm', 'attr_idx_phys_trgm']);
    expect(names(entityIdx)).toEqual(['entity_idx_st_idx', 'entity_idx_sys_phys_idx']);
    expect(names(judgeRefs)).toEqual(['judge_refs_ref_idx']);
  });

  it('[ARCH-13.3] 신선도 칸 — 머리 · 행 모두 원본 seq · 세 세대, 머리는 원본 종류 · 스냅샷 해시 · 규칙 판 · 상태 · counts', () => {
    const cols = (t: PgTable) => cfg(t).columns.map((c) => c.name);
    for (const t of [judgeHeads, attrIdx, entityIdx, judgeGone]) expect(cols(t)).toEqual(expect.arrayContaining(['src_seq', 'dict_gen', 'type_gen', 'policy_gen']));
    expect(cols(judgeHeads)).toEqual(expect.arrayContaining(['src_kind', 'snap_hash', 'rules_ver', 'state', 'counts', 'error_code', 'built_at']));
    expect(cols(attrIdx)).toEqual(expect.arrayContaining(['item_id', 'ent_id', 'name', 'phys', 't', 'len', 'scale', 'domain_id', 'term_id', 'st', 'code', 'reason', 'cand', 's', 'gone', 'xt']));
    expect(cols(entityIdx)).toEqual(expect.arrayContaining(['system_code', 'name', 'phys', 'term_id', 'st', 'code', 'reason']));
  });
});
