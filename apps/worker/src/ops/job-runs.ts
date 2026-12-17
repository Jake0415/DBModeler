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
  /** 실행 시작 — 기록 id(같은 작업 · 칸 · 시도가 이미 있으면 null) */
  start(job: string, scheduledFor: Date, attempt: number): Promise<number | null>;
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
    handler: async (data, ctx) => {
      const attempt = ctx.retryCount + 1;
      const id = await safe('start', () => rec.start(opsKey, opsSlotOf(def.cron, now()), attempt));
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

/** 운영 쓰기 역할 연결로 ops.job_runs에 쓰는 기록기 */
export function createJobRunRecorder(getOpsDb: () => Db | null): JobRunRecorder {
  const db = () => {
    const d = getOpsDb();
    if (!d) throw new Error('운영 DB 연결(OPS_DATABASE_URL)이 없습니다');
    return d;
  };
  return {
    async start(job, scheduledFor, attempt) {
      const r = await db().execute(sql`insert into ops.job_runs (job, scheduled_for, attempt, result) values (${job}, ${scheduledFor}, ${Math.min(attempt, 10)}, 'running')
        on conflict (job, scheduled_for, attempt) do nothing returning id`);
      const row = r.rows[0] as { id?: unknown } | undefined;
      return row?.id == null ? null : Number(row.id);
    },
    async end(id, result, error, processed) {
      await db().execute(sql`update ops.job_runs set result = ${result}, ended_at = greatest(now(), started_at), error = ${error}, processed = ${processed} where id = ${id} and result = 'running'`);
    },
  };
}
