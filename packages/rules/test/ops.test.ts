import { describe, expect, it } from 'vitest';
import { OPS_LIMITS, type Actor, type OpsStatus } from '@neodb/domain';
import {
  OPS_ACK_DENY, OPS_PERM, canSeeOps, opsAckGate, opsAlertStep, opsBackupLevel, opsBanner, opsCertLevel, opsClockLevel, opsDbConnLevel, opsDiskLevel, opsFreshness,
  opsJobLevel, opsQueueLevel, opsRecipients, opsRestartLevel, opsTiles, opsWalLevel, permOf, type OpsAlertTrack, type RulesCtx,
} from '../src/index.js';

/**
 * T-P6-102 계약② — SC-OPS 판정(순수). 기준: 04-ops-self-check-plan §8(§3보다 우선) · 목업 ops-status.html(render · 요약 칸 · 배너) · BH-ops-status-*.
 */
const NOW = new Date('2026-11-25T05:35:00Z'); // KST 11-25 14:35
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const GB = 1024 ** 3;
const TB = 1024 ** 4;

const user = (id: string, roles: Actor['roles'], extra: Partial<Actor> = {}): Actor => ({ id, name: id, roles, systems: ['전체'], status: 'active', ...extra });
const ctxOf = (users: Actor[]): RulesCtx => ({ today: '2026-11-25', org: { finalDict: true, finalModel: {} }, users, systemOfArea: () => null });

/** 목업 demo('ok')에 맞춘 상태 */
function okStatus(): OpsStatus {
  return {
    at: ago(0), fresh: 'fresh', nextCheckAt: new Date(NOW.getTime() + 5 * 60_000).toISOString(),
    services: [
      { name: 'neodb-web', role: '사용자 입구 (HTTPS)', level: 'ok', uptimeSec: 796_800, restarts1h: 0, version: '1.0.0-b20261125' },
      { name: 'neodb-job-worker', role: '뒤에서 도는 작업', level: 'ok', uptimeSec: 796_800, restarts1h: 0, version: '1.0.0-b20261125' },
    ],
    db: { connUsed: 18, connMax: 200, sizeBytes: 42.6 * GB },
    backup: { lastOkAt: '2026-11-24T17:10:00Z', lastOkKind: 'diff', level: 'ok', walLastAt: ago(1), walLevel: 'ok', recoverPoint: ago(2), restoreTestAt: '2026-11-23T18:00:00Z', repoFreeBytes: 1.2 * TB, repoFreePct: 61 },
    runs: [], disk: [{ key: 'data', name: '데이터 (DB · 파일)', usedBytes: 1.84 * TB, totalBytes: 4 * TB, pct: 46 }], diskFresh: 'fresh',
    queue: { wait: 2, run: 1, fail24: 0 }, queueFresh: 'fresh', jobs: [],
    cert: { level: 'ok', until: '2027-08-31', daysLeft: 279 }, clock: { level: 'ok', driftMs: 200, ntpSynced: true },
    version: { level: 'ok', version: '1.0.0-b20261125', same: true }, bundle: { name: 'neodb-bundle-1.0.0-b20261125', signed: true }, alerts: [],
  };
}
const alert = (key: string, level: 'warn' | 'fail') => ({ id: key, key, level, state: 'open' as const, what: key, since: ago(60), last: ago(0), to: ['admin' as const], count: 1, ack: null, resolvedAt: null, rev: 1 });

describe('[BH-ops-status-001][BH-ops-status-002] 권한 — settings(Admin)만, PERMS 변경 없음', () => {
  it('canSeeOps = settings 권한(사용 중 · 기한 안)', () => {
    expect(OPS_PERM).toBe('settings');
    expect(permOf('settings').roles).toEqual(['admin']);
    const ctx = ctxOf([]);
    expect(canSeeOps(ctx, user('a', ['admin']))).toBe(true);
    for (const r of ['modeler', 'biz', 'da', 'owner', 'auditor'] as const) expect(canSeeOps(ctx, user(r, [r])), r).toBe(false);
    expect(canSeeOps(ctx, user('s', ['admin'], { status: 'stopped' }))).toBe(false);
    expect(canSeeOps(ctx, user('x', ['admin'], { until: '2026-11-24' }))).toBe(false);
    expect(canSeeOps(ctx, undefined)).toBe(false);
  });
});

describe('[BH-ops-status-022] 신선도(§8.6) — 15분 넘으면 오래됨 · 없으면 측정 안 됨 · 못 읽으면 읽기 실패', () => {
  it('opsFreshness', () => {
    expect(opsFreshness(ago(0), NOW)).toBe('fresh');
    expect(opsFreshness(ago(15), NOW)).toBe('fresh');
    expect(opsFreshness(ago(16), NOW)).toBe('stale');
    expect(opsFreshness(null, NOW)).toBe('none');
    expect(opsFreshness(ago(0), NOW, { readFailed: true })).toBe('error');
    // 저장 공간 요약은 1시간 기준(호스트가 5분마다 기록 — 목업 ‘1시간 넘게 오지 않았습니다’)
    expect(opsFreshness(ago(59), NOW, { staleMin: OPS_LIMITS.hostSummaryStaleMin })).toBe('fresh');
    expect(opsFreshness(ago(61), NOW, { staleMin: OPS_LIMITS.hostSummaryStaleMin })).toBe('stale');
  });
});

describe('점검별 수준(§3.5 · §8.4 · 목업 요약 칸)', () => {
  it('[BH-ops-status-012][BH-ops-status-026] 저장 공간 70 주의 · 80 장애 · 값 없음 확인 안 됨', () => {
    expect([opsDiskLevel(46), opsDiskLevel(69), opsDiskLevel(70), opsDiskLevel(79), opsDiskLevel(80), opsDiskLevel(null)]).toEqual(['ok', 'ok', 'warn', 'warn', 'fail', 'unk']);
  });
  it('[BH-ops-status-014][BH-ops-status-031] 인증서 60일 전 주의 · 30일 전 장애', () => {
    expect([opsCertLevel(279), opsCertLevel(61), opsCertLevel(60), opsCertLevel(31), opsCertLevel(30), opsCertLevel(-1), opsCertLevel(null)]).toEqual(['ok', 'ok', 'warn', 'warn', 'fail', 'fail', 'unk']);
  });
  it('[BH-ops-status-013][BH-ops-status-028] 대기열 — 24시간 실패 5건 이상 장애 · 1건 이상 또는 대기 30건 초과 주의', () => {
    expect(opsQueueLevel({ wait: 2, run: 1, fail24: 0 })).toBe('ok');
    expect(opsQueueLevel({ wait: 30, run: 1, fail24: 0 })).toBe('ok');
    expect(opsQueueLevel({ wait: 31, run: 1, fail24: 0 })).toBe('warn');
    expect(opsQueueLevel({ wait: 38, run: 2, fail24: 1 })).toBe('warn');
    expect(opsQueueLevel({ wait: 412, run: 0, fail24: 9 })).toBe('fail');
    expect(opsQueueLevel({ wait: 0, run: 0, fail24: 5 })).toBe('fail');
    expect(opsQueueLevel(null)).toBe('unk');
  });
  it('[BH-ops-status-023] 1시간 내 재시작 — 0 정상 · 1 ~ 3 주의 · 3 초과 장애', () => {
    expect([0, 1, 3, 4].map(opsRestartLevel)).toEqual(['ok', 'warn', 'warn', 'fail']);
  });
  it('DB 연결 70 · 90% · 시각 차 2초 · 30초', () => {
    expect([opsDbConnLevel(18, 200), opsDbConnLevel(140, 200), opsDbConnLevel(180, 200), opsDbConnLevel(null, 200)]).toEqual(['ok', 'warn', 'fail', 'unk']);
    expect([opsClockLevel(200), opsClockLevel(-2500), opsClockLevel(30_000), opsClockLevel(null)]).toEqual(['ok', 'warn', 'fail', 'unk']);
  });
  it('[BH-ops-status-024] WAL — 마지막 보관 10분 넘으면 장애(§8.4 RPO), 모르면 확인 안 됨', () => {
    expect(opsWalLevel(ago(1), NOW)).toBe('ok');
    expect(opsWalLevel(ago(10), NOW)).toBe('ok');
    expect(opsWalLevel(ago(11), NOW)).toBe('fail');
    expect(opsWalLevel(null, NOW)).toBe('unk');
  });
  it('[BH-ops-status-024] 백업 — 마지막 시도 실패 또는 마지막 성공이 26시간 넘음 → 장애, 기록 없음 → 확인 안 됨', () => {
    expect(opsBackupLevel({ lastOkAt: ago(12 * 60), lastTryOk: true }, NOW)).toBe('ok');
    expect(opsBackupLevel({ lastOkAt: ago(12 * 60), lastTryOk: false }, NOW)).toBe('fail');
    expect(opsBackupLevel({ lastOkAt: ago(27 * 60), lastTryOk: true }, NOW)).toBe('fail');
    expect(opsBackupLevel({ lastOkAt: null, lastTryOk: null }, NOW)).toBe('unk');
  });
  it('[BH-ops-status-030] 정기 작업 — 기준 주기 × 2 넘게 성공 없음 · 재시도 소진 · 예약 누락 → 장애, 다시 시도 중 · 강제 종료 → 주의, 기록 없음 → 확인 안 됨(§8.10 T-09)', () => {
    expect(opsJobLevel({ everyMin: 60, lastOkAt: ago(30), lastResult: 'ok' }, NOW)).toBe('ok');
    expect(opsJobLevel({ everyMin: 60, lastOkAt: ago(30), lastResult: 'running' }, NOW)).toBe('ok');
    expect(opsJobLevel({ everyMin: 60, lastOkAt: ago(121), lastResult: 'ok' }, NOW)).toBe('fail');
    expect(opsJobLevel({ everyMin: 1440, lastOkAt: ago(60), lastResult: 'retry' }, NOW)).toBe('warn');
    expect(opsJobLevel({ everyMin: 1440, lastOkAt: ago(60), lastResult: 'killed' }, NOW)).toBe('warn');
    expect(opsJobLevel({ everyMin: 1440, lastOkAt: ago(60), lastResult: 'fail' }, NOW)).toBe('fail');
    expect(opsJobLevel({ everyMin: 1440, lastOkAt: ago(60), lastResult: 'missed' }, NOW)).toBe('fail');
    expect(opsJobLevel({ everyMin: 60, lastOkAt: null, lastResult: null }, NOW)).toBe('unk');
    expect(opsJobLevel({ everyMin: 60, lastOkAt: null, lastResult: 'retry' }, NOW)).toBe('fail');
  });
});

describe('요약 칸 · 배너(목업 render 그대로)', () => {
  it('[BH-ops-status-010 ~ 014] 정상 — 5칸', () => {
    expect(opsTiles(okStatus(), NOW)).toEqual([
      { key: 'svc', label: '서비스', level: 'ok', value: '2 / 2', sub: '모두 응답함' },
      { key: 'backup', label: '백업', level: 'ok', value: '11-25 02:10', sub: '마지막 성공 · WAL 보관 1분 전' },
      { key: 'disk', label: '저장 공간', level: 'ok', value: '46%', sub: '데이터 · 1.84 / 4.0 TB' },
      { key: 'queue', label: '작업 대기열', level: 'ok', value: '2건', sub: '대기 · 실행 1 · 24시간 실패 0' },
      { key: 'cert', label: '인증서', level: 'ok', value: '279일 남음', sub: '만료 2027-08-31' },
    ]);
  });

  it('[BH-ops-status-010 ~ 013] 장애 · 확인 안 됨 — 응답 없음 하나면 장애, 확인 안 됨만이면 확인 안 됨, 값 없으면 ‘—’ · ‘확인 안 됨’', () => {
    const s = okStatus();
    s.services[1]!.level = 'fail';
    s.backup.level = 'fail';
    s.disk = null;
    s.queue = null;
    s.backup.walLastAt = null;
    s.backup.walLevel = 'unk';
    const t = opsTiles(s, NOW);
    expect(t[0]).toEqual({ key: 'svc', label: '서비스', level: 'fail', value: '1 / 2', sub: 'neodb-job-worker 확인 필요' });
    expect(t[1]).toMatchObject({ level: 'fail', sub: '마지막 성공 · WAL 보관 확인 안 됨' });
    expect(t[2]).toEqual({ key: 'disk', label: '저장 공간', level: 'unk', value: '—', sub: '확인 안 됨' });
    expect(t[3]).toEqual({ key: 'queue', label: '작업 대기열', level: 'unk', value: '—', sub: '확인 안 됨' });
    const u = okStatus();
    u.services[1]!.level = 'unk';
    u.backup.walLevel = 'unk';
    expect(opsTiles(u, NOW)[0]!.level).toBe('unk');
    expect(opsTiles(u, NOW)[1]!.level).toBe('unk');
  });

  it('[BH-ops-status-006 ~ 009] 배너 — 오래됨 > 장애 알림 > 주의 알림 > 정상', () => {
    const s = okStatus();
    expect(opsBanner(s)).toEqual({ level: 'ok', tone: 'success', title: '모든 확인 항목이 정상입니다.', sub: '마지막 확인 11-25 14:35 · 다음 확인 5분 뒤' });
    s.alerts = [alert('disk.data', 'warn'), alert('cert.tls', 'warn')];
    expect(opsBanner(s)).toMatchObject({ level: 'warn', tone: 'warning', title: '주의 2건 — 지금 장애는 아니지만 미리 손보세요.' });
    s.alerts = [alert('backup.run', 'fail'), alert('disk.data', 'warn'), alert('restart', 'fail')];
    expect(opsBanner(s)).toMatchObject({ level: 'fail', tone: 'danger', title: '장애 2건 — 바로 조치가 필요합니다.' });
    s.fresh = 'stale';
    s.at = '2026-11-25T04:02:00Z';
    expect(opsBanner(s)).toEqual({ level: 'unk', tone: 'warning', title: '상태 확인이 오래되었습니다 — 아래 값은 13:02 기준입니다.', sub: '확인 작업(neodb-job-worker)이 멈춘 것 같아요. 서버에서 neodb.sh status로 확인하세요.' });
    s.fresh = 'none';
    s.at = null;
    expect(opsBanner(s).level).toBe('unk');
  });
});

describe('[ARCH-13.7] 알림 전이표(§8.7)', () => {
  const none: OpsAlertTrack = { open: null, failStreak: 0 };
  const T0 = NOW;
  const later = (h: number) => new Date(T0.getTime() + h * 3600_000);

  it('(없음) fail 2회 연속 → 열림(처음 1회) · fail 1회는 아직 없음', () => {
    const a = opsAlertStep(none, 'fail', T0);
    expect(a).toEqual({ next: { open: null, failStreak: 1 }, event: null });
    const b = opsAlertStep(a.next, 'fail', T0);
    expect(b.event).toBe('open');
    expect(b.next.open).toEqual({ level: 'fail', okStreak: 0, notifiedAt: T0.toISOString(), acked: false });
    expect(b.next.failStreak).toBe(0);
    // 사이에 ok가 끼면 처음부터
    expect(opsAlertStep(opsAlertStep(a.next, 'ok', T0).next, 'fail', T0).event).toBeNull();
  });

  it('(없음) warn → 열림(warn, 처음 1회 — 앱만)', () => {
    const r = opsAlertStep(none, 'warn', T0);
    expect(r.event).toBe('open');
    expect(r.next.open).toMatchObject({ level: 'warn' });
  });

  it('열림(warn) + fail → 열림(fail, 같은 발생) · 수준 상승 1회 / 열림(fail) + warn은 그대로', () => {
    const w = opsAlertStep(none, 'warn', T0).next;
    const f = opsAlertStep(w, 'fail', T0);
    expect(f.event).toBe('raise');
    expect(f.next.open!.level).toBe('fail');
    expect(opsAlertStep(f.next, 'warn', later(1))).toMatchObject({ event: null, next: { open: { level: 'fail' } } });
  });

  it('열림 + ok 3회 연속(15분) → 해결 1회 · 중간에 다시 나쁘면 연속이 끊긴다', () => {
    let t = opsAlertStep(none, 'warn', T0).next;
    t = opsAlertStep(t, 'ok', T0).next;
    t = opsAlertStep(t, 'ok', T0).next;
    expect(t.open!.okStreak).toBe(2);
    expect(opsAlertStep(t, 'warn', T0).next.open!.okStreak).toBe(0);
    const r = opsAlertStep(t, 'ok', T0);
    expect(r).toEqual({ next: { open: null, failStreak: 0 }, event: 'resolve' });
    expect(OPS_LIMITS.okToResolve).toBe(3);
  });

  it('열림 + 오래됨 · 확인 안 됨 → 그대로(알림 없음 — 점검 멈춤 알림은 따로)', () => {
    const t = opsAlertStep(none, 'warn', T0).next;
    expect(opsAlertStep(t, 'stale', later(30))).toEqual({ next: t, event: null });
    expect(opsAlertStep(t, 'unk', later(30))).toEqual({ next: t, event: null });
  });

  it('열림 + 계속 → 24시간마다 다시 알림, 확인(ACK)했으면 멈춤', () => {
    const t = opsAlertStep(none, 'warn', T0).next;
    expect(opsAlertStep(t, 'warn', later(23)).event).toBeNull();
    const r = opsAlertStep(t, 'warn', later(24));
    expect(r.event).toBe('renotify');
    expect(r.next.open!.notifiedAt).toBe(later(24).toISOString());
    expect(opsAlertStep({ ...t, open: { ...t.open!, acked: true } }, 'warn', later(48)).event).toBeNull();
  });

  it('해결 뒤 다시 fail → 새 발생(2회 연속 규칙부터)', () => {
    let t = opsAlertStep(none, 'warn', T0).next;
    for (let i = 0; i < 3; i++) t = opsAlertStep(t, 'ok', T0).next;
    expect(t.open).toBeNull();
    expect(opsAlertStep(t, 'fail', T0).event).toBeNull();
  });
});

describe('[BH-ops-status-018][BH-ops-status-019] 알림 확인 막는 조건', () => {
  it('권한 없음 403 · 없는 알림 404 · 해결됨 · 이미 확인 409 — 순서대로', () => {
    expect(opsAckGate({ canManage: true, alert: { state: 'open', ack: null } })).toBeNull();
    expect(opsAckGate({ canManage: false, alert: { state: 'open', ack: null } })).toEqual(OPS_ACK_DENY.no_perm);
    expect(opsAckGate({ canManage: true, alert: null })).toEqual(OPS_ACK_DENY.not_found);
    expect(opsAckGate({ canManage: true, alert: { state: 'resolved', ack: null } })).toEqual(OPS_ACK_DENY.resolved);
    expect(opsAckGate({ canManage: true, alert: { state: 'open', ack: { byId: 'a', byName: 'a', at: ago(1) } } })).toEqual(OPS_ACK_DENY.acked);
    expect(OPS_ACK_DENY).toEqual({
      no_perm: { reason: 'no_perm', code: 'FORBIDDEN' },
      not_found: { reason: 'not_found', code: 'NOT_FOUND' },
      resolved: { reason: 'resolved', code: 'CONFLICT_STATE' },
      acked: { reason: 'acked', code: 'CONFLICT_STATE' },
    });
  });
});

describe('[BH-ops-status-033] 받는 사람(§3.6 · §8.7) — 발송 때마다 다시 검사', () => {
  const admin = user('adm', ['admin']);
  const owner = user('own', ['owner']);
  it('Admin(settings) 전원 + 키 · 수준에 따라 기관 담당자도', () => {
    const ctx = ctxOf([admin, owner, user('stopAdm', ['admin'], { status: 'stopped' }), user('m', ['modeler'])]);
    expect(opsRecipients(ctx, 'disk.data', 'warn')).toEqual({ to: ['admin'], userIds: ['adm'], limited: [], hold: false });
    expect(opsRecipients(ctx, 'disk.data', 'fail')).toEqual({ to: ['admin', 'owner'], userIds: ['adm'], limited: ['own'], hold: false });
    expect(opsRecipients(ctx, 'cert.tls', 'warn').to).toEqual(['admin', 'owner']);
    expect(opsRecipients(ctx, 'restart', 'fail').to).toEqual(['admin']);
  });
  it('Admin이 없으면 기관 담당자에게 제한 문구 · 둘 다 없으면 보류', () => {
    expect(opsRecipients(ctxOf([owner]), 'restart', 'fail')).toEqual({ to: ['owner'], userIds: [], limited: ['own'], hold: false });
    expect(opsRecipients(ctxOf([user('m', ['modeler'])]), 'restart', 'fail')).toEqual({ to: [], userIds: [], limited: [], hold: true });
  });
});
