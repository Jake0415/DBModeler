import { sql } from 'drizzle-orm';
import { bigint, boolean, check, customType, foreignKey, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { modelVersions, systems } from './schema-catalog.js';

// model 스키마 이름만 다시 잡는다(schema-model-store와 같은 이유 — 순환 import에서 평가 중인 값을 즉시 쓰지 않게).
const model = pgSchema('model');

/**
 * T-P2-501 판정 투영(설계 §13.3 — §4.2 model.entity_idx · attr_idx). 투영은 **조회용**이고 다시 만들 수 있다 — 승인 · 공식 산출 · 사전 삭제 제한은
 * 원본(스냅샷 · 사전)에서 다시 계산한다. 쓰기 = 502 worker(판정 계산 · 영향 범위 재판정 · 재구축), 읽기 = 표준 맞추기 목록 · 검색 · 사용처.
 * - 세대(judge_gens): 사전 · 타입 · 정책 표가 바뀌면 **DB 트리거**가 트랜잭션당 한 번 올린다(0013 — 정의자 함수, 앱 계정은 세대 표를 직접 쓰지 않음).
 * - 바뀐 참조(judge_dirty): 같은 트리거가 바뀐 사전 항목의 id · 이름 키(옛 이름 · 새 이름)를 세대와 함께 남긴다 → 역참조 색인(judge_refs)으로 영향 항목만.
 * - 머리(judge_heads) · 행(attr_idx · entity_idx) · 색인(judge_refs): 원본 seq/스냅샷 해시 · 세 세대 · 규칙 판을 기록하고,
 *   ‘오래된 결과는 새 결과를 덮지 못함’은 도우미 하나(judge-store writeJudgeRows)가 지킨다.
 * 값 목록은 @neodb/domain(JUDGE_* · STD_JUDGE_* · STD_REASONS · STD_STATUSES)과 같다 — worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다.
 */
export const JUDGE_GEN_KINDS_DB = ['dict', 'type', 'policy'] as const;
export const JUDGE_HEAD_STATES_DB = ['building', 'fresh', 'stale', 'failed'] as const;
export const JUDGE_SRC_KINDS_DB = ['work', 'snap'] as const;
export const JUDGE_REF_KINDS_DB = ['word', 'term', 'domain', 'entity_term', 'code', 'type_map', 'policy'] as const;
export const JUDGE_ITEM_REF_KINDS_DB = ['word', 'term', 'domain', 'entity_term', 'code'] as const;
export const STD_JUDGE_STATES_DB = ['ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na'] as const;
export const STD_JUDGE_CODES_DB = [
  'OK', 'T-HAVE', 'T-WAIT', 'T-DONE', 'T-ENDED', 'T-GONE', 'T-COMB', 'T-SUS', 'E-NAME', 'W-PEND', 'W-CAND', 'W-UNREG', 'P-RULE', 'X-EX', 'X-NA', 'X-NA-RULE',
] as const;
export const STD_REASONS_DB = [
  'name_missing', 'term_unset', 'term_missing', 'term_link_error', 'link_basis_changed', 'term_abbr_mismatch', 'term_unapproved', 'col_name_ne_term',
  'domain_missing', 'domain_changed', 'db_type_ne_domain', 'code_group_mismatch', 'entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch',
] as const;
/** 행 종류별 사유 범위(F-524 — D-048 ②): 속성(컬럼) 행 = MD-53 사유 12개, 엔터티(테이블명) 행 = MD-54 사유 3개. 둘을 이으면 STD_REASONS_DB */
export const ATTR_REASONS_DB = STD_REASONS_DB.slice(0, 12);
export const ENTITY_REASONS_DB = STD_REASONS_DB.slice(12);
export const STD_STATUSES_DB = ['ok', 'ex', 'req', 'comb', 'unreg', 'na'] as const;

const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
const genCol = (name: string) => bigint(name, { mode: 'number' });
/** 트랜잭션 id(pg_current_xact_id — PG13+, 64비트라 되풀이되지 않는다) */
const xid8 = customType<{ data: string; driverData: string }>({ dataType: () => 'xid8' });

/** 세대 — 종류마다 한 행(마이그레이션이 dict · type · policy 세 행을 넣는다). gen = 마지막으로 올린 세대, xact = 그 트랜잭션(같은 트랜잭션 두 번째 변경은 그대로) */
export const judgeGens = model.table(
  'judge_gens',
  {
    kind: text('kind', { enum: JUDGE_GEN_KINDS_DB }).primaryKey(),
    gen: genCol('gen').notNull().default(1),
    xact: xid8('xact'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('judge_gens_kind_ck', sql`${t.kind} in ${inList(JUDGE_GEN_KINDS_DB)}`), check('judge_gens_gen_ck', sql`${t.gen} >= 1`)],
);

/**
 * 바뀐 참조 — 트리거가 넣는다(같은 세대 · 같은 키는 한 번). ref_key = id:<id> · name:<model.judge_name_key> · sys:<시스템 코드> · *(전체).
 * 이미 반영된 세대 행 정리는 502(앱 계정 DELETE).
 */
export const judgeDirty = model.table(
  'judge_dirty',
  {
    kind: text('kind', { enum: JUDGE_GEN_KINDS_DB }).notNull(),
    gen: genCol('gen').notNull(),
    refKind: text('ref_kind', { enum: JUDGE_REF_KINDS_DB }).notNull(),
    refKey: text('ref_key').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'judge_dirty_pkey', columns: [t.kind, t.gen, t.refKind, t.refKey] }),
    check('judge_dirty_kind_ck', sql`${t.kind} in ${inList(JUDGE_GEN_KINDS_DB)}`),
    check('judge_dirty_ref_kind_ck', sql`${t.refKind} in ${inList(JUDGE_REF_KINDS_DB)}`),
  ],
);

/**
 * 투영 머리 — (영역, 버전)마다 한 행. 원본 = 작업본(src_seq) 또는 확정본/제출본(snap_hash — 601 해시 64자).
 * ‘판정 갱신 중’ = state in (building, stale) 또는 머리 세대 < judge_gens. counts = @neodb/domain StdJudgeCounts(상태별 수 · total · done · todo · left).
 */
export const judgeHeads = model.table(
  'judge_heads',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    srcKind: text('src_kind', { enum: JUDGE_SRC_KINDS_DB }).notNull(),
    srcSeq: genCol('src_seq'),
    snapHash: text('snap_hash'),
    dictGen: genCol('dict_gen').notNull(),
    typeGen: genCol('type_gen').notNull(),
    policyGen: genCol('policy_gen').notNull(),
    rulesVer: integer('rules_ver').notNull(),
    state: text('state', { enum: JUDGE_HEAD_STATES_DB }).notNull(),
    counts: jsonb('counts').$type<Record<string, number>>().notNull().default({}),
    errorCode: text('error_code'),
    builtAt: timestamp('built_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'judge_heads_pkey', columns: [t.areaId, t.ver] }),
    foreignKey({ name: 'judge_heads_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }).onDelete('cascade'),
    check('judge_heads_src_kind_ck', sql`${t.srcKind} in ${inList(JUDGE_SRC_KINDS_DB)}`),
    check('judge_heads_src_ck', sql`(${t.srcKind} = 'work') = (${t.srcSeq} is not null) and (${t.srcKind} = 'snap') = (${t.snapHash} is not null)`),
    check('judge_heads_src_seq_ck', sql`${t.srcSeq} is null or ${t.srcSeq} >= 0`),
    check('judge_heads_snap_hash_ck', sql`${t.snapHash} is null or ${t.snapHash} ~ '^[0-9a-f]{64}$'`),
    check('judge_heads_gens_ck', sql`${t.dictGen} >= 0 and ${t.typeGen} >= 0 and ${t.policyGen} >= 0 and ${t.rulesVer} >= 1`),
    check('judge_heads_state_ck', sql`${t.state} in ${inList(JUDGE_HEAD_STATES_DB)}`),
    check('judge_heads_error_ck', sql`(${t.state} = 'failed') = (${t.errorCode} is not null)`),
    check('judge_heads_counts_ck', sql`jsonb_typeof(${t.counts}) = 'object'`),
  ],
);

/** 행 공통 — 원본 seq · 세 세대(그 행을 계산한 기준, items 모드 행별 비교) */
const rowBasis = () => ({
  srcSeq: genCol('src_seq'),
  dictGen: genCol('dict_gen').notNull(),
  typeGen: genCol('type_gen').notNull(),
  policyGen: genCol('policy_gen').notNull(),
});

/**
 * 속성 투영 — 살아 있는 속성마다 한 행(지운 항목 · 참조 엔터티의 속성은 넣지 않는다 — §13.1 liveItems). item_id = model-doc 안정 id.
 * st · code = @neodb/rules stdJudge 행, reason = 보조 사유(MD-53 — domain stdReasonOf, 대응 없으면 null), cand = 승인 대기 · 후보 단어,
 * s = 판정을 표준 상태로 옮긴 값 · gone = 연결 용어가 사전에서 사라짐 · xt = 표준 외 타입 문구(F-482 자리 — 602 몫).
 */
export const attrIdx = model.table(
  'attr_idx',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    itemId: text('item_id').notNull(),
    entId: text('ent_id').notNull(),
    name: text('name').notNull(),
    phys: text('phys').notNull().default(''),
    t: text('t'),
    len: integer('len'),
    scale: integer('scale'),
    domainId: text('domain_id'),
    termId: text('term_id'),
    st: text('st', { enum: STD_JUDGE_STATES_DB }).notNull(),
    code: text('code', { enum: STD_JUDGE_CODES_DB }).notNull(),
    reason: text('reason', { enum: STD_REASONS_DB }),
    cand: text('cand'),
    s: text('s', { enum: STD_STATUSES_DB }).notNull(),
    gone: boolean('gone').notNull().default(false),
    xt: text('xt'),
    /** 판정 입력 지문(T-P2-G6F26 · D-086 — @neodb/rules judgeInputSigs): 이 행 판정을 낸 문서 입력. 이전 투영 행은 null */
    sig: text('sig'),
    ...rowBasis(),
  },
  (t) => [
    primaryKey({ name: 'attr_idx_pkey', columns: [t.areaId, t.ver, t.itemId] }),
    foreignKey({ name: 'attr_idx_head_fk', columns: [t.areaId, t.ver], foreignColumns: [judgeHeads.areaId, judgeHeads.ver] }).onDelete('cascade'),
    check('attr_idx_st_ck', sql`${t.st} in ${inList(STD_JUDGE_STATES_DB)}`),
    check('attr_idx_code_ck', sql`${t.code} in ${inList(STD_JUDGE_CODES_DB)}`),
    check('attr_idx_reason_ck', sql`${t.reason} is null or ${t.reason} in ${inList(ATTR_REASONS_DB)}`),
    check('attr_idx_s_ck', sql`${t.s} in ${inList(STD_STATUSES_DB)}`),
    check('attr_idx_basis_ck', sql`(${t.srcSeq} is null or ${t.srcSeq} >= 0) and ${t.dictGen} >= 0 and ${t.typeGen} >= 0 and ${t.policyGen} >= 0`),
    /** (엔터티, 속성) 열쇠 준비(0028 · F-776) — 기본 키는 아직 속성 id. 전환은 worker · judge-store와 함께(014) */
    uniqueIndex('attr_idx_ent_uq').on(t.areaId, t.ver, t.entId, t.itemId),
    index('attr_idx_st_idx').on(t.areaId, t.ver, t.st),
    index('attr_idx_name_trgm').using('gin', sql`${t.name} gin_trgm_ops`),
    index('attr_idx_phys_trgm').using('gin', sql`${t.phys} gin_trgm_ops`),
  ],
);

/**
 * 엔터티 투영 — 살아 있는(참조 아닌) 엔터티마다 한 행. 테이블명 판정 행이 있으면(테이블명 없음 · 엔터티 용어 신청 연결) st · code를 채우고, 없으면 null.
 * system_code = 그 영역의 시스템 — 시스템 전체 같은 테이블명 조회(F-518 가져오기 검사)를 (system_code, lower(phys)) 색인으로 받친다.
 */
export const entityIdx = model.table(
  'entity_idx',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    itemId: text('item_id').notNull(),
    systemCode: text('system_code').notNull(),
    name: text('name').notNull(),
    phys: text('phys').notNull().default(''),
    termId: text('term_id'),
    st: text('st', { enum: STD_JUDGE_STATES_DB }),
    code: text('code', { enum: STD_JUDGE_CODES_DB }),
    reason: text('reason', { enum: STD_REASONS_DB }),
    /** 판정 입력 지문(T-P2-G6F26) — attr_idx.sig와 같음 */
    sig: text('sig'),
    ...rowBasis(),
  },
  (t) => [
    primaryKey({ name: 'entity_idx_pkey', columns: [t.areaId, t.ver, t.itemId] }),
    foreignKey({ name: 'entity_idx_head_fk', columns: [t.areaId, t.ver], foreignColumns: [judgeHeads.areaId, judgeHeads.ver] }).onDelete('cascade'),
    foreignKey({ name: 'entity_idx_system_fk', columns: [t.systemCode], foreignColumns: [systems.code] }).onUpdate('restrict').onDelete('cascade'),
    check('entity_idx_st_ck', sql`${t.st} is null or ${t.st} in ${inList(STD_JUDGE_STATES_DB)}`),
    check('entity_idx_code_ck', sql`${t.code} is null or ${t.code} in ${inList(STD_JUDGE_CODES_DB)}`),
    check('entity_idx_st_code_ck', sql`(${t.st} is null) = (${t.code} is null)`),
    check('entity_idx_reason_ck', sql`${t.reason} is null or (${t.code} is not null and ${t.reason} in ${inList(ENTITY_REASONS_DB)})`),
    check('entity_idx_basis_ck', sql`(${t.srcSeq} is null or ${t.srcSeq} >= 0) and ${t.dictGen} >= 0 and ${t.typeGen} >= 0 and ${t.policyGen} >= 0`),
    index('entity_idx_st_idx').on(t.areaId, t.ver, t.st),
    index('entity_idx_sys_phys_idx').on(t.systemCode, sql`lower(${t.phys})`),
  ],
);

/**
 * 역참조 색인 — 항목(속성 · 엔터티 안정 id)이 기대는 사전 항목 키(@neodb/rules judgeRefs). 바뀐 참조(judge_dirty) → (ref_kind, ref_key) 색인 → 영향 항목.
 * 도메인 → 용어 연결은 judgeRefs가 용어의 도메인 키를 함께 걸어 한 단계로 찾는다.
 */
export const judgeRefs = model.table(
  'judge_refs',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    itemId: text('item_id').notNull(),
    refKind: text('ref_kind', { enum: JUDGE_ITEM_REF_KINDS_DB }).notNull(),
    refKey: text('ref_key').notNull(),
    /** 그 항목의 엔터티 id(0028 · F-776 — 엔터티 행은 자기 id). 새로 쓰는 쪽(rules judgeRefs)이 채운다. null = 옛 행 중 투영 행이 없는 것 */
    entId: text('ent_id'),
  },
  (t) => [
    primaryKey({ name: 'judge_refs_pkey', columns: [t.areaId, t.ver, t.itemId, t.refKind, t.refKey] }),
    foreignKey({ name: 'judge_refs_head_fk', columns: [t.areaId, t.ver], foreignColumns: [judgeHeads.areaId, judgeHeads.ver] }).onDelete('cascade'),
    check('judge_refs_ref_kind_ck', sql`${t.refKind} in ${inList(JUDGE_ITEM_REF_KINDS_DB)}`),
    index('judge_refs_ref_idx').on(t.refKind, t.refKey),
    index('judge_refs_ent_idx').on(t.areaId, t.ver, t.entId, t.itemId),
  ],
);

/**
 * 지운 항목 묘비(T-P2-501 수정 1 — TP2501-02). items 쓰기가 항목을 지울 때 그 기준(원본 seq · 세 세대)을 남긴다 — 늦게 도착한 옛 작업이
 * 빈 자리를 새 항목으로 보고 되살리지 못하게, 다시 넣기 · full 교체도 이 기준과 견준다. full이 그 (영역, 버전)을 갈아 끼우면 묘비도 지운다(그 기준까지 반영됨).
 * 머리 기준만으로는 막지 못한다 — items는 머리 세대를 올리지 않고(markJudgeHead 몫), 머리와 지운 기준 사이에 도착한 옛 작업이 머리 비교를 통과한다.
 */
export const judgeGone = model.table(
  'judge_gone',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    itemId: text('item_id').notNull(),
    /** 지운 항목의 엔터티 id(0028 · F-776) — 아는 쓰기만 채운다(지금 removeItemIds는 속성 id만 받는다 — 014) */
    entId: text('ent_id'),
    ...rowBasis(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'judge_gone_pkey', columns: [t.areaId, t.ver, t.itemId] }),
    foreignKey({ name: 'judge_gone_head_fk', columns: [t.areaId, t.ver], foreignColumns: [judgeHeads.areaId, judgeHeads.ver] }).onDelete('cascade'),
    check('judge_gone_basis_ck', sql`(${t.srcSeq} is null or ${t.srcSeq} >= 0) and ${t.dictGen} >= 0 and ${t.typeGen} >= 0 and ${t.policyGen} >= 0`),
  ],
);
