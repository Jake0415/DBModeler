import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, check, foreignKey, index, integer, jsonb, pgSchema, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { dict } from './schema-dict.js';
import { snapshots } from './schema-snapshots.js';
import { dictBatches } from './schema-dict-batch.js';
import { commonBatches } from './schema-common.js';

/**
 * appr · outbox 스키마 + dict.item_reservations(T-P2-201, 설계 §4.2 appr 표 · §13.4 전이표 · 사전 항목 예약 · §13.5 outbox · MD-41 결재 정책).
 * 값 목록은 @neodb/domain approval.ts와 같다(worktree 접합 때문에 import 없이 — schema.ts와 같은 처리, 같음은 시험이 확인).
 * 만들지 않는 것: 결재선 템플릿 · 메일 설정 · 두 사람 확인(P4). 모델 제출본은 doc_snapshots 표를 두지 않고 model.snapshots를 snapshot_id · snapshot_hash로 가리킨다(T-P2-601 · D-040 ④ · §13.5).
 *
 * 사람 칸(req · cc · who · for_id)은 iam.users 외래 키를 걸지 않는다 — 결재 기록은 계정을 지워도 남아야 하고(감사), 로그인 ID는 영구 예약(reserved_ids)이라 다시 쓰이지 않는다.
 * SQL로만 만드는 것(마이그레이션 0005 끝): 수정 예약 기대 버전 검사 트리거 dict.item_reservations_check_ver · 스키마 권한.
 */
export const appr = pgSchema('appr');
export const outbox = pgSchema('outbox');

export const APPR_DOC_TYPES_DB = ['dict', 'model'] as const;
export const APPR_STEPS_DB = ['da', 'biz', 'final', 'done', 'rejected', 'withdrawn'] as const;
export const APPR_REVIEW_STEPS_DB = ['da', 'biz', 'final'] as const;
/** 이력 act — domain APPR_HIST_ACTS(사용자 요청 행위 + 서버 이력 attach_final · biz_unassigned(T-P2-605a) · final_unassigned + 의견 comment(T-P2-G6F15 · 0018)) + 신청 submit */
export const APPR_ACTS_DB = ['approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'handover', 'undo', 'submit'] as const;
/** 결정 행 act — 처리 id(op_id)를 문서마다 한 번만 쓰는 행(0026 doc_history_op_uq · domain APPR_UNDO_ACTS와 같은 값 — TP3004-R2-01) */
export const APPR_DECISION_ACTS_DB = ['approve', 'reject'] as const;
export const APPR_ITEM_STATUS_DB = ['pending', 'rejected', 'applied'] as const;
export const DICT_KINDS_DB = ['word', 'domain', 'term', 'entity-term', 'code'] as const;
/**
 * 결재 항목 · 예약의 종류 — 사전 항목 + 도메인 분류(class · T-P3-301 · 0030, domain ApprItemKind). DB는 class를 받는다.
 * 열의 형(doc_items · item_reservations의 kind)도 이 목록이다(T-P3-302).
 */
export const APPR_ITEM_KINDS_DB = [...DICT_KINDS_DB, 'class'] as const;
export const DICT_ITEM_OPS_DB = ['add', 'change', 'retire', 'delete'] as const;
export const OUTBOX_TOPICS_DB = ['appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed', 'ops.alert'] as const;

const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 기관 결재 정책(MD-41) — 저장마다 새 판(ver +1, 고치지 않고 쌓는다). 최신 판 = 지금 정책, 결재 문서는 신청 당시 판을 policy_ver로 가리킨다.
 * 시스템별 모델 최종 승인은 catalog.systems.final_model(T-P2-401)을 읽는다(@neodb/rules orgPolicyOf).
 */
export const orgPolicies = appr.table(
  'org_policies',
  {
    ver: integer('ver').primaryKey(),
    /** 사전 신청 최종 승인 사용 */
    finalDict: boolean('final_dict').notNull(),
    /** 자기 승인 허용(허용하면 최종 승인 자동 부착 — 29 R-02) */
    selfAppr: boolean('self_appr').notNull(),
    why: text('why').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    /** 운영 목표(T-P4-201 · F-1357 · 0038) — 목표 준수율(%) · 결재 기한(일). domain OPS_GOAL_LIMITS · OPS_GOAL_DEFAULT와 같다. 앞 판(0038 전)은 기본값으로 채워진다 */
    goalPct: smallint('goal_pct').notNull().default(90),
    slaDays: smallint('sla_days').notNull().default(3),
  },
  (t) => [
    check('org_policies_ver_ck', sql`${t.ver} >= 1`),
    check('org_policies_goal_ck', sql`${t.goalPct} between 50 and 100 and ${t.slaDays} between 1 and 30`),
  ],
);

/**
 * 결재 문서 — 설계 §4.2. 결재선 스냅샷 = line(단계) · system_code(모델 — 신청 당시 시스템, ApprovalDoc.sysAt) · policy_ver(정책 판).
 * 같은 key의 진행 중(da · biz · final) 문서는 하나 — 부분 고유 색인 documents_key_open_uq(끝나면 같은 key로 다시 신청할 수 있다).
 * 전이는 UPDATE … WHERE id = $1 AND rev = $expected(낙관적 — 진 쪽은 409 CONFLICT_STALE_REVISION), 전이마다 rev + 1.
 */
export const documents = appr.table(
  'documents',
  {
    /** 신청번호 */
    id: text('id').primaryKey(),
    type: text('type', { enum: APPR_DOC_TYPES_DB }).notNull(),
    step: text('step', { enum: APPR_STEPS_DB }).notNull().default('da'),
    /** 결재선 스냅샷 — da로 시작, da · biz · final만(자기 승인이면 final이 붙는다) */
    line: text('line').array().notNull(),
    /** 모델: 신청 당시 시스템 코드(최종 승인 설정 · 열람 범위 기준), 사전: null */
    systemCode: text('system_code'),
    /** 신청 당시 정책 판(appr.org_policies.ver, 정책 저장 전이면 0) */
    policyVer: integer('policy_ver').notNull().default(0),
    /** 사전: 신청 시점 검수 기준 판(검사 정책 ver — BH-approvals-081 · D-073 · F-693, 0022). 모델 문서는 null(model.snapshots.check_ver를 쓴다) · 0022 전 문서도 null(‘기록 없음’) */
    checkVer: integer('check_ver'),
    req: text('req').notNull(),
    cc: text('cc').array().notNull().default(sql`'{}'::text[]`),
    /** 업무 키 — @neodb/domain apprDocKey(모델 = model:<영역>, 사전 = dict:<바구니>) */
    key: text('key').notNull(),
    /** 모델: 업무 영역 */
    area: text('area'),
    /** 모델: 제출한 모델 버전(model.model_versions.ver) */
    modelVer: integer('model_ver'),
    title: text('title').notNull().default(''),
    /** 신청 사유(1 ~ 1,000자) */
    why: text('why').notNull(),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** 끝난 때(done · rejected · withdrawn) */
    doneAt: timestamp('done_at', { withTimezone: true }),
    /** 모델: 제출 사본(model.snapshots) — 내용은 다시 저장하지 않는다(§13.5). 사전: null */
    snapshotId: uuid('snapshot_id'),
    /** 모델: 제출 사본 해시 64자 — snapshots.hash와 같아야 한다(복합 외래 키). 결재함 · DDL · 산출물이 같은 값(02-flows 368) */
    snapshotHash: text('snapshot_hash'),
    /**
     * 0009 이전 model 문서 중 영역 · 버전을 찾지 못해 스냅샷을 붙이지 못한 것(TP2601-01) — snapshot_id 없이 이전 판 해시만. 마이그레이션만 켠다:
     * 새 문서 · 수정으로 켜거나 끄는 것은 트리거 appr.documents_snapshot_legacy_guard가 막는다(0009 SQL).
     */
    snapshotLegacy: boolean('snapshot_legacy').notNull().default(false),
    /**
     * 모델: 신청 시점 기록(T-P2-602a2 · 0012 — @neodb/domain ApprovalModelSubmitMeta: check · rate · bad · exList · linkedReqs · diffCount). **표시용** —
     * 승인 판정(§13.3)은 제출 사본 재검사. 사전 문서는 null(documents_submit_meta_ck), 0012 이전 모델 문서도 null(‘신청 시점 기록 없음’).
     * 602(확정 신청)가 문서를 넣을 때 한 번 쓰고, 그 뒤 바꾸기 · 지우기 · 나중에 채우기는 트리거 appr.documents_submit_meta_guard가 막는다(0012 SQL).
     */
    submitMeta: jsonb('submit_meta').$type<Record<string, unknown>>(),
    /**
     * 엑셀 일괄 문서(T-P3-101 · 0023) — 사전 문서가 업로드 묶음에서 왔으면 묶음 id · 부분 번호(W1은 0, 07 §4 신청 단위). 있으면 ‘엑셀 일괄’ 문서 종류
     * (domain APPR_DICT_SOURCES excel — 결재함 표시 · 묶음 숫자 · 업로드 이력 연결), 없으면 바구니(직접 등록). key = dict:batch:<업로드 번호>:<부분>.
     */
    batchId: uuid('batch_id'),
    batchPart: smallint('batch_part'),
    /** 공통표준 새 판 신청(T-P3-601 · 0034) — 있으면 출처 common(APPR_DICT_SOURCES). key는 늘 domain COMMON_DOC_KEY라 진행 중인 것이 하나뿐이다 */
    commonBatchId: uuid('common_batch_id'),
  },
  (t) => [
    foreignKey({ name: 'documents_common_fk', columns: [t.commonBatchId], foreignColumns: [commonBatches.id] }),
    index('documents_common_idx').on(t.commonBatchId).where(sql`${t.commonBatchId} is not null`),
    check('documents_common_ck', sql`(${t.commonBatchId} is not null) = (${t.key} = 'common:edition') and (${t.commonBatchId} is null or (${t.type} = 'dict' and ${t.batchId} is null))`),
    foreignKey({ name: 'documents_batch_fk', columns: [t.batchId], foreignColumns: [dictBatches.id] }),
    index('documents_batch_idx').on(t.batchId),
    check('documents_batch_ck', sql`(${t.batchId} is null) = (${t.batchPart} is null) and (${t.batchId} is null or (${t.type} = 'dict' and ${t.batchPart} >= 0))`),
    uniqueIndex('documents_key_open_uq').on(t.key).where(sql`${t.step} in ${list(APPR_REVIEW_STEPS_DB)}`),
    index('documents_req_idx').on(t.req),
    index('documents_step_idx').on(t.step, t.createdAt),
    index('documents_system_idx').on(t.systemCode),
    check('documents_type_ck', sql`${t.type} in ${list(APPR_DOC_TYPES_DB)}`),
    check('documents_step_ck', sql`${t.step} in ${list(APPR_STEPS_DB)}`),
    check('documents_line_ck', sql`cardinality(${t.line}) between 1 and 3 and ${t.line}[1] = 'da' and ${t.line} <@ array['da','biz','final']::text[]`),
    check('documents_target_ck', sql`(${t.type} = 'model' and ${t.systemCode} is not null and ${t.area} is not null) or (${t.type} = 'dict' and ${t.systemCode} is null)`),
    check('documents_why_ck', sql`char_length(btrim(${t.why})) between 1 and 1000`),
    check('documents_rev_ck', sql`${t.rev} >= 1`),
    foreignKey({ name: 'documents_snapshot_fk', columns: [t.snapshotId, t.snapshotHash], foreignColumns: [snapshots.id, snapshots.hash] }),
    index('documents_snapshot_idx').on(t.snapshotId),
    check(
      'documents_snapshot_ck',
      sql`(${t.type} = 'model' and ${t.snapshotHash} is not null and ((${t.snapshotId} is not null and not ${t.snapshotLegacy}) or (${t.snapshotId} is null and ${t.snapshotLegacy})))
        or (${t.type} = 'dict' and ${t.snapshotId} is null and ${t.snapshotHash} is null and not ${t.snapshotLegacy})`,
    ),
    check('documents_submit_meta_ck', sql`${t.submitMeta} is null or (${t.type} = 'model' and jsonb_typeof(${t.submitMeta}) = 'object')`),
    check('documents_done_ck', sql`(${t.step} in ${list(APPR_REVIEW_STEPS_DB)}) = (${t.doneAt} is null)`),
  ],
);

/** 문서 항목(사전 신청) — 의존 순서(seq — @neodb/rules basketOrder) · 항목별 반려 상태 */
export const docItems = appr.table(
  'doc_items',
  {
    docId: text('doc_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    seq: integer('seq').notNull(),
    kind: text('kind', { enum: APPR_ITEM_KINDS_DB }).notNull(),
    op: text('op', { enum: DICT_ITEM_OPS_DB }).notNull(),
    /** 변경 · 미사용 · 삭제: 대상 항목 ID · 읽을 때 버전 */
    itemId: text('item_id'),
    itemVer: integer('item_ver'),
    name: text('name').notNull(),
    abbr: text('abbr').notNull().default(''),
    /** 신청 값 · 이전 값(항목별 전후 비교 — 02-flows §4.2 PN-21) */
    after: jsonb('after').$type<Record<string, unknown>>(),
    before: jsonb('before').$type<Record<string, unknown>>(),
    /** 같은 신청 안에서 먼저 판정할 항목 이름(MD-14) */
    dep: text('dep').array().notNull().default(sql`'{}'::text[]`),
    status: text('status', { enum: APPR_ITEM_STATUS_DB }).notNull().default('pending'),
    rejectWhy: text('reject_why'),
    rejectedBy: text('rejected_by'),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    /** 항목의 사유(T-P3-301 · 0030) — 분류(class) 사용 중지에만 있다. 그 밖은 문서 사유(documents.why)를 쓰고 비운다 */
    why: text('why'),
    /**
     * 반영 순번(T-P5-402 · 0045 — 사전 시점 비교 SC-16 W2, 33 §3-4): 항목이 applied가 되는 순간 트리거(appr.doc_items_apply_seq)가 시퀀스 appr.dict_apply_seq에서 매긴다.
     * 같은 반영 시각(documents.done_at)이면 이 순번이 작은 것이 먼저 — 앱은 쓰지 않는다. 0045 이전 반영 행은 (done_at, doc_id, seq) 순으로 채웠다. applied가 아니면 null
     */
    appliedSeq: bigint('applied_seq', { mode: 'number' }),
  },
  (t) => [
    check('doc_items_applied_seq_ck', sql`(${t.appliedSeq} is null) or ${t.status} = 'applied'`),
    uniqueIndex('doc_items_applied_seq_uq').on(t.appliedSeq).where(sql`${t.appliedSeq} is not null`),
    check('doc_items_why_ck', sql`(${t.why} is null or char_length(btrim(${t.why})) between 1 and 1000) and (${t.kind} <> 'class' or (${t.op} <> 'delete' and (${t.op} = 'retire') = (${t.why} is not null)))`),
    primaryKey({ name: 'doc_items_pkey', columns: [t.docId, t.key] }),
    // F-366(T-P3-004 · 0025): 항목별 변경 내역 · 그 항목의 진행 중 신청 찾기 — (종류, 사전 항목 ID). 신규(add) 행은 item_id가 없어 뺀다
    index('doc_items_item_idx').on(t.kind, t.itemId).where(sql`${t.itemId} is not null`),
    check('doc_items_kind_ck', sql`${t.kind} in ${list(APPR_ITEM_KINDS_DB)}`),
    check('doc_items_op_ck', sql`${t.op} in ${list(DICT_ITEM_OPS_DB)}`),
    check('doc_items_status_ck', sql`${t.status} in ${list(APPR_ITEM_STATUS_DB)}`),
    check('doc_items_ref_ck', sql`(${t.op} = 'add') = (${t.itemId} is null) and (${t.op} = 'add') = (${t.itemVer} is null)`),
    check('doc_items_reject_ck', sql`(${t.status} = 'rejected') = (${t.rejectWhy} is not null)`),
  ],
);

/** 결재 이력 — 추가만(신청 · 승인 · 반려 · 항목별 반려 · 회수 · 재검사 실패 · 서버 이력: 최종 단계 추가 · 업무 검토 할당자 없음). 대리면 for_id = 원 담당자, 자기 승인이면 self */
export const docHistory = appr.table(
  'doc_history',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    docId: text('doc_id').notNull().references(() => documents.id),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    /** 행위가 일어난 단계 */
    step: text('step', { enum: APPR_STEPS_DB }).notNull(),
    act: text('act', { enum: APPR_ACTS_DB }).notNull(),
    who: text('who').notNull(),
    forId: text('for_id'),
    self: boolean('self').notNull().default(false),
    why: text('why').notNull().default(''),
    /** 항목별 반려 대상 항목 키 */
    items: text('items').array().notNull().default(sql`'{}'::text[]`),
    /**
     * 처리 id(0025 · TP3004-R1-02) — 한 번의 처리(반려 표시 + 승인)로 남긴 행들이 같은 uuid(요청 본문 opId). 단독 처리 · 0025 전 행은 NULL.
     * 실행 취소는 되돌릴 승인과 같은 op_id의 reject_items만 복원한다(@neodb/rules apprUndoWithItems · apprLiveHist — 되돌릴 결정은 이 표의 id로 찾는다 · TP3004-R3-01).
     * 한 처리 id는 결정 하나에만(0026 · TP3004-R2-01) — 결정 행(approve · reject)의 (doc_id, op_id)는 유일(doc_history_op_uq · 위반 23505 → 서버 409 CONFLICT_STATE · OP_ID_USED).
     */
    opId: uuid('op_id'),
  },
  (t) => [
    index('doc_history_doc_idx').on(t.docId, t.at),
    index('doc_history_who_idx').on(t.who),
    uniqueIndex('doc_history_op_uq').on(t.docId, t.opId).where(sql`${t.opId} is not null and ${t.act} in ${list(APPR_DECISION_ACTS_DB)}`),
    check('doc_history_step_ck', sql`${t.step} in ${list(APPR_STEPS_DB)}`),
    check('doc_history_act_ck', sql`${t.act} in ${list(APPR_ACTS_DB)}`),
  ],
);

/**
 * 사전 항목 예약(§13.4) — 서로 다른 신청이 같은 항목을 동시에 신청하면 DB가 하나만 받는다(고유 위반 23505 → 409 CONFLICT_DUPLICATE).
 *   수정(res = edit): (종류, 항목 ID) 고유 + 기대 버전 — 넣을 때 트리거가 항목의 지금 버전과 비교(다르면 23514 · 제약 이름 item_reservations_expected_ver → 409 CONFLICT_STALE_REVISION)
 *   신규(res = new): (종류, 정규화 이름, 정규화 약어) 고유 — @neodb/rules reservationKeys(MD-01: 이름 · 약어 둘 다 같을 때만 막는다)
 * 해제 = 행 삭제(반려 · 회수 · 반영 · 항목별 반려 — 같은 트랜잭션). 문서가 지워지면 함께 지워진다.
 */
export const itemReservations = dict.table(
  'item_reservations',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    docId: text('doc_id').notNull(),
    itemKey: text('item_key').notNull(),
    res: text('res', { enum: ['edit', 'new'] }).notNull(),
    kind: text('kind', { enum: APPR_ITEM_KINDS_DB }).notNull(),
    itemId: text('item_id'),
    expectedVer: integer('expected_ver'),
    nameKey: text('name_key'),
    abbrKey: text('abbr_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'item_reservations_doc_item_fk', columns: [t.docId, t.itemKey], foreignColumns: [docItems.docId, docItems.key] }).onDelete('cascade'),
    uniqueIndex('item_reservations_doc_item_uq').on(t.docId, t.itemKey),
    uniqueIndex('item_reservations_edit_uq').on(t.kind, t.itemId).where(sql`${t.res} = 'edit'`),
    uniqueIndex('item_reservations_new_uq').on(t.kind, t.nameKey, t.abbrKey).where(sql`${t.res} = 'new'`),
    check('item_reservations_kind_ck', sql`${t.kind} in ${list(APPR_ITEM_KINDS_DB)}`),
    check(
      'item_reservations_shape_ck',
      sql`(${t.res} = 'edit' and ${t.itemId} is not null and ${t.expectedVer} is not null and ${t.expectedVer} >= 1 and ${t.nameKey} is null and ${t.abbrKey} is null)
        or (${t.res} = 'new' and ${t.itemId} is null and ${t.expectedVer} is null and ${t.nameKey} is not null and ${t.nameKey} <> '' and ${t.abbrKey} is not null)`,
    ),
  ],
);

/**
 * outbox(§13.5) — 공용 스키마 outbox: 결재 · 사전 · 모델 등 여러 모듈이 자기 업무 트랜잭션에서 쓰고 worker(outbox.dispatch)가 읽어 전달한다.
 * appr 안에 두지 않는 이유: 쓰는 모듈이 여럿이고(§3 모듈은 자기 표만 — outbox는 모두의 공개 통로), 권한(worker가 전달 칸 갱신)을 업무 표와 나눈다.
 * 업무 키(biz_key) 고유 — 같은 키 두 번째 쓰기는 무시(중복 억제, @neodb/db writeOutbox). 실패 목록 = failed_at이 있는 행.
 */
export const outboxEvents = outbox.table(
  'events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    bizKey: text('biz_key').notNull(),
    topic: text('topic', { enum: OUTBOX_TOPICS_DB }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 다음 전달 시도 가능 시각(재시도 지연) */
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    /** 재시도를 다 써서 멈춘 때(실패 목록) */
    failedAt: timestamp('failed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('events_biz_key_uq').on(t.bizKey),
    index('events_pending_idx').on(t.availableAt, t.id).where(sql`${t.deliveredAt} is null and ${t.failedAt} is null`),
    index('events_failed_idx').on(t.failedAt).where(sql`${t.failedAt} is not null`),
    check('events_attempts_ck', sql`${t.attempts} >= 0`),
    check('events_topic_ck', sql`${t.topic} in ${list(OUTBOX_TOPICS_DB)}`),
    check('events_biz_key_ck', sql`char_length(${t.bizKey}) between 1 and 200`),
  ],
);
