import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgSchema, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** schema.ts의 iam과 같은 스키마 — 모듈을 읽는 순서 때문에 따로 만든다(schema-auth.ts와 같은 이유) */
const iam = pgSchema('iam');

/**
 * 결재 위임(T-P4-201 · 0038 · 29 R-08 · 설계 01 §124 iam.delegations(from, to, 기간)).
 * 한 행 = 위임 한 번. **사람마다 열린 위임(ended_at null)은 하나**(delegations_open_uq) — 새로 저장하면 서버가 열린 것을 end_kind replaced로 닫고 새 행을 넣는다(같은 트랜잭션).
 * 기간 안인지(위임 중 · 예약)는 판정 때 오늘과 비교한다(rules delegActive) — 기간이 지난 열린 행은 worker iam.delegations_end가 period로 닫는다.
 * 지우지 않는다(이력 — 감사 ‘결재 위임’ · ‘결재 위임 끝’과 함께 남는다). 사용자 행은 지우지 않으므로 외래 키 대신 id 글자(감사 · 결재 이력과 같은 방식).
 * 끝난 까닭 값 = domain DELEG_END_KINDS(접합 때문에 import 없이 — 같음은 시험이 확인).
 */
export const DELEG_END_KINDS_DB = ['self', 'period', 'replaced', 'invalid'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

export const delegations = iam.table(
  'delegations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 위임한 사람(원 담당자) */
    userId: text('user_id').notNull(),
    /** 대리인 */
    toId: text('to_id').notNull(),
    /** 기간(KST 날짜, 끝 날 포함) */
    dateFrom: date('date_from').notNull(),
    dateUntil: date('date_until').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 끝낸 사람(본인 · 새 위임 = 원 담당자, 기간 끝 · 자격 잃음 = null — worker) */
    endedBy: text('ended_by'),
    endKind: text('end_kind', { enum: DELEG_END_KINDS_DB }),
    rev: integer('rev').notNull().default(1),
  },
  (t) => [
    check('delegations_not_self_ck', sql`${t.toId} <> ${t.userId}`),
    check('delegations_period_ck', sql`${t.dateUntil} >= ${t.dateFrom}`),
    check('delegations_end_ck', sql`(${t.endedAt} is null) = (${t.endKind} is null)`),
    check('delegations_end_kind_ck', sql`${t.endKind} is null or ${t.endKind} in ${list(DELEG_END_KINDS_DB)}`),
    // 사람마다 열린 위임 하나 — 동시에 두 번 저장하면 둘째는 23505(서버가 잠금 뒤 바꾸므로 보통은 생기지 않음)
    uniqueIndex('delegations_open_uq').on(t.userId).where(sql`${t.endedAt} is null`),
    // 대리인 쪽 — 결재함 대리 대기열 · 판정 입력(loadUsers)
    index('delegations_to_open_idx').on(t.toId).where(sql`${t.endedAt} is null`),
    index('delegations_user_idx').on(t.userId, t.createdAt),
  ],
);
