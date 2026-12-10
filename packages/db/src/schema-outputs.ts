import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { documents } from './schema-appr.js';
import { snapshots } from './schema-snapshots.js';

/**
 * T-P2-601 — outputs 스키마 · 산출물 기록(설계 §5.5 ‘모든 내려받기는 outputs.exports + 감사’ · §13.7 산출 판 기록 · 29 R-14 · T-P2-701.md 24줄 메모 · D-040 ⑤).
 * 칸은 701 계약 조각 Export 스키마(contract/fragments/outputs.openapi.json)와 짝이 맞는다 — 대응 표는 시험(test/outputs-exports.test.ts)이 확인한다.
 * **덧붙이기 전용에 가깝게**: 앱 계정은 SELECT · INSERT + UPDATE(status · file_key · file_sha256 · bytes · line_count)만, DELETE 없음.
 * 상태 전이(queued → running → done | failed, queued → done | failed)와 끝난 행(done · failed) 고정 · 그 밖 칸 고정은 트리거 outputs.exports_guard(0009 SQL).
 * 시스템 · 영역은 외래 키를 걸지 않는다 — 내려받기 기록은 대상을 지워도 남아야 한다(감사 근거, appr.documents 사람 칸과 같은 이유).
 * 값 목록은 @neodb/domain(EXPORT_KINDS · EXPORT_STATUSES · DDL_PRESETS · DDL_DOWNLOADABLE_BASIS)과 같다 — *_DB로 두고 시험이 비교한다.
 */
export const outputs = pgSchema('outputs');

export const EXPORT_KINDS_DB = ['ddl', 'table_def', 'compliance', 'term_usage', 'pii_cols', 'erd', 'model_review', 'change_log'] as const;
/** T-P3-501 전에 있던 종류 — format 칸을 비워 둘 수 있다(기존 행 · 기존 API 코드, 비우면 그 종류의 첫 형식) */
export const EXPORT_LEGACY_KINDS_DB = ['ddl', 'table_def'] as const;
export const EXPORT_FORMATS_DB = ['sql', 'xlsx', 'pdf', 'png', 'svg', 'html'] as const;
/** 종류:형식 짝(@neodb/domain EXPORT_KIND_FORMATS — 목업 FMT) */
export const EXPORT_KIND_FORMATS_DB = [
  'ddl:sql', 'table_def:xlsx', 'table_def:pdf', 'compliance:xlsx', 'term_usage:xlsx', 'pii_cols:xlsx', 'pii_cols:pdf',
  'erd:pdf', 'erd:png', 'erd:svg', 'model_review:xlsx', 'change_log:xlsx', 'change_log:html',
] as const;
/** 선택한 테이블 상한 · 사유 길이 상한(@neodb/domain EXPORT_PICK_MAX · EXPORT_REASON_MAX) */
export const EXPORT_PICK_MAX_DB = 2000;
export const EXPORT_REASON_MAX_DB = 500;
export const EXPORT_STATUSES_DB = ['queued', 'running', 'done', 'failed'] as const;
export const EXPORT_BASIS_KINDS_DB = ['confirmed', 'review'] as const;
export const DDL_PRESETS_DB = ['create', 'alter'] as const;
export const EXPORT_DBMS_DB = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const;
/** 앱 계정이 UPDATE할 수 있는 칸(0009 GRANT UPDATE(…) + 0024 render_meta · render_nonce) */
export const EXPORT_UPDATABLE_COLS = ['status', 'file_key', 'file_sha256', 'bytes', 'line_count', 'render_meta', 'render_nonce'] as const;
/** 렌더 일회 토큰 nonce 모양(@neodb/domain ERD_RENDER_NONCE_RE — base64url 22 ~ 64자) */
export const ERD_RENDER_NONCE_PATTERN_DB = '^[A-Za-z0-9_-]{22,64}$';
/**
 * 렌더 메타 칸 → jsonb 형식(F-1014 · T-P3-004 — @neodb/domain ErdRenderMeta · ERD_RENDER_META_KEYS와 같다, 시험이 비교).
 * 완료 ERD 행은 이 칸이 모두 있어야 하고 쪽 수는 1 이상, 그 밖 행(진행 중 · 실패 · 다른 종류)은 render_meta가 비어 있어야 한다.
 */
export const ERD_RENDER_META_TYPES_DB = {
  pages: ['number'],
  paper: ['string'],
  orient: ['string'],
  widthMm: ['number'],
  heightMm: ['number'],
  widthPx: ['number', 'null'],
  heightPx: ['number', 'null'],
  rendererVer: ['number'],
} as const;

const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
/** 완료 ERD 렌더 메타 판정 SQL 조각(m = render_meta 열) — CHECK의 NULL 통과를 막으려고 호출 쪽이 coalesce(…, false)로 감싼다 */
const erdMetaOk = (m: unknown) => {
  const keys = Object.keys(ERD_RENDER_META_TYPES_DB);
  const types = Object.entries(ERD_RENDER_META_TYPES_DB).map(([k, ts]) => `jsonb_typeof($M->'${k}') in (${ts.map((t) => `'${t}'`).join(', ')})`);
  const body = [`jsonb_typeof($M) = 'object'`, `$M ?& array[${keys.map((k) => `'${k}'`).join(', ')}]`, ...types, `case when jsonb_typeof($M->'pages') = 'number' then ($M->>'pages')::numeric >= 1 else false end`].join(' and ');
  const parts = body.split('$M');
  return sql.join(parts.map((p, i) => (i === 0 ? sql.raw(p) : sql`${m}${sql.raw(p)}`)), sql.raw(''));
};

export const outputExports = outputs.table(
  'exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind', { enum: EXPORT_KINDS_DB }).notNull(),
    systemCode: text('system_code').notNull(),
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    /** 기준 — 확정본 · 결재 중 제출 사본(내려받을 수 있는 기준만, DDL_DOWNLOADABLE_BASIS) */
    basisKind: text('basis_kind', { enum: EXPORT_BASIS_KINDS_DB }).notNull(),
    /** 결재 문서(제출 사본이면 필수) */
    docId: text('doc_id'),
    snapshotId: uuid('snapshot_id').notNull(),
    /** 스냅샷 해시 64자(API는 sha256: 접두) */
    snapshotHash: text('snapshot_hash').notNull(),
    dbms: text('dbms', { enum: EXPORT_DBMS_DB }).notNull(),
    /** DDL만 — create · alter */
    preset: text('preset', { enum: DDL_PRESETS_DB }),
    /** scope · tables · comments · fk 등 만든 옵션 */
    options: jsonb('options').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    typeRulesVer: integer('type_rules_ver').notNull(),
    namingTemplateId: text('naming_template_id').notNull(),
    namingTemplateVer: integer('naming_template_ver').notNull(),
    rendererVer: integer('renderer_ver').notNull(),
    /** 파일 저장 키(worker가 만든 파일 — 바로 내려받는 DDL은 없음) */
    fileKey: text('file_key'),
    fileName: text('file_name').notNull(),
    fileSha256: text('file_sha256'),
    bytes: bigint('bytes', { mode: 'number' }),
    lineCount: integer('line_count'),
    /** 개인정보 컬럼 목록(29 R-14 — 있으면 사유 필수). API piiCols = 개수 */
    piiCols: text('pii_cols').array().notNull().default(sql`'{}'::text[]`),
    reason: text('reason'),
    /** T-P3-501 — 파일 형식(EXPORT_FORMATS_DB). 비어 있으면 그 종류의 첫 형식(T-P3-501 전 종류만 — exports_format_ck) */
    format: text('format', { enum: EXPORT_FORMATS_DB }),
    /** T-P3-501 범위 ‘선택한 테이블’(F-808) — 엔터티 id 목록, 빈 배열 = 업무 영역 전체 */
    entityIds: text('entity_ids').array().notNull().default(sql`'{}'::text[]`),
    /** T-P3-501 ERD 렌더 결과 메타(@neodb/domain ErdRenderMeta — 쪽 수 · 크기). worker가 done으로 바꿀 때 채운다 */
    renderMeta: jsonb('render_meta').$type<Record<string, unknown>>(),
    /**
     * TP3501-01 렌더 일회 토큰 nonce(ERD만) — worker가 running으로 바꾸는 UPDATE에서 넣고, 렌더 입력 API가 첫 사용 때
     * ERD_RENDER_CONSUME_SQL 한 줄로 비운다(1행 = 통과, 0행 = 이미 소비 · 다른 export · running 아님). API에 내보내지 않는다
     */
    renderNonce: text('render_nonce'),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    status: text('status', { enum: EXPORT_STATUSES_DB }).notNull().default('queued'),
  },
  (t) => [
    foreignKey({ name: 'exports_snapshot_fk', columns: [t.snapshotId, t.snapshotHash], foreignColumns: [snapshots.id, snapshots.hash] }),
    foreignKey({ name: 'exports_doc_fk', columns: [t.docId], foreignColumns: [documents.id] }),
    index('exports_area_at_idx').on(t.areaId, t.at),
    index('exports_doc_idx').on(t.docId),
    index('exports_by_at_idx').on(t.by, t.at),
    check('exports_kind_ck', sql`${t.kind} in ${inList(EXPORT_KINDS_DB)}`),
    check('exports_status_ck', sql`${t.status} in ${inList(EXPORT_STATUSES_DB)}`),
    check('exports_basis_ck', sql`${t.basisKind} in ${inList(EXPORT_BASIS_KINDS_DB)} and (${t.basisKind} <> 'review' or ${t.docId} is not null)`),
    check('exports_dbms_ck', sql`${t.dbms} in ${inList(EXPORT_DBMS_DB)}`),
    check('exports_preset_ck', sql`(${t.preset} is null or ${t.preset} in ${inList(DDL_PRESETS_DB)}) and ((${t.kind} = 'ddl') = (${t.preset} is not null))`),
    check('exports_hash_ck', sql`${t.snapshotHash} ~ '^[0-9a-f]{64}$' and (${t.fileSha256} is null or ${t.fileSha256} ~ '^[0-9a-f]{64}$')`),
    check(
      'exports_ver_ck',
      sql`${t.ver} >= 1 and ${t.typeRulesVer} >= 0 and ${t.namingTemplateVer} >= 1 and ${t.rendererVer} >= 1
        and (${t.bytes} is null or ${t.bytes} >= 0) and (${t.lineCount} is null or ${t.lineCount} >= 0)`,
    ),
    check('exports_pii_reason_ck', sql`cardinality(${t.piiCols}) = 0 or length(btrim(coalesce(${t.reason}, ''))) > 0`),
    check('exports_done_ck', sql`${t.status} <> 'done' or (${t.fileSha256} is not null and ${t.bytes} is not null)`),
    check('exports_file_name_ck', sql`length(btrim(${t.fileName})) between 1 and 255`),
    check('exports_by_ck', sql`length(btrim(${t.by})) > 0`),
    check(
      'exports_format_ck',
      sql`(${t.format} is null and ${t.kind} in ${inList(EXPORT_LEGACY_KINDS_DB)}) or (${t.kind} || ':' || coalesce(${t.format}, '')) in ${inList(EXPORT_KIND_FORMATS_DB)}`,
    ),
    check('exports_entity_ids_ck', sql`cardinality(${t.entityIds}) <= ${sql.raw(String(EXPORT_PICK_MAX_DB))} and array_position(${t.entityIds}, null) is null`),
    check('exports_pii_kind_reason_ck', sql`${t.kind} <> 'pii_cols' or length(btrim(coalesce(${t.reason}, ''))) > 0`),
    // 사유 길이(EXPORT_REASON_MAX_DB)는 표 CHECK가 아니라 INSERT 트리거 outputs.exports_reason_len(0024 — TP3501-03): 0009가 허용한 긴 옛 사유가 있어도 적용 · 상태 전이가 막히지 않게
    check('exports_render_nonce_ck', sql`${t.renderNonce} is null or (${t.kind} = 'erd' and ${t.renderNonce} ~ ${sql.raw(`'${ERD_RENDER_NONCE_PATTERN_DB}'`)})`),
    // F-1014(0025 — NOT VALID: 0024 기간의 기존 행은 검사하지 않는다): 완료 ERD = 필수 칸이 모두 맞는 JSON 객체, 그 밖 행 = 렌더 메타 없음
    check(
      'exports_erd_meta_ck',
      sql`coalesce(case when ${t.kind} = 'erd' and ${t.status} = 'done' then ${erdMetaOk(t.renderMeta)} else ${t.renderMeta} is null end, false)`,
    ),
  ],
);

/**
 * 701 계약 조각 Export 스키마(API 칸) → outputs.exports 칸 대응 표(702가 행 ↔ 응답을 바꿀 때 쓴다).
 * 바꿔 쓰는 칸: snapshotHash = 'sha256:' + snapshot_hash(@neodb/domain snapHashLabel) · namingTemplate = { id: naming_template_id, ver: naming_template_ver } ·
 * piiCols = cardinality(pii_cols)(목록은 감사 · 사유 판단에 쓰고 응답은 개수) · at = ISO 시각 ·
 * byName(선택 칸, F-439) = by로 iam 사용자를 조인해 얻는 이름(표 칸이 아님 — 원천 칸 by, 계정이 지워졌으면 생략).
 * T-P3-501: format = coalesce(format, 그 종류의 첫 형식) · entityIds = entity_ids(빈 배열이면 null — 업무 영역 전체) · renderMeta = render_meta.
 */
export const EXPORT_API_COLUMNS = {
  id: ['id'], kind: ['kind'], systemCode: ['system_code'], areaId: ['area_id'], ver: ['ver'], basisKind: ['basis_kind'], docId: ['doc_id'],
  snapshotHash: ['snapshot_hash'], dbms: ['dbms'], preset: ['preset'], options: ['options'], typeRulesVer: ['type_rules_ver'],
  namingTemplate: ['naming_template_id', 'naming_template_ver'], rendererVer: ['renderer_ver'], fileName: ['file_name'], fileSha256: ['file_sha256'],
  bytes: ['bytes'], lineCount: ['line_count'], piiCols: ['pii_cols'], reason: ['reason'], by: ['by'], byName: ['by'], at: ['at'], status: ['status'],
  format: ['format'], entityIds: ['entity_ids'], renderMeta: ['render_meta'],
} as const satisfies Record<string, readonly string[]>;
/** API에 내보내지 않는 칸 — 스냅샷 id(해시와 짝 · 외래 키) · 파일 저장 키(내부 경로) */
export const EXPORT_INTERNAL_COLUMNS = ['snapshot_id', 'file_key', 'render_nonce'] as const;
