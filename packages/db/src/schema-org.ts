import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, pgSchema, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/**
 * org 스키마(T-P4-101 · 0036) — 기관 정보 · 사업 · 관리 변경 확인 요청. 설계 01 §211(org.admin_requests) · D-017 · D-123 ⑥ ⑦.
 * 값 목록은 @neodb/domain org.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인).
 * 사람 칸(requester · target · decided_by · created_by)은 iam.users 외래 키를 걸지 않는다 — 계정을 지워도 기록이 남는다(appr · policy와 같음).
 * 앱 계정은 요청 · 사업 행을 지우지 못한다(마이그레이션 GRANT — 끝난 요청 · 끝난 사업도 기록으로 남는다).
 */
export const org = pgSchema('org');

export const ADMIN_REQUEST_KINDS_DB = ['policy_loosen', 'role_grant', 'role_widen', 'profile', 'role_change'] as const;
export const ADMIN_REQUEST_STATUSES_DB = ['wait', 'ok', 'no', 'withdrawn', 'expired', 'stale'] as const;
export const PROJECT_KINDS_DB = ['out', 'aud'] as const;
const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);

/** 기관 정보 — 한 행(id = 1). 행이 없으면 저장 전(rev 0 · 빈 값). SMTP 칸은 T-P4-301이 더한다(F-779 기관 정보 몫만) */
export const orgInfo = org.table(
  'info',
  {
    id: smallint('id').primaryKey().default(1),
    /** 기관명 — 상단 바 · 산출물 */
    name: text('name').notNull(),
    /** 기관 사전 이름(예: KDA 표준사전) — 사전 화면 · 산출물 */
    dictName: text('dict_name').notNull(),
    rev: integer('rev').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
  (t) => [
    check('info_one_row_ck', sql`${t.id} = 1`),
    check('info_len_ck', sql`char_length(${t.name}) between 1 and 100 and char_length(${t.dictName}) between 1 and 50`),
  ],
);

/**
 * 사업(N-03) — 외주 · 감리 계정이 속하는 단위. iam.users.project_id가 가리킨다(ON DELETE SET NULL — 앱은 지우지 않는다).
 * 끝난 사업(ended_at)은 계정 양식에서 고를 수 없고, 사업 종료 때 고른 계정은 중지 · 내부 계정은 연결만 푼다(rules projectClosePlan).
 */
export const projects = org.table(
  'projects',
  {
    /** PJ-01(domain projectNo) — 서버가 잠근 뒤 가장 큰 번호 + 1 */
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    /** 용역사 */
    vendor: text('vendor').notNull().default(''),
    kind: text('kind', { enum: PROJECT_KINDS_DB }).notNull(),
    dateFrom: date('date_from').notNull(),
    /** 종료일 — 바꾸면 기간 연장(같은 종료일이던 계정 기한도 함께 — 목업 UI-10) */
    dateTo: date('date_to').notNull(),
    /** 대상 시스템 코드 — 계정 담당 시스템 기본값 · 인수자 조건 */
    systems: text('systems').array().notNull().default(sql`'{}'::text[]`),
    endedAt: date('ended_at'),
    endWhy: text('end_why'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by'),
    rev: integer('rev').notNull().default(1),
  },
  (t) => [
    check('projects_id_ck', sql`char_length(${t.id}) between 1 and 32`),
    check('projects_kind_ck', sql`${t.kind} in ${list(PROJECT_KINDS_DB)}`),
    check('projects_dates_ck', sql`${t.dateTo} >= ${t.dateFrom}`),
    check('projects_end_ck', sql`(${t.endedAt} is null) = (${t.endWhy} is null)`),
  ],
);

/**
 * 관리 변경 확인 요청(설계 211줄 · D-017 · D-123 ⑦) — 정책 느슨해짐 · 높은 역할 부여 · 담당 넓히기 · 이름 · 부서 수정.
 * before = 요청 때 적용 중이던 값(시작 값 — 확인 직전 rules adminRequestStale로 다시 본다), after = 확인되면 적용할 값.
 * 상태는 wait에서만 움직인다(rules adminRequestNext). until = 신청 시각 + 기한 설정값(D-123 ⑥ — 기본 7일, 지나면 worker가 expired).
 * 확인 대기 역할은 iam.user_roles에 들어가지 않으므로 결재 판정 밖이다.
 */
export const adminRequests = org.table(
  'admin_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 화면 번호 AR-001(domain adminRequestNo ← 시퀀스 org.admin_request_seq) */
    no: text('no').notNull(),
    kind: text('kind', { enum: ADMIN_REQUEST_KINDS_DB }).notNull(),
    status: text('status', { enum: ADMIN_REQUEST_STATUSES_DB }).notNull().default('wait'),
    requester: text('requester').notNull(),
    /** 받는 사람 — 정책은 null, 이름 · 부서 수정은 신청자 자신 */
    target: text('target'),
    title: text('title').notNull(),
    why: text('why').notNull(),
    impact: text('impact').notNull().default(''),
    before: jsonb('before').$type<Record<string, unknown>>().notNull(),
    after: jsonb('after').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    until: timestamp('until', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** 확인 · 거절한 사람(취소 = 신청자, 자동 취소 = null) */
    decidedBy: text('decided_by'),
    rejectWhy: text('reject_why'),
    rev: integer('rev').notNull().default(1),
  },
  (t) => [
    uniqueIndex('admin_requests_no_uq').on(t.no),
    check('admin_requests_kind_ck', sql`${t.kind} in ${list(ADMIN_REQUEST_KINDS_DB)}`),
    check('admin_requests_status_ck', sql`${t.status} in ${list(ADMIN_REQUEST_STATUSES_DB)}`),
    check('admin_requests_target_ck', sql`(${t.kind} = 'policy_loosen') = (${t.target} is null)`),
    check('admin_requests_decided_ck', sql`(${t.status} = 'wait') = (${t.decidedAt} is null)`),
    // 거절 사유(F-1599 · T-P6-101 0047): 역할 변경(role_change) 거절만 선택(null — 예전 ‘(사유 없음)’ 라벨 저장은 BE에서 뺀다), 다른 종류 거절은 필수. 넣은 사유는 빈 글 · 공백만이 아니다
    check('admin_requests_reject_ck', sql`(${t.rejectWhy} is null or char_length(btrim(${t.rejectWhy})) > 0) and (${t.status} <> 'no' or ${t.kind} = 'role_change' or ${t.rejectWhy} is not null)`),
    check('admin_requests_until_ck', sql`${t.until} > ${t.createdAt}`),
    check('admin_requests_why_ck', sql`char_length(${t.why}) between 1 and 1000`),
    // 자동 취소 worker · 확인 대기 수(홈 · 결재함 박스)
    index('admin_requests_wait_idx').on(t.until).where(sql`${t.status} = 'wait'`),
    index('admin_requests_target_idx').on(t.target),
    index('admin_requests_requester_idx').on(t.requester),
    // 이름 · 부서 수정은 사람마다 하나(목업 ‘처리 중인 요청이 이미 있습니다’), 역할 요청은 받는 사람마다 하나 — 둘째는 409 pending_exists
    uniqueIndex('admin_requests_profile_open_uq').on(t.requester).where(sql`${t.kind} = 'profile' and ${t.status} = 'wait'`),
    // T-P4-201 역할 · 시스템 변경 요청(role_change)도 사람마다 하나 · 받는 사람 = 신청자 자신(0038)
    uniqueIndex('admin_requests_rolechg_open_uq').on(t.requester).where(sql`${t.kind} = 'role_change' and ${t.status} = 'wait'`),
    check('admin_requests_rolechg_target_ck', sql`${t.kind} <> 'role_change' or ${t.target} = ${t.requester}`),
    uniqueIndex('admin_requests_role_open_uq').on(t.target).where(sql`${t.kind} in ('role_grant', 'role_widen') and ${t.status} = 'wait'`),
  ],
);

/**
 * 메일 설정(T-P4-301 · 0037 · F-779 SMTP 몫) — 한 행(id = 1). 행이 없거나 host가 null이면 메일 끔(앱 알림만).
 * 목업 settings.html 91줄 SMTP 서버 · 발신 주소. **비밀번호는 참조만**(password_ref — file:/… · env:…, 값 금지).
 */
export const SMTP_SECURITY_DB = ['none', 'starttls', 'tls'] as const;
export const orgMail = org.table(
  'mail',
  {
    id: smallint('id').primaryKey().default(1),
    host: text('host'),
    port: integer('port'),
    security: text('security', { enum: SMTP_SECURITY_DB }),
    fromAddr: text('from_addr'),
    username: text('username'),
    passwordRef: text('password_ref'),
    rev: integer('rev').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
  (t) => [
    check('mail_one_row_ck', sql`${t.id} = 1`),
    // 켜짐(host 있음)이면 포트 · 보안 · 발신 주소가 모두 있다, 꺼짐이면 모두 없다
    check('mail_on_ck', sql`(${t.host} is null) = (${t.port} is null) and (${t.host} is null) = (${t.security} is null) and (${t.host} is null) = (${t.fromAddr} is null)`),
    check('mail_port_ck', sql`${t.port} is null or ${t.port} between 1 and 65535`),
    check('mail_security_ck', sql`${t.security} is null or ${t.security} in ${list(SMTP_SECURITY_DB)}`),
    check('mail_len_ck', sql`char_length(coalesce(${t.host}, '')) <= 253 and char_length(coalesce(${t.fromAddr}, '')) <= 254 and char_length(coalesce(${t.username}, '')) <= 128`),
    check('mail_password_ref_ck', sql`${t.passwordRef} is null or ((${t.passwordRef} ~ '^file:/[A-Za-z0-9._/-]+$' or ${t.passwordRef} ~ '^env:[A-Z][A-Z0-9_]{0,63}$') and position('/..' in ${t.passwordRef}) = 0 and char_length(${t.passwordRef}) <= 300)`),
  ],
);
