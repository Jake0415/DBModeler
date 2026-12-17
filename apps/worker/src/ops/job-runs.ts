// 정기 작업 실행 기록(T-P6-201, 04 §3.9 · §8.10 T-09) — worker 작업 실행마다 ops.job_runs 한 줄(운영 쓰기 역할).
// 결과: ok 성공 · retry 실패 뒤 재시도 남음 · fail 재시도 소진 · killed 중단 신호(시간 제한 · 종료) — missed(예약 누락)는 기록이 없는 칸이라 점검(opsJobAlertInput)이 ‘주기 × 2 성공 없음’으로 잡는다.
// 기록 실패(운영 DB 끊김 · 역할 없음)는 작업을 막지 않는다 — 경고 로그만. 오류는 이름 · 코드만 남긴다(§8.8 — 원문 · 경로 없음).
import { sql } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { EXPIRY_JOBS, type OpsJobResult } from '@neodb/domain';
import { defineJob, type JobDefinition } from '../jobs/registry.js';

/**
 * 기록하는 worker 작업 → OPS_JOBS key(화면 정기 작업 표). 예약 시각은 domain EXPIRY_JOB_CRONS(UTC) = 목업 주기 글(KST) — 시험이 같음을 본다.
 * OPS_JOBS의 backup · backup.restore-test는 호스트 예약 실행기(ops.backup_runs), iam.cleanup-sessions · files.retention · model.projection-verify는
 * worker 작업이 아직 없다(기록 없음 → 확인 안 됨 — followups).
 */
export const OPS_JOB_SOURCES: Readonly<Record<string, string>> = Object.freeze({
  [EXPIRY_JOBS.usersExpire]: 'iam.expire-accounts',
  [EXPIRY_JOBS.adminRequestsExpire]: 'org.expire-admin-requests',
});

const KST_H = 9;
const pad = (n: number) => String(n).padStart(2, '0');
const isNum = (s: string | undefined) => s !== undefined && /^\d{1,2}$/.test(s);

/** UTC cron → 목업 주기 글(매일 HH:MM · 매시 정각 · 매시 N분, 한국 시각). 그 밖의 꼴은 null */
export function cronKstText(cron: string): string | null {
  const [m, h, dom, mon, dow, ...rest] = cron.split(' ');
  if (rest.length || dom !== '*' || mon !== '*' || dow !== '*' || !isNum(m)) return null;
  if (h === '*') return Number(m) === 0 ? '매시 정각' : `매시 ${Number(m)}분`;
  if (!isNum(h)) return null;
  return `매일 ${pad((Number(h) + KST_H) % 24)}:${pad(Number(m))}`;
}

/** 예약 칸(scheduled_for) — 매일(M H * * *) · 매시(M * * * *)는 at 이전 마지막 예약 시각(재시도도 같은 칸), 그 밖은 분 단위로 내림 */
export function opsSlotOf(cron: string | undefined, at: Date): Date {
  const floorMin = new Date(Math.floor(at.getTime() / 60_000) * 60_000);
  if (!cron) return floorMin;
  const [m, h, dom, mon, dow] = cron.split(' ');
  if (dom !== '*' || mon !== '*' || dow !== '*' || !isNum(m)) return floorMin;
  const s = new Date(floorMin);
  s.setUTCSeconds(0, 0);
  s.setUTCMinutes(Number(m));
  if (h === '*') {
    if (s > at) s.setUTCHours(s.getUTCHours() - 1);
    return s;
  }
  if (!isNum(h)) return floorMin;
  s.setUTCHours(Number(h));
  if (s > at) s.setUTCDate(s.getUTCDate() - 1);
  return s;
}

/** 재시도 소진 — attempt(1부터)가 처음 1 + 재시도 수에 닿았다 */
export const retryExhausted = (attempt: number, retryLimit: number): boolean => attempt >= retryLimit + 1;

export interface JobRunRecorder {
  /** 실행 시작 — 기록 id(같은 작업 · 칸 · 시도가 이미 있으면 null). queueJobId = 큐(pg-boss) 작업 id(uuid가 아니면 비운다 — 0050 · D-187) */
  start(job: string, scheduledFor: Date, attempt: number, queueJobId?: string | null): Promise<number | null>;
  end(id: number, result: Exclude<OpsJobResult, 'running' | 'missed'>, error: string | null, processed: number | null): Promise<void>;
}

/** 오류 요약 — 이름 · 코드만(원문 메시지는 경로 · 값이 섞일 수 있다) */
const errSummary = (e: unknown): string => {
  const name = e instanceof Error ? e.name : 'Error';
  const code = (e as { code?: unknown } | null)?.code;
  return (typeof code === 'string' || typeof code === 'number' ? `${name} ${code}` : name).slice(0, 200);
};

/** 작업 정의에 실행 기록을 씌운다(같은 이름 · 시간 제한 · 재시도 · 예약 — 등록표에 그대로 넣는다) */
export function withJobRuns<T extends object>(def: JobDefinition<T>, opsKey: string, rec: JobRunRecorder, o: { now?: () => Date; log?: { warn(msg: string, f?: Record<string, unknown>): void } } = {}): JobDefinition<T> {
  const now = o.now ?? (() => new Date());
  const safe = async <R>(what: string, f: () => Promise<R>): Promise<R | null> => {
    try { return await f(); } catch (e) { o.log?.warn('정기 작업 기록 실패', { job: opsKey, what, error: errSummary(e) }); return null; }
  };
  return defineJob<T>({
    name: def.name, timeoutSec: def.timeoutSec, retry: { ...def.retry },
    ...(def.dedupeKey ? { dedupeKey: def.dedupeKey } : {}),
    ...(def.cron !== undefined ? { cron: def.cron } : {}),
    ...(def.concurrency !== undefined ? { concurrency: def.concurrency } : {}),
    handler: async (data, ctx) => {
      const attempt = ctx.retryCount + 1;
      const id = await safe('start', () => rec.start(opsKey, opsSlotOf(def.cron, now()), attempt, ctx.id));
      try {
        await def.handler(data, ctx);
      } catch (e) {
        const result = ctx.signal.aborted ? 'killed' : retryExhausted(attempt, def.retry.limit) ? 'fail' : 'retry';
        if (id != null) await safe('end', () => rec.end(id, result, errSummary(e), null));
        throw e;
      }
      if (id != null) await safe('end', () => rec.end(id, 'ok', null, null));
    },
  });
}

/** 기록하는 작업의 큐 사정(OPS_JOBS key → pg-boss 큐 이름 · 시간 제한 · 재시도 수) — 대조(reconcileJobRuns) · 소진 판정 */
export interface JobQueueInfo { queue: string; timeoutSec: number; retryLimit: number }
/** 큐가 시간 제한 넘긴 시도를 정리할 여유(pg-boss 유지 보수 주기 + 점검 주기) */
export const RECONCILE_GRACE_SEC = 300;
/** 강제 종료로 확정한 시도의 오류 칸 — 이름만(§8.8) */
export const KILLED_ERROR = 'killed';

/**
 * 끝 기록이 없는 시도 대조(§8.10 T-09 · TP6201-03) — 프로세스가 강제 종료되면 withJobRuns의 끝 기록(rec.end)이 돌지 않아 시도가 running으로 남는다.
 * 큐(pg-boss)는 시간 제한(expire)이 지나면 그 시도를 끝낸다(재시도 남음 → retry, 소진 → failed). 그래서 시작 뒤 시간 제한 + 여유가 지난 running은
 * 이미 끝난 시도다 → killed로 확정한다(끝 시각 = 지금, 오류 = 이름만). 단 시도 기록의 큐 작업 id(0050 · D-187)로 본 그 작업이 아직 이 시도로 실행 중
 * (active · retry_count = 시도 - 1)이면 확정하지 않는다(큐 정리 전). 소진 여부 = 시도 번호가 끝이거나 **그 작업**이 최종 실패(failed)
 * (TP6201-RR1-02 — 같은 큐의 다른 작업 실패는 보지 않는다). 큐 작업 id가 없거나 큐 표를 읽지 못하면 시도 번호로만(확인 안 됨).
 * 같은 행을 두 번 확정하지 않는다(result = 'running' 조건). 돌려주는 값 = 확정 수 · 그중 소진 수.
 */
export async function reconcileJobRuns(d: { opsDb: Db; appDb: Db; jobs: Readonly<Record<string, JobQueueInfo>>; now: Date; graceSec?: number }): Promise<{ killed: number; exhausted: number }> {
  let killed = 0, exhausted = 0;
  for (const [job, info] of Object.entries(d.jobs)) {
    const cut = new Date(d.now.getTime() - (info.timeoutSec + (d.graceSec ?? RECONCILE_GRACE_SEC)) * 1000);
    const rows = (await d.opsDb.execute(sql`select id, attempt, queue_job_id from ops.job_runs where job = ${job} and result = 'running' and started_at < ${cut} order by started_at`)).rows as Array<{ id: unknown; attempt: unknown; queue_job_id: unknown }>;
    for (const r of rows) {
      const attempt = Number(r.attempt);
      const q = await queueJobState(d.appDb, info.queue, r.queue_job_id);
      if (q && q.state === 'active' && q.retryCount === attempt - 1) continue;
      const u = await d.opsDb.execute(sql`update ops.job_runs set result = 'killed', ended_at = greatest(${d.now}, started_at), error = ${KILLED_ERROR} where id = ${Number(r.id)} and result = 'running'`);
      if (!u.rowCount) continue;
      killed++;
      if (retryExhausted(attempt, info.retryLimit) || q?.state === 'failed') exhausted++;
    }
  }
  return { killed, exhausted };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 큐 작업 id(pg-boss uuid)만 받는다 — 그 밖은 null(기록 칸이 uuid) */
export const queueJobIdOf = (v: unknown): string | null => (typeof v === 'string' && UUID_RE.test(v) ? v.toLowerCase() : null);

/**
 * 시도 기록의 큐 작업 하나의 상태(pg-boss pgboss.job — 같은 큐 이름 · 그 id만). id가 없거나 · 큐 표를 읽지 못하거나 · 작업이 지워졌으면 null(확인 안 됨).
 * 측정(measure.ts readJobs)도 같은 함수로 본다.
 */
export async function queueJobState(db: Pick<Db, 'execute'>, queue: string | undefined, queueJobId: unknown): Promise<{ state: string; retryCount: number } | null> {
  const id = queueJobIdOf(queueJobId);
  if (!queue || !id) return null;
  try {
    const [r] = (await db.execute(sql`select state, retry_count from pgboss.job where name = ${queue} and id = ${id}::uuid limit 1`)).rows as Array<{ state: unknown; retry_count: unknown }>;
    return r ? { state: String(r.state), retryCount: Number(r.retry_count) } : null;
  } catch {
    return null;
  }
}

/** 운영 쓰기 역할 연결로 ops.job_runs에 쓰는 기록기 */
export function createJobRunRecorder(getOpsDb: () => Db | null): JobRunRecorder {
  const db = () => {
    const d = getOpsDb();
    if (!d) throw new Error('운영 DB 연결(OPS_DATABASE_URL)이 없습니다');
    return d;
  };
  return {
    async start(job, scheduledFor, attempt, queueJobId) {
      const qid = queueJobIdOf(queueJobId);
      const r = await db().execute(sql`insert into ops.job_runs (job, scheduled_for, attempt, result, queue_job_id) values (${job}, ${scheduledFor}, ${Math.min(attempt, 10)}, 'running', ${qid}::uuid)
        on conflict (job, scheduled_for, attempt) do nothing returning id`);
      const row = r.rows[0] as { id?: unknown } | undefined;
      return row?.id == null ? null : Number(row.id);
    },
    async end(id, result, error, processed) {
      await db().execute(sql`update ops.job_runs set result = ${result}, ended_at = greatest(now(), started_at), error = ${error}, processed = ${processed} where id = ${id} and result = 'running'`);
    },
  };
}
