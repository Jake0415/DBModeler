import { sql } from 'drizzle-orm';
import { bigint, bigserial, check, index, integer, jsonb, pgSchema, text, timestamp } from 'drizzle-orm/pg-core';
import { logicalTypes, systems } from './schema-catalog.js';

/**
 * T-P3-401(0031) — 타입 규칙 변경 기록(판) · 타입 추가 요청. 값 목록은 @neodb/domain TYPE_LOG_ACTS · TYPE_REQUEST_STATES와 같다
 * (worktree 접합 때문에 import 없이 *_DB로 두고 시험이 비교한다).
 */
export const TYPE_LOG_ACTS_DB = ['add', 'edit', 'move', 'promote', 'stop', 'reuse', 'map', 'rename', 'reject'] as const;
/** 판을 올리지 않는 동작 */
export const TYPE_LOG_KEEPS_DB = ['rename', 'reject'] as const;
export const TYPE_REQUEST_STATES_DB = ['open', 'registered', 'rejected', 'withdrawn'] as const;
/** schema-catalog의 types와 같은 스키마 — 서로 부르는 파일이라(schema.ts 묶음) 값을 가져오지 않고 다시 적는다(schema-judge의 model과 같음) */
const types = pgSchema('types');
const inList = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/**
 * 변경 기록 — 화면 ‘변경 이력’ 탭 · 상세 ‘변경 기록’의 원본. ver = 이 줄을 적은 뒤의 타입 규칙 판(행이 없으면 판 1).
 * 판은 빈틈없이 하나씩 오른다(트리거 types.type_log_seq), 적은 줄은 고치거나 지울 수 없다(type_log_fixed). 쓰기는 type-store.ts appendTypeLog만.
 */
export const typeLog = types.table(
  'type_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ver: integer('ver').notNull(),
    act: text('act', { enum: TYPE_LOG_ACTS_DB }).notNull(),
    /** 관련 축약명(옮기기는 옛 것 · 새 것) — 상세 패널이 이것으로 거른다 */
    abs: text('abs').array().notNull().default(sql`'{}'::text[]`),
    /** 한 시스템의 일(매핑 · 시스템 전용 타입 · 요청 거절)이면 그 코드 — 조회 범위 밖 사람에게는 빼고 보인다(R-28) */
    systemCode: text('system_code'),
    target: text('target').notNull(),
    /** 사유. 매핑 저장은 ‘전 → 후’ */
    why: text('why').notNull(),
    /** 전 · 후 값 */
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    who: text('who').notNull(),
    whoName: text('who_name').notNull(),
  },
  (t) => [
    check('type_log_act_ck', sql`${t.act} in ${inList(TYPE_LOG_ACTS_DB)}`),
    check('type_log_text_ck', sql`char_length(btrim(${t.target})) >= 1 and char_length(btrim(${t.why})) >= 1`),
    index('type_log_abs_gin').using('gin', t.abs),
  ],
);

/** 타입 추가 요청 — 모델러가 보내고 DA가 등록 · 거절, 요청자가 회수. 끝난 요청은 다시 열지 않는다 */
export const typeRequests = types.table(
  'type_requests',
  {
    /** TR-<해>-<순번> */
    id: text('id').primaryKey(),
    systemCode: text('system_code').notNull().references(() => systems.code, { onUpdate: 'restrict', onDelete: 'cascade' }),
    phys: text('phys').notNull(),
    /** 쓰려는 곳 */
    place: text('place').notNull().default(''),
    why: text('why').notNull(),
    state: text('state', { enum: TYPE_REQUEST_STATES_DB }).notNull().default('open'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    by: text('by').notNull(),
    byName: text('by_name').notNull(),
    /** 등록된 타입 */
    ab: text('ab').references(() => logicalTypes.ab, { onUpdate: 'cascade', onDelete: 'restrict' }),
    /** 거절 사유 */
    rejectWhy: text('reject_why'),
    doneAt: timestamp('done_at', { withTimezone: true }),
    doneBy: text('done_by'),
    doneByName: text('done_by_name'),
  },
  (t) => [
    check('type_requests_id_ck', sql`${t.id} ~ '^TR-[0-9]{4}-[0-9]{4,}$'`),
    check('type_requests_state_ck', sql`${t.state} in ${inList(TYPE_REQUEST_STATES_DB)}`),
    check('type_requests_text_ck', sql`char_length(btrim(${t.phys})) between 1 and 60 and char_length(${t.place}) <= 200 and char_length(btrim(${t.why})) between 1 and 500`),
    check(
      'type_requests_done_ck',
      sql`(${t.state} = 'open') = (${t.doneAt} is null) and (${t.state} = 'open') = (${t.doneBy} is null) and (${t.state} = 'open') = (${t.doneByName} is null)
        and (${t.state} = 'registered') = (${t.ab} is not null) and (${t.state} = 'rejected') = (${t.rejectWhy} is not null)`,
    ),
    check('type_requests_rev_ck', sql`${t.rev} >= 1`),
    index('type_requests_state_idx').on(t.state, t.at),
    index('type_requests_by_idx').on(t.by),
  ],
);
