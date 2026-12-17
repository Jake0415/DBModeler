import { describe, expect, it, vi } from 'vitest';
import { EXPIRY_JOB_CRONS, OPS_JOBS } from '@neodb/domain';
import { defineJob, createRegistry } from '../../src/jobs/registry.js';
import { OPS_JOB_SOURCES, cronKstText, opsSlotOf, retryExhausted, withJobRuns, type JobRunRecorder } from '../../src/ops/job-runs.js';

// T-P6-201 — 정기 작업 실행 기록(ops.job_runs — §3.9 · §8.10 T-09 ‘각각 다르게 기록’) · 예약 시각 = 목업 표(domain OPS_JOBS cycle).
const ctx = (retryCount = 0, aborted = false) => {
  const ac = new AbortController();
  if (aborted) ac.abort();
  return { id: 'j1', name: 'iam.users_expire', retryCount, signal: ac.signal };
};
const fakeRec = () => {
  const calls: unknown[][] = [];
  const rec: JobRunRecorder = {
    start: vi.fn(async (...a: unknown[]) => { calls.push(['start', ...a]); return 7; }),
    end: vi.fn(async (...a: unknown[]) => { calls.push(['end', ...a]); }),
  };
  return { rec, calls };
};

describe('[T-P6-201] 정기 작업 실행 기록', () => {
  it('[목업 표] 기록하는 worker 작업의 예약(UTC cron)이 OPS_JOBS 주기 글(한국 시각)과 같다', () => {
    for (const [job, key] of Object.entries(OPS_JOB_SOURCES)) {
      const ops = OPS_JOBS.find((j) => j.key === key)!;
      expect(ops, key).toBeDefined();
      expect(cronKstText(EXPIRY_JOB_CRONS[job as keyof typeof EXPIRY_JOB_CRONS]), job).toBe(ops.cycle);
    }
    expect(cronKstText('30 * * * *')).toBe('매시 30분');
    expect(cronKstText('30 18 * * *')).toBe('매일 03:30');
    expect(cronKstText('*/5 * * * *')).toBeNull();
  });

  it('예약 칸(scheduled_for) — 매일 · 매시 cron은 마지막 예약 시각(재시도도 같은 칸), 그 밖은 분 단위', () => {
    expect(opsSlotOf('5 15 * * *', new Date('2026-12-18T15:07:30Z')).toISOString()).toBe('2026-12-18T15:05:00.000Z');
    expect(opsSlotOf('5 15 * * *', new Date('2026-12-18T15:01:00Z')).toISOString()).toBe('2026-12-17T15:05:00.000Z');
    expect(opsSlotOf('0 * * * *', new Date('2026-12-18T15:59:59Z')).toISOString()).toBe('2026-12-18T15:00:00.000Z');
    expect(opsSlotOf('*/5 * * * *', new Date('2026-12-18T15:07:30Z')).toISOString()).toBe('2026-12-18T15:07:00.000Z');
    expect(opsSlotOf(undefined, new Date('2026-12-18T15:07:30Z')).toISOString()).toBe('2026-12-18T15:07:00.000Z');
  });

  it('재시도 소진 = attempt가 처음 1 + 재시도 수에 닿음(rules opsJobAlertInput retryExhausted)', () => {
    expect(retryExhausted(3, 2)).toBe(true);
    expect(retryExhausted(2, 2)).toBe(false);
    expect(retryExhausted(1, 0)).toBe(true);
  });

  it('[T-09] 성공 ok · 재시도 남은 실패 retry · 마지막 시도 실패 fail · 중단 신호 killed — 오류는 이름 · 코드만(원문 없음, §8.8)', async () => {
    const def = defineJob<Record<string, never>>({ name: 'iam.users_expire', timeoutSec: 60, retry: { limit: 2, delaySec: 1, backoff: false }, cron: '5 15 * * *', handler: async () => {} });
    const { rec, calls } = fakeRec();
    const now = () => new Date('2026-12-18T15:06:00Z');
    await withJobRuns(def, 'iam.expire-accounts', rec, { now }).handler({}, ctx());
    // TP6201-RR1-02 — 시도 시작 때 큐(pg-boss) 작업 id · 시도 번호를 같이 기록한다
    expect(calls).toEqual([['start', 'iam.expire-accounts', new Date('2026-12-18T15:05:00Z'), 1, 'j1'], ['end', 7, 'ok', null, null]]);

    const boom = defineJob<Record<string, never>>({ name: 'iam.users_expire', timeoutSec: 60, retry: { limit: 2, delaySec: 1, backoff: false }, cron: '5 15 * * *', handler: async () => { const e = new Error('비밀 경로 /data/x'); (e as { code?: string }).code = 'ECONNRESET'; throw e; } });
    for (const [retry, aborted, want] of [[0, false, 'retry'], [2, false, 'fail'], [1, true, 'killed']] as const) {
      const f = fakeRec();
      await expect(withJobRuns(boom, 'iam.expire-accounts', f.rec, { now }).handler({}, ctx(retry, aborted))).rejects.toThrow('비밀 경로');
      expect(f.calls[1], want).toEqual(['end', 7, want, 'Error ECONNRESET', null]);
      expect(f.calls[0]![3]).toBe(retry + 1);
    }
  });

  it('기록이 실패해도(운영 DB 끊김 · 역할 없음) 작업은 그대로 돈다 · 등록표에 넣을 수 있다(defineJob 정의)', async () => {
    const run = vi.fn(async () => {});
    const def = defineJob<Record<string, never>>({ name: 'org.admin_requests_expire', timeoutSec: 60, cron: '0 * * * *', handler: run });
    const log = { warn: vi.fn() };
    const rec: JobRunRecorder = { start: async () => { throw new Error('down'); }, end: async () => { throw new Error('down'); } };
    const w = withJobRuns(def, 'org.expire-admin-requests', rec, { log });
    await w.handler({}, ctx());
    expect(run).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalled();
    expect(w).toMatchObject({ name: def.name, timeoutSec: 60, cron: '0 * * * *', retry: def.retry });
    expect(() => createRegistry([w as never])).not.toThrow();
    // 기록 없음(null id)이면 끝 기록을 하지 않는다(같은 칸 · 같은 시도가 이미 있음)
    const none: JobRunRecorder = { start: vi.fn(async () => null), end: vi.fn(async () => {}) };
    await withJobRuns(def, 'org.expire-admin-requests', none).handler({}, ctx());
    expect(none.end).not.toHaveBeenCalled();
  });
});
