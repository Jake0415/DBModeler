import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { OPS_ALERT_KEYS } from '@neodb/domain';
import { createRegistry } from '../../src/jobs/registry.js';
import { parseHostSummary, readHostSummary, withTimeout } from '../../src/ops/measure.js';
import { OPS_CHECK_CRON, OPS_CHECK_JOB, OPS_RETENTION_CRON, OPS_RETENTION_JOB, createOpsJobs, opsDbConfig, opsDbUrl, runOpsCheck } from '../../src/ops/ops-jobs.js';
import { OPS_NAMED_KEYS, createOpsAlertHandler, opsAlertTitle, opsKeyName, opsLimitedBody, parseOpsAlertPayload } from '../../src/ops/notify.js';
import { cronKstText } from '../../src/ops/job-runs.js';

// T-P6-201 — ops 작업 등록 · 운영 쓰기 연결 설정 · 호스트 요약 읽기 · 알림 전달 글(DB 없이). DB를 쓰는 부분은 통합 시험(apps/worker/test/integration/ops.test.ts).
describe('[T-P6-201] ops 작업', () => {
  it('ops.check 5분 · ops.retention 매주(한국 일요일 03:40) — 등록표 규칙(defineJob)에 맞다', () => {
    const jobs = createOpsJobs({ getAppDb: () => { throw new Error('x'); }, getOpsDb: () => null });
    expect(jobs.map((j) => [j.name, j.cron])).toEqual([[OPS_CHECK_JOB, OPS_CHECK_CRON], [OPS_RETENTION_JOB, OPS_RETENTION_CRON]]);
    expect(OPS_CHECK_CRON).toBe('*/5 * * * *');
    expect(jobs[0]!.retry.limit).toBe(0);
    expect(() => createRegistry(jobs as never)).not.toThrow();
    expect(cronKstText('40 18 * * *')).toBe('매일 03:40');
  });

  it('운영 쓰기 연결이 없으면 점검 · 보존을 건너뛴다(앱 계정으로 대신 쓰지 않는다) — 경고 로그', async () => {
    const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const appDb = vi.fn();
    expect(await runOpsCheck({ getAppDb: appDb as never, getOpsDb: () => null, log })).toEqual({ events: 0, failed: 0, outbox: 0, skipped: true });
    expect(appDb).not.toHaveBeenCalled();
    const [, retention] = createOpsJobs({ getAppDb: appDb as never, getOpsDb: () => null, log });
    await retention!.handler({}, { id: '1', name: OPS_RETENTION_JOB, retryCount: 0, signal: new AbortController().signal });
    expect(log.warn).toHaveBeenCalledTimes(2);
  });

  it('연결 설정 — OPS_DATABASE_URL, 또는 OPS_DATABASE_ROLE(DATABASE_URL로 붙어 연결 옵션으로 역할 바꿈) · 역할 이름 검사', () => {
    expect(opsDbConfig({})).toBeNull();
    expect(opsDbConfig({ DATABASE_URL: 'postgres://a@h/d' })).toBeNull();
    expect(opsDbConfig({ OPS_DATABASE_URL: 'postgres://ops@h/d' })).toEqual({ url: 'postgres://ops@h/d', role: null });
    expect(opsDbConfig({ DATABASE_URL: 'postgres://own@h/d', OPS_DATABASE_ROLE: 'neodb_ops_worker' })).toEqual({ url: 'postgres://own@h/d', role: 'neodb_ops_worker' });
    expect(() => opsDbConfig({ DATABASE_URL: 'postgres://own@h/d', OPS_DATABASE_ROLE: 'x; drop' })).toThrow(/안전한 식별자/);
    expect(opsDbUrl({ url: 'postgres://own:pw@h:5432/d', role: 'neodb_ops_worker' })).toBe('postgres://own:pw@h:5432/d?options=-c+role%3Dneodb_ops_worker');
    expect(opsDbUrl({ url: 'postgres://ops@h/d', role: null })).toBe('postgres://ops@h/d');
  });

  it('[§8.5] 호스트 요약 — 없음 null · 꼴 틀림 error · 칸 검사(음수 · 0 용량 버림)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ops-host-'));
    expect(await readHostSummary(join(dir, 'none.json'))).toBeNull();
    expect(await readHostSummary(null)).toBeNull();
    writeFileSync(join(dir, 'bad.json'), '{');
    expect(await readHostSummary(join(dir, 'bad.json'))).toBe('error');
    expect(await readHostSummary(dir)).toBe('error'); // 폴더 — 읽기 실패
    expect(parseHostSummary('{"disks":{}}')).toBe('error');
    const ok = join(dir, 'ok.json');
    writeFileSync(ok, JSON.stringify({ at: '2026-12-18T03:00:00+09:00', disks: { data: { usedBytes: 10, totalBytes: 100 }, log: { usedBytes: 1, totalBytes: 0 } }, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: '2', uptimeSec: 60, version: '1.4.2' } } }));
    expect(await readHostSummary(ok)).toEqual({ at: '2026-12-17T18:00:00.000Z', disks: { data: { usedBytes: 10, totalBytes: 100 } }, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 2, uptimeSec: 60, version: '1.4.2' } } });
  });

  it('측정 제한 시간 — 넘으면 거절', async () => {
    await expect(withTimeout(new Promise(() => {}), 10)).rejects.toThrow(/제한 시간/);
    await expect(withTimeout(Promise.resolve(1), 10)).resolves.toBe(1);
  });
});

describe('[T-P6-201] 운영 알림 전달 글', () => {
  it('알림을 여는 키 전부(정기 작업 제외)에 이름 · 정기 작업은 OPS_JOBS 이름', () => {
    for (const k of OPS_ALERT_KEYS) expect(OPS_NAMED_KEYS, k).toContain(k);
    expect(opsKeyName('jobs.files.retention')).toBe('정기 작업 업로드 보존 기한 정리');
    expect(opsKeyName('jobs.x-y')).toBe('정기 작업 x-y');
  });

  it('제목 — 열림 · 수준 상승 · 재통지 · 해결, 기관 담당자 제한 글에는 경로 · 오류 원문이 없다', () => {
    expect(opsAlertTitle({ event: 'open', key: 'disk.data', level: 'fail' })).toBe('시스템 상태 장애 — 데이터 저장 공간');
    expect(opsAlertTitle({ event: 'raise', key: 'disk.data', level: 'fail' })).toBe('시스템 상태 장애로 바뀜 — 데이터 저장 공간');
    expect(opsAlertTitle({ event: 'renotify', key: 'cert.tls', level: 'warn' })).toBe('시스템 상태 주의 계속 — HTTPS 인증서(아직 해결되지 않음)');
    expect(opsAlertTitle({ event: 'resolve', key: 'backup.run', level: 'fail' })).toBe('시스템 상태 해결됨 — 백업');
    expect(opsLimitedBody({ event: 'open', key: 'backup.wal' })).toBe('WAL 보관에 문제가 있습니다. 시스템 운영 담당(설치 · 유지보수 업체)에게 연락해 주세요.');
    expect(opsLimitedBody({ event: 'resolve', key: 'backup.wal' })).toBe('WAL 보관 문제가 해결되었습니다.');
  });

  it('본문 모양 검사 — 틀리면 null(처리기는 던져 재시도 · 실패 목록)', async () => {
    const ok = { alertId: '7a3e1b2c-0000-4000-8000-000000000001', event: 'open', key: 'disk.data', level: 'fail' };
    expect(parseOpsAlertPayload(ok)).toEqual(ok);
    for (const bad of [{ ...ok, alertId: 'x' }, { ...ok, event: 'x' }, { ...ok, key: 'Bad' }, { ...ok, level: 'ok' }]) expect(parseOpsAlertPayload(bad)).toBeNull();
    const h = createOpsAlertHandler({ getDb: () => { throw new Error('안 불림'); } });
    await expect(h({ id: 1, bizKey: 'ops:x', topic: 'ops.alert', payload: {}, attempt: 1 }, {})).rejects.toThrow(/본문 모양/);
  });
});
