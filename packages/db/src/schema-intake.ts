import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, jsonb, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { intake } from './schema-intake-ns.js';
import { users } from './schema.js';
import { areas } from './schema-catalog.js';
import { changeBatches } from './schema-model-store.js';

/**
 * T-P2-301 — 가져오기(intake) 스키마(설계 §4.2 131줄 · §5.4 · §13.7). W1은 엑셀 정의서 가져오기 표 3개:
 * batches(묶음 + 입력 근거 고정) · batch_issues(문제 탭 · 검사 결과 파일) · model_drafts(파일 중립 모델 초안 · 추가 계획).
 * 사전 엑셀 일괄 · 후보 큐 표(batch_rows · baselines · candidates · candidate_locations)는 P3.
 * 권한(마이그레이션 0008): 앱은 묶음 DELETE 없음(버리기도 상태로), 문제 · 초안은 다시 판정 때 갈아 끼우므로 DELETE까지. 읽기 전용 SELECT. 백업 역할 없음.
 * 값 목록은 @neodb/domain(INTAKE_* · IMPORT_*)과 같다 — worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다(schema-model-store와 같은 이유).
 */
export { intake };

/** dbcat — DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-208 C3-5 · 0044): file_name ‘DB 카탈로그 <판>’ · file_key ‘dbcat-snapshot/<판 id>’ · file_sha256 = 계획 서명 */
export const INTAKE_BATCH_KINDS_DB = ['model_def', 'ddl', 'dbcat'] as const;
/** DDL 묶음의 방언(T-P5-101) — domain DDL_DIALECTS(= catalog DBMS 4종) */
export const DDL_DIALECTS_DB = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const;
export const INTAKE_STATUSES_DB = ['reading', 'ready', 'failed', 'applying', 'applied', 'discarded', 'undone'] as const;
export const IMPORT_TARGETS_DB = ['new_area', 'existing_area'] as const;
export const IMPORT_ISSUE_LEVELS_DB = ['err', 'excluded', 'skip', 'warn'] as const;

const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 가져오기 묶음 — 파일 하나 올리기 한 번. 대상 기본 new_area.
 * area_id: 기존 영역 = 올릴 때, 새 영역 = 적용 때 채움(F-025: 새 영역 가져오기 취소는 영역을 ‘삭제됨(30일 보관)’으로 둘 뿐 id를 다시 쓰지 않는다 —
 * 다시 올리면 새 묶음 · 새 영역 id). 영역 영구 삭제(30일 보관 뒤 worker — model_versions · change_batches cascade)를 막지 않도록
 * area_id · change_batch_id는 ON DELETE SET NULL — 입력 근거 행은 남는다(업로드 원본 1년 보존 정리는 P6). 입력 근거(§13.7): 파일 이름 · 불변 저장 키 · 해시 · 크기 · 기준 버전 (ver, seq) · 판정 근거 · 사용자 선택.
 * 적용 직전 다시 판정해 계획이 같으면 seq가 움직였어도 적용, 다르면 IMPORT_PLAN_CHANGED(26 §8-1 · R2-07). rev = 낙관 잠금(If-Match).
 */
export const intakeBatches = intake.table(
  'batches',
  {
    id: uuid('id').primaryKey(),
    kind: text('kind', { enum: INTAKE_BATCH_KINDS_DB }).notNull(),
    systemCode: text('system_code').notNull(),
    target: text('target', { enum: IMPORT_TARGETS_DB }).notNull().default('new_area'),
    areaId: uuid('area_id'),
    /** 새 영역 이름 — target = new_area이면 필수(1 ~ 100자, areas_name_ck와 같음) */
    areaName: text('area_name'),
    status: text('status', { enum: INTAKE_STATUSES_DB }).notNull(),
    progress: smallint('progress').notNull().default(0),
    /** failed 이유(ERROR_CODES 또는 IMPORT_ISSUE_CODES) */
    errorCode: text('error_code'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    by: text('by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    changeBatchId: uuid('change_batch_id').unique(),
    // 입력 근거 고정(§13.7)
    fileName: text('file_name').notNull(),
    /** uploads/<yyyy>/<mm>/<sha256>.xlsx(인프라 03 §6.2 — domain uploadFileKey) */
    fileKey: text('file_key').notNull(),
    fileSha256: text('file_sha256').notNull(),
    fileBytes: bigint('file_bytes', { mode: 'number' }).notNull(),
    /** 대상 작업본의 (ver, seq) — 새 영역은 null */
    baseVer: integer('base_ver'),
    baseSeq: bigint('base_seq', { mode: 'number' }),
    /** domain ImportBasis */
    basis: jsonb('basis').$type<Record<string, unknown>>().notNull().default({}),
    /** domain ImportChoices */
    choices: jsonb('choices').$type<Record<string, unknown>>().notNull().default({}),
    /** DDL 묶음(kind ddl)의 방언 — 입력 근거(같은 본문도 방언에 따라 다르게 읽힘). 엑셀은 null(T-P5-101 · 0043) */
    dbms: text('dbms', { enum: DDL_DIALECTS_DB }),
  },
  (t) => [
    // system_code → catalog.systems: 외래 키가 아니라 트리거 intake.batches_system_exists(넣거나 바꿀 때만 — 오류는 같은 23503 batches_system_fk).
    // 시스템을 영구 삭제(30일 보관 뒤)해도 묶음은 원래 코드를 이력으로 남긴다(F-385 · T-P6-101 0047). 코드는 예약(reserved_system_codes)으로 다시 쓰이지 않는다
    foreignKey({ name: 'batches_area_fk', columns: [t.areaId], foreignColumns: [areas.id] }).onDelete('set null'),
    foreignKey({ name: 'batches_by_fk', columns: [t.by], foreignColumns: [users.id] }),
    foreignKey({ name: 'batches_change_batch_fk', columns: [t.changeBatchId], foreignColumns: [changeBatches.id] }).onDelete('set null'),
    check('batches_kind_ck', sql`${t.kind} in ${inList(INTAKE_BATCH_KINDS_DB)}`),
    check('batches_dbms_ck', sql`(${t.dbms} is null or ${t.dbms} in ${inList(DDL_DIALECTS_DB)}) and (${t.kind} <> 'ddl' or ${t.dbms} is not null)`),
    check('batches_target_ck', sql`${t.target} in ${inList(IMPORT_TARGETS_DB)}`),
    check('batches_status_ck', sql`${t.status} in ${inList(INTAKE_STATUSES_DB)}`),
    check('batches_progress_ck', sql`${t.progress} between 0 and 100`),
    check('batches_area_name_ck', sql`(${t.target} <> 'new_area' or ${t.areaName} is not null) and (${t.areaName} is null or length(btrim(${t.areaName})) between 1 and 100)`),
    check('batches_sha256_ck', sql`${t.fileSha256} ~ '^[0-9a-f]{64}$'`),
    check('batches_bytes_ck', sql`${t.fileBytes} >= 0`),
    index('batches_system_idx').on(t.systemCode, t.createdAt.desc()),
    index('batches_area_idx').on(t.areaId, t.createdAt.desc()),
  ],
);

/**
 * 문제 — 문제 탭 · 검사 결과 파일. n = 묶음 안 순번(1부터). whole = 파일 자체 오류 · 시스템 테이블명 유일(전체 막음, 26 §8-3).
 * code = domain IMPORT_ISSUE_CODES, msg = 채운 문구(목업 그대로), params = 자리표시 값. table_phys = 그 문제가 막는 테이블(행 단위 오류).
 * F-026: 테이블을 가리지 못한 오류(table_phys null)도 이 표에 남는다 — 이력 · 결과 파일이 이 표를 읽는다.
 */
export const intakeBatchIssues = intake.table(
  'batch_issues',
  {
    batchId: uuid('batch_id').notNull(),
    n: integer('n').notNull(),
    lv: text('lv', { enum: IMPORT_ISSUE_LEVELS_DB }).notNull(),
    whole: boolean('whole').notNull().default(false),
    sheet: text('sheet').notNull().default(''),
    row: integer('row').notNull().default(0),
    col: text('col').notNull().default(''),
    code: text('code').notNull(),
    msg: text('msg').notNull(),
    params: jsonb('params').$type<Record<string, unknown>>(),
    tablePhys: text('table_phys'),
  },
  (t) => [
    primaryKey({ name: 'batch_issues_pkey', columns: [t.batchId, t.n] }),
    foreignKey({ name: 'batch_issues_batch_fk', columns: [t.batchId], foreignColumns: [intakeBatches.id] }).onDelete('cascade'),
    check('batch_issues_lv_ck', sql`${t.lv} in ${inList(IMPORT_ISSUE_LEVELS_DB)}`),
    check('batch_issues_n_ck', sql`${t.n} >= 1`),
    index('batch_issues_lv_idx').on(t.batchId, t.lv, t.n),
  ],
);

/**
 * 모델 초안 — 파일 중립 모양(domain ModelDefDraft — model-doc 모양이 아님, 안정 id는 적용 때 발급) + 추가 계획(ModelDefPlan).
 * plan_seq = 계획을 계산한 작업본 seq(새 영역은 0). 다시 판정하면 행을 갈아 끼운다.
 */
export const intakeModelDrafts = intake.table(
  'model_drafts',
  {
    batchId: uuid('batch_id').primaryKey(),
    draftVer: integer('draft_ver').notNull(),
    draft: jsonb('draft').$type<Record<string, unknown>>().notNull(),
    plan: jsonb('plan').$type<Record<string, unknown>>().notNull(),
    planSeq: bigint('plan_seq', { mode: 'number' }).notNull(),
    plannedAt: timestamp('planned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'model_drafts_batch_fk', columns: [t.batchId], foreignColumns: [intakeBatches.id] }).onDelete('cascade'),
    check('model_drafts_ver_ck', sql`${t.draftVer} >= 1`),
    check('model_drafts_plan_seq_ck', sql`${t.planSeq} >= 0`),
  ],
);
