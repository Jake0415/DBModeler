import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { OPS_ALERT_LEVELS, OPS_ALERT_STATES, OPS_BACKUP_KINDS, OPS_JOB_RESULTS, OPS_KEY_RE, OPS_LEVELS, OPS_LIMITS, OPS_RUN_RESULTS } from '@neodb/domain';
import {
  OPS_ALERT_LEVELS_DB, OPS_ALERT_STATES_DB, OPS_BACKUP_KINDS_DB, OPS_JOB_RESULTS_DB, OPS_KEY_RE_DB, OPS_LEVELS_DB, OPS_RUN_RESULTS_DB, OPS_START_SOURCES_DB, OPS_WHAT_MAX_DB,
  opsAlerts, opsBackupRuns, opsChecks, opsJobRuns, opsServiceStarts,
} from '../src/schema-ops.js';

/**
 * T-P6-102 — 0048: ops 스키마(04-ops-self-check-plan §3.3 · §8.4 · §8.7 · §8.10 T-09). 데이터를 지우지 않는다(새 스키마만).
 * 값 목록은 @neodb/domain ops.ts와 같다(worktree 접합 때문에 schema-ops.ts는 domain을 import하지 않는다 — 같음은 여기서 본다).
 */
const FILE = fileURLToPath(new URL('../migrations/0048_p6_102_ops.sql', import.meta.url));
const SQL = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const JOURNAL = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations/meta/_journal.json', import.meta.url)), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
const cols = (t: Parameters<typeof getTableConfig>[0]) => getTableConfig(t).columns.map((c) => c.name);
const checks = (t: Parameters<typeof getTableConfig>[0]) => getTableConfig(t).checks.map((c) => c.name);
const idx = (t: Parameters<typeof getTableConfig>[0]) => getTableConfig(t).indexes.map((i) => i.config.name);

describe('0048 ops 스키마 계약', () => {
  it('마이그레이션 0048_p6_102_ops가 저널 다음 번호로 있다 · 지우는 문장이 없다', () => {
    expect(JOURNAL.entries.at(-1)).toMatchObject({ idx: 48, tag: '0048_p6_102_ops' });
    expect(SQL).toContain('CREATE SCHEMA "ops"');
    expect(SQL).not.toMatch(/\bDROP\s+(TABLE|SCHEMA|COLUMN)\b|\bDELETE\s+FROM\b|\bTRUNCATE\b/i);
  });

  it('값 목록이 domain과 같다', () => {
    expect(OPS_LEVELS_DB).toEqual(OPS_LEVELS);
    expect(OPS_ALERT_LEVELS_DB).toEqual(OPS_ALERT_LEVELS);
    expect(OPS_ALERT_STATES_DB).toEqual(OPS_ALERT_STATES);
    expect(OPS_BACKUP_KINDS_DB).toEqual(OPS_BACKUP_KINDS);
    expect(OPS_RUN_RESULTS_DB).toEqual(OPS_RUN_RESULTS);
    expect(OPS_JOB_RESULTS_DB).toEqual(OPS_JOB_RESULTS);
    expect(OPS_KEY_RE_DB).toBe(OPS_KEY_RE.source);
    expect(OPS_WHAT_MAX_DB).toBe(OPS_LIMITS.whatMax);
    expect(OPS_START_SOURCES_DB).toEqual(['host', 'app']);
  });

  it('[ARCH-13.7] ops.checks — 키별 최신값 하나 · 열리기 전 fail 연속(§8.7 2회) · 측정 시각(§8.6 신선도)', () => {
    expect(cols(opsChecks)).toEqual(['key', 'level', 'value', 'message', 'measured_at', 'fail_streak', 'updated_at']);
    expect(getTableConfig(opsChecks).columns.find((c) => c.name === 'key')!.primary).toBe(true);
    expect(checks(opsChecks)).toEqual(expect.arrayContaining(['checks_key_ck', 'checks_level_ck', 'checks_streak_ck']));
  });

  it('[ARCH-13.7] ops.backup_runs — 호스트 실행 ID로 중복 없이(§8.4) · 진행 중 ↔ 끝 시각 없음 · 검증된 복구점은 복구 시험 행만(§8.4 ③)', () => {
    expect(cols(opsBackupRuns)).toEqual(['id', 'kind', 'started_at', 'ended_at', 'result', 'size_bytes', 'recover_point', 'error', 'recorded_at']);
    expect(checks(opsBackupRuns)).toEqual(expect.arrayContaining(['backup_runs_kind_ck', 'backup_runs_result_ck', 'backup_runs_end_ck', 'backup_runs_point_ck', 'backup_runs_id_ck', 'backup_runs_error_ck']));
    expect(idx(opsBackupRuns)).toContain('backup_runs_kind_idx');
    expect(SQL).toContain(`CHECK ("ops"."backup_runs"."recover_point" is null or ("ops"."backup_runs"."kind" = 'restore-test' and "ops"."backup_runs"."result" = 'ok'))`);
  });

  it('[ARCH-13.7] ops.job_runs — 예약 시각 · 시도별 한 줄(부수 효과 1회 — §8.10 T-09)', () => {
    expect(cols(opsJobRuns)).toEqual(['id', 'job', 'scheduled_for', 'attempt', 'started_at', 'ended_at', 'result', 'processed', 'error']);
    expect(idx(opsJobRuns)).toEqual(expect.arrayContaining(['job_runs_once_uq', 'job_runs_job_idx']));
    expect(checks(opsJobRuns)).toEqual(expect.arrayContaining(['job_runs_result_ck', 'job_runs_end_ck', 'job_runs_attempt_ck']));
  });

  it('[ARCH-13.7] ops.service_starts — 서비스 · 시작 시각 하나(호스트 요약 대조 기록 — §8.1)', () => {
    expect(cols(opsServiceStarts)).toEqual(['id', 'service', 'started_at', 'prev_exit_code', 'oom', 'source', 'recorded_at']);
    expect(idx(opsServiceStarts)).toContain('service_starts_uq');
  });

  it('[BH-ops-status-017 ~ 021] ops.alerts — 키별 열린 행 하나(§8.7 유일 제약) · 해결 ↔ 해결 시각 · 확인은 셋 함께 · 조건부 갱신 rev', () => {
    expect(cols(opsAlerts)).toEqual([
      'id', 'key', 'level', 'state', 'what', 'to_roles', 'opened_at', 'last_at', 'count', 'notified_at', 'ok_streak', 'acked_by', 'acked_by_name', 'acked_at', 'resolved_at', 'rev',
    ]);
    expect(idx(opsAlerts)).toEqual(expect.arrayContaining(['alerts_open_uq', 'alerts_opened_idx']));
    expect(SQL).toMatch(/CREATE UNIQUE INDEX "alerts_open_uq" ON "ops"\."alerts" USING btree \("key"\) WHERE "ops"\."alerts"\."state" = 'open'/);
    expect(checks(opsAlerts)).toEqual(expect.arrayContaining(['alerts_key_ck', 'alerts_level_ck', 'alerts_state_ck', 'alerts_resolved_ck', 'alerts_ack_ck', 'alerts_what_ck', 'alerts_count_ck']));
    expect(SQL).toMatch(/"acked_by" text[^,]*,/);
    expect(SQL).toContain('REFERENCES "iam"."users"("id") ON DELETE set null');
  });

  it('[ARCH-13.7] 권한 — 앱 계정은 ops 읽기 · 쓰기 · 정리(1년 보관), 읽기 전용은 읽기만, 백업 계정 · PUBLIC은 없음', () => {
    expect(SQL).toContain('REVOKE ALL ON SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;');
    expect(SQL).toContain('GRANT USAGE ON SCHEMA "ops" TO neodb_app, neodb_ro;');
    expect(SQL).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "ops" TO neodb_app;');
    expect(SQL).toContain('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA "ops" TO neodb_app;');
    expect(SQL).toContain('GRANT SELECT ON ALL TABLES IN SCHEMA "ops" TO neodb_ro;');
    expect(SQL).not.toMatch(/GRANT[^;]*"ops"[^;]*neodb_backup/);
  });
});
