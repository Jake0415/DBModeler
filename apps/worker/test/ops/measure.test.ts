import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { measureOps } from '../../src/ops/measure.js';
import { createOpsJobs, OPS_CHECK_JOB } from '../../src/ops/ops-jobs.js';

// T-P6-201 — 측정 조립(measureOps): 출처마다 따로(한 출처 실패 = 그 출처만 'error') · 호스트 정기 작업(백업 · 복구 시험) · 인증서 만료일(KST 날짜 · 남은 날).
const NOW = new Date('2026-12-18T03:00:00Z');
const dialect = new PgDialect();
type Rows = Array<Record<string, unknown>>;
const fakeDb = (route: (q: string) => Rows | Error): Db => ({
  execute: async (s: SQL) => {
    const r = route(dialect.sqlToQuery(s).sql);
    if (r instanceof Error) throw r;
    return { rows: r, rowCount: r.length };
  },
}) as unknown as Db;

describe('[T-P6-201] 측정 조립(measureOps)', () => {
  it('DB · 대기열 · 백업 · 정기 작업 · 재시작 · 인증서 · 호스트 버전', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ops-m-'));
    const host = join(dir, 'h.json');
    writeFileSync(host, JSON.stringify({ at: NOW.toISOString(), disks: {}, ntpSynced: false, services: { 'neodb-api-1': { restarts1h: 0, version: '1.4.2' }, 'neodb-api-2': { restarts1h: 0, version: '1.4.3' } } }));
    const db = fakeDb((q) => {
      if (q.includes('pg_stat_activity')) return [{ used: 7, max: 100, size: '1024', ms: NOW.getTime() + 50 }];
      if (q.includes('pgboss.job')) return [{ wait: 3, run: 1, fail24: 2 }];
      if (q.includes('pg_stat_archiver')) return [{ last_archived_time: new Date(NOW.getTime() - 60_000) }];
      if (q.includes("kind = 'restore-test' and result = 'ok'")) return [{ ended_at: '2026-12-01T00:00:00Z', recover_point: '2026-11-30T23:50:00Z' }];
      if (q.includes("kind in ('full', 'diff') and result <> 'running'")) return [{ ended_at: '2026-12-18T02:30:00Z', result: 'fail', error: '백업 저장소 연결 실패' }];
      if (q.includes("kind in ('full', 'diff') and result = 'ok'")) return [{ ended_at: '2026-12-17T17:30:00Z', kind: 'diff' }];
      if (q.includes('from ops.backup_runs where kind in (\'full\', \'diff\') order by')) return [{ at: '2026-12-18T02:30:00Z', result: 'fail', error: '백업 저장소 연결 실패' }];
      if (q.includes("from ops.backup_runs where kind in ('full', 'diff') and result = 'ok'")) return [{ ended_at: '2026-12-17T17:30:00Z' }];
      if (q.includes("from ops.backup_runs where kind in ('restore-test')")) return [];
      if (q.includes('from ops.job_runs') && q.includes("result = 'ok'")) return [];
      if (q.includes('from ops.job_runs')) return q.includes('$1') ? [] : [];
      if (q.includes('ops.service_starts')) return [{ service: 'neodb-job-worker', n: 2 }];
      return [];
    });
    const m = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: host, tlsUrl: 'https://neodb-web', retryLimits: {}, certUntil: async () => new Date('2027-01-12T14:59:59Z') });
    expect(m.db).toEqual({ connUsed: 7, connMax: 100, sizeBytes: 1024, driftMs: expect.any(Number) });
    expect(m.queue).toEqual({ wait: 3, run: 1, fail24: 2 });
    expect(m.backup).toMatchObject({ lastTryOk: false, lastTryError: '백업 저장소 연결 실패', lastOkKind: 'diff', restoreTestAt: '2026-12-01T00:00:00.000Z', recoverPoint: '2026-11-30T23:50:00.000Z' });
    expect(m.jobs.backup).toMatchObject({ lastResult: 'fail', retryExhausted: true, note: '백업 저장소 연결 실패', lastOkAt: '2026-12-17T17:30:00.000Z' });
    expect(m.jobs['backup.restore-test']).toBeUndefined();
    expect(m.cert).toEqual({ until: '2027-01-12', daysLeft: 25 });
    expect(m.version).toEqual({ version: '1.4.3', same: false });
    expect(m.restarts).toEqual({ 'neodb-job-worker': 2 });
  });

  it('한 출처가 실패하면 그 출처만 error(나머지는 잰다) · 인증서 주소 없으면 null · 정기 작업 기록 읽기 실패는 기록 없음', async () => {
    const db = fakeDb((q) => (q.includes('pgboss') || q.includes('ops.') ? new Error('down') : q.includes('pg_stat_activity') ? [{ used: 1, max: 10, size: '1', ms: NOW.getTime() }] : []));
    const m = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: null, tlsUrl: null, retryLimits: {} });
    expect(m).toMatchObject({ queue: 'error', backup: 'error', jobs: {}, cert: null, host: null, version: null, restarts: {} });
    expect(m.db).not.toBe('error');
    const slow = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: null, tlsUrl: 'https://x', retryLimits: {}, certUntil: () => new Promise(() => {}), timeoutMs: 20 });
    expect(slow.cert).toBe('error');
  });

  it('ops.check 작업 — 운영 연결이 없으면 건너뜀 로그', async () => {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const [check] = createOpsJobs({ getAppDb: () => fakeDb(() => []), getOpsDb: () => null, log });
    expect(check!.name).toBe(OPS_CHECK_JOB);
    await check!.handler({}, { id: '1', name: OPS_CHECK_JOB, retryCount: 0, signal: new AbortController().signal });
    expect(log.info).toHaveBeenCalledWith('운영 점검', { events: 0, failed: 0, outbox: 0, skipped: true });
  });
});
