import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { evaluateChecks } from '../../src/ops/checks.js';
import { BACKUP_ERROR_OTHER, BACKUP_ERROR_TEXT, HOST_SUMMARY_MAX_BYTES, backupErrorText, measureOps, readHostSummary, readSmallFile } from '../../src/ops/measure.js';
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
      if (q.includes("kind in ('full', 'diff') and result <> 'running'")) return [{ ended_at: '2026-12-18T02:30:00Z', result: 'fail', error: 'repo-unreachable' }];
      if (q.includes("kind in ('full', 'diff') and result = 'ok'")) return [{ ended_at: '2026-12-17T17:30:00Z', kind: 'diff' }];
      if (q.includes('from ops.backup_runs where kind in (\'full\', \'diff\') order by')) return [{ at: '2026-12-18T02:30:00Z', result: 'fail', error: 'repo-unreachable' }];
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
    // 설치 매니페스트가 없으면 버전 판정 근거가 없다 — 확인 안 됨(TP6201-09: ‘모두 같은 문자열’로 판정하지 않는다)
    expect(m.version).toEqual({ version: null, same: null });
    expect(m.restarts).toEqual({ 'neodb-job-worker': 2 });
  });

  it('한 출처가 실패하면 그 출처만 error(나머지는 잰다) · 인증서 주소 없으면 null · 정기 작업 기록 읽기 실패는 기록 없음', async () => {
    const db = fakeDb((q) => (q.includes('pgboss') || q.includes('ops.') ? new Error('down') : q.includes('pg_stat_activity') ? [{ used: 1, max: 10, size: '1', ms: NOW.getTime() }] : []));
    const m = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: null, tlsUrl: null, retryLimits: {} });
    expect(m).toMatchObject({ queue: 'error', backup: 'error', jobs: {}, cert: null, host: null, version: { version: null, same: null }, restarts: {} });
    expect(m.db).not.toBe('error');
    const slow = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: null, tlsUrl: 'https://x', retryLimits: {}, certUntil: () => new Promise(() => {}), timeoutMs: 20 });
    expect(slow.cert).toBe('error');
  });

  it('[TP6201-02] 백업 오류 원문(경로 · 비밀처럼 보이는 값)은 내보내지 않는다 — 허용된 코드만 고정 안내 문구, 그 밖은 ‘원인 확인 필요’', async () => {
    const raw = '/var/lib/neodb/secrets/pgbackrest.conf: repo1-s3-key=AKIAXXSECRET123 denied';
    const db = fakeDb((q) => {
      if (q.includes("kind in ('full', 'diff') and result <> 'running'")) return [{ ended_at: '2026-12-18T02:30:00Z', result: 'fail', error: raw }];
      if (q.includes("from ops.backup_runs where kind in ('full', 'diff') order by")) return [{ at: '2026-12-18T02:30:00Z', result: 'fail', error: raw }];
      if (q.includes("from ops.backup_runs where kind in ('restore-test') order by")) return [{ at: '2026-12-18T02:00:00Z', result: 'fail', error: 'timeout' }];
      return [];
    });
    const m = await measureOps({ appDb: db, now: () => NOW, hostSummaryPath: null, tlsUrl: null, retryLimits: {} });
    const text = JSON.stringify(m);
    expect(text).not.toContain('AKIAXX');
    expect(text).not.toContain('/var/lib');
    expect(m.backup).toMatchObject({ lastTryError: BACKUP_ERROR_OTHER });
    expect(m.jobs.backup!.note).toBe(BACKUP_ERROR_OTHER);
    expect(m.jobs['backup.restore-test']!.note).toBe(BACKUP_ERROR_TEXT.timeout);
    const what = evaluateChecks(m).map((r) => `${r.what ?? ''}${JSON.stringify(r.value)}`).join('\n');
    expect(what).not.toContain('AKIAXX');
    expect(what).toContain(BACKUP_ERROR_OTHER);
    expect(backupErrorText('repo-unreachable')).toBe('백업 저장소 연결 실패');
    expect(backupErrorText(null)).toBeNull();
    expect(backupErrorText('REPO-UNREACHABLE')).toBe(BACKUP_ERROR_OTHER);
  });

  it('[TP6201-09] 버전 — 설치 매니페스트의 서비스별 기대 버전 · 스키마 호환 범위로 판정, 근거가 없으면 확인 안 됨', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ops-v-'));
    const host = join(dir, 'h.json');
    writeFileSync(host, JSON.stringify({ at: NOW.toISOString(), disks: {}, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 0, version: '1.4.3' }, 'neodb-erd-collab': { restarts1h: 0, version: '1.4.1' }, 'neodb-web': { restarts1h: 0, version: '1.4.3' } } }));
    const man = (name: string, body: unknown) => { const p = join(dir, name); writeFileSync(p, JSON.stringify(body)); return p; };
    let schemaN: number | Error = 49;
    // TP6G7E-02 — 스키마 수준은 운영 역할 연결(opsDb — neodb_ops_worker)로 읽는다. 앱 연결(neodb_app)은 마이그레이션 기록을 읽을 권한이 없다
    const db = fakeDb((q) => (q.includes('__drizzle_migrations') ? (schemaN instanceof Error ? schemaN : [{ n: schemaN }]) : []));
    const appDb = fakeDb((q) => (q.includes('__drizzle_migrations') ? new Error('앱 연결로 마이그레이션 기록을 읽으면 안 됩니다') : []));
    const v = async (manifestPath: string | null) => (await measureOps({ appDb, opsDb: db, now: () => NOW, hostSummaryPath: host, tlsUrl: null, retryLimits: {}, manifestPath })).version;
    // 매니페스트 없음(설정 안 됨 · 파일 없음) · 꼴이 틀림 → 확인 안 됨
    expect(await v(null)).toEqual({ version: null, same: null });
    expect(await v(join(dir, 'none.json'))).toEqual({ version: null, same: null });
    expect(await v(man('bad.json', { services: 'x' }))).toEqual({ version: null, same: null });
    // 서비스마다 기대 버전이 다르고(공동 편집 1.4.1) 실행 중인 버전이 그와 같으면 정상
    const good = { version: '1.4.3', services: { 'neodb-api-1': '1.4.3', 'neodb-erd-collab': '1.4.1', 'neodb-web': '1.4.3' }, schema: { min: 48, max: 49 } };
    expect(await v(man('good.json', good))).toEqual({ version: '1.4.3', same: true });
    // 기대와 다르면 장애(어느 서비스인지)
    const r = await v(man('old.json', { ...good, services: { ...good.services, 'neodb-api-1': '1.4.4' } }));
    expect(r).toMatchObject({ version: '1.4.3', same: false, mismatch: ['neodb-api-1 1.4.3(기대 1.4.4)'] });
    // 스키마가 호환 범위 밖이면 장애 · 스키마를 읽지 못하면 확인 안 됨
    schemaN = 50;
    expect(await v(man('good2.json', good))).toMatchObject({ same: false, mismatch: ['DB 스키마 50(호환 48 ~ 49)'] });
    // 읽지 못하면 확인 안 됨 — 권한 오류(42501)와 그 밖의 오류를 이유로 가른다(null로 삼키지 않는다)
    schemaN = Object.assign(new Error('Failed query'), { cause: Object.assign(new Error('permission denied for schema drizzle'), { code: '42501' }) });
    const denied = await v(man('good3.json', good));
    expect(denied).toEqual({ version: '1.4.3', same: null, unknown: [expect.stringMatching(/DB 스키마 수준 확인 안 됨 — 점검 계정\(neodb_ops_worker\)에 마이그레이션 기록 읽기 권한이 없습니다.*neodb\.sh sync-roles/)] });
    schemaN = new Error('connection terminated');
    expect(await v(man('good4.json', good))).toEqual({ version: '1.4.3', same: null, unknown: [expect.stringMatching(/DB 스키마 수준 확인 안 됨 — 마이그레이션 기록을 읽지 못했습니다/)] });
    // 운영 역할 연결이 없으면(OPS_DATABASE_URL 없음) 그 이유로 확인 안 됨
    const noOps = (await measureOps({ appDb, now: () => NOW, hostSummaryPath: host, tlsUrl: null, retryLimits: {}, manifestPath: man('good5.json', good) })).version;
    expect(noOps).toEqual({ version: '1.4.3', same: null, unknown: [expect.stringMatching(/DB 스키마 수준 확인 안 됨 — 운영 쓰기 연결\(OPS_DATABASE_URL\)이 없습니다/)] });
    // 확인 안 됨 이유는 점검 결과 글(message)에 남는다
    schemaN = Object.assign(new Error('Failed query'), { cause: Object.assign(new Error('permission denied'), { code: '42501' }) });
    const unk = Object.fromEntries(evaluateChecks({ ...(await measureOps({ appDb, opsDb: db, now: () => NOW, hostSummaryPath: host, tlsUrl: null, retryLimits: {}, manifestPath: man('good6.json', good) })) }).map((x) => [x.key, x]));
    expect(unk.version).toMatchObject({ level: 'unk', mode: 'write', input: 'unk' });
    expect(unk.version!.message).toMatch(/마이그레이션 기록 읽기 권한이 없습니다/);
    const rr =Object.fromEntries(evaluateChecks({ ...(await measureOps({ appDb: fakeDb(() => []), now: () => NOW, hostSummaryPath: null, tlsUrl: null, retryLimits: {} })) }).map((x) => [x.key, x]));
    expect(rr.version).toMatchObject({ level: 'unk', mode: 'write', input: 'unk' });
  });

  it('[TP6201-RR1-05] 버전 — 매니페스트의 서비스 중 하나라도 관측값이 없으면 정상으로 확정하지 않는다(unk), 확인된 불일치는 그대로 장애', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ops-v2-'));
    const host = join(dir, 'h.json');
    // 공동 편집(neodb-erd-collab)의 관측값이 없다(요약에 서비스 없음) · 웹은 버전 칸이 비었다
    writeFileSync(host, JSON.stringify({ at: NOW.toISOString(), disks: {}, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 0, version: '1.4.3' }, 'neodb-web': { restarts1h: 0 } } }));
    const p = join(dir, 'm.json');
    const db = fakeDb((q) => (q.includes('__drizzle_migrations') ? [{ n: 49 }] : []));
    const v = async (body: unknown) => { writeFileSync(p, JSON.stringify(body)); return (await measureOps({ appDb: db, opsDb: db, now: () => NOW, hostSummaryPath: host, tlsUrl: null, retryLimits: {}, manifestPath: p })).version; };
    const man = { version: '1.4.3', services: { 'neodb-api-1': '1.4.3', 'neodb-erd-collab': '1.4.1' }, schema: { min: 48, max: 49 } };
    expect(await v(man)).toEqual({ version: '1.4.3', same: null });
    expect(await v({ ...man, services: { 'neodb-api-1': '1.4.3', 'neodb-web': '1.4.3' } })).toEqual({ version: '1.4.3', same: null });
    // 관측된 서비스가 기대와 다르면 빠진 관측과 상관없이 장애
    expect(await v({ ...man, services: { 'neodb-api-1': '1.4.4', 'neodb-erd-collab': '1.4.1' } })).toMatchObject({ same: false, mismatch: ['neodb-api-1 1.4.3(기대 1.4.4)'] });
    // 관측한 서비스만 있으면 정상
    expect(await v({ ...man, services: { 'neodb-api-1': '1.4.3' } })).toEqual({ version: '1.4.3', same: true });
  });

  it('[TP6201-RR1-04] 파일 읽기 — stat 뒤 파일이 커져도 상한(HOST_SUMMARY_MAX_BYTES)을 넘겨 읽지 않고 읽기 실패', async () => {
    let asked = 0;
    // stat은 작다고 답하지만 읽으면 끝없이 나오는 파일(검사 뒤 커진 파일)
    const handle = {
      stat: async () => ({ isFile: () => true, size: 10 }),
      readFile: async () => 'x'.repeat(HOST_SUMMARY_MAX_BYTES * 4),
      read: async (buf: Buffer, off: number, len: number) => { asked += len; buf.fill(0x78, off, off + len); return { bytesRead: len, buffer: buf }; },
      close: async () => {},
    };
    const openFile = vi.fn(async () => handle) as unknown as typeof import('node:fs/promises').open;
    expect(await readSmallFile('/x/host-summary.json', 1_000, openFile)).toBe('error');
    expect(openFile).toHaveBeenCalled();
    expect(asked).toBeLessThanOrEqual(HOST_SUMMARY_MAX_BYTES + 1);
    // 상한 안의 실제 파일은 그대로 읽는다 · 없는 파일은 null
    const dir = mkdtempSync(join(tmpdir(), 'ops-r-'));
    const ok = join(dir, 'ok.json');
    writeFileSync(ok, '{"a":"가"}');
    expect(await readSmallFile(ok, 1_000)).toBe('{"a":"가"}');
    expect(await readSmallFile(join(dir, 'none.json'), 1_000)).toBeNull();
  });

  it('[TP6201-06] 점검별 제한 — 끝나지 않는 질의는 그 출처만 제한 시간 안에 읽기 실패(나머지는 잰다) · 호스트 요약은 크기 상한', async () => {
    const db = fakeDb((q) => (q.includes('pg_stat_activity') ? [{ used: 1, max: 10, size: '1', ms: NOW.getTime() }] : []));
    const hang = { execute: (s: SQL) => (dialect.sqlToQuery(s).sql.includes('pgboss.job') ? new Promise(() => {}) : db.execute(s as never)) } as unknown as Db;
    const t0 = Date.now();
    const m = await measureOps({ appDb: hang, now: () => NOW, hostSummaryPath: null, tlsUrl: null, retryLimits: {}, timeoutMs: 50 });
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(m.queue).toBe('error');
    expect(m.db).not.toBe('error');
    const dir = mkdtempSync(join(tmpdir(), 'ops-h-'));
    const big = join(dir, 'big.json');
    writeFileSync(big, `{"at":"${NOW.toISOString()}","pad":"${'x'.repeat(HOST_SUMMARY_MAX_BYTES)}"}`);
    expect(await readHostSummary(big)).toBe('error');
  });

  it('ops.check 작업 — 운영 연결이 없으면 건너뜀 로그', async () => {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const [check] = createOpsJobs({ getAppDb: () => fakeDb(() => []), getOpsDb: () => null, log });
    expect(check!.name).toBe(OPS_CHECK_JOB);
    // TP6201-06 — 점검 전용 처리 슬롯 1(공통 WORKER_CONCURRENCY가 아니라)
    expect(check!.concurrency).toBe(1);
    await check!.handler({}, { id: '1', name: OPS_CHECK_JOB, retryCount: 0, signal: new AbortController().signal });
    expect(log.info).toHaveBeenCalledWith('운영 점검', { events: 0, failed: 0, outbox: 0, skipped: true });
  });
});
