import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, check, index, integer, jsonb, pgSchema, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from './schema.js';

/**
 * ops 스키마(T-P6-102 · 0048) — 운영 확인 최소 기능(docs/arch/04-ops-self-check-plan.md §3.3 · §8.4 · §8.7 · §8.10). 관제 시스템이 아니다:
 * job-worker(201)가 5분마다 점검해 checks를 갱신하고 알림 전이(@neodb/rules opsAlertStep)를 alerts에 같은 트랜잭션으로 반영한다. api(201)는 읽기 + 알림 확인(ack)만.
 * 값 목록은 @neodb/domain ops.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 test/p6-102-schema.test.ts가 본다).
 *
 * 보관(§3.3): checks 최신값만(키별 한 줄) · backup_runs · job_runs · service_starts · alerts 1년(OPS_LIMITS.keepDays) — 정리는 worker 정기 작업 ops.retention(201).
 * DB 역할(설계 §8.7 — 0048 · infra/postgres/initdb/10-roles.sql, 리뷰 TP6102-01):
 *   neodb_app        — ops 읽기 + alerts 확인 열(acked_by · acked_by_name · acked_at · rev)만 갱신 + ops.open_checks_stale(‘점검 멈춤’ 열기, §8.6) 실행. 그 밖 쓰기 없음.
 *   neodb_ops_writer — 호스트 예약 실행기: backup_runs · service_starts INSERT만(SELECT 없음 — 중복 무시는 대상 없는 ON CONFLICT DO NOTHING으로.
 *                      ON CONFLICT (id)처럼 대상을 적으면 SELECT 권한이 필요해 거부된다).
 *   neodb_ops_worker — job-worker 점검 · 알림 전이 · 보존: checks · job_runs · alerts 읽기 · 쓰기 · 정리, service_starts 읽기 · 대조 기록(source app 포함) · 정리, backup_runs 읽기 · 정리.
 *   neodb_ro 읽기. 두 운영 역할은 NOLOGIN — 접속(LOGIN · 비밀번호 · 서비스 연결)은 운영 설치 몫.
 */
export const ops = pgSchema('ops');

export const OPS_LEVELS_DB = ['ok', 'warn', 'fail', 'unk'] as const;
export const OPS_ALERT_LEVELS_DB = ['warn', 'fail'] as const;
export const OPS_ALERT_STATES_DB = ['open', 'resolved'] as const;
export const OPS_BACKUP_KINDS_DB = ['full', 'diff', 'wal-check', 'file-replicate', 'file-snapshot', 'restore-test'] as const;
export const OPS_RUN_RESULTS_DB = ['running', 'ok', 'fail'] as const;
export const OPS_JOB_RESULTS_DB = ['running', 'ok', 'retry', 'fail', 'killed', 'missed'] as const;
export const OPS_START_SOURCES_DB = ['host', 'app'] as const;
/** 점검 키 꼴(domain OPS_KEY_RE.source) — restart · disk.data · jobs.iam.expire-accounts */
export const OPS_KEY_RE_DB = '^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)*$';
export const OPS_WHAT_MAX_DB = 500;
const OPS_ALERT_ROLES_DB = ['admin', 'owner'] as const;

const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
const arr = (xs: readonly string[]) => sql.raw(`array[${xs.map((x) => `'${x}'`).join(',')}]::text[]`);
const num = (n: number) => sql.raw(String(n));
const keyRe = sql.raw(`'${OPS_KEY_RE_DB}'`);

/** 점검 최신값 — 키별 한 줄(§3.3). value = 점검별 측정값(JSON — 201이 키별 모양을 정한다), fail_streak = 알림이 열리기 전 fail 연속 수(§8.7 2회) */
export const opsChecks = ops.table(
  'checks',
  {
    key: text('key').primaryKey(),
    level: text('level', { enum: OPS_LEVELS_DB }).notNull(),
    value: jsonb('value').notNull().default(sql`'{}'::jsonb`),
    message: text('message').notNull().default(''),
    /** 측정 시각 — 상태 API가 신선도(15분)를 이것으로 판단(§8.6) */
    measuredAt: timestamp('measured_at', { withTimezone: true }).notNull(),
    failStreak: integer('fail_streak').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('checks_key_ck', sql`${t.key} ~ ${keyRe} and char_length(${t.key}) <= 100`),
    check('checks_level_ck', sql`${t.level} in ${list(OPS_LEVELS_DB)}`),
    check('checks_streak_ck', sql`${t.failStreak} >= 0`),
    check('checks_message_ck', sql`char_length(${t.message}) <= ${num(OPS_WHAT_MAX_DB)}`),
  ],
);

/**
 * 백업 실행(§3.3 · §8.4) — id = 호스트 예약 실행기의 실행 ID(로컬 기록 · 백업 저장소 status 파일과 같은 ID — 다시 보내도 한 줄, ON CONFLICT DO NOTHING).
 * 진행 중이면 끝 시각 없음. 검증된 복구점(recover_point)은 복구 시험(restore-test)이 성공한 행에만 — 추정 시각을 남기지 않는다(§8.4 ③ · OP-05).
 */
export const opsBackupRuns = ops.table(
  'backup_runs',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: OPS_BACKUP_KINDS_DB }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    result: text('result', { enum: OPS_RUN_RESULTS_DB }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    recoverPoint: timestamp('recover_point', { withTimezone: true }),
    /** 정해진 요약 줄만(원문 출력은 호스트 제한 디렉터리 — §8.8) */
    error: text('error'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('backup_runs_kind_idx').on(t.kind, t.startedAt),
    check('backup_runs_id_ck', sql`char_length(${t.id}) between 1 and 128`),
    check('backup_runs_kind_ck', sql`${t.kind} in ${list(OPS_BACKUP_KINDS_DB)}`),
    check('backup_runs_result_ck', sql`${t.result} in ${list(OPS_RUN_RESULTS_DB)}`),
    check('backup_runs_end_ck', sql`(${t.result} = 'running') = (${t.endedAt} is null) and (${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt})`),
    check('backup_runs_point_ck', sql`${t.recoverPoint} is null or (${t.kind} = 'restore-test' and ${t.result} = 'ok')`),
    check('backup_runs_error_ck', sql`${t.error} is null or char_length(${t.error}) <= ${num(OPS_WHAT_MAX_DB)}`),
    check('backup_runs_size_ck', sql`${t.sizeBytes} is null or ${t.sizeBytes} >= 0`),
  ],
);

/**
 * 정기 작업 실행(§3.9 · §8.10 T-09) — 예약 시각(scheduled_for) · 시도(attempt)별 한 줄: 같은 예약을 두 번 처리하지 않는다(부수 효과 1회).
 * result = domain OPS_JOB_RESULTS(running · ok · retry · fail 소진 · killed 강제 종료 · missed 예약 누락 — 누락은 started_at = 발견 시각, ended_at 같은 값).
 */
export const opsJobRuns = ops.table(
  'job_runs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    job: text('job').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    attempt: integer('attempt').notNull().default(1),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    result: text('result', { enum: OPS_JOB_RESULTS_DB }).notNull(),
    processed: integer('processed'),
    error: text('error'),
    /**
     * 큐(pg-boss) 작업 id — 시도 시작 때 기록(0050 · D-187). 강제 종료 시도의 소진 여부는 이 작업의 큐 상태로만 확정한다(§8.10 T-09 · TP6201-RR1-02).
     * NULL = 0050 전 기록 · id를 받지 못함 → 큐 대조 없이 시도 번호로만(확인 안 됨).
     */
    queueJobId: uuid('queue_job_id'),
  },
  (t) => [
    uniqueIndex('job_runs_once_uq').on(t.job, t.scheduledFor, t.attempt),
    index('job_runs_job_idx').on(t.job, t.startedAt),
    index('job_runs_queue_job_idx').on(t.queueJobId),
    check('job_runs_job_ck', sql`${t.job} ~ ${keyRe} and char_length(${t.job}) <= 100`),
    check('job_runs_result_ck', sql`${t.result} in ${list(OPS_JOB_RESULTS_DB)}`),
    check('job_runs_end_ck', sql`(${t.result} = 'running') = (${t.endedAt} is null) and (${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt})`),
    check('job_runs_attempt_ck', sql`${t.attempt} between 1 and 10`),
    check('job_runs_processed_ck', sql`${t.processed} is null or ${t.processed} >= 0`),
    check('job_runs_error_ck', sql`${t.error} is null or char_length(${t.error}) <= ${num(OPS_WHAT_MAX_DB)}`),
  ],
);

/**
 * 프로세스 시작 기록(§3.2 · §8.1) — 재시작 수는 호스트에서 센다(docker inspect RestartCount · 이전 종료 코드 · OOMKilled를 호스트 요약으로) → worker가 대조 기록(source host).
 * 호스트 예약 실행기(neodb_ops_writer)가 남기는 줄은 source host, job-worker(neodb_ops_worker)가 스스로 뜰 때 남기는 줄은 source app — api(neodb_app)는 쓰지 않는다(§8.7).
 * 같은 서비스 · 같은 시작 시각은 한 줄.
 */
export const opsServiceStarts = ops.table(
  'service_starts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    service: text('service').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    prevExitCode: integer('prev_exit_code'),
    oom: boolean('oom').notNull().default(false),
    source: text('source', { enum: OPS_START_SOURCES_DB }).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('service_starts_uq').on(t.service, t.startedAt),
    check('service_starts_service_ck', sql`${t.service} ~ '^[a-z][a-z0-9-]{1,62}$'`),
    check('service_starts_source_ck', sql`${t.source} in ${list(OPS_START_SOURCES_DB)}`),
  ],
);

/**
 * 알림(§3.6 · §8.7) — 발생 하나가 한 줄(id = 발생 ID). 같은 키의 열린 행은 하나(alerts_open_uq) — 해결 뒤 다시 나쁘면 새 행(새 발생 ID).
 * 상태 변경은 조건부 갱신(WHERE state = 'open' AND rev = ?, rev + 1)과 알림 outbox를 같은 트랜잭션으로(201). 확인(ack)은 다시 알림만 멈춘다(원인 해결 전에는 닫히지 않음) —
 * ack 세 칸과 감사 ‘운영 알림 확인’을 같은 트랜잭션으로. to_roles = 받는 사람 역할(표시 — rules opsRecipients). 확인한 사람 계정이 지워져도 이름 · 시각은 남는다.
 */
export const opsAlerts = ops.table(
  'alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    level: text('level', { enum: OPS_ALERT_LEVELS_DB }).notNull(),
    state: text('state', { enum: OPS_ALERT_STATES_DB }).notNull().default('open'),
    what: text('what').notNull(),
    toRoles: text('to_roles').array().notNull().default(sql`'{}'::text[]`),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
    count: integer('count').notNull().default(1),
    /** 마지막으로 알린 시각 — 24시간마다 다시 알림의 기준 */
    notifiedAt: timestamp('notified_at', { withTimezone: true }).notNull().defaultNow(),
    /** ok 연속 수 — 3이면 해결(§8.7) */
    okStreak: integer('ok_streak').notNull().default(0),
    ackedBy: text('acked_by').references(() => users.id, { onDelete: 'set null' }),
    ackedByName: text('acked_by_name'),
    ackedAt: timestamp('acked_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    rev: integer('rev').notNull().default(1),
  },
  (t) => [
    uniqueIndex('alerts_open_uq').on(t.key).where(sql`${t.state} = 'open'`),
    index('alerts_opened_idx').on(t.openedAt),
    check('alerts_key_ck', sql`${t.key} ~ ${keyRe} and char_length(${t.key}) <= 100`),
    check('alerts_level_ck', sql`${t.level} in ${list(OPS_ALERT_LEVELS_DB)}`),
    check('alerts_state_ck', sql`${t.state} in ${list(OPS_ALERT_STATES_DB)}`),
    check('alerts_resolved_ck', sql`(${t.state} = 'resolved') = (${t.resolvedAt} is not null)`),
    check('alerts_ack_ck', sql`(${t.ackedAt} is null and ${t.ackedBy} is null and ${t.ackedByName} is null) or (${t.ackedAt} is not null and ${t.ackedByName} is not null)`),
    check('alerts_what_ck', sql`char_length(btrim(${t.what})) between 1 and ${num(OPS_WHAT_MAX_DB)}`),
    check('alerts_count_ck', sql`${t.count} >= 1 and ${t.okStreak} >= 0 and ${t.rev} >= 1 and ${t.lastAt} >= ${t.openedAt}`),
    check('alerts_to_ck', sql`${t.toRoles} <@ ${arr(OPS_ALERT_ROLES_DB)}`),
  ],
);
