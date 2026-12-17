import { describe, expect, it } from 'vitest';
import { OPS_SERVICES } from '@neodb/domain';
import { opsBanner, opsTiles } from '@neodb/rules';
import { evaluateChecks, type OpsMeasures } from '../../src/ops/checks.js';
import { buildOpsStatus, type OpsCheckRow } from '../../../api/src/ops/ops-status.js';

// T-P6-201 — worker가 쓰는 점검 값(ops.checks.value) ↔ 상태 API가 읽는 모양을 잇는다(둘 중 하나만 바뀌면 여기서 잡힌다).
const NOW = new Date('2026-12-18T03:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const GB = 1024 ** 3;
const M: OpsMeasures = {
  now: NOW,
  host: { at: ago(3), disks: { data: { usedBytes: 82 * GB, totalBytes: 100 * GB }, pgwal: { usedBytes: 1, totalBytes: 10 }, log: { usedBytes: 2, totalBytes: 10 } }, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 2, uptimeSec: 3600, version: '1.4.2' } } },
  db: { connUsed: 18, connMax: 200, sizeBytes: 5 * GB, driftMs: 120 },
  queue: { wait: 2, run: 1, fail24: 0 },
  backup: { lastTryAt: ago(60), lastTryOk: true, lastTryError: null, lastOkAt: ago(60), lastOkKind: 'full', walLastAt: ago(2), restoreTestAt: ago(600), recoverPoint: ago(605) },
  jobs: { 'iam.expire-accounts': { lastOkAt: ago(50), lastResult: 'retry', lastAt: ago(5), retryExhausted: false, note: null } },
  cert: { until: '2027-01-12', daysLeft: 25 },
  version: { version: '1.4.2', same: true },
  restarts: {},
};

describe('[T-P6-201] 점검 값 ↔ 상태 조립', () => {
  it('worker 결과를 저장한 행으로 상태를 만들면 값 · 수준 · 신선도가 이어진다', () => {
    const rows: OpsCheckRow[] = evaluateChecks(M).filter((r) => r.mode === 'write').map((r) => ({ key: r.key, level: r.level, value: r.value, measuredAt: r.measuredAt }));
    const s = buildOpsStatus({ now: NOW, checks: rows, alerts: [], runs: [], services: Object.fromEntries(OPS_SERVICES.map((x) => [x.name, 'ok' as const])) });
    expect(s.disk![0]).toEqual({ key: 'data', name: '데이터 (DB · 파일)', usedBytes: 82 * GB, totalBytes: 100 * GB, pct: 82 });
    expect(s.db).toEqual({ connUsed: 18, connMax: 200, sizeBytes: 5 * GB });
    expect(s.queue).toEqual({ wait: 2, run: 1, fail24: 0 });
    expect(s.cert).toEqual({ level: 'fail', until: '2027-01-12', daysLeft: 25 });
    expect(s.clock).toEqual({ level: 'ok', driftMs: 120, ntpSynced: true });
    expect(s.version).toEqual({ level: 'ok', version: '1.4.2', same: true });
    expect(s.services.find((x) => x.name === 'neodb-api-1')).toMatchObject({ restarts1h: 2, uptimeSec: 3600, version: '1.4.2' });
    expect(s.backup).toMatchObject({ lastOkAt: ago(60), lastOkKind: 'full', level: 'ok', walLastAt: ago(2), walLevel: 'ok', recoverPoint: ago(605), recoverWhy: 'verified', restoreTestAt: ago(600) });
    expect(s.jobs.find((j) => j.key === 'iam.expire-accounts')).toMatchObject({ level: 'warn', at: ago(5), note: '1건 다시 시도' });
    expect(Object.values(s.cards).every((c) => c.fresh === 'fresh')).toBe(true);
    expect(opsTiles(s, NOW).find((t) => t.key === 'disk')).toMatchObject({ level: 'fail', value: '82%' });
    expect(opsBanner(s).level).toBe('ok'); // 알림은 아직 열리지 않음(장애 2회 연속에 열림)
  });
});
