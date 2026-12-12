import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, jsonb, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './schema.js';
import { intake } from './schema-intake-ns.js';

/**
 * T-P3-101 — 사전 엑셀 일괄(왕복) 스키마(설계 §4.2 131줄 intake · §5.4 · §13.4 · §13.7 · ux/07 E1 ~ E4 · 목업 excel-import.html · uploads.html).
 * 정의서 가져오기 묶음(intake.batches — 시스템 · 영역 · 모델 초안)과 칸이 달라 표를 나눈다: 사전은 기관 하나(시스템 없음), 행이 10만까지.
 *   dict_batches(묶음 한 행 — 파일 · 기준본 · 집계 · 진행률 · 입력 지문 · 상태) · dict_batch_rows(행 — COPY 적재, 평평한 칸) ·
 *   dict_batch_holds(보류 — 앞선 신청 · 단어 승인을 기다림) · dict_baselines + dict_baseline_items(편집용 내려받기 기록 = 기준본).
 * 10만 행: 행 값은 jsonb가 아니라 text 칸(COPY · 정렬 · 찾아 바꾸기 서버 검증), 진행률 · 집계는 묶음 행 한 곳만 갱신, 행 쪽은 (batch_id, n) 키셋.
 * 권한(0023): 앱은 묶음 DELETE 없음(취소도 상태로) · 행 · 보류는 다시 검증 때 갈아 끼우므로 DELETE까지 · 기준본은 추가만. 읽기 전용 SELECT.
 * 값 목록은 @neodb/domain dict-batch.ts와 같다 — worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다.
 * 원본 · 보정본 파일 보존(30일 임시 저장 · 업로드 원본 1년) 정리는 P6.
 */

export const DICT_BATCH_KINDS_DB = ['word', 'domain', 'term', 'code'] as const;
export const DICT_BATCH_MODES_DB = ['roundtrip', 'init'] as const;
export const DICT_BATCH_STATUSES_DB = ['reading', 'ready', 'failed', 'submitted', 'discarded'] as const;
export const DICT_ROW_STATES_DB = ['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as const;
export const DICT_ROW_CHOICES_DB = ['keep', 'file', 'unuse'] as const;
export const DICT_BATCH_HOLD_REASONS_DB = ['waitDiff', 'pre'] as const;
const FILE_TYPES = ['xlsx', 'xls', 'csv'] as const;
const ENCODINGS = ['utf8', 'utf8bom', 'cp949'] as const;

const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 기준본 — 편집용 내려받기 한 번(07 E1 ‘서버 내려받기 기록’). id = domain baselineId(BL-yyyymmdd-hhmm[-꼬리]).
 * ‘파일에서 빠짐’ · 버전 충돌은 이 기록으로만 판정한다(파일 안 정보만으로 판정하지 않음). scope = 내려받을 때의 필터(검색 조건).
 */
export const dictBaselines = intake.table(
  'dict_baselines',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: DICT_BATCH_KINDS_DB }).notNull(),
    scope: jsonb('scope').$type<Record<string, unknown>>().notNull().default({}),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    itemsN: integer('items_n').notNull().default(0),
    fileName: text('file_name').notNull(),
  },
  (t) => [
    foreignKey({ name: 'dict_baselines_by_fk', columns: [t.by], foreignColumns: [users.id] }),
    check('dict_baselines_kind_ck', sql`${t.kind} in ${inList(DICT_BATCH_KINDS_DB)}`),
    check('dict_baselines_id_ck', sql`${t.id} ~ '^BL-[0-9]{8}-[0-9]{4}(-[0-9a-z]{1,8})?$'`),
    index('dict_baselines_by_idx').on(t.by, t.at.desc()),
  ],
);

/** 기준본 항목 — 내려받은 항목 ID · 버전(COPY). 버전 충돌의 3방향 기준 값은 사전 이력(dict 변경 내역)에서 그 버전을 읽는다 */
export const dictBaselineItems = intake.table(
  'dict_baseline_items',
  {
    baselineId: text('baseline_id').notNull(),
    itemId: text('item_id').notNull(),
    ver: integer('ver').notNull(),
  },
  (t) => [
    primaryKey({ name: 'dict_baseline_items_pkey', columns: [t.baselineId, t.itemId] }),
    foreignKey({ name: 'dict_baseline_items_baseline_fk', columns: [t.baselineId], foreignColumns: [dictBaselines.id] }).onDelete('cascade'),
  ],
);

/**
 * 묶음 — 업로드 한 번 = 묶음 하나(07 §4 신청 단위). no = 업로드 번호(UP-yyyy-nnnn — 화면 · 결재 문서 · 알림이 같은 값).
 * 진행률: worker가 rows_done만 올린다(rows_total은 읽기 시작 때). counts = 분류별 행 수(domain DictBatchCounts — 결과 화면 · 이력 · 문서가 같은 값).
 * 입력 지문(§13.7 · 07 §4): file_sha256 + baseline_id + dict_rev + check_ver + fix_rev → token(sha256 — domain dictBatchTokenBody). 신청 때 다르면 409 DICT_BATCH_CHANGED.
 * 이어서 작업: status ready = 임시 저장(expires_at = 30일), last_step = 마지막 단계(1 ~ 6). 보류 다시 검증은 새 묶음(parent_id = 원래 묶음, 원래 묶음 hold_next = 새 묶음).
 * rev = 낙관 잠금(If-Match) — 보정 저장 · 선택 · 신청 · 취소마다 +1. fix_rev = 보정 저장마다 +1(토큰 입력).
 */
export const dictBatches = intake.table(
  'dict_batches',
  {
    id: uuid('id').primaryKey(),
    no: text('no').notNull().unique(),
    kind: text('kind', { enum: DICT_BATCH_KINDS_DB }).notNull(),
    mode: text('mode', { enum: DICT_BATCH_MODES_DB }).notNull().default('roundtrip'),
    status: text('status', { enum: DICT_BATCH_STATUSES_DB }).notNull(),
    rowsTotal: integer('rows_total').notNull().default(0),
    rowsDone: integer('rows_done').notNull().default(0),
    /** domain DictBatchCounts — 판정이 끝나면 채운다 */
    counts: jsonb('counts').$type<Record<string, number>>(),
    /** failed 이유(IMPORT_ISSUE_CODES — FILE_* · HEADER_MISSING · CSV_ENCODING_BROKEN) · 채운 문구 */
    errorCode: text('error_code'),
    errorMsg: text('error_msg'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    fixRev: integer('fix_rev').notNull().default(0),
    by: text('by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** 임시 저장 만료(30일 — 만료 전 알림) */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    lastStep: smallint('last_step').notNull().default(4),
    // 파일(입력 근거 — 불변 키 uploads/<yyyy>/<mm>/<sha256>.<확장자>)
    fileName: text('file_name').notNull(),
    fileKey: text('file_key').notNull(),
    fileSha256: text('file_sha256').notNull(),
    fileBytes: bigint('file_bytes', { mode: 'number' }).notNull(),
    fileType: text('file_type').notNull(),
    /** CSV 판별 결과(utf8 · utf8bom · cp949), xlsx · xls는 null */
    encoding: text('encoding'),
    /** 열 매핑 — @neodb/rules mapHeaders 결과 + 사용자 선택(열 번호 → 키 | null) */
    headerMap: jsonb('header_map').$type<Record<string, unknown>>().notNull().default({}),
    // 기준 · 입력 지문
    baselineId: text('baseline_id'),
    checkVer: integer('check_ver').notNull().default(0),
    dictRev: bigint('dict_rev', { mode: 'number' }).notNull().default(0),
    token: text('token'),
    // 이어서 · 왕복
    parentId: uuid('parent_id'),
    holdNext: uuid('hold_next'),
    /** [신청 바구니로 보내기](MD-38 · DX-16) 건수 */
    basketN: integer('basket_n'),
    /** 반영본을 다시 올려 모두 ‘동일’ = 왕복 완료(07 E4) */
    roundTripAt: timestamp('round_trip_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({ name: 'dict_batches_by_fk', columns: [t.by], foreignColumns: [users.id] }),
    foreignKey({ name: 'dict_batches_baseline_fk', columns: [t.baselineId], foreignColumns: [dictBaselines.id] }),
    foreignKey({ name: 'dict_batches_parent_fk', columns: [t.parentId], foreignColumns: [t.id] }),
    check('dict_batches_kind_ck', sql`${t.kind} in ${inList(DICT_BATCH_KINDS_DB)}`),
    check('dict_batches_mode_ck', sql`${t.mode} in ${inList(DICT_BATCH_MODES_DB)}`),
    check('dict_batches_status_ck', sql`${t.status} in ${inList(DICT_BATCH_STATUSES_DB)}`),
    check('dict_batches_no_ck', sql`${t.no} ~ '^UP-[0-9]{4}-[0-9]{4,}$'`),
    check('dict_batches_rows_ck', sql`${t.rowsTotal} >= 0 and ${t.rowsDone} between 0 and greatest(${t.rowsTotal}, 0)`),
    check('dict_batches_sha256_ck', sql`${t.fileSha256} ~ '^[0-9a-f]{64}$'`),
    check('dict_batches_token_ck', sql`${t.token} is null or ${t.token} ~ '^[0-9a-f]{64}$'`),
    check('dict_batches_bytes_ck', sql`${t.fileBytes} >= 0`),
    check('dict_batches_file_type_ck', sql`${t.fileType} in ${inList(FILE_TYPES)}`),
    check('dict_batches_encoding_ck', sql`(${t.fileType} = 'csv') = (${t.encoding} is not null) and (${t.encoding} is null or ${t.encoding} in ${inList(ENCODINGS)})`),
    check('dict_batches_step_ck', sql`${t.lastStep} between 1 and 6`),
    index('dict_batches_by_idx').on(t.by, t.createdAt.desc()),
    index('dict_batches_status_idx').on(t.status, t.expiresAt),
  ],
);

/**
 * 행 — n = 묶음 안 순번(1부터 — 쪽 커서), r = 파일 행 번호(파일에서 빠진 행은 null). 값 칸은 종류마다 쓰는 것만(domain DICT_ROW_FIELDS — desc는 예약어라 descr).
 * fixed = 화면에서 보정한 칸의 파일 값(‘파일 값 → 보정 값’ — 보정본 · 감사), old = 변경 칸의 현재 사전 값, three = 버전 충돌 3방향, cands = 분해 후보(MD-09), probs = 문제 전부.
 */
export const dictBatchRows = intake.table(
  'dict_batch_rows',
  {
    batchId: uuid('batch_id').notNull(),
    n: integer('n').notNull(),
    r: integer('r'),
    itemId: text('item_id'),
    itemVer: integer('item_ver'),
    name: text('name'),
    abbr: text('abbr'),
    eng: text('eng'),
    dom: text('dom'),
    dg: text('dg'),
    type: text('type'),
    len: text('len'),
    scale: text('scale'),
    descr: text('descr'),
    grp: text('grp'),
    v: text('v'),
    nm: text('nm'),
    ord: text('ord'),
    st: text('st', { enum: DICT_ROW_STATES_DB }).notNull(),
    rule: text('rule'),
    bad: text('bad'),
    why: text('why').notNull().default(''),
    doc: text('doc'),
    warn: text('warn'),
    word: text('word'),
    choice: text('choice', { enum: DICT_ROW_CHOICES_DB }),
    pick: smallint('pick'),
    unuseWhy: text('unuse_why'),
    fixed: jsonb('fixed').$type<Record<string, string>>(),
    old: jsonb('old').$type<Record<string, string>>(),
    three: jsonb('three').$type<Array<Record<string, string>>>(),
    cands: jsonb('cands').$type<string[]>(),
    probs: jsonb('probs').$type<string[]>(),
  },
  (t) => [
    primaryKey({ name: 'dict_batch_rows_pkey', columns: [t.batchId, t.n] }),
    foreignKey({ name: 'dict_batch_rows_batch_fk', columns: [t.batchId], foreignColumns: [dictBatches.id] }).onDelete('cascade'),
    // 'out' = 기준본 범위 밖 행(T-P4-002 · 0035 · BH-excel-import-052 applyScope) — 목록 · 집계 · 신청에 없고 보정본에만 남는다(계약 DictRowState에는 없음)
    check('dict_batch_rows_st_ck', sql`${t.st} in ${inList([...DICT_ROW_STATES_DB, 'out'])}`),
    check('dict_batch_rows_choice_ck', sql`${t.choice} is null or ${t.choice} in ${inList(DICT_ROW_CHOICES_DB)}`),
    check('dict_batch_rows_n_ck', sql`${t.n} >= 1 and (${t.r} is null or ${t.r} >= 1)`),
    check('dict_batch_rows_pick_ck', sql`${t.pick} is null or ${t.pick} >= 0`),
    index('dict_batch_rows_st_idx').on(t.batchId, t.st, t.n),
  ],
);

/**
 * 보류 — 다른 내용 결재 중(waitDiff · wait_doc) · 선행 승인 필요(pre · wait_word, 신청 중이면 wait_doc).
 * 앞선 문서가 끝나면 worker가 wait_doc으로 찾아 [보류 행 다시 검증] 알림(07 E2 ‘자동 재검증 + 알림’). 이어서 묶음을 만들면 released_at · next_batch_id.
 * wait_doc은 appr.documents id(참조 키 없음 — intake ↔ appr 순환 참조를 피한다, 문서는 지우지 않는다).
 */
export const dictBatchHolds = intake.table(
  'dict_batch_holds',
  {
    batchId: uuid('batch_id').notNull(),
    n: integer('n').notNull(),
    reason: text('reason', { enum: DICT_BATCH_HOLD_REASONS_DB }).notNull(),
    waitDoc: text('wait_doc'),
    waitWord: text('wait_word'),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    nextBatchId: uuid('next_batch_id'),
  },
  (t) => [
    primaryKey({ name: 'dict_batch_holds_pkey', columns: [t.batchId, t.n] }),
    foreignKey({ name: 'dict_batch_holds_row_fk', columns: [t.batchId, t.n], foreignColumns: [dictBatchRows.batchId, dictBatchRows.n] }).onDelete('cascade'),
    foreignKey({ name: 'dict_batch_holds_next_fk', columns: [t.nextBatchId], foreignColumns: [dictBatches.id] }),
    check('dict_batch_holds_reason_ck', sql`${t.reason} in ${inList(DICT_BATCH_HOLD_REASONS_DB)}`),
    check('dict_batch_holds_wait_ck', sql`(${t.reason} = 'waitDiff' and ${t.waitDoc} is not null) or (${t.reason} = 'pre' and ${t.waitWord} is not null)`),
    index('dict_batch_holds_doc_idx').on(t.waitDoc).where(sql`${t.releasedAt} is null`),
  ],
);
