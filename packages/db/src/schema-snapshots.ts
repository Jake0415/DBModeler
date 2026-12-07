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
 * (area_id, ver, hash) 고유 — 같은 버전을 같은 내용으로 다시 신청하면(반려 · 회수 뒤) 새 행을 만들지 않고 기존 스냅샷을 쓴다(602).
 * 버전 행을 지우면(영역 영구 삭제) 스냅샷이 막는다(no action) — 결재 문서가 가리키는 감사 근거라서. 보관 · 정리 방식은 P6(영역 영구 삭제 작업).
 */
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
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('snapshots_area_ver_hash_uq').on(t.areaId, t.ver, t.hash),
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
    check('snapshots_by_ck', sql`length(btrim(${t.by})) > 0`),
  ],
);
