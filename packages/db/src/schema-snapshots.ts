import { sql } from 'drizzle-orm';
import { bigint, check, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { modelVersions, namingTemplates } from './schema-catalog.js';

/*
 * model 스키마 이름만 여기서 다시 잡는다(schema-catalog의 model과 같은 'model') — appr.documents가 이 표를 가리키므로
 * schema-appr → schema-snapshots → schema-catalog → schema.ts 순환에서 모듈 평가 순서와 상관없이 표를 만들 수 있게(외래 키는 drizzle이 지연 평가).
 */
const modelNs = pgSchema('model');

/**
 * T-P2-601 — 모델 스냅샷(설계 §13.1 ② · §13.5 · §13.7 · D-040 ④). 확정 신청 커밋 트랜잭션이 쓴다(modeling 소유).
 * **불변** — UPDATE · DELETE · TRUNCATE는 트리거(model.snapshots_immutable, 마이그레이션 0009 SQL)가 막고, 앱 계정은 SELECT · INSERT만 받는다.
 * 결재 문서는 내용을 다시 저장하지 않고 snapshot_id · snapshot_hash로만 가리킨다(appr.doc_snapshots는 만들지 않는다 — D-040 ④).
 *
 * body = model-doc toSnapshot 결과 그대로(메타 · 참조 사본 내용 포함 — 다음 작업 버전을 fromSnapshot으로 시작하는 원본).
 * hash = @neodb/rules snapshotHash(body) = sha256(키 정렬 JSON(submissionOf(body))) 64자 — 메타 · imp · 지운 항목 · 참조 사본 내용은 해시에 들지 않는다.
 * 신청마다 새 행(TP2601-03) — 반려 · 회수 뒤 같은 내용으로 다시 신청해도 그 신청의 고정 순번 · 산출 규칙 판 · 비교 기준을 가진 새 행. 해시는 같을 수 있다(고유 제약 없음).
 * 비교 기준(TP2601-04) = 제출 버전의 직전 확정본(model_versions.base_ver의 스냅샷) 버전 · 해시를 신청 때 기록 — 결재함 [제출 사본 항목] ‘변경분’이 뒤에 확정이 더 생겨도 흔들리지 않는다.
 * origin: submit(확정 신청) · legacy(0009 이전 행을 채운 이전 판 — 본문은 빈 제출본 + legacy 표시, 02-flows 368 ‘옛 문서는 보여 주는 사본으로 계산’).
 * 버전 행을 지우면(영역 영구 삭제) 스냅샷이 막는다(no action) — 결재 문서가 가리키는 감사 근거라서. 보관 · 정리 방식은 P6(영역 영구 삭제 작업).
 */
/** 스냅샷 출처 — @neodb/domain MODEL_SNAPSHOT_ORIGINS와 같다 */
export const SNAPSHOT_ORIGINS_DB = ['submit', 'legacy'] as const;

export const snapshots = modelNs.table(
  'snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    areaId: uuid('area_id').notNull(),
    ver: integer('ver').notNull(),
    /** sha256 소문자 16진수 64자 */
    hash: text('hash').notNull(),
    /** 제출 사본(model-doc Snapshot JSON) */
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    /** 고정 순번 — 이 순번까지의 갱신으로 만든 사본 */
    seq: bigint('seq', { mode: 'number' }).notNull(),
    /** 신청 때 재검사에 쓴 타입 규칙 판(§13.7) — 타입 규칙 판 이력이 생기기 전(P3)에는 0 */
    typeRulesVer: integer('type_rules_ver').notNull().default(0),
    /** 신청 때 시스템 명명 템플릿 판(§13.7) — 둘 다 있거나 둘 다 없다 */
    namingTemplateId: text('naming_template_id'),
    namingTemplateVer: integer('naming_template_ver'),
    /** 비교 기준 — 제출 버전의 직전 확정 버전 · 그 스냅샷 해시(첫 버전 · 이전 판은 없음) */
    baseVer: integer('base_ver'),
    baseHash: text('base_hash'),
    origin: text('origin', { enum: SNAPSHOT_ORIGINS_DB }).notNull().default('submit'),
    /**
     * 재검사에 쓴 검수 기준 판(CheckPolicy.ver — T-P2-602a · 0011). 확정 신청 재검사가 신청 때 판으로 고정하고(작업 목록 162행),
     * 승인 재검사(§13.3)는 이 판의 검수 기준으로 다시 계산한다. submit이면 1 이상 필수, legacy(0009 이전 판)는 null.
     */
    checkVer: integer('check_ver'),
    /**
     * 제출 당시 시스템 스키마(T-P2-G6F18 · 0019 — 목업 model.html 1524줄 sysAt.schema, BH-ddl-027). 사본 기준 DDL은 이 이름을 쓰고,
     * null(0019 이전 사본 · legacy)이면 지금 시스템 스키마(catalog.systems.schema_name).
     */
    schemaName: text('schema_name'),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /** model_versions.snapshot_id 복합 외래 키 대상 — 버전과 스냅샷의 (영역, 버전)이 같아야 한다 */
    unique('snapshots_id_area_ver_uq').on(t.id, t.areaId, t.ver),
    /** appr.documents · outputs.exports (snapshot_id, snapshot_hash) 복합 외래 키 대상 — 문서의 해시가 스냅샷 해시와 같아야 한다 */
    unique('snapshots_id_hash_uq').on(t.id, t.hash),
    foreignKey({ name: 'snapshots_version_fk', columns: [t.areaId, t.ver], foreignColumns: [modelVersions.areaId, modelVersions.ver] }),
    foreignKey({ name: 'snapshots_naming_fk', columns: [t.namingTemplateId, t.namingTemplateVer], foreignColumns: [namingTemplates.id, namingTemplates.ver] }),
    index('snapshots_area_ver_at_idx').on(t.areaId, t.ver, t.at),
    check('snapshots_hash_ck', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check('snapshots_seq_ck', sql`${t.seq} >= 0`),
    check('snapshots_type_rules_ver_ck', sql`${t.typeRulesVer} >= 0`),
    check('snapshots_naming_ck', sql`(${t.namingTemplateId} is null) = (${t.namingTemplateVer} is null)`),
    check('snapshots_body_ck', sql`jsonb_typeof(${t.body}) = 'object'`),
    check('snapshots_base_ck', sql`(${t.baseVer} is null and ${t.baseHash} is null) or (${t.baseVer} is not null and ${t.baseHash} is not null and ${t.baseVer} < ${t.ver} and ${t.baseHash} ~ '^[0-9a-f]{64}$')`),
    check('snapshots_origin_ck', sql`${t.origin} in ('submit', 'legacy')`),
    check('snapshots_check_ver_ck', sql`(${t.checkVer} is null or ${t.checkVer} >= 1) and (${t.origin} <> 'submit' or ${t.checkVer} is not null)`),
    check('snapshots_schema_name_ck', sql`${t.schemaName} is null or length(btrim(${t.schemaName})) > 0`),
    check('snapshots_by_ck', sql`length(btrim(${t.by})) > 0`),
  ],
);
