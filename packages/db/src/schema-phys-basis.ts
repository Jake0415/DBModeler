import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { areas } from './schema-catalog.js';

// model 스키마 이름만 다시 잡는다(schema-model-store와 같은 이유 — 순환 import에서 평가 중인 값을 즉시 쓰지 않게).
const model = pgSchema('model');

/**
 * 물리 반영 기준 스냅샷(T-P3-011 · 0028 — F-454 · F-481 · F-689). [물리에 반영]을 누른 시점의 모델 — 문서 meta.pm(model-doc PhysBasis)의 hash가 이 행을 가리킨다.
 * modelCheck의 물리 기준(opts.phys) · 물리 보기 · 작업본 DDL이 읽는다. body = model-doc physSnapshotOf(문서) — 문서 pm을 뺀 스냅샷, hash = 그 정규화 글의 sha256.
 * - 영역 + 해시가 열쇠: 같은 모델을 다시 반영하면 같은 행이고, 다음 작업 버전이 확정 스냅샷의 pm을 이어받아도 그대로 찾는다(ver = 처음 반영한 버전).
 * - 추가만 한다(앱 계정 SELECT · INSERT). 영역을 영구 삭제하면 함께 지워진다.
 */
export const physBases = model.table(
  'phys_bases',
  {
    areaId: uuid('area_id').notNull(),
    hash: text('hash').notNull(),
    ver: integer('ver').notNull(),
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'phys_bases_pkey', columns: [t.areaId, t.hash] }),
    foreignKey({ name: 'phys_bases_area_fk', columns: [t.areaId], foreignColumns: [areas.id] }).onDelete('cascade'),
    check('phys_bases_hash_ck', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check('phys_bases_ver_ck', sql`${t.ver} >= 1`),
    check('phys_bases_body_ck', sql`jsonb_typeof(${t.body}) = 'object'`),
    index('phys_bases_at_idx').on(t.areaId, t.at),
  ],
);
