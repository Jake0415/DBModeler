import { sql } from 'drizzle-orm';
import { bigint, bigserial, check, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { dict, domainGroups } from './schema-dict.js';

/**
 * policy 스키마(T-P3-301 · 0030, 설계 §4.2 129줄) — 검수 기준 판 · 저장 전 영향 · 변경 제안 + 도메인 그룹 변경 기록(dict).
 * 값 목록 · 시작 판은 @neodb/domain policy.ts · domain-group.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인).
 *
 * 검사 기록이 판 번호를 고정하는 자리는 이미 있다: 사전 신청 appr.documents.check_ver · 모델 제출 사본 model.snapshots.check_ver · 엑셀 검증 intake.dict_batches.check_ver.
 * 사람 칸은 iam.users 외래 키를 걸지 않는다 — 계정을 지워도 기록이 남는다(appr와 같음).
 */
export const policy = pgSchema('policy');

/** 저장한 적이 없을 때의 판(기본값) — 저장은 이 다음 번호부터(domain POLICY_BASE_VER) */
export const POLICY_BASE_VER_DB = 3;
export const POLICY_IMPACT_STATES_DB = ['queued', 'running', 'done', 'failed'] as const;
export const POLICY_PROPOSAL_STATES_DB = ['open', 'applied', 'rejected'] as const;
export const POLICY_RULE_KINDS_DB = ['word', 'domain', 'term', 'code', 'entity', 'attr'] as const;
export const DOMAIN_GROUP_ACTS_DB = ['add', 'edit', 'retire', 'reuse'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
const num = (n: number) => sql.raw(String(n));
const HASH = sql.raw(`'^[0-9a-f]{64}$'`);

/**
 * 검수 기준 판 — 저장마다 한 행, 고치거나 지우지 않는다(트리거 fixed_row). 행이 없으면 판 3 = 기본값(시드하지 않는다). 번호는 빈틈없이 4부터(트리거 rule_policies_seq).
 * 넣으면 판정 세대 policy가 오른다(트리거 judge_touch — 0013 org_policies와 같은 함수).
 */
export const rulePolicies = policy.table(
  'rule_policies',
  {
    ver: integer('ver').primaryKey(),
    /** @neodb/domain PolicyBody — 읽을 때 policyBodyFrom을 거친다(나중에 칸이 늘면 기본값으로 채운다) */
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    /** 앞 판과의 차이(@neodb/rules PolicyChange[]) · 한 줄 요약 */
    changes: jsonb('changes').$type<Array<{ k: string; f: string; label: string; from: string; to: string }>>().notNull(),
    what: text('what').notNull(),
    /** 사유 — 목업 저장 창에는 칸이 없어 비어 있을 수 있다 */
    why: text('why').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    createdByName: text('created_by_name').notNull(),
  },
  (t) => [
    check('rule_policies_ver_ck', sql`${t.ver} > ${num(POLICY_BASE_VER_DB)}`),
    check('rule_policies_body_ck', sql`jsonb_typeof(${t.body}) = 'object' and ${t.body}->>'schemaVersion' is not distinct from '2'`),
    check('rule_policies_changes_ck', sql`jsonb_typeof(${t.changes}) = 'array' and jsonb_array_length(${t.changes}) >= 1`),
    check('rule_policies_why_ck', sql`char_length(${t.why}) <= 1000 and char_length(btrim(${t.what})) >= 1`),
  ],
);

/** 저장 전 영향 — worker 작업 하나. 저장할 때 (기준 판 · 본문 지문)이 같은지 본다. 하루 지난 행은 지워도 된다 */
export const ruleImpacts = policy.table(
  'rule_impacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 견준 지금 판 */
    baseVer: integer('base_ver').notNull(),
    body: jsonb('body').$type<Record<string, unknown>>().notNull(),
    /** @neodb/rules policyBodyHash */
    bodyHash: text('body_hash').notNull(),
    state: text('state', { enum: POLICY_IMPACT_STATES_DB }).notNull().default('queued'),
    /** 결과(조각 PolicyImpactResult) — done일 때만 */
    result: jsonb('result').$type<Record<string, unknown>>(),
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    doneAt: timestamp('done_at', { withTimezone: true }),
  },
  (t) => [
    index('rule_impacts_created_idx').on(t.createdAt),
    check('rule_impacts_state_ck', sql`${t.state} in ${list(POLICY_IMPACT_STATES_DB)}`),
    check('rule_impacts_hash_ck', sql`${t.bodyHash} ~ ${HASH} and ${t.baseVer} >= ${num(POLICY_BASE_VER_DB)}`),
    check('rule_impacts_result_ck', sql`(${t.state} = 'done') = (${t.result} is not null) and (${t.state} = 'failed') = (${t.errorCode} is not null) and (${t.state} in ('done', 'failed')) = (${t.doneAt} is not null)`),
  ],
);

/** 기준 변경 제안(BH-rules-037 ~ 044) — 결재 문서가 아니다. DA · Admin이 반영 · 거절로 표시한다(규칙은 따로 고친다). 지우지 않는다 */
export const ruleProposals = policy.table(
  'rule_proposals',
  {
    /** 화면 번호 PP-nnn */
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    k: text('k', { enum: POLICY_RULE_KINDS_DB }).notNull(),
    f: text('f').notNull(),
    /** 제안할 때의 판 */
    baseVer: integer('base_ver').notNull(),
    want: text('want').notNull(),
    why: text('why').notNull(),
    state: text('state', { enum: POLICY_PROPOSAL_STATES_DB }).notNull().default('open'),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    createdByName: text('created_by_name').notNull(),
    doneAt: timestamp('done_at', { withTimezone: true }),
    doneBy: text('done_by'),
    doneByName: text('done_by_name'),
  },
  (t) => [
    index('rule_proposals_state_idx').on(t.state, t.id),
    index('rule_proposals_by_idx').on(t.createdBy),
    check('rule_proposals_k_ck', sql`${t.k} in ${list(POLICY_RULE_KINDS_DB)}`),
    check('rule_proposals_state_ck', sql`${t.state} in ${list(POLICY_PROPOSAL_STATES_DB)}`),
    check('rule_proposals_text_ck', sql`char_length(btrim(${t.want})) between 1 and 500 and char_length(btrim(${t.why})) between 1 and 1000`),
    check('rule_proposals_done_ck', sql`(${t.state} = 'open') = (${t.doneAt} is null) and (${t.state} = 'open') = (${t.doneBy} is null) and (${t.state} = 'open') = (${t.doneByName} is null)`),
    check('rule_proposals_rev_ck', sql`${t.rev} >= 1 and ${t.baseVer} >= ${num(POLICY_BASE_VER_DB)}`),
  ],
);

/** 도메인 그룹 변경 기록(BH-domain-groups-015) — 결재 없이 바로 고친 것. 추가만 */
export const domainGroupLog = dict.table(
  'domain_group_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    groupId: text('group_id').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    act: text('act', { enum: DOMAIN_GROUP_ACTS_DB }).notNull(),
    /** 화면에 보일 대상 — 이름이 바뀌었으면 ‘전 → 후’ */
    target: text('target').notNull(),
    /** 바뀐 칸 전 · 후 — { name?: [전, 후], description?: [전, 후] } */
    detail: jsonb('detail').$type<Record<string, [string, string]>>().notNull().default({}),
    why: text('why').notNull(),
    who: text('who').notNull(),
    whoName: text('who_name').notNull(),
  },
  (t) => [
    foreignKey({ name: 'domain_group_log_group_fk', columns: [t.groupId], foreignColumns: [domainGroups.id] }),
    index('domain_group_log_group_idx').on(t.groupId, t.id),
    check('domain_group_log_act_ck', sql`${t.act} in ${list(DOMAIN_GROUP_ACTS_DB)}`),
    check('domain_group_log_why_ck', sql`char_length(btrim(${t.why})) between 1 and 1000`),
  ],
);
