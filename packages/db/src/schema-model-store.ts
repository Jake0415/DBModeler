import { sql } from 'drizzle-orm';
import { bigint, check, customType, foreignKey, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { modelVersions } from './schema-catalog.js';

// model 스키마 이름만 여기서 다시 잡는다(schema-catalog의 model과 같은 'model') — T-P2-601에서 schema-appr → schema-snapshots → schema-catalog → schema.ts 순환이 생겨,
// schema-appr를 먼저 읽는 진입(시험 · 도우미)에서도 평가 중인 catalog 값을 즉시 쓰지 않게 한다. 버전 외래 키는 drizzle이 지연 평가.
const model = pgSchema('model');

/**
 * T-P2-402b — 모델 저장 표(설계 §13.1 ‘작업본 시점 · 되돌리기’ — §4.2 `model.ydocs`를 대체).
 * 쓰기 주인은 버전마다 collab 하나(neodb_app 계정). 네 표 모두 **그 버전이 확정될 때까지 지우지 않는다**(인프라 03 ‘체크포인트 뒤 정리’는 §13.1이 대체) —
 * 정리 · 구간 압축 · 30일 넘은 자동 시점 정리는 P6. 그래서 갱신 · 항목 변경 · 체크포인트는 앱 계정에 UPDATE · DELETE가 없다(마이그레이션 0007 권한).
 * 버전 행을 지우는 경우는 영역 영구 삭제(30일 보관 뒤 worker)뿐이고, 그때는 model_versions → areas와 같은 방식(cascade)으로 함께 지운다.
 * 값 목록은 @neodb/domain(MODEL_CHECKPOINT_KINDS · MODEL_BATCH_KINDS)과 같다 — worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다(schema-appr와 같은 이유).
 */
/** before_move — 엔터티 영역 이동 직전(F-1608 · T-P6-101 0047) */
export const MODEL_CHECKPOINT_KINDS_DB = ['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual', 'periodic', 'submit', 'before_move'] as const;
/** import_dbcat — DB 카탈로그에서 모델로 가져오기(T-P5-208 C3-5 · 0044) */
export const MODEL_BATCH_KINDS_DB = ['import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move', 'import_dbcat'] as const;

const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/** Y 갱신 · 상태 바이트(Y.encodeStateAsUpdate 등) — pg는 Buffer로 주고받는다 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

const seqCol = (name = 'seq') => bigint(name, { mode: 'number' });

/** 시점 요약 수 — @neodb/domain CheckpointStats와 같은 구조(worktree 접합 때문에 import 없이 구조 타입, schema-catalog와 같은 이유) */
export type CheckpointStatsJson = { entities: number; attrs: number; relations: number };

/**
 * 변경 묶음 — 가져오기 · 일괄 적용 · 되돌리기 한 번. 적용을 시작할 때 seq_to 없이(열린 묶음) 넣고, 끝나면 seq_to를 채운다.
 * 가져오기 취소는 restore 묶음을 새로 넣고 원래 묶음의 undone_by에 그 id를 적는다.
 */
export const changeBatches = model.table(
  'change_batches',
  {
    id: uuid('id').primaryKey(),
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    kind: text('kind', { enum: MODEL_BATCH_KINDS_DB }).notNull(),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    seqFrom: seqCol('seq_from').notNull(),
    seqTo: seqCol('seq_to'),
    /** 이 묶음이 만든 항목의 안정 id(가져오기 취소 대상) */
    createdIds: text('created_ids').array().notNull().default(sql`'{}'::text[]`),
    /** 이 묶음이 기존 항목에 이은 관계 id */
    linkedRelIds: text('linked_rel_ids').array().notNull().default(sql`'{}'::text[]`),
    /** 가져온 파일의 해시(가져오기 묶음만) */
    fileHash: text('file_hash'),
    undoneBy: uuid('undone_by'),
    /**
     * 멱등 재응답 근거(T-P2-406k · 0015) — 작업본 되돌리기(checkpoint_restore)는 가져오기 묶음 행이 없어 DB 근거를 따로 둔다.
     * 값 = @neodb/rules checkpointRestoreRequestKey(300자 이내). null = 키 없는 묶음(기존 행 · 가져오기 · 가져오기 취소). 앱 계정 UPDATE 없음(넣을 때만 쓴다).
     */
    requestKey: text('request_key'),
  },
  (t) => [
    foreignKey({ name: 'change_batches_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }).onDelete('cascade'),
    /** 묶음 참조 복합 외래 키 대상 — 참조하는 쪽과 같은 (영역, 버전)의 묶음만(F-379) */
    unique('change_batches_id_area_ver_uq').on(t.areaId, t.ver, t.id),
    /** 취소 묶음은 같은 (영역, 버전)의 묶음만(F-379 — 0011, undone_by가 null이면 검사하지 않음) */
    foreignKey({ name: 'change_batches_undone_by_fk', columns: [t.areaId, t.ver, t.undoneBy], foreignColumns: [t.areaId, t.ver, t.id] }),
    check('change_batches_kind_ck', sql`${t.kind} in ${inList(MODEL_BATCH_KINDS_DB)}`),
    check('change_batches_seq_ck', sql`${t.seqFrom} > 0 and (${t.seqTo} is null or ${t.seqFrom} <= ${t.seqTo})`),
    index('change_batches_at_idx').on(t.areaId, t.ver, t.at),
    uniqueIndex('change_batches_request_key_uq').on(t.requestKey).where(sql`${t.requestKey} is not null`),
    check('change_batches_request_key_ck', sql`${t.requestKey} is null or char_length(${t.requestKey}) between 1 and 300`),
  ],
);

/**
 * 갱신 로그 — collab이 내구 저장한 모든 Y 갱신. 같은 (영역, 버전, 순번) 두 번째는 기본 키 위반(collab이 경합으로 본다 — seqConflict).
 * user_id null = collab 보정 트랜잭션(§13.1 ‘보정도 갱신 로그에 남는다’ — 사람의 편집이 아님). 순번 연속성 · 압축은 collab 몫(DB 제약 없음).
 */
export const ydocUpdates = model.table(
  'ydoc_updates',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    seq: seqCol().notNull(),
    userId: text('user_id'),
    batchId: uuid('batch_id'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    update: bytea('update').notNull(),
  },
  (t) => [
    primaryKey({ name: 'ydoc_updates_pkey', columns: [t.areaId, t.ver, t.seq] }),
    foreignKey({ name: 'ydoc_updates_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }).onDelete('cascade'),
    foreignKey({ name: 'ydoc_updates_batch_fk', columns: [t.areaId, t.ver, t.batchId], foreignColumns: [changeBatches.areaId, changeBatches.ver, changeBatches.id] }),
    check('ydoc_updates_seq_ck', sql`${t.seq} > 0`),
  ],
);

/**
 * 체크포인트(시점) — 그 순번까지 적용한 문서 상태. 재시작 = 마지막 체크포인트 + 그 뒤 갱신 재생(latestCheckpoint · updatesAfter).
 * 같은 순번에 종류가 다른 시점이 함께 있을 수 있다(예: before_restore와 submit). by null = 서버(periodic 등). seq 0 = 첫 상태(갱신 전).
 */
export const ydocCheckpoints = model.table(
  'ydoc_checkpoints',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    seq: seqCol().notNull(),
    kind: text('kind', { enum: MODEL_CHECKPOINT_KINDS_DB }).notNull(),
    label: text('label'),
    by: text('by'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    state: bytea('state').notNull(),
    /** 상태를 만든 문서 스키마 버전(@neodb/model-doc SCHEMA_VER) */
    schemaVer: integer('schema_ver').notNull(),
    /** 엔터티 · 속성 · 관계 수(T-P2-406k · 0015 — 목록에서 시점마다 상태를 풀지 않도록 collab이 체크포인트를 쓸 때 채움). null = 그 전 행 */
    stats: jsonb('stats').$type<CheckpointStatsJson>(),
  },
  (t) => [
    primaryKey({ name: 'ydoc_checkpoints_pkey', columns: [t.areaId, t.ver, t.seq, t.kind] }),
    foreignKey({ name: 'ydoc_checkpoints_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }).onDelete('cascade'),
    check('ydoc_checkpoints_kind_ck', sql`${t.kind} in ${inList(MODEL_CHECKPOINT_KINDS_DB)}`),
    check('ydoc_checkpoints_seq_ck', sql`${t.seq} >= 0`),
    check('ydoc_checkpoints_schema_ver_ck', sql`${t.schemaVer} >= 1`),
    check('ydoc_checkpoints_stats_ck', sql`${t.stats} is null or jsonb_typeof(${t.stats}) = 'object'`),
    index('ydoc_checkpoints_latest_idx').on(t.areaId, t.ver, t.seq.desc()),
  ],
);

/**
 * 항목 변경 색인 — collab 저장 훅이 갱신을 항목 키(model-doc 안정 id — 엔터티 · 속성 · 관계 · 메모 · 보기, 모두 UUID 문자열)로 풀어 기록.
 * 선택 되돌리기 · 가져오기 취소에서 ‘남이 바꾼 항목’ · ‘가져온 뒤 고친 항목’을 가린다. 구간 조회는 (area_id, ver, seq) 색인.
 */
export const itemChanges = model.table(
  'item_changes',
  {
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    itemKey: text('item_key').notNull(),
    seq: seqCol().notNull(),
    userId: text('user_id'),
    batchId: uuid('batch_id'),
  },
  (t) => [
    primaryKey({ name: 'item_changes_pkey', columns: [t.areaId, t.ver, t.itemKey, t.seq] }),
    foreignKey({ name: 'item_changes_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }).onDelete('cascade'),
    foreignKey({ name: 'item_changes_batch_fk', columns: [t.areaId, t.ver, t.batchId], foreignColumns: [changeBatches.areaId, changeBatches.ver, changeBatches.id] }),
    check('item_changes_seq_ck', sql`${t.seq} > 0`),
    index('item_changes_seq_idx').on(t.areaId, t.ver, t.seq),
  ],
);
