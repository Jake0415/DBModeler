import { sql } from 'drizzle-orm';
import { bigint, bigserial, check, customType, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { DICT_ITEM_OPS_DB, DICT_KINDS_DB, docItems } from './schema-appr.js';
import { dict } from './schema-dict.js';

const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
const xid8 = customType<{ data: string; driverData: string }>({ dataType: () => 'xid8' });

/**
 * 공표 차수(T-P3-201 · 0029 — FB-6). 차수마다 한 행, 1부터 빈틈없이. **공표 뒤에는 바뀌지 않는다** — 고치기 · 지우기는 트리거가 막고(소유 계정도),
 * 실린 항목(publication_items)은 그 차수를 만든 트랜잭션에서만 넣을 수 있다. 빈 공표는 커밋 때 막는다(dict.publications_nonempty).
 * 되돌리기는 없다 — 다음 공표로만 갱신한다(목업 dictionary.html 203줄).
 */
export const publications = dict.table(
  'publications',
  {
    round: integer('round').primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
    by: text('by').notNull(),
    /** 공표 때의 이름 */
    byName: text('by_name').notNull(),
    why: text('why').notNull(),
    /** 변경 기록 수 · 항목 수 · 항목 단위 추가 · 변경 · 사용 중지(@neodb/rules publishSummary) */
    changes: integer('changes').notNull(),
    items: integer('items').notNull(),
    adds: integer('adds').notNull(),
    chgs: integer('chgs').notNull(),
    rets: integer('rets').notNull(),
    targetHash: text('target_hash').notNull(),
    /** 이 차수를 만든 트랜잭션 — 나중 트랜잭션이 항목을 끼워 넣지 못하게 */
    xact: xid8('xact').notNull().default(sql`pg_current_xact_id()`),
  },
  (t) => [
    index('publications_at_idx').on(t.at),
    check('publications_round_ck', sql`${t.round} >= 1`),
    check('publications_why_ck', sql`char_length(btrim(${t.why})) between 1 and 1000`),
    check('publications_counts_ck', sql`${t.changes} >= 1 and ${t.items} between 1 and ${t.changes} and ${t.adds} >= 0 and ${t.chgs} >= 0 and ${t.rets} >= 0 and ${t.adds} + ${t.chgs} + ${t.rets} = ${t.items}`),
    check('publications_hash_ck', sql`${t.targetHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/** 차수에 실린 변경 — 반영된 결재 문서 항목 하나는 한 차수에만 실린다(기본 키). 이름 · 종류 · 동작은 공표 때의 사본 */
export const publicationItems = dict.table(
  'publication_items',
  {
    docId: text('doc_id').notNull(),
    itemKey: text('item_key').notNull(),
    round: integer('round').notNull(),
    kind: text('kind', { enum: DICT_KINDS_DB }).notNull(),
    itemId: text('item_id'),
    name: text('name').notNull(),
    act: text('act', { enum: DICT_ITEM_OPS_DB }).notNull(),
  },
  (t) => [
    primaryKey({ name: 'publication_items_pkey', columns: [t.docId, t.itemKey] }),
    foreignKey({ name: 'publication_items_round_fk', columns: [t.round], foreignColumns: [publications.round] }),
    foreignKey({ name: 'publication_items_doc_fk', columns: [t.docId, t.itemKey], foreignColumns: [docItems.docId, docItems.key] }),
    index('publication_items_round_idx').on(t.round),
    index('publication_items_item_idx').on(t.kind, t.itemId),
    check('publication_items_kind_ck', sql`${t.kind} in ${list(DICT_KINDS_DB)}`),
    check('publication_items_act_ck', sql`${t.act} in ${list(DICT_ITEM_OPS_DB)}`),
  ],
);

/**
 * 영구 삭제 로그(MD-24) — 추가만 한다(고치기 · 지우기는 트리거가 막는다). 항목 값은 남기지 않는다(결재 기록에 남아 있다).
 * 여기 적힌 id는 다시 쓰지 못한다(dict.purged_id_guard — 옛 결재 기록 · 연결 끊김 판정이 새 항목과 섞이지 않게).
 */
export const purgeLog = dict.table(
  'purge_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: DICT_KINDS_DB }).notNull(),
    itemId: text('item_id').notNull(),
    name: text('name').notNull(),
    ver: integer('ver').notNull(),
    who: text('who').notNull(),
    whoName: text('who_name').notNull(),
    why: text('why').notNull(),
    /** 근거 결재 — 삭제가 반영된 문서 */
    docId: text('doc_id'),
  },
  (t) => [
    uniqueIndex('purge_log_item_uq').on(t.kind, t.itemId),
    index('purge_log_at_idx').on(t.at, t.id),
    check('purge_log_kind_ck', sql`${t.kind} in ${list(DICT_KINDS_DB)}`),
    check('purge_log_why_ck', sql`char_length(btrim(${t.why})) between 1 and 1000`),
  ],
);

/** 연관 재진단 결과(MD-35) — 항목마다 마지막 하나. rows = @neodb/rules dictRelated items(상한까지), dict_gen = 계산한 때의 사전 세대(지금 세대와 다르면 낡음). 언제든 다시 만들 수 있다 */
export const itemDiags = dict.table(
  'item_diags',
  {
    kind: text('kind', { enum: DICT_KINDS_DB }).notNull(),
    itemId: text('item_id').notNull(),
    dictGen: bigint('dict_gen', { mode: 'number' }).notNull(),
    total: integer('total').notNull(),
    bad: integer('bad').notNull(),
    rows: jsonb('rows').$type<Array<Record<string, unknown>>>().notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'item_diags_pkey', columns: [t.kind, t.itemId] }),
    index('item_diags_bad_idx').on(t.kind).where(sql`${t.bad} > 0`),
    check('item_diags_kind_ck', sql`${t.kind} in ${list(DICT_KINDS_DB)}`),
    check('item_diags_counts_ck', sql`${t.bad} >= 0 and ${t.total} >= ${t.bad} and ${t.dictGen} >= 0 and jsonb_typeof(${t.rows}) = 'array'`),
  ],
);
