import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, check, date, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { projects } from './schema-org.js';

/**
 * B0 스키마 — 계정 · 역할 · 담당 시스템 · 세션 · 감사.
 * 모듈마다 PostgreSQL 스키마를 나눈다(백엔드 구성안 §4.1). 나머지(사전 · 결재 · 모델)는 B1부터.
 */
export const iam = pgSchema('iam');
export const audit = pgSchema('audit');

export const users = iam.table(
  'users',
  {
    id: text('id').primaryKey(), // 로그인 ID — 삭제해도 영구 예약(reserved_ids)
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    org: text('org').notNull().default(''),
    phone: text('phone').notNull().default(''),
    mail: text('mail').notNull(),
    /** 표시 이름(T-P4-203b — 마이페이지 › 프로필, 목업 mypage.html 43줄). null = 계정 이름 */
    dispName: text('disp_name'),
    /** 내 연락처 · 표시 이름 저장의 낙관적 잠금(iamSetMyProfile If-Match) */
    profileRev: integer('profile_rev').notNull().default(1),
    status: text('status', { enum: ['active', 'stopped', 'locked'] }).notNull().default('active'),
    kind: text('kind', { enum: ['in', 'out', 'aud'] }).notNull().default('in'),
    /** 사업(org.projects — T-P4-101 · 0036, ON DELETE SET NULL · ON UPDATE CASCADE) */
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null', onUpdate: 'cascade' }),
    until: date('until'), // 사용 기한 (외주 · 감리 필수)
    viewScope: text('view_scope', { enum: ['org', 'sys'] }), // 예외만 저장
    viewWhy: text('view_why'),
    auth: text('auth', { enum: ['local', 'sso'] }).notNull().default('local'),
    pwHash: text('pw_hash'),
    pwTemp: boolean('pw_temp').notNull().default(false),
    pwTempUntil: timestamp('pw_temp_until', { withTimezone: true }),
    pwAt: timestamp('pw_at', { withTimezone: true }),
    fails: integer('fails').notNull().default(0),
    lockUntil: timestamp('lock_until', { withTimezone: true }),
    /** 오르면 그 사람의 열린 세션이 모두 끝난다 (권한 회수 · 중지 · 기한 만료 · 비밀번호 초기화) */
    sessRev: bigint('sess_rev', { mode: 'number' }).notNull().default(0),
    /** 사용 기한 만료 작업(T-P4-301 · worker iam.users_expire)이 처리한 때 — until < 오늘(KST)이고 (null 또는 처리한 날(KST) ≤ until)인 계정만 다시 처리(기한을 늘렸다 다시 지나면 또 처리). 식은 domain USERS_EXPIRE_WHERE 한 곳 */
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * 사용 중지 사유 · 때 · 한 사람(T-P5-001 · F-1507 · 0042 — 계정 패널 상태 ‘사용 중지 — 사유’, BH-settings-118 · 137). 중지(iamStopUser)가 세 칸을 채우고
     * 다시 사용(iamResumeUser)이 비운다. 0042 이전에 중지된 행 · 다른 경로(시드)로 중지된 행은 비어 있다(화면은 ‘사용 중지’만 — domain userStopNote).
     */
    stopWhy: text('stop_why'),
    stoppedAt: timestamp('stopped_at', { withTimezone: true }),
    stoppedBy: text('stopped_by'),
  },
  (t) => [
    uniqueIndex('users_mail_uq').on(sql`lower(${t.mail})`),
    check('users_stop_why_ck', sql`${t.stopWhy} is null or char_length(btrim(${t.stopWhy})) between 1 and 200`),
  ],
);

export const userRoles = iam.table(
  'user_roles',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['modeler', 'biz', 'da', 'owner', 'admin', 'auditor'] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

export const userSystems = iam.table(
  'user_systems',
  {
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    systemCode: text('system_code').notNull(), // 시스템 코드 또는 '전체'
  },
  (t) => [primaryKey({ columns: [t.userId, t.systemCode] })],
);

export const reservedIds = iam.table('reserved_ids', {
  id: text('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = iam.table(
  'sessions',
  {
    /** 쿠키 토큰의 SHA-256 — 토큰 원문은 저장하지 않는다 */
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** 만들 때의 users.sess_rev — 다르면 무효 */
    rev: bigint('rev', { mode: 'number' }).notNull(),
    /** 임시 비밀번호 변경 전용 세션 (14 §8) */
    pwChangeOnly: boolean('pw_change_only').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp('last_seen', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ip: text('ip'),
    ua: text('ua'),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** 전후 값 jsonb 모양 — @neodb/domain AuditValues와 같은 구조(worktree 접합 때문에 import 없이 구조 타입으로 둔다) */
export type AuditJson = string | number | boolean | null | AuditJson[] | { [key: string]: AuditJson };
export type AuditJsonObject = { [key: string]: AuditJson };

/**
 * 추가만 하는 감사 로그 — 운영 DB 계정은 INSERT · SELECT만(B0 — 권한 회수는 T-P1-17), 5년 보관(백엔드 구성안 §4.1).
 * **월 단위 범위 파티션**(PARTITION BY RANGE (at), 파티션 이름 events_yYYYYmMM, UTC 월 경계) — 파티션 표 · 파티션 · 미리
 * 만들기 함수(audit.ensure_events_partitions)는 마이그레이션 0001이 SQL로 만든다(drizzle은 파티션을 모른다).
 * 기본 키는 파티션 열을 포함해야 해서 (id, at). 파티션이 없는 달의 행 쓰기는 실패한다(기본 파티션 없음 — audit.ts).
 * 쓰기는 업무 변경과 같은 트랜잭션(§13.5 — @neodb/domain AuditWriteInput → auditRow).
 */
export const auditEvents = audit.table(
  'events',
  {
    id: bigserial('id', { mode: 'number' }).notNull(), // 순번 — 옛 표(events_legacy)의 시퀀스를 이어 쓴다
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    actorId: text('actor_id'), // 불변 실행자 키
    actorName: text('actor_name'), // 당시 이름
    forId: text('for_id'), // 대리였다면 원 담당자
    act: text('act').notNull(),
    target: text('target').notNull().default(''),
    why: text('why').notNull().default(''),
    sysCode: text('sys_code'), // 감리 열람 범위 판정용
    kind: text('kind', { enum: ['admin', 'work'] }).notNull().default('work'),
    result: text('result', { enum: ['ok', 'denied', 'failed'] }).notNull().default('ok'),
    ip: text('ip'),
    /** 바뀐 칸의 이전 값(새로 만들기면 null) — @neodb/domain auditDiff로 만든다 */
    before: jsonb('before').$type<AuditJsonObject>(),
    /** 바뀐 칸의 새 값(지우기면 null) */
    after: jsonb('after').$type<AuditJsonObject>(),
  },
  (t) => [
    primaryKey({ name: 'events_pkey', columns: [t.id, t.at] }),
    index('events_at_idx').on(t.at),
    index('events_actor_idx').on(t.actorId),
  ],
);
export * from './schema-dict.js';

/** catalog · types · model(T-P2-401) */
export * from './schema-catalog.js';

/** appr · outbox · dict.item_reservations(T-P2-201) */
export * from './schema-appr.js';

/** api — 멱등 키 등 API 공용 시설(T-P2-011) */
export * from './schema-api.js';

/** model 저장 표 — 갱신 · 체크포인트 · 항목 변경 · 변경 묶음(T-P2-402b) */
export * from './schema-model-store.js';

/** intake — 엑셀 정의서 가져오기 묶음 · 문제 · 모델 초안(T-P2-301) */
export * from './schema-intake.js';
/** intake — 사전 엑셀 일괄 묶음 · 행 · 보류 · 기준본(T-P3-101) */
export * from './schema-dict-batch.js';

/** 모델 스냅샷(불변) · outputs 산출물 기록(T-P2-601) */
export * from './schema-snapshots.js';
export * from './schema-outputs.js';

/** iam.user_areas — 할당 업무 영역(T-P2-605a, FB-7) */
export * from './schema-user-areas.js';
// T-P2-501 판정 투영(설계 §13.3) — 세대 · 바뀐 참조 · 머리 · attr_idx · entity_idx · 역참조 색인
export * from './schema-judge.js';

/** notify — 앱 알림 · 알림 설정(T-P3-701) */
export * from './schema-notify.js';

/** 물리 반영 기준 스냅샷(T-P3-011) */
export * from './schema-phys-basis.js';

/** dict — 후보 큐 · 공표 차수 · 영구 삭제 로그 · 연관 재진단(T-P3-201) */
export * from './schema-candidates.js';
export * from './schema-publications.js';

// 검수 기준 판 · 영향 · 제안 · 도메인 그룹 기록(T-P3-301)
export * from './schema-policy.js';

// 타입 규칙 변경 기록(판) · 타입 추가 요청(T-P3-401)
export * from './schema-types.js';

// 공통표준 새 판 묶음 · 판 보관 · 저장한 용어 분석(T-P3-601)
export * from './schema-common.js';

// 기관 정보 · 사업 · 관리 변경 확인 요청(T-P4-101)
export * from './schema-org.js';
// T-P4-301 — 인증 방식 · SSO 연결 · 흐름 · 재생 막기 · 메일 설정(org.mail) · 메일 기록(notify.mails)
export * from './schema-auth.js';
// T-P4-201 — 결재 위임(iam.delegations)
export * from './schema-deleg.js';
// T-P5-202 — DB 카탈로그(dbcat) 원천 · 판 · 판 행 · 비교 · 준수 실행
export * from './schema-dbcat.js';
// T-P6-102 — 운영 확인(ops) 점검 최신값 · 백업 실행 · 정기 작업 실행 · 프로세스 시작 · 알림(SC-OPS)
export * from './schema-ops.js';
