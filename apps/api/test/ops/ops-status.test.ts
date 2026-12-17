import { describe, expect, it } from 'vitest';
import { OPS_JOBS, OPS_SERVICES } from '@neodb/domain';
import { opsBanner, opsTiles } from '@neodb/rules';
import { buildOpsStatus, checksStopped, decodeAlertCursor, encodeAlertCursor, toOpsAlert, type OpsAlertRow, type OpsCheckRow } from '../../src/ops/ops-status.js';

// T-P6-201 — 상태 API 조립(ops 표 → OpsStatus): 카드별 at · fresh(§8.6 · TP6102-02) · opsRecoverPoint(T-06) · 최근 실행 5 · 정기 작업 표 · 서비스 준비 상태.
const NOW = new Date('2026-12-18T03:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const GB = 1024 ** 3;
const row = (key: string, value: Record<string, unknown>, min = 2, level: OpsCheckRow['level'] = 'ok'): OpsCheckRow => ({ key, level, value, measuredAt: ago(min) });
const fresh = (): OpsCheckRow[] => [
  row('disk.data', { usedBytes: 50 * GB, totalBytes: 100 * GB, pct: 50 }, 3), row('disk.pgwal', { usedBytes: 1, totalBytes: 10, pct: 10 }, 3), row('disk.log', { usedBytes: 2, totalBytes: 10, pct: 20 }, 3),
  row('db.conn', { used: 18, max: 200 }), row('db.size', { bytes: 5 * GB }), row('queue', { wait: 2, run: 1, fail24: 0 }), row('clock', { driftMs: 120, ntpSynced: true }),
  row('version', { version: '1.4.2', same: true }), row('cert.tls', { until: '2027-06-30', daysLeft: 194 }),
  row('restart', { services: { 'neodb-api-1': { restarts1h: 1, uptimeSec: 3600, version: '1.4.2' } } }, 2, 'warn'),
  row('backup.run', { lastOkAt: ago(60), lastOkKind: 'diff', lastTryAt: ago(60), lastTryOk: true }), row('backup.wal', { lastAt: ago(1) }),
  row('backup.verify', { at: ago(60 * 24 * 10), point: ago(60 * 24 * 10 + 5) }),
  row('jobs.iam.expire-accounts', { lastOkAt: ago(100), lastResult: 'retry', lastAt: ago(5), note: '1건 다시 시도' }, 1, 'warn'),
  row('checks.stale', {}, 1),
];
const SVC = Object.fromEntries(OPS_SERVICES.map((s) => [s.name, 'ok' as const]));
const ALERT: OpsAlertRow = { id: '7a3e1b2c-0000-4000-8000-000000000001', key: 'disk.data', level: 'warn', state: 'open', what: '글', toRoles: ['admin'], openedAt: ago(30), lastAt: ago(1), count: 6, ackedBy: null, ackedByName: null, ackedAt: null, resolvedAt: null, rev: 1 };

describe('[T-P6-201] 상태 조립(buildOpsStatus)', () => {
  it('모두 신선 — 카드 전부 fresh · 다음 확인 5분 뒤 · 서비스 OPS_SERVICES 순서 · 정기 작업 OPS_JOBS 순서(기록 없음 = 확인 안 됨) · 배너 정상', () => {
    const s = buildOpsStatus({ now: NOW, checks: fresh(), alerts: [], runs: [], services: SVC });
    expect(s.at).toBe(ago(1));
    expect(s.fresh).toBe('fresh');
    expect(s.nextCheckAt).toBe(new Date(NOW.getTime() + 4 * 60_000).toISOString());
    expect(Object.values(s.cards).every((c) => c.fresh === 'fresh')).toBe(true);
    expect(s.services.map((x) => x.name)).toEqual(OPS_SERVICES.map((x) => x.name));
    expect(s.services[1]).toEqual({ name: 'neodb-api-1', role: '업무 API', level: 'ok', uptimeSec: 3600, restarts1h: 1, version: '1.4.2' });
    expect(s.services[0]).toMatchObject({ restarts1h: 0, uptimeSec: null, version: null });
    expect(s.jobs.map((j) => j.key)).toEqual(OPS_JOBS.map((j) => j.key));
    expect(s.jobs.find((j) => j.key === 'iam.expire-accounts')).toEqual({ key: 'iam.expire-accounts', name: '사용 기한 만료 처리', cycle: '매일 00:05', level: 'warn', at: ago(5), note: '1건 다시 시도' });
    expect(s.jobs.find((j) => j.key === 'files.retention')).toMatchObject({ level: 'unk', at: null, note: null });
    expect(s.db).toEqual({ connUsed: 18, connMax: 200, sizeBytes: 5 * GB });
    expect(s.disk).toEqual([{ key: 'data', name: '데이터 (DB · 파일)', usedBytes: 50 * GB, totalBytes: 100 * GB, pct: 50 }, { key: 'pgwal', name: 'WAL 보관 대기', usedBytes: 1, totalBytes: 10, pct: 10 }, { key: 'log', name: '로그', usedBytes: 2, totalBytes: 10, pct: 20 }]);
    expect(s.queue).toEqual({ wait: 2, run: 1, fail24: 0 });
    expect(s.cert).toEqual({ level: 'ok', until: '2027-06-30', daysLeft: 194 });
    expect(s.clock).toEqual({ level: 'ok', driftMs: 120, ntpSynced: true });
    expect(s.version).toEqual({ level: 'ok', version: '1.4.2', same: true });
    expect(s.bundle).toBeNull();
    expect(s.backup).toMatchObject({ lastOkAt: ago(60), lastOkKind: 'diff', level: 'ok', walLastAt: ago(1), walLevel: 'ok', recoverPoint: ago(60 * 24 * 10 + 5), recoverWhy: 'verified', restoreTestAt: ago(60 * 24 * 10) });
    expect(opsBanner(s).level).toBe('ok');
  });

  it('[§8.10 T-06] WAL 보관 장애면 지난 복구 시험이 있어도 복구점 null + wal-fail, 없음이면 wal-unk, 복구 시험 없음은 not-tested', () => {
    const wal = (level: OpsCheckRow['level'], extra: OpsCheckRow[] = []) => {
      const cs = fresh().filter((c) => c.key !== 'backup.wal' && !(extra.length && c.key === 'backup.verify'));
      return buildOpsStatus({ now: NOW, checks: [...cs, row('backup.wal', { lastAt: ago(47) }, 1, level), ...extra], alerts: [], runs: [], services: SVC }).backup;
    };
    expect(wal('fail')).toMatchObject({ recoverPoint: null, recoverWhy: 'wal-fail', walLevel: 'fail' });
    expect(buildOpsStatus({ now: NOW, checks: fresh().filter((c) => c.key !== 'backup.wal'), alerts: [], runs: [], services: SVC }).backup).toMatchObject({ recoverPoint: null, recoverWhy: 'wal-unk', walLevel: 'unk' });
    expect(wal('ok', [row('backup.verify', { at: null, point: null }, 1, 'unk')])).toMatchObject({ recoverPoint: null, recoverWhy: 'not-tested' });
  });

  it('[§8.6][T-08] 점검이 멈추면 전체 · 카드 오래됨(값은 정상으로 보이지 않음) — 저장 공간은 60분 기준 · 읽기 실패는 error · 한 번도 없으면 none', () => {
    const old = fresh().map((c) => ({ ...c, measuredAt: ago(20) }));
    const s = buildOpsStatus({ now: NOW, checks: old, alerts: [], runs: [], services: SVC });
    expect(s.fresh).toBe('stale');
    expect(s.cards.backup.fresh).toBe('stale');
    expect(s.cards.disk).toEqual({ at: ago(20), fresh: 'fresh' });
    expect(opsBanner(s).fresh).toBe('stale');
    expect(opsTiles(s, NOW).find((t) => t.key === 'queue')!.level).toBe('unk');
    const err = buildOpsStatus({ now: NOW, checks: [...fresh().filter((c) => c.key !== 'queue' && c.key !== 'disk.data'), row('queue', { wait: 1, run: 0, fail24: 0, readFailed: true }, 30), row('disk.data', { readFailed: true, never: true }, 0)], alerts: [], runs: [], services: SVC });
    expect(err.cards.queue).toEqual({ at: ago(30), fresh: 'error' });
    expect(err.queue).toBeNull();
    expect(err.cards.disk).toEqual({ at: null, fresh: 'error' });
    expect(err.disk).toBeNull();
    const none = buildOpsStatus({ now: NOW, checks: [], alerts: [], runs: [], services: {} });
    expect(none).toMatchObject({ at: null, fresh: 'none', nextCheckAt: null, disk: null, queue: null });
    expect(Object.values(none.cards).every((c) => c.fresh === 'none' && c.at === null)).toBe(true);
    expect(none.services.every((x) => x.level === 'unk')).toBe(true);
    expect(none.backup).toMatchObject({ level: 'unk', walLevel: 'unk', recoverWhy: 'wal-unk', recoverPoint: null });
  });

  it('최근 실행 = 끝난 전체 · 차등 최근 5회(걸린 시간 · 크기) · 열린 알림 모양(ack · 받는 사람)', () => {
    const runs = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, kind: i === 6 ? 'full' : 'diff', startedAt: ago(60 * 24 * i + 10), endedAt: ago(60 * 24 * i), result: i === 0 ? 'fail' : 'ok', sizeBytes: i === 0 ? null : 3 * GB }));
    const s = buildOpsStatus({ now: NOW, checks: fresh(), alerts: [ALERT], runs, services: SVC });
    expect(s.runs).toHaveLength(5);
    expect(s.runs[0]).toEqual({ id: 'r0', at: ago(10), kind: 'diff', ok: false, durationSec: 600, sizeBytes: null });
    expect(s.alerts).toEqual([toOpsAlert(ALERT)]);
    expect(toOpsAlert({ ...ALERT, ackedBy: 'tadm', ackedByName: '관리자', ackedAt: ago(3), toRoles: ['admin', 'owner'] })).toEqual({
      id: ALERT.id, key: 'disk.data', level: 'warn', state: 'open', what: '글', since: ago(30), last: ago(1), to: ['admin', 'owner'], count: 6, ack: { byId: 'tadm', byName: '관리자', at: ago(3) }, resolvedAt: null, rev: 1,
    });
    expect(opsBanner(s).level).toBe('warn');
  });

  it('[§8.6] 점검 멈춤 판단 — 마지막 점검이 30분보다 오래됨(한 번도 없으면 열지 않음 — 처음 설치)', () => {
    expect(checksStopped(ago(31), NOW)).toBe(true);
    expect(checksStopped(ago(30), NOW)).toBe(false);
    expect(checksStopped(null, NOW)).toBe(false);
  });

  it('[TP6201-05] 카드 신선도는 출처별 — 최신 대표 행이 오래된 구성 값을 가리지 않는다: 오래된 WAL이면 복구점 숨김 · 오래된 인증서는 시각이 신선해도 오래됨(opsTiles · opsBanner까지)', () => {
    const checks = fresh().map((c) =>
      c.key === 'backup.wal' ? { ...c, measuredAt: ago(40) } : c.key === 'cert.tls' ? { ...c, measuredAt: ago(50) } : c);
    const s = buildOpsStatus({ now: NOW, checks, alerts: [], runs: [], services: SVC });
    expect(s.fresh).toBe('fresh');
    // 백업 카드 — backup.run은 신선해도 backup.wal이 40분 전이면 오래됨 · 가장 오래된 시각
    expect(s.cards.backup).toEqual({ at: ago(40), fresh: 'stale' });
    // 오래된 WAL ok는 복구점 근거가 아니다(opsRecoverPoint — 확인 안 됨)
    expect(s.backup).toMatchObject({ walLevel: 'unk', recoverPoint: null, recoverWhy: 'wal-unk' });
    // 인증서 · 시각 · 버전 카드 — clock이 신선해도 cert.tls가 50분 전이면 오래됨
    expect(s.cards.etc).toEqual({ at: ago(50), fresh: 'stale' });
    expect(s.cert.level).toBe('unk');
    const tiles = Object.fromEntries(opsTiles(s, NOW).map((t) => [t.key, t]));
    expect(tiles.backup).toMatchObject({ fresh: 'stale', level: 'unk' });
    expect(tiles.cert).toMatchObject({ fresh: 'stale', level: 'unk' });
    expect(tiles.svc!.fresh).toBe('fresh');
    expect(opsBanner(s).fresh).toBe('stale');
    // 읽기 실패가 섞이면 그 카드는 error(신선한 다른 값보다 우선)
    const s2 = buildOpsStatus({ now: NOW, checks: fresh().map((c) => (c.key === 'version' ? { ...c, value: { ...c.value, readFailed: true } } : c)), alerts: [], runs: [], services: SVC });
    expect(s2.cards.etc.fresh).toBe('error');
    // 저장 공간 카드 — 데이터는 신선해도 로그 저장 공간 요약이 61분 전이면 오래됨(60분 기준)
    const s3 = buildOpsStatus({ now: NOW, checks: fresh().map((c) => (c.key === 'disk.log' ? { ...c, measuredAt: ago(61) } : c)), alerts: [], runs: [], services: SVC });
    expect(s3.cards.disk).toEqual({ at: ago(61), fresh: 'stale' });
  });

  it('알림 목록 커서 — 같은 state에서만 · 깨지면 null', () => {
    const c = encodeAlertCursor({ s: 'open', at: ago(3), id: ALERT.id });
    expect(decodeAlertCursor(c, 'open')).toEqual({ s: 'open', at: ago(3), id: ALERT.id });
    expect(decodeAlertCursor(c, 'resolved')).toBeNull();
    for (const bad of ['x', '!!', Buffer.from('{"s":"open"}').toString('base64url'), Buffer.from('[1]').toString('base64url'), Buffer.from('{"s":"open","at":"x","id":"y"}').toString('base64url')]) expect(decodeAlertCursor(bad, 'open'), bad).toBeNull();
  });
});
