import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from './schema.js';
import { areas } from './schema-catalog.js';
import { commonEditions, dict } from './schema-dict.js';
import { intake } from './schema-intake-ns.js';

// model 스키마 이름만 다시 잡는다(schema-phys-basis와 같은 이유 — 순환 import에서 평가 중인 값을 즉시 쓰지 않게).
const model = pgSchema('model');

/**
 * T-P3-601 — 공통표준 새 판 올리기(SC-18 · FB-6)와 용어 자동분석의 저장한 분석(SC-35).
 *   intake.common_batches(올리기 한 번) · common_batch_rows(지금 판과 다른 행) · dict.edition_items(판마다 보관한 공통 항목 — 추가만) · model.term_drafts(만든 사람만)
 * 값 목록은 @neodb/domain common-edition.ts와 같다 — worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다.
 */
export const COMMON_BATCH_STATUSES_DB = ['reading', 'ready', 'failed', 'submitted', 'discarded'] as const;
export const COMMON_APPLY_STATES_DB = ['none', 'queued', 'running', 'failed', 'done'] as const;
export const COMMON_KINDS_DB = ['word', 'domain', 'term', 'code'] as const;
export const COMMON_CHANGES_DB = ['add', 'change', 'retire'] as const;

const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 올리기 한 번. 읽기 · 비교는 worker가 한다 — 작업은 (id, rev)를 들고 가고, status가 reading이고 rev가 같을 때만 쓴다(낡은 작업 막기 — dict_batches와 같은 방식).
 * rev = 낙관 잠금(If-Match) — 고르기 · 보완 · 신청 · 취소마다 + 1. token = 신청 때 견줄 입력 지문(파일 · 사전 세대 · 지금 판).
 * 반영도 worker: 최종 승인 트랜잭션이 apply_state queued · apply_run + 1을 쓰고, 작업은 apply_run이 같을 때만 쓴다(묶음 행 FOR UPDATE).
 */
export const commonBatches = intake.table(
  'common_batches',
  {
    id: uuid('id').primaryKey(),
    /** CE-yyyy-nnnn — 시퀀스 intake.common_batch_no_seq */
    no: text('no').notNull().unique(),
    status: text('status', { enum: COMMON_BATCH_STATUSES_DB }).notNull(),
    /** 올리는 판(2026.05) · 견준 지금 판(사전이 비어 있었으면 null) · 제정차수(신청할 때 정한다) */
    ver: text('ver').notNull(),
    baseVer: text('base_ver').references(() => commonEditions.ver),
    round: integer('round'),
    rowsTotal: integer('rows_total').notNull().default(0),
    rowsDone: integer('rows_done').notNull().default(0),
    /** domain CommonCounts */
    counts: jsonb('counts').$type<Record<string, number>>(),
    errorCode: text('error_code'),
    errorMsg: text('error_msg'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    by: text('by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    fileName: text('file_name').notNull(),
    fileKey: text('file_key').notNull(),
    fileSha256: text('file_sha256').notNull(),
    fileBytes: bigint('file_bytes', { mode: 'number' }).notNull(),
    dictRev: bigint('dict_rev', { mode: 'number' }).notNull().default(0),
    token: text('token'),
    applyState: text('apply_state', { enum: COMMON_APPLY_STATES_DB }).notNull().default('none'),
    applyRun: integer('apply_run').notNull().default(0),
    applyDone: integer('apply_done').notNull().default(0),
    applyError: text('apply_error'),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({ name: 'common_batches_by_fk', columns: [t.by], foreignColumns: [users.id] }),
    check('common_batches_status_ck', sql`${t.status} in ${list(COMMON_BATCH_STATUSES_DB)}`),
    check('common_batches_no_ck', sql`${t.no} ~ '^CE-[0-9]{4}-[0-9]{4,}$'`),
    check('common_batches_ver_ck', sql`${t.ver} ~ '^[0-9]{4}[.](0[1-9]|1[0-2])$' and (${t.baseVer} is null or ${t.baseVer} < ${t.ver})`),
    check('common_batches_rows_ck', sql`${t.rowsDone} between 0 and ${t.rowsTotal} and ${t.rev} >= 1 and ${t.applyRun} >= 0 and ${t.applyDone} >= 0`),
    check('common_batches_hash_ck', sql`${t.fileSha256} ~ '^[0-9a-f]{64}$' and (${t.token} is null or ${t.token} ~ '^[0-9a-f]{64}$') and ${t.fileBytes} >= 0`),
    check('common_batches_submit_ck', sql`(${t.status} = 'submitted') = (${t.submittedAt} is not null) and (${t.status} <> 'submitted' or (${t.round} is not null and ${t.round} >= 1 and ${t.token} is not null))`),
    check(
      'common_batches_apply_ck',
      sql`${t.applyState} in ${list(COMMON_APPLY_STATES_DB)} and (${t.applyState} = 'none' or ${t.status} = 'submitted') and (${t.applyState} = 'done') = (${t.appliedAt} is not null) and (${t.applyState} = 'failed') = (${t.applyError} is not null)`,
    ),
    index('common_batches_by_idx').on(t.by, t.createdAt.desc()),
    index('common_batches_status_idx').on(t.status, t.expiresAt),
  ],
);

/** 지금 판과 다른 행(domain CommonDiffRow + 충돌 검토 + 고름). 다시 읽으면 갈아 끼운다(COPY) */
export const commonBatchRows = intake.table(
  'common_batch_rows',
  {
    batchId: uuid('batch_id').notNull(),
    n: integer('n').notNull(),
    key: text('key').notNull(),
    change: text('change', { enum: COMMON_CHANGES_DB }).notNull(),
    kind: text('kind', { enum: COMMON_KINDS_DB }).notNull(),
    name: text('name').notNull(),
    abbr: text('abbr').notNull().default(''),
    itemId: text('item_id'),
    itemVer: integer('item_ver'),
    missing: boolean('missing').notNull().default(false),
    /** 소관기관 원본 보완(코드값) */
    supplement: boolean('supplement').notNull().default(false),
    fields: jsonb('fields').$type<Record<string, unknown>>().notNull().default({}),
    values: jsonb('values').$type<Record<string, unknown>>().notNull().default({}),
    /** domain CommonIssue[] — 모델 곳 수(uses)는 저장하지 않는다. 응답 때 보는 사람의 범위로 세어 rules commonSeen으로 더한다(R-28) */
    issues: jsonb('issues').$type<unknown[]>().notNull().default([]),
    level: text('level', { enum: ['block', 'warn'] }),
    picked: boolean('picked').notNull(),
  },
  (t) => [
    primaryKey({ name: 'common_batch_rows_pkey', columns: [t.batchId, t.n] }),
    foreignKey({ name: 'common_batch_rows_batch_fk', columns: [t.batchId], foreignColumns: [commonBatches.id] }).onDelete('cascade'),
    uniqueIndex('common_batch_rows_key_uq').on(t.batchId, t.key),
    index('common_batch_rows_pick_idx').on(t.batchId, t.n).where(sql`${t.picked}`),
    check('common_batch_rows_list_ck', sql`${t.change} in ${list(COMMON_CHANGES_DB)} and ${t.kind} in ${list(COMMON_KINDS_DB)} and ${t.n} >= 1 and (${t.level} is null or ${t.level} in ('block', 'warn'))`),
    check('common_batch_rows_ref_ck', sql`(${t.change} = 'add') = (${t.itemId} is null) and (${t.itemId} is null) = (${t.itemVer} is null) and (not ${t.missing} or ${t.change} = 'retire') and (not ${t.supplement} or ${t.kind} = 'code')`),
    // 기관 항목과 충돌한 행은 고를 수 없다(BH-std-common-038)
    check('common_batch_rows_pick_ck', sql`not (${t.picked} and ${t.level} is not distinct from 'block')`),
  ],
);

/**
 * 판 보관(FB-6) — 판마다 그때의 공통 항목 전부. 함수 dict.archive_edition(판)만 넣고(시드 · 업그레이드 · worker 반영 — 앱 계정은 읽기만), 고치기 · 지우기는 트리거가 막는다.
 * data = domain COMMON_VALUE_KEYS의 값(코드는 values = 코드값 목록).
 */
export const editionItems = dict.table(
  'edition_items',
  {
    editionVer: text('edition_ver').notNull(),
    kind: text('kind', { enum: COMMON_KINDS_DB }).notNull(),
    itemId: text('item_id').notNull(),
    name: text('name').notNull(),
    abbr: text('abbr').notNull(),
    retired: boolean('retired').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ name: 'edition_items_pkey', columns: [t.editionVer, t.kind, t.itemId] }),
    foreignKey({ name: 'edition_items_edition_fk', columns: [t.editionVer], foreignColumns: [commonEditions.ver] }),
    check('edition_items_kind_ck', sql`${t.kind} in ${list(COMMON_KINDS_DB)}`),
    index('edition_items_name_idx').on(t.editionVer, t.kind, t.name, t.itemId),
  ],
);

/**
 * 저장한 용어 분석(SC-35) — 사용자 · 업무 영역마다 하나. body = domain TermDraft(항목은 id로만 — 이름을 두지 않는다, R-28).
 * 만든 사람만 읽는다. 볼 수 없게 된 영역의 것은 읽을 때 지우고, 영역 · 계정이 지워지면 함께 지워진다.
 */
export const termDrafts = model.table(
  'term_drafts',
  {
    userId: text('user_id').notNull(),
    areaId: uuid('area_id').notNull(),
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'term_drafts_pkey', columns: [t.userId, t.areaId] }),
    foreignKey({ name: 'term_drafts_user_fk', columns: [t.userId], foreignColumns: [users.id] }).onDelete('cascade'),
    foreignKey({ name: 'term_drafts_area_fk', columns: [t.areaId], foreignColumns: [areas.id] }).onDelete('cascade'),
    check('term_drafts_body_ck', sql`jsonb_typeof(${t.body}) = 'object' and ${t.body}->>'v' is not distinct from '2' and ${t.rev} >= 1`),
    index('term_drafts_saved_idx').on(t.savedAt),
  ],
);
