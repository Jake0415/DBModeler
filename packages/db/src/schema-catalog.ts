import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgSchema, primaryKey, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { users } from './schema.js';

/**
 * T-P2-401 — catalog(시스템 · 업무 영역 · 명명 템플릿) · types(논리 타입 · 시스템 매핑, 최소) · model(모델 버전 상태) 스키마.
 * 설계 §3 · §4.2 · §13.1(영역 · 시스템 삭제 30일 보관 칸만 — 삭제 · 되살리기 · 영구 삭제 동작은 뒤 작업) · §13.4(최종 승인은 시스템 단위).
 * 마이그레이션 0004가 이 정의 + 손으로 쓴 SQL(dbms 변경 막는 트리거 · 영역 → ver 1 edit 트리거 · 역할 권한)을 담는다.
 * jsonb 모양은 @neodb/domain(TypeRule · TypeMap)과 같은 구조 — worktree 접합 때문에 import 없이 구조 타입으로 둔다(schema.ts AuditJson과 같은 이유).
 */
export const catalog = pgSchema('catalog');
export const types = pgSchema('types');
export const model = pgSchema('model');

type TypeRuleJson = { lo: number | null; hi: number | null; t: string };
type TypeMapJson = Record<string, TypeRuleJson[]>;

const DBMS_SQL = sql`('Oracle', 'Tibero', 'PostgreSQL', 'MySQL')`;

/** 명명 템플릿 — (id, ver) 판마다 한 행, 바꾸면 새 판(산출물에 판을 남긴다 — §13.7 · PH-R03). 행은 바꾸지 않는다 */
export const namingTemplates = catalog.table(
  'naming_templates',
  {
    id: text('id').notNull(),
    ver: integer('ver').notNull(),
    tablePattern: text('table_pattern').notNull(),
    pkPattern: text('pk_pattern').notNull(),
    fkPattern: text('fk_pattern').notNull(),
    indexPattern: text('index_pattern').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
  },
  (t) => [primaryKey({ name: 'naming_templates_pkey', columns: [t.id, t.ver] }), check('naming_templates_ver_ck', sql`${t.ver} >= 1`)],
);

/**
 * 시스템 — 코드가 기본 키 · 참조는 코드로(이름 변경 안전). 시스템 하나 = 기관 사전 하나(사전 선택 칸 없음 — MD-40 · ST-R02).
 * 이름(settings.html 328 · 355줄): 살아 있는(삭제 보관 중 아닌) 시스템끼리 유일 — systems_live_name_uq,
 * 다른 시스템의 코드와 같은 이름 · 다른 시스템의 이름과 같은 코드 거부 — 트리거 catalog.systems_name_code(0004 손으로 쓴 부분, 23505 systems_name_code_uq).
 */
export const systems = catalog.table(
  'systems',
  {
    code: text('code').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    /** 등록 뒤 변경 불가 — 트리거 catalog.systems_dbms_immutable */
    dbms: text('dbms', { enum: ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] }).notNull(),
    dbmsVersion: text('dbms_version').notNull().default(''),
    /** 기본 스키마 */
    schemaName: text('schema_name').notNull(),
    namingTemplateId: text('naming_template_id').notNull().default('default'),
    namingTemplateVer: integer('naming_template_ver').notNull().default(1),
    /** 모델 확정 최종 승인 사용(MD-40 — 결재 정책 읽기는 T-P2-201) */
    finalModel: boolean('final_model').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    /** 낙관적 잠금 — 수정마다 +1 */
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    /** 사용 중지(T-P4-105b · BH-settings-045 · 072 · 074) — 상단 시스템 목록 · 새 업무 영역에서 빠진다. 상태는 deleted_at이 먼저(삭제 보관 = deleted), 삭제할 때도 off를 켠다(목업 settings.html 394줄) */
    off: boolean('off').notNull().default(false),
  },
  (t) => [
    check('systems_code_ck', sql`${t.code} ~ '^[A-Z][A-Z0-9]{1,9}$'`),
    uniqueIndex('systems_live_name_uq').on(t.name).where(sql`${t.deletedAt} is null`),
    check('systems_dbms_ck', sql`${t.dbms} in ${DBMS_SQL}`),
    foreignKey({ name: 'systems_naming_fk', columns: [t.namingTemplateId, t.namingTemplateVer], foreignColumns: [namingTemplates.id, namingTemplates.ver] }),
  ],
);

/**
 * 영구 삭제한 시스템 코드 예약(T-P4-105b · W-6 · F-032 — 목업 app.js dbm-sys-del) — 영구 삭제하면 같은 트랜잭션에서 넣고, 있는 동안 그 코드로 등록하지 못한다.
 * Admin이 [예약 풀기]로 지운다(담당 배정 · 사업 대상 시스템이 그 코드를 가리키면 풀지 않음). 시스템 행이 지워진 뒤라 외래 키 없음
 */
export const reservedSystemCodes = catalog.table(
  'reserved_system_codes',
  {
    code: text('code').primaryKey(),
    /** 영구 삭제 때 시스템 이름(목록 · 감사 표시) */
    name: text('name').notNull(),
    purgedAt: timestamp('purged_at', { withTimezone: true }).notNull().defaultNow(),
    /** 영구 삭제한 사용자 id — 자동 영구 삭제는 null(‘시스템’) */
    purgedBy: text('purged_by'),
  },
  (t) => [check('reserved_system_codes_code_ck', sql`${t.code} ~ '^[A-Z][A-Z0-9]{1,9}$'`)],
);

/**
 * 시스템 컬럼(T-P4-105b · BH-settings-050 — 목업 settings.html 111 ~ 120줄) — 물리 반영 때 모든 테이블에 붙는 공통 컬럼, **모든 시스템 공통**이라 한 행(id = 1).
 * cols = [{ termId?, term, name, type, req }] 순서대로(@neodb/domain SystemColumnDef — termId 사전 용어 id는 T-P5-402부터, 옛 기본 네 줄은 칸 없음),
 * 두 체크 = 논리 모델에 숨김 · 코드성 테이블(_R)은 등록 컬럼만. excl_types = 제외할 테이블 유형(T-P5-402 · 0045 · D-159 ⑧ — SYSCOL_EXCLUDABLE 부분집합, 빈 배열 = 제외 없음).
 */
export const systemColumns = catalog.table(
  'system_columns',
  {
    id: smallint('id').primaryKey().default(1),
    cols: jsonb('cols').$type<Array<{ termId?: string | null; term: string; name: string; type: string; req: boolean }>>().notNull(),
    hideInLogical: boolean('hide_in_logical').notNull().default(true),
    codeTableRegOnly: boolean('code_table_reg_only').notNull().default(true),
    exclTypes: text('excl_types').array().notNull().default(sql`'{}'::text[]`),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
  (t) => [
    check('system_columns_one_ck', sql`${t.id} = 1`),
    check('system_columns_excl_ck', sql`${t.exclTypes} <@ array['external', 'virtual', 'retired']::text[] and array_position(${t.exclTypes}, null) is null`),
  ],
);

/** 업무 영역 — 이름은 시스템 안 유일(살아 있는 것끼리). 만들면 트리거가 같은 트랜잭션에서 model_versions ver 1 · edit를 쓴다 */
export const areas = catalog.table(
  'areas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    systemCode: text('system_code').notNull().references(() => systems.code, { onUpdate: 'restrict', onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    owner: text('owner').references(() => users.id, { onDelete: 'set null' }),
    /**
     * 정리(T-P6-101 · area.manage — 상태 · 전이는 @neodb/rules areaLifeState · AREA_LIFE_NEXT, 형은 @neodb/domain area-life).
     * live = off false · off = 사용 중지(보관함 — 이력 있는 영역) · deleted = deleted_at 있음(30일 보관 — 이력 없는 영역, 삭제할 때도 off를 켠다).
     * off_at · off_by · off_why = 사용 중지 · 삭제 공통(누가 · 언제 · 사유), purge_at = 삭제만(예정일 00:00 KST — domain holdPurgeAt). 다시 사용 · 되살리면 모두 null
     */
    off: boolean('off').notNull().default(false),
    offAt: timestamp('off_at', { withTimezone: true }),
    offBy: text('off_by'),
    offWhy: text('off_why'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
    purgeAt: timestamp('purge_at', { withTimezone: true }),
    /** 복제 원본(다른 시스템으로 복제 — BH-system-039 · 057 ‘이미 복제함’). 원본을 영구 삭제하면 null */
    copiedFrom: uuid('copied_from').references((): AnyPgColumn => areas.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('areas_live_name_uq').on(t.systemCode, t.name).where(sql`${t.deletedAt} is null`),
    index('areas_purge_idx').on(t.purgeAt).where(sql`${t.deletedAt} is not null`),
    check('areas_name_ck', sql`length(btrim(${t.name})) between 1 and 100`),
    check('areas_off_ck', sql`${t.off} = (${t.offAt} is not null)`),
    check('areas_deleted_ck', sql`${t.deletedAt} is null or (${t.off} and ${t.purgeAt} is not null)`),
    check('areas_off_why_ck', sql`${t.offWhy} is null or char_length(${t.offWhy}) <= 1000`),
  ],
);

/** 모델 버전 — (영역, ver). 상태 edit → review → confirmed(전이 규칙은 @neodb/rules model-version), 확정 뒤 편집은 다음 ver 새 행 */
export const modelVersions = model.table(
  'model_versions',
  {
    areaId: uuid('area_id').notNull().references(() => areas.id, { onDelete: 'cascade' }),
    ver: integer('ver').notNull(),
    state: text('state', { enum: ['edit', 'review', 'confirmed'] }).notNull().default('edit'),
    baseVer: integer('base_ver'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /*
     * 확정 신청 고정 칸(T-P2-601 · D-040 ①) — 쓰기 주인은 collab, 칸 기록은 API 트랜잭션(collab 고정 RPC 결과). 여섯 칸은 모두 비거나 모두 찬다,
     * 고정은 edit에서만(커밋하면 review로 바꾸며 비우고 순번 · 해시는 스냅샷이 가진다). 만료(freeze_expires_at)가 지나면 collab이 비운다(D-040 ③).
     */
    frozenSeq: bigint('frozen_seq', { mode: 'number' }),
    /** 정규화 제출본 해시(sha256 64자 — @neodb/rules snapshotHash) */
    frozenHash: text('frozen_hash'),
    frozenAt: timestamp('frozen_at', { withTimezone: true }),
    frozenBy: text('frozen_by'),
    /** 멱등 키(확정 신청 Idempotency-Key) */
    freezeKey: text('freeze_key'),
    freezeExpiresAt: timestamp('freeze_expires_at', { withTimezone: true }),
    /**
     * 이 버전의 제출 · 확정 스냅샷(model.snapshots.id) — review · confirmed이면 반드시 있고 edit이면 없다(반려 · 회수로 edit에 돌아가면 비운다 — 문서가 계속 가리킨다).
     * 외래 키 (snapshot_id, area_id, ver) → snapshots(id, area_id, ver)는 서로 가리키는 표라 마이그레이션 0009 SQL로만 건다(model_versions_snapshot_fk).
     */
    snapshotId: uuid('snapshot_id'),
    /*
     * 작성 상태(FB-3 · T-P2-G6F12 — 마이그레이션 0017, 목업 app.js 703 ~ 719 workState · workSet). 버전 행마다 하나, 비어 있으면 기록 없음(엔터티 수로 추정 — @neodb/rules workStateOf).
     * 값은 doing · done만 쓴다(작업 전은 기록하지 않는다). work_rev는 바뀔 때마다 + 1(다른 곳에서 바뀜 판정 — 버전 rev와 따로), 시작일은 처음 한 번, 완료일 · 사람은 done일 때만.
     * 변환은 work-state.ts(workOfRow · workColsOf). 다음 버전 행은 비어서 시작한다.
     */
    workSt: text('work_st', { enum: ['doing', 'done'] }),
    workRev: bigint('work_rev', { mode: 'number' }).notNull().default(0),
    workStartAt: timestamp('work_start_at', { withTimezone: true }),
    workDoneAt: timestamp('work_done_at', { withTimezone: true }),
    /** 작업 완료로 표시한 사용자 id(frozen_by와 같이 글자만 — 계정이 지워져도 기록은 남는다) */
    workDoneBy: text('work_done_by'),
  },
  (t) => [
    primaryKey({ name: 'model_versions_pkey', columns: [t.areaId, t.ver] }),
    check('model_versions_state_ck', sql`${t.state} in ('edit', 'review', 'confirmed')`),
    check('model_versions_ver_ck', sql`${t.ver} >= 1 and (${t.baseVer} is null or ${t.baseVer} < ${t.ver})`),
    check(
      'model_versions_freeze_ck',
      sql`(${t.frozenSeq} is null and ${t.frozenHash} is null and ${t.frozenAt} is null and ${t.frozenBy} is null and ${t.freezeKey} is null and ${t.freezeExpiresAt} is null)
        or (${t.frozenSeq} is not null and ${t.frozenHash} is not null and ${t.frozenAt} is not null and ${t.frozenBy} is not null and ${t.freezeKey} is not null
          and ${t.freezeExpiresAt} is not null and ${t.frozenSeq} >= 0 and ${t.frozenHash} ~ '^[0-9a-f]{64}$' and length(btrim(${t.frozenBy})) > 0
          and length(${t.freezeKey}) between 1 and 128 and ${t.freezeExpiresAt} > ${t.frozenAt})`,
    ),
    check('model_versions_freeze_edit_ck', sql`${t.frozenSeq} is null or ${t.state} = 'edit'`),
    check('model_versions_snapshot_ck', sql`(${t.state} = 'edit') = (${t.snapshotId} is null)`),
    /** 작성 상태 칸 짝 — 기록 없음(모두 비고 rev 0)이거나, doing · done + rev 1 이상 + 시작일. 완료 칸(완료일 · 사람)은 done일 때만 둘 다. 둘째 갈래의 is not null은 work_st가 NULL일 때 갈래가 NULL(= 통과)이 되는 것을 막는다(TP2G6F12-02) */
    check(
      'model_versions_work_ck',
      sql`(${t.workSt} is null and ${t.workRev} = 0 and ${t.workStartAt} is null and ${t.workDoneAt} is null and ${t.workDoneBy} is null)
        or (${t.workSt} is not null and ${t.workSt} in ('doing', 'done') and ${t.workRev} >= 1 and ${t.workStartAt} is not null
          and (${t.workSt} = 'done') = (${t.workDoneAt} is not null) and (${t.workSt} = 'done') = (${t.workDoneBy} is not null)
          and (${t.workDoneBy} is null or length(btrim(${t.workDoneBy})) > 0) and (${t.workDoneAt} is null or ${t.workDoneAt} >= ${t.workStartAt}))`,
    ),
    /** 영역마다 확정 안 된 버전은 하나 */
    uniqueIndex('model_versions_open_uq').on(t.areaId).where(sql`${t.state} <> 'confirmed'`),
  ],
);

/** 논리 타입 — 지우지 않고 사용 중지만 한다. 변경 기록(판) · 타입 요청은 schema-types.ts(0031) */
export const logicalTypes = types.table(
  'logical_types',
  {
    ab: text('ab').primaryKey(),
    name: text('name').notNull(),
    /** 길이 인자 — n · p,s · f · '' */
    arg: text('arg', { enum: ['n', 'p,s', 'f', ''] }).notNull(),
    kind: text('kind', { enum: ['std', 'add', 'dbms'] }).notNull(),
    dbms: text('dbms', { enum: ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] }),
    /** '공통' 또는 시스템 코드 */
    scope: text('scope').notNull().default('공통'),
    status: text('status', { enum: ['사용', '중지'] }).notNull().default('사용'),
    phys: jsonb('phys').$type<Record<string, string>>(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    /** 0031: 낙관적 잠금(If-Match) · 등록 사유 · 옮긴 새 축약명(이 타입은 사용 중지) */
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    why: text('why').notNull().default(''),
    movedTo: text('moved_to'),
  },
  (t) => [
    check('logical_types_rev_ck', sql`${t.rev} >= 1`),
    check('logical_types_moved_ck', sql`${t.movedTo} is null or (${t.status} = '중지' and ${t.movedTo} <> ${t.ab})`),
    foreignKey({ name: 'logical_types_moved_fk', columns: [t.movedTo], foreignColumns: [t.ab] }).onUpdate('cascade'),
    /** 쓰는 중인 타입끼리 이름이 다르다(BH-datatypes-035) — 사용 중지한 이름은 다시 쓸 수 있다 */
    uniqueIndex('logical_types_live_name_uq').on(t.name).where(sql`${t.status} = '사용'`),
    check('logical_types_ab_ck', sql`${t.ab} ~ '^[A-Z]{1,3}$'`),
    check('logical_types_arg_ck', sql`${t.arg} in ('n', 'p,s', 'f', '')`),
    check('logical_types_kind_ck', sql`${t.kind} in ('std', 'add', 'dbms')`),
    check('logical_types_status_ck', sql`${t.status} in ('사용', '중지')`),
    check('logical_types_dbms_ck', sql`(${t.kind} = 'dbms') = (${t.dbms} is not null) and (${t.dbms} is null or ${t.dbms} in ${DBMS_SQL})`),
  ],
);

/** DBMS 기본 매핑(운영 시드 — 목업 RULES0). 시스템을 등록하면 이 값 + DBMS 전용 타입으로 시작한다 */
export const defaultTypeMaps = types.table(
  'default_type_maps',
  {
    dbms: text('dbms', { enum: ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] }).primaryKey(),
    rules: jsonb('rules').$type<TypeMapJson>().notNull(),
  },
  (t) => [check('default_type_maps_dbms_ck', sql`${t.dbms} in ${DBMS_SQL}`)],
);

/** 시스템별 매핑 — 시스템마다 한 행(논리 타입 축약명 → 규칙 목록). 저장 안 된 칸은 DBMS 기본 규칙(rules.physType) */
export const typeMaps = types.table(
  'type_maps',
  {
    systemCode: text('system_code').primaryKey().references(() => systems.code, { onUpdate: 'restrict', onDelete: 'cascade' }),
    rules: jsonb('rules').$type<TypeMapJson>().notNull().default({}),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
);
