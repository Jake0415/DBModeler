import { sql } from 'drizzle-orm';
import { bigint, bigserial, check, foreignKey, index, integer, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { docItems } from './schema-appr.js';
import { areas } from './schema-catalog.js';
import { dict } from './schema-dict.js';

/** 값 목록은 @neodb/domain candidates.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인) */
export const CAND_KINDS_DB = ['word', 'term'] as const;
export const CAND_CLOSED_DB = ['rejected', 'guided'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 후보 큐(T-P3-201 · 0029 — MD-42 · 43, SC-14). (종류, 이름 키)마다 한 행. 상태는 저장하지 않는다 —
 * closed(DA가 닫음) · 연결 문서 항목(doc_id, doc_item_key)의 단계에서 @neodb/rules candState가 계산한다. 지우지 않는다(앱 계정 DELETE 없음).
 */
export const candidates = dict.table(
  'candidates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind', { enum: CAND_KINDS_DB }).notNull(),
    name: text('name').notNull(),
    /** @neodb/rules candNameKey(name) */
    nameKey: text('name_key').notNull(),
    /** 제안 약어(없으면 빈 문자열) */
    abbr: text('abbr').notNull().default(''),
    why: text('why').notNull().default(''),
    /** 전환 · 연결한 신청 문서의 항목 */
    docId: text('doc_id'),
    docItemKey: text('doc_item_key'),
    closed: text('closed', { enum: CAND_CLOSED_DB }),
    closedWhy: text('closed_why'),
    closedBy: text('closed_by'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** 기존 표준어 안내 — 안내한 표준의 id와 그때 이름 · 약어 */
    guideItemId: text('guide_item_id'),
    guideName: text('guide_name'),
    guideAbbr: text('guide_abbr'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    /** 최초 요청자(사용자 id — 계정이 지워져도 남는다) */
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('candidates_name_uq').on(t.kind, t.nameKey),
    index('candidates_doc_idx').on(t.docId).where(sql`${t.docId} is not null`),
    index('candidates_created_idx').on(t.createdAt, t.id),
    foreignKey({ name: 'candidates_doc_item_fk', columns: [t.docId, t.docItemKey], foreignColumns: [docItems.docId, docItems.key] }).onDelete('set null'),
    check('candidates_kind_ck', sql`${t.kind} in ${list(CAND_KINDS_DB)}`),
    check('candidates_name_ck', sql`char_length(btrim(${t.name})) between 1 and 200 and ${t.nameKey} <> ''`),
    check('candidates_doc_ck', sql`(${t.docId} is null) = (${t.docItemKey} is null)`),
    check('candidates_closed_ck', sql`(${t.closed} is null or ${t.closed} in ${list(CAND_CLOSED_DB)})
      and (${t.closed} is null) = (${t.closedWhy} is null) and (${t.closed} is null) = (${t.closedBy} is null) and (${t.closed} is null) = (${t.closedAt} is null)`),
    check('candidates_guide_ck', sql`(${t.closed} is not distinct from 'guided') = (${t.guideItemId} is not null) and (${t.guideItemId} is null) = (${t.guideName} is null) and (${t.guideItemId} is null) = (${t.guideAbbr} is null)`),
    check('candidates_rev_ck', sql`${t.rev} >= 1`),
  ],
);

/** 발생 위치 — 이름은 등록 때의 글자. 영역을 영구 삭제하면 area_id만 비고 기록은 남는다 */
export const candidatePlaces = dict.table(
  'candidate_places',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    candId: uuid('cand_id').notNull(),
    areaId: uuid('area_id'),
    ver: integer('ver').notNull(),
    entId: text('ent_id').notNull(),
    entName: text('ent_name').notNull(),
    attrId: text('attr_id'),
    attrName: text('attr_name'),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'candidate_places_cand_fk', columns: [t.candId], foreignColumns: [candidates.id] }).onDelete('cascade'),
    foreignKey({ name: 'candidate_places_area_fk', columns: [t.areaId], foreignColumns: [areas.id] }).onDelete('set null'),
    uniqueIndex('candidate_places_uq').on(t.candId, t.areaId, t.entId, sql`coalesce(${t.attrId}, '')`),
    index('candidate_places_area_idx').on(t.areaId),
    check('candidate_places_attr_ck', sql`(${t.attrId} is null) = (${t.attrName} is null)`),
    check('candidate_places_ver_ck', sql`${t.ver} >= 1`),
  ],
);
