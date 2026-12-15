import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/**
 * dbcat 스키마(T-P5-202 · 0041) — DB 카탈로그 C1 · C2. 설계 01 §3 · §4(dbcat 절) · 계획 02-db-catalog-plan §4 · 03-c1-contract §2 · 05-c2-contract §2.
 * `catalog`(시스템 · 업무 영역)와 헷갈리지 않게 새 모듈 이름은 dbcat. dbcat은 자기 표만 쓴다 — 모델 · 사전 값은 다른 모듈 서비스로 읽는다.
 *
 * - 원천(sources)은 시스템과 묶이지만 catalog.systems 외래 키를 걸지 않는다 — 시스템을 영구 삭제해도 원천 · 판은 보관(CAT-9).
 *   그 코드의 원천이 남아 있으면 catalog.reserved_system_codes 행을 지우지 못한다(트리거 dbcat.code_held — 옛 판이 같은 코드의 새 시스템에 붙지 않게).
 * - 판(snapshots)과 판 행(snap_*) · 실행(match_runs · *_items)은 **불변** — 앱 계정은 SELECT · INSERT만(GRANT), 소유 계정도 트리거 dbcat.no_change가 UPDATE · DELETE를 막는다.
 * - 이름(스키마 · 테이블 · 컬럼 · 제약)은 원래 철자 그대로(R-05 · V1-03 — 대소문자 · 앞뒤 공백 보존). 모델과 맞출 대문자 키는 domain dbcatMatch가 그때 만든다.
 * 값 목록은 @neodb/domain dbcat.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인).
 */
export const dbcat = pgSchema('dbcat');

/** 환경 코드 — domain DBCAT_ENV_CODES 값(운영 OP · 검증 QA · 개발 DV) */
export const DBCAT_ENV_CODES_DB = ['OP', 'QA', 'DV'] as const;
/** 원천 상태 — 사용(active) · 수집 중지(stopped) = domain DBCAT_SOURCE_STATUSES ‘사용’ · ‘중지’ */
export const DBCAT_SOURCE_STATUSES_DB = ['active', 'stopped'] as const;
export const DBCAT_DBMS_DB = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const;
/** 수집 방식 — 파일(C1) · DDL 파일(C3) · 접속(C4) */
export const DBCAT_METHODS_DB = ['file', 'ddl', 'conn'] as const;
/** 판 형식 — domain DBCAT_SNAPSHOT_FMTS(파일 · 접속 판 v1, DDL 판 ddl — C3 §2-3) */
export const DBCAT_SNAPSHOT_FMTS_DB = ['v1', 'ddl'] as const;
export const DBCAT_TABLE_TYPES_DB = ['TABLE', 'VIEW', 'MVIEW'] as const;
export const DBCAT_CONS_TYPES_DB = ['P', 'U', 'R', 'C'] as const;
export const DBCAT_RUN_KINDS_DB = ['match', 'conform'] as const;
export const DBCAT_BASES_DB = ['conf', 'work'] as const;
export const DBCAT_MATCH_KINDS_DB = ['same', 'diff', 'model', 'db', 'ex'] as const;
export const DBCAT_CONFORM_STATUSES_DB = ['ok', 'dom', 'term', 'word', 'ex'] as const;
/** 미리보기 상태 — 읽는 중(엑셀은 worker) · 판정 끝 · 읽기 실패 */
export const DBCAT_PREVIEW_STATUSES_DB = ['reading', 'ready', 'failed'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 수집 원천 — 시스템 × 환경 하나(id = SRC-<시스템>-<OP|QA|DV>). DBMS는 만들 때 시스템 DBMS로 정하고 바꾸지 않는다(트리거 dbcat.sources_fixed).
 * 바꿀 수 있는 칸 = 스키마 · 상태 · 제외 규칙(ex — 없으면 domain DBCAT_EX_DEFAULT) · rev · 수정자. 지우지 않는다.
 */
export const dbcatSources = dbcat.table(
  'sources',
  {
    id: text('id').primaryKey(),
    systemCode: text('system_code').notNull(),
    env: text('env', { enum: DBCAT_ENV_CODES_DB }).notNull(),
    dbms: text('dbms', { enum: DBCAT_DBMS_DB }).notNull(),
    /** 대상 스키마(DBMS 규칙으로 다듬은 값, domain dbcatCheckSchemas) — 순서 = 모델 비교의 스키마 우선순위(C2X-02) */
    schemas: text('schemas').array().notNull(),
    status: text('status', { enum: DBCAT_SOURCE_STATUSES_DB }).notNull().default('active'),
    method: text('method', { enum: DBCAT_METHODS_DB }).notNull().default('file'),
    /** 비교 제외 규칙 { tables: [패턴], cols: [컬럼], views } — null = 기본값(CAT-12) */
    ex: jsonb('ex'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
    /**
     * 보관 사본(T-P5-208 C3-6 · F-036 · 0044) — 시스템을 영구 삭제하면(catalog.reserved_system_codes에 행이 생김) 트리거 dbcat.source_archive가
     * 그 시스템 이름 · 영구 삭제일을 적는다. 시스템 행이 사라져도 보관 화면에 이름을 보이기 위해. 한 번 적으면 바꾸지 않는다(sources_fixed). 둘 다 있거나 둘 다 없다.
     */
    sysNameSnapshot: text('sys_name_snapshot'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('sources_sys_env_uq').on(t.systemCode, t.env),
    check('sources_arch_ck', sql`(${t.sysNameSnapshot} is null) = (${t.archivedAt} is null) and (${t.sysNameSnapshot} is null or btrim(${t.sysNameSnapshot}) <> '')`),
    check('sources_code_ck', sql`${t.systemCode} ~ '^[A-Z][A-Z0-9]{1,9}$'`),
    check('sources_id_ck', sql`${t.id} = 'SRC-' || ${t.systemCode} || '-' || ${t.env}`),
    check('sources_env_ck', sql`${t.env} in ${list(DBCAT_ENV_CODES_DB)}`),
    check('sources_dbms_ck', sql`${t.dbms} in ${list(DBCAT_DBMS_DB)}`),
    check('sources_status_ck', sql`${t.status} in ${list(DBCAT_SOURCE_STATUSES_DB)}`),
    check('sources_method_ck', sql`${t.method} in ${list(DBCAT_METHODS_DB)}`),
    check('sources_schemas_ck', sql`cardinality(${t.schemas}) between 1 and 50 and array_position(${t.schemas}, null) is null`),
    check('sources_ex_ck', sql`${t.ex} is null or jsonb_typeof(${t.ex}) = 'object'`),
  ],
);

/**
 * 미리보기(저장하지 않은 읽기 결과, 계약 dbcatCreatePreview) — 판이 아니라서 **바뀌고 지워진다**(상태 · 결과를 worker가 채우고, [취소] · 만료 1시간이면 지움).
 * files = [{ name, size, sha256, key(uploads/<yyyy>/<mm>/<sha256>.<csv|xlsx>) }] · result = { ok, blocks, warns, counts, kinds, prevSnapshotId, diff }(ready 전 null)
 * · data = 판정이 끝난 판 행(domain DbcatData — 판 저장이 이것을 넣는다, ready 전 null). fingerprint = 만든 때의 원천 지문(R-04 — 저장 때 다시 대조).
 */
export const dbcatPreviews = dbcat.table(
  'previews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: text('source_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    status: text('status', { enum: DBCAT_PREVIEW_STATUSES_DB }).notNull(),
    files: jsonb('files').notNull(),
    result: jsonb('result'),
    data: jsonb('data'),
    /** failed 이유(ERROR_CODES 또는 읽기 오류 글) */
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    foreignKey({ name: 'previews_source_fk', columns: [t.sourceId], foreignColumns: [dbcatSources.id] }),
    index('previews_expires_ix').on(t.expiresAt),
    check('previews_status_ck', sql`${t.status} in ${list(DBCAT_PREVIEW_STATUSES_DB)}`),
    check('previews_ready_ck', sql`${t.status} <> 'ready' or (${t.result} is not null and ${t.data} is not null)`),
    check('previews_files_ck', sql`jsonb_typeof(${t.files}) = 'array' and jsonb_array_length(${t.files}) between 1 and 10`),
  ],
);

/**
 * 판(스냅샷) — 불변. id = CAT-<원천 꼬리>-<seq>(domain dbcatSnapshotId), 원천마다 seq 1부터.
 * files = [{ name, size, hash(sha256) }] · counts = { t, c, k } · warns = 저장 때 경고 글 목록(domain dbcatWarnText) · fingerprint = 미리보기 묶음 지문(R-04).
 */
export const dbcatSnapshots = dbcat.table(
  'snapshots',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id').notNull(),
    seq: integer('seq').notNull(),
    method: text('method', { enum: DBCAT_METHODS_DB }).notNull().default('file'),
    fmt: text('fmt', { enum: DBCAT_SNAPSHOT_FMTS_DB }).notNull().default('v1'),
    fingerprint: text('fingerprint').notNull(),
    files: jsonb('files').notNull(),
    counts: jsonb('counts').notNull(),
    warns: jsonb('warns').notNull().default(sql`'[]'::jsonb`),
    collectedAt: timestamp('collected_at', { withTimezone: true }).notNull().defaultNow(),
    collectedBy: text('collected_by'),
  },
  (t) => [
    foreignKey({ name: 'snapshots_source_fk', columns: [t.sourceId], foreignColumns: [dbcatSources.id] }),
    uniqueIndex('snapshots_source_seq_uq').on(t.sourceId, t.seq),
    check('snapshots_seq_ck', sql`${t.seq} > 0`),
    check('snapshots_method_ck', sql`${t.method} in ${list(DBCAT_METHODS_DB)}`),
    check('snapshots_fmt_ck', sql`${t.fmt} in ${list(DBCAT_SNAPSHOT_FMTS_DB)} and (${t.method} = 'ddl') = (${t.fmt} = 'ddl')`),
    check('snapshots_json_ck', sql`jsonb_typeof(${t.files}) = 'array' and jsonb_typeof(${t.counts}) = 'object' and jsonb_typeof(${t.warns}) = 'array'`),
  ],
);

/** 판 테이블(domain DbcatTable) — 키 = 판 · 스키마 · 테이블(원래 철자) */
export const dbcatSnapTables = dbcat.table(
  'snap_tables',
  {
    snapshotId: text('snapshot_id').notNull(),
    schemaName: text('schema_name').notNull(),
    tableName: text('table_name').notNull(),
    tableType: text('table_type', { enum: DBCAT_TABLE_TYPES_DB }).notNull().default('TABLE'),
    comments: text('comments').notNull().default(''),
    numRows: bigint('num_rows', { mode: 'number' }),
    lastAnalyzed: text('last_analyzed').notNull().default(''),
    partitioned: text('partitioned').notNull().default('N'),
  },
  (t) => [
    primaryKey({ name: 'snap_tables_pk', columns: [t.snapshotId, t.schemaName, t.tableName] }),
    foreignKey({ name: 'snap_tables_snapshot_fk', columns: [t.snapshotId], foreignColumns: [dbcatSnapshots.id] }),
    check('snap_tables_type_ck', sql`${t.tableType} in ${list(DBCAT_TABLE_TYPES_DB)}`),
    check('snap_tables_pt_ck', sql`${t.partitioned} in ('Y', 'N')`),
  ],
);

/** 판 컬럼(domain DbcatColumn) — 키 = 판 · 스키마 · 테이블 · 컬럼(원래 철자) */
export const dbcatSnapColumns = dbcat.table(
  'snap_columns',
  {
    snapshotId: text('snapshot_id').notNull(),
    schemaName: text('schema_name').notNull(),
    tableName: text('table_name').notNull(),
    columnName: text('column_name').notNull(),
    columnId: integer('column_id'),
    dataType: text('data_type').notNull(),
    dataLength: bigint('data_length', { mode: 'number' }),
    charUsed: text('char_used').notNull().default(''),
    dataPrecision: integer('data_precision'),
    dataScale: integer('data_scale'),
    nullable: text('nullable').notNull().default('Y'),
    dataDefault: text('data_default').notNull().default(''),
    comments: text('comments').notNull().default(''),
  },
  (t) => [
    primaryKey({ name: 'snap_columns_pk', columns: [t.snapshotId, t.schemaName, t.tableName, t.columnName] }),
    foreignKey({ name: 'snap_columns_table_fk', columns: [t.snapshotId, t.schemaName, t.tableName], foreignColumns: [dbcatSnapTables.snapshotId, dbcatSnapTables.schemaName, dbcatSnapTables.tableName] }),
    check('snap_columns_nullable_ck', sql`${t.nullable} in ('Y', 'N')`),
  ],
);

/** 판 제약(domain DbcatCons) — 제약 한 개의 컬럼마다 한 행. 키 = 판 · 스키마 · 테이블 · 제약 이름 · 컬럼 */
export const dbcatSnapConstraints = dbcat.table(
  'snap_constraints',
  {
    snapshotId: text('snapshot_id').notNull(),
    schemaName: text('schema_name').notNull(),
    tableName: text('table_name').notNull(),
    constraintName: text('constraint_name').notNull(),
    columnName: text('column_name').notNull(),
    constraintType: text('constraint_type', { enum: DBCAT_CONS_TYPES_DB }).notNull(),
    position: integer('position').notNull().default(1),
    rSchemaName: text('r_schema_name').notNull().default(''),
    rTableName: text('r_table_name').notNull().default(''),
    rColumnName: text('r_column_name').notNull().default(''),
    deleteRule: text('delete_rule').notNull().default(''),
  },
  (t) => [
    primaryKey({ name: 'snap_constraints_pk', columns: [t.snapshotId, t.schemaName, t.tableName, t.constraintName, t.columnName] }),
    foreignKey({ name: 'snap_constraints_table_fk', columns: [t.snapshotId, t.schemaName, t.tableName], foreignColumns: [dbcatSnapTables.snapshotId, dbcatSnapTables.schemaName, dbcatSnapTables.tableName] }),
    check('snap_constraints_type_ck', sql`${t.constraintType} in ${list(DBCAT_CONS_TYPES_DB)}`),
  ],
);

/**
 * 비교 · 준수 실행(05-c2-contract §2 — 제품은 실행 단위로 남긴다) — 판 × 기준(모델 버전 · 사전 세대) × 제외 규칙. 불변.
 * kind = match(basis 필수, basis_detail = 영역 · 버전 · 실제 기준 글) · conform(basis 없음, basis_detail = 사전 세대). summary = 일치율 · 준수율 · 건수.
 * input_key = 재사용 키(domain dbcatMatchRunKey — 요청 기준 × 제외 규칙 rev × 영역마다 실제 비교본 · 버전 · 작업본 변경 시퀀스 / dbcatConformRunKey).
 * (snapshot_id, kind, input_key) 하나 — 같은 입력은 이 행을 다시 쓰고, 작업본을 더 고치면(seq) 새 실행(TP5202-03).
 * 유일 색인은 키 전체가 아니라 input_hash(= dbcat.run_key_hash(input_key), sha256 hex · DB가 계산하는 생성 열)에 건다 — 영역이 많으면 키가 B-tree 행 크기 제한을 넘는다(수정 2 TP5202-09).
 */
export const dbcatMatchRuns = dbcat.table(
  'match_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    snapshotId: text('snapshot_id').notNull(),
    kind: text('kind', { enum: DBCAT_RUN_KINDS_DB }).notNull(),
    basis: text('basis', { enum: DBCAT_BASES_DB }),
    ex: jsonb('ex').notNull(),
    basisDetail: jsonb('basis_detail').notNull().default(sql`'{}'::jsonb`),
    inputKey: text('input_key').notNull(),
    inputHash: text('input_hash').notNull().generatedAlwaysAs(sql`dbcat.run_key_hash(input_key)`),
    summary: jsonb('summary').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
  },
  (t) => [
    foreignKey({ name: 'match_runs_snapshot_fk', columns: [t.snapshotId], foreignColumns: [dbcatSnapshots.id] }),
    index('match_runs_snapshot_ix').on(t.snapshotId, t.kind, t.createdAt),
    uniqueIndex('match_runs_input_uq').on(t.snapshotId, t.kind, t.inputHash),
    check('match_runs_kind_ck', sql`${t.kind} in ${list(DBCAT_RUN_KINDS_DB)}`),
    check('match_runs_input_ck', sql`split_part(${t.inputKey}, '|', 1) = ${t.kind} and length(${t.inputKey}) between 8 and 262144`),
    check('match_runs_basis_ck', sql`(${t.kind} = 'match' and ${t.basis} is not null and ${t.basis} in ${list(DBCAT_BASES_DB)}) or (${t.kind} = 'conform' and ${t.basis} is null)`),
  ],
);

/** 비교 항목(match 실행의 컬럼 행) — 구분 · 다른 항목. 이름은 판 철자(DB에만 · 짝) 또는 모델 철자(모델에만) */
export const dbcatMatchItems = dbcat.table(
  'match_items',
  {
    runId: uuid('run_id').notNull(),
    seq: integer('seq').notNull(),
    areaId: text('area_id'),
    schemaName: text('schema_name').notNull().default(''),
    tableName: text('table_name').notNull(),
    columnName: text('column_name').notNull(),
    kind: text('kind', { enum: DBCAT_MATCH_KINDS_DB }).notNull(),
    items: text('items').array().notNull().default(sql`'{}'::text[]`),
    why: text('why').notNull().default(''),
  },
  (t) => [
    primaryKey({ name: 'match_items_pk', columns: [t.runId, t.seq] }),
    foreignKey({ name: 'match_items_run_fk', columns: [t.runId], foreignColumns: [dbcatMatchRuns.id] }),
    check('match_items_kind_ck', sql`${t.kind} in ${list(DBCAT_MATCH_KINDS_DB)}`),
  ],
);

/** DB 기준 준수 판정(conform 실행의 컬럼 행 — 컬럼 × 사전 세대) */
export const dbcatConformItems = dbcat.table(
  'conform_items',
  {
    runId: uuid('run_id').notNull(),
    schemaName: text('schema_name').notNull(),
    tableName: text('table_name').notNull(),
    columnName: text('column_name').notNull(),
    status: text('status', { enum: DBCAT_CONFORM_STATUSES_DB }).notNull(),
    /** 표준 용어 id · 영문약어 · 구분(common · org) — 용어가 있을 때만 */
    termId: text('term_id'),
    termAbbr: text('term_abbr'),
    termSrc: text('term_src'),
    /** 용어 도메인의 물리 타입 글(못 구하면 null — ‘도메인 타입을 알 수 없음’) */
    domType: text('dom_type'),
    miss: text('miss').array().notNull().default(sql`'{}'::text[]`),
    cmHit: text('cm_hit').notNull().default('N'),
    why: text('why').notNull().default(''),
  },
  (t) => [
    primaryKey({ name: 'conform_items_pk', columns: [t.runId, t.schemaName, t.tableName, t.columnName] }),
    foreignKey({ name: 'conform_items_run_fk', columns: [t.runId], foreignColumns: [dbcatMatchRuns.id] }),
    check('conform_items_status_ck', sql`${t.status} in ${list(DBCAT_CONFORM_STATUSES_DB)}`),
    check('conform_items_src_ck', sql`${t.termSrc} is null or ${t.termSrc} in ('common', 'org')`),
    check('conform_items_hit_ck', sql`${t.cmHit} in ('Y', 'N')`),
  ],
);
