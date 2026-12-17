// SC-OPS worker 작업(T-P6-201) — ops.check(5분 점검 → 알림 전이, 04 §3.5 · §8.7) · ops.retention(보존 1년, §3.3 · OPS_LIMITS.keepDays).
// ops 표 쓰기는 운영 쓰기 역할(neodb_ops_worker)만 — OPS_DATABASE_URL(그 역할로 로그인, infra 할 일) 또는 OPS_DATABASE_ROLE(로그인 계정이 SET ROLE — 그 역할의 구성원이어야 한다).
// 둘 다 없으면 작업은 경고만 남기고 끝난다(앱 계정으로 대신 쓰지 않는다 — 앱 계정은 ops 읽기 + ACK 열만, 0048).
import { createDb, type Db } from '@neodb/db';
import { OPS_LIMITS, type OpsAlertLevel, type OpsCheckKey, type Role } from '@neodb/domain';
import { opsRecipients } from '@neodb/rules';
import { sql } from 'drizzle-orm';
import type { Logger } from '../log.js';
import { loadNotifyCtx } from '../notify/context.js';
import { defineJob, type JobDefinition, type JobSender } from '../jobs/registry.js';
import { applyCheckResult } from './alerts.js';
import { evaluateChecks } from './checks.js';
import { measureOps, type MeasureDeps } from './measure.js';

export const OPS_CHECK_JOB = 'ops.check';
/** 5분마다(UTC — 시각 무관) */
export const OPS_CHECK_CRON = '*/5 * * * *';
export const OPS_RETENTION_JOB = 'ops.retention';
/** 매주 일요일 03:40 KST(토 18:40 UTC) — 다른 정기 작업(00:05 · 02:10 · 03:30 · 04:00)과 겹치지 않게 */
export const OPS_RETENTION_CRON = '40 18 * * 6';

export interface OpsEnv { OPS_DATABASE_URL?: string; OPS_DATABASE_ROLE?: string; DATABASE_URL?: string; OPS_HOST_SUMMARY?: string; OPS_TLS_URL?: string }
const SAFE_ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

/** 운영 쓰기 연결 설정 — 없으면 null. 역할 이름이 식별자 꼴이 아니면 시작 실패 */
export function opsDbConfig(env: OpsEnv): { url: string; role: string | null } | null {
  const url = env.OPS_DATABASE_URL?.trim() || (env.OPS_DATABASE_ROLE?.trim() ? env.DATABASE_URL?.trim() : '');
  if (!url) return null;
  const role = env.OPS_DATABASE_ROLE?.trim() || null;
  if (role && !SAFE_ROLE.test(role)) throw new Error(`OPS_DATABASE_ROLE '${role}'이 안전한 식별자(소문자 · 숫자 · _)가 아닙니다`);
  return { url, role };
}

/**
 * 운영 쓰기 연결 주소 — role이 있으면 연결 시작 옵션(options=-c role=…)으로 붙인다: 서버가 연결 때 역할을 바꾸고, 바꿀 수 없으면 연결 자체가 실패한다
 * (연결 뒤 SET ROLE을 따로 보내면 실패해도 로그인 계정 권한으로 질의가 돌 수 있다).
 */
export function opsDbUrl(c: { url: string; role: string | null }): string {
  if (!c.role) return c.url;
  const u = new URL(c.url);
  u.searchParams.set('options', `-c role=${c.role}`);
  return u.toString();
}

export function createOpsDb(c: { url: string; role: string | null }, max = 2): { db: Db; end: () => Promise<void> } {
  const { db, pool } = createDb(opsDbUrl(c), max);
  return { db, end: () => pool.end() };
}

export interface OpsJobDeps {
  getAppDb: () => Db;
  getOpsDb: () => Db | null;
  getSender?: () => JobSender;
  log?: Logger;
  now?: () => Date;
  hostSummaryPath?: string | null;
  tlsUrl?: string | null;
  retryLimits?: Readonly<Record<string, number>>;
  measure?: (d: MeasureDeps) => ReturnType<typeof measureOps>;
  outboxDispatch?: string;
}

/** 점검 한 번 — 측정 → 결과 → 결과마다 전이(한 건 실패가 나머지를 막지 않는다). 돌려주는 값 = 사건 수 · 실패 수 */
export async function runOpsCheck(d: OpsJobDeps): Promise<{ events: number; failed: number; outbox: number; skipped: boolean }> {
  const ops = d.getOpsDb();
  if (!ops) {
    d.log?.warn('운영 점검 건너뜀 — 운영 쓰기 연결(OPS_DATABASE_URL · OPS_DATABASE_ROLE)이 없습니다');
    return { events: 0, failed: 0, outbox: 0, skipped: true };
  }
  const now = (d.now ?? (() => new Date()))();
  const app = d.getAppDb();
  const m = await (d.measure ?? measureOps)({ appDb: app, now: () => now, hostSummaryPath: d.hostSummaryPath ?? null, tlsUrl: d.tlsUrl ?? null, retryLimits: d.retryLimits ?? {} });
  const results = evaluateChecks(m);
  // 받는 사람 역할(열 때 to_roles) — 앱 계정으로 사용자 문맥을 한 번 읽는다(ops 역할은 iam을 읽지 못한다). 전달 때 다시 검사한다(notify.ts)
  const ctx = await loadNotifyCtx(app, now);
  const toOf = (key: OpsCheckKey) => (level: OpsAlertLevel): Role[] => opsRecipients(ctx, key, level).to;
  let events = 0, failed = 0, outbox = 0;
  for (const r of results) {
    try {
      const x = await applyCheckResult(ops, r, toOf(r.key), now);
      if (x.event) { events++; d.log?.info('운영 알림 전이', { key: r.key, event: x.event, alertId: x.alertId }); }
      if (x.outbox) outbox++;
    } catch (e) {
      failed++;
      d.log?.error('운영 점검 저장 실패', { key: r.key, error: e instanceof Error ? e.name : 'Error' });
    }
  }
  if (outbox && d.getSender && d.outboxDispatch) await d.getSender().send(d.outboxDispatch, {}, {});
  return { events, failed, outbox, skipped: false };
}

/** 보존(1년) — 정기 작업 · 시작 · 백업 기록은 시작 시각, 알림은 해결된 것만 해결 시각 기준. 점검(ops.checks)은 최신값만이라 지울 것이 없다 */
export async function runOpsRetention(ops: Db, now: Date, keepDays = OPS_LIMITS.keepDays): Promise<Record<string, number>> {
  const cut = new Date(now.getTime() - keepDays * 86_400_000);
  return ops.transaction(async (tx) => {
    const n = async (s: ReturnType<typeof sql>) => (await tx.execute(s)).rowCount ?? 0;
    return {
      jobRuns: await n(sql`delete from ops.job_runs where started_at < ${cut} and result <> 'running'`),
      serviceStarts: await n(sql`delete from ops.service_starts where started_at < ${cut}`),
      backupRuns: await n(sql`delete from ops.backup_runs where started_at < ${cut} and result <> 'running'`),
      alerts: await n(sql`delete from ops.alerts where state = 'resolved' and resolved_at < ${cut}`),
    };
  });
}

export function createOpsJobs(d: OpsJobDeps): JobDefinition<Record<string, never>>[] {
  const check = defineJob<Record<string, never>>({
    // 재시도 없음 — 5분 뒤 다음 점검이 다시 잰다(점검이 밀리면 api가 30분 뒤 ‘점검 멈춤’을 연다)
    name: OPS_CHECK_JOB, timeoutSec: 120, retry: { limit: 0, delaySec: 0, backoff: false }, cron: OPS_CHECK_CRON,
    dedupeKey: () => OPS_CHECK_JOB,
    handler: async () => {
      const r = await runOpsCheck(d);
      d.log?.info('운영 점검', { ...r });
    },
  });
  const retention = defineJob<Record<string, never>>({
    name: OPS_RETENTION_JOB, timeoutSec: 600, retry: { limit: 2, delaySec: 300, backoff: true }, cron: OPS_RETENTION_CRON,
    handler: async () => {
      const ops = d.getOpsDb();
      if (!ops) { d.log?.warn('운영 기록 보존 정리 건너뜀 — 운영 쓰기 연결이 없습니다'); return; }
      d.log?.info('운영 기록 보존 정리', await runOpsRetention(ops, (d.now ?? (() => new Date()))()));
    },
  });
  return [check, retention];
}
