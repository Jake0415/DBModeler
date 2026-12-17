import { describe, expect, it } from 'vitest';
import { OPS_CARD_KEYS, OPS_LIMITS, type Actor, type OpsStatus } from '@neodb/domain';
import {
  OPS_ACK_DENY, OPS_PERM, canSeeOps, opsAckGate, opsAlertStep, opsBackupLevel, opsBanner, opsCertLevel, opsClockLevel, opsDbConnLevel, opsDiskLevel, opsFreshness,
  opsJobAlertInput, opsJobLevel, opsQueueLevel, opsRecipients, opsRecoverPoint, opsRestartLevel, opsTiles, opsWalLevel, permOf, type OpsAlertTrack, type RulesCtx,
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
    backup: {
      lastOkAt: '2026-11-24T17:10:00Z', lastOkKind: 'diff', level: 'ok', walLastAt: ago(1), walLevel: 'ok', recoverPoint: ago(2), recoverWhy: 'verified', restoreTestAt: '2026-11-23T18:00:00Z',
      repoFreeBytes: 1.2 * TB, repoFreePct: 61,
    },
    runs: [], disk: [{ key: 'data', name: '데이터 (DB · 파일)', usedBytes: 1.84 * TB, totalBytes: 4 * TB, pct: 46 }],
    queue: { wait: 2, run: 1, fail24: 0 }, jobs: [],
    cards: Object.fromEntries(OPS_CARD_KEYS.map((k) => [k, { at: ago(0), fresh: 'fresh' as const }])) as OpsStatus['cards'],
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

  it('[ARCH-13.7] 정기 작업 알림 입력은 화면 수준과 따로 — 재시도 소진 · 예약 누락만 장애(§8.10 T-09), 재시도 중 · 재시도 성공 · 강제 종료는 알림 없음', () => {
    const none: OpsAlertTrack = { open: null, failStreak: 0 };
    const cases: Array<[string, Parameters<typeof opsJobAlertInput>[0], 'ok' | 'warn' | 'fail' | 'unk', 'ok' | 'fail' | 'unk', boolean]> = [
      // [이름, 입력, 화면 수준, 알림 입력, 알림 열림(2회 연속 점검 뒤)]
      ['재시도 중', { everyMin: 1440, lastOkAt: ago(60), lastResult: 'retry' }, 'warn', 'ok', false],
      ['재시도 성공', { everyMin: 1440, lastOkAt: ago(1), lastResult: 'ok' }, 'ok', 'ok', false],
      ['실행 중 강제 종료', { everyMin: 1440, lastOkAt: ago(60), lastResult: 'killed' }, 'warn', 'ok', false],
      ['재시도 소진', { everyMin: 1440, lastOkAt: ago(60), lastResult: 'fail' }, 'fail', 'fail', true],
      ['다운타임 중 예약 누락', { everyMin: 1440, lastOkAt: ago(60), lastResult: 'missed' }, 'fail', 'fail', true],
      ['예약이 기록 없이 빠짐(주기 × 2 넘게 성공 없음 · 마지막은 성공)', { everyMin: 60, lastOkAt: ago(121), lastResult: 'ok' }, 'fail', 'fail', true],
      ['재시도가 길어져 주기 × 2를 넘음(소진 기록 전)', { everyMin: 60, lastOkAt: ago(121), lastResult: 'retry' }, 'fail', 'ok', false],
      ['기록 없음', { everyMin: 60, lastOkAt: null, lastResult: null }, 'unk', 'unk', false],
    ];
    for (const [name, j, shown, input, opens] of cases) {
      expect(opsJobLevel(j, NOW), name).toBe(shown);
      expect(opsJobAlertInput(j, NOW), name).toBe(input);
      const step2 = opsAlertStep(opsAlertStep(none, opsJobAlertInput(j, NOW), NOW).next, opsJobAlertInput(j, NOW), NOW);
      const opened = opsAlertStep(none, opsJobAlertInput(j, NOW), NOW).event === 'open' || step2.event === 'open';
      expect(opened, name).toBe(opens);
    }
  });

  it('[ARCH-13.7] 강제 종료(killed)는 재시도가 남으면 성공 이력과 상관없이 알림 없음, 재시도까지 소진됐을 때만 장애(§8.10 T-09, 리뷰 TP6102-RR1-02)', () => {
    const none: OpsAlertTrack = { open: null, failStreak: 0 };
    const history: Array<[string, string | null]> =[['성공 이력 없음', null], ['오래된 성공(주기 × 2 넘음)', ago(121)], ['최근 성공', ago(30)]];
    const retry: Array<[string, boolean | undefined, 'ok' | 'fail']> = [['재시도 남음(기본)', undefined, 'ok'], ['재시도 남음', false, 'ok'], ['재시도 소진', true, 'fail']];
    let n = 0;
    for (const [hName, lastOkAt] of history) {
      for (const [rName, retryExhausted, input] of retry) {
        const name = `killed · ${hName} · ${rName}`;
        const j = { everyMin: 60, lastOkAt, lastResult: 'killed' as const, retryExhausted };
        expect(opsJobAlertInput(j, NOW), name).toBe(input);
        const s1 = opsAlertStep(none, opsJobAlertInput(j, NOW), NOW);
        const s2 = opsAlertStep(s1.next, opsJobAlertInput(j, NOW), NOW);
        expect(s1.event === 'open' || s2.event === 'open', name).toBe(input === 'fail');
        n++;
      }
    }
    expect(n).toBe(9);
    // 재시도 소진 표시는 killed에만 쓴다 — 재시도 중(retry)은 소진 표시가 있어도 결과 fail이 기록되기 전까지 알림 없음, 성공(ok)은 주기로만 판단
    expect(opsJobAlertInput({ everyMin: 60, lastOkAt: ago(30), lastResult: 'ok', retryExhausted: true }, NOW)).toBe('ok');
    expect(opsJobAlertInput({ everyMin: 60, lastOkAt: ago(121), lastResult: 'retry', retryExhausted: true }, NOW)).toBe('ok');
  });

  it('[BH-ops-status-024] 복구 가능 시점 — 복구 시험 성공 + WAL 보관 정상일 때만 시각, WAL 끊김 · 확인 안 됨이면 null + 이유(§8.10 T-06)', () => {
    expect(opsRecoverPoint({ testedPoint: ago(30), walLevel: 'ok' })).toEqual({ recoverPoint: ago(30), recoverWhy: 'verified' });
    // 과거 복구 시험은 성공했지만 WAL 보관이 끊김 → 시각을 보여 주지 않는다
    expect(opsRecoverPoint({ testedPoint: ago(30), walLevel: 'fail' })).toEqual({ recoverPoint: null, recoverWhy: 'wal-fail' });
    expect(opsRecoverPoint({ testedPoint: ago(30), walLevel: 'unk' })).toEqual({ recoverPoint: null, recoverWhy: 'wal-unk' });
    expect(opsRecoverPoint({ testedPoint: null, walLevel: 'ok' })).toEqual({ recoverPoint: null, recoverWhy: 'not-tested' });
    expect(opsRecoverPoint({ testedPoint: null, walLevel: 'fail' })).toEqual({ recoverPoint: null, recoverWhy: 'wal-fail' });
    expect(opsRecoverPoint({ testedPoint: ago(30), walLevel: 'warn' })).toEqual({ recoverPoint: null, recoverWhy: 'wal-unk' });
  });
});

describe('요약 칸 · 배너(목업 render 그대로)', () => {
  it('[BH-ops-status-010 ~ 014] 정상 — 5칸', () => {
    expect(opsTiles(okStatus(), NOW)).toEqual([
      { key: 'svc', label: '서비스', level: 'ok', value: '2 / 2', sub: '모두 응답함', fresh: 'fresh' },
      { key: 'backup', label: '백업', level: 'ok', value: '11-25 02:10', sub: '마지막 성공 · WAL 보관 1분 전', fresh: 'fresh' },
      { key: 'disk', label: '저장 공간', level: 'ok', value: '46%', sub: '데이터 · 1.84 / 4.0 TB', fresh: 'fresh' },
      { key: 'queue', label: '작업 대기열', level: 'ok', value: '2건', sub: '대기 · 실행 1 · 24시간 실패 0', fresh: 'fresh' },
      { key: 'cert', label: '인증서', level: 'ok', value: '279일 남음', sub: '만료 2027-08-31', fresh: 'fresh' },
    ]);
  });

  it('[BH-ops-status-022][BH-ops-status-027][BH-ops-status-029] 칸마다 그 카드의 신선도 — 오래됨 · 측정 안 됨 · 읽기 실패는 마지막 정상값이 있어도 정상이 아니다', () => {
    const tileOf = (s: OpsStatus, k: string) => opsTiles(s, NOW).find((t) => t.key === k)!;
    // 리뷰 TP6102-02 재현: 저장 공간 요약이 오래되고 대기열을 읽지 못했는데 마지막 정상값이 남아 있음
    const s = okStatus();
    s.cards.disk = { at: ago(75), fresh: 'stale' };
    s.cards.queue = { at: ago(20), fresh: 'error' };
    expect(tileOf(s, 'disk')).toEqual({ key: 'disk', label: '저장 공간', level: 'unk', value: '46%', sub: '오래됨 · 마지막 확인 11-25 13:20', fresh: 'stale' });
    expect(tileOf(s, 'queue')).toEqual({ key: 'queue', label: '작업 대기열', level: 'unk', value: '—', sub: '읽기 실패', fresh: 'error' });
    // 칸 ↔ 카드: 서비스 svc · 백업 backup · 인증서 etc
    const cardOf: Record<string, keyof OpsStatus['cards']> = { svc: 'svc', backup: 'backup', disk: 'disk', queue: 'queue', cert: 'etc' };
    for (const [tile, card] of Object.entries(cardOf)) {
      for (const f of ['stale', 'none', 'error'] as const) {
        const x = okStatus();
        x.cards[card] = { at: f === 'none' ? null : ago(30), fresh: f };
        const t = tileOf(x, tile);
        expect(t.level, `${tile} ${f}`).not.toBe('ok');
        expect(t.fresh, `${tile} ${f}`).toBe(f);
      }
    }
    // 오래된 값이 장애였으면 장애를 숨기지 않는다(나쁜 소식은 낮추지 않음) — 못 읽음 · 측정 안 됨은 값이 없으므로 확인 안 됨
    const f = okStatus();
    f.disk![0]!.pct = 85;
    f.cards.disk = { at: ago(75), fresh: 'stale' };
    expect(tileOf(f, 'disk').level).toBe('fail');
    f.cards.disk = { at: null, fresh: 'none' };
    expect(tileOf(f, 'disk')).toMatchObject({ level: 'unk', value: '—', sub: '측정 안 됨' });
    // 서비스 카드가 오래됐으면 응답함이어도 정상 아님
    const v = okStatus();
    v.cards.svc = { at: ago(20), fresh: 'stale' };
    expect(tileOf(v, 'svc').level).toBe('unk');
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
    expect(t[0]).toEqual({ key: 'svc', label: '서비스', level: 'fail', value: '1 / 2', sub: 'neodb-job-worker 확인 필요', fresh: 'fresh' });
    expect(t[1]).toMatchObject({ level: 'fail', sub: '마지막 성공 · WAL 보관 확인 안 됨' });
    expect(t[2]).toEqual({ key: 'disk', label: '저장 공간', level: 'unk', value: '—', sub: '확인 안 됨', fresh: 'fresh' });
    expect(t[3]).toEqual({ key: 'queue', label: '작업 대기열', level: 'unk', value: '—', sub: '확인 안 됨', fresh: 'fresh' });
    const u = okStatus();
    u.services[1]!.level = 'unk';
    u.backup.walLevel = 'unk';
    expect(opsTiles(u, NOW)[0]!.level).toBe('unk');
    expect(opsTiles(u, NOW)[1]!.level).toBe('unk');
  });

  it('[BH-ops-status-006 ~ 009] 배너 — 오래됨 > 장애 알림 > 주의 알림 > 정상', () => {
    const s = okStatus();
    expect(opsBanner(s)).toEqual({ level: 'ok', tone: 'success', fresh: 'fresh', title: '모든 확인 항목이 정상입니다.', sub: '마지막 확인 11-25 14:35 · 다음 확인 5분 뒤' });
    s.alerts = [alert('disk.data', 'warn'), alert('cert.tls', 'warn')];
    expect(opsBanner(s)).toMatchObject({ level: 'warn', tone: 'warning', title: '주의 2건 — 지금 장애는 아니지만 미리 손보세요.' });
    s.alerts = [alert('backup.run', 'fail'), alert('disk.data', 'warn'), alert('restart', 'fail')];
    expect(opsBanner(s)).toMatchObject({ level: 'fail', tone: 'danger', title: '장애 2건 — 바로 조치가 필요합니다.' });
    s.fresh = 'stale';
    s.at = '2026-11-25T04:02:00Z';
    expect(opsBanner(s)).toEqual({ level: 'unk', tone: 'warning', fresh: 'stale', title: '상태 확인이 오래되었습니다 — 아래 값은 13:02 기준입니다.', sub: '확인 작업(neodb-job-worker)이 멈춘 것 같아요. 서버에서 neodb.sh status로 확인하세요.' });
    s.fresh = 'none';
    s.at = null;
    expect(opsBanner(s).level).toBe('unk');
  });

  it('[BH-ops-status-022] 배너 — 측정 안 됨 · 읽기 실패 · 오래됨을 서로 다른 글로 구분, 카드 하나라도 신선하지 않으면 ‘모든 항목 정상’이 아니다', () => {
    const s = okStatus();
    expect(opsBanner(s)).toMatchObject({ level: 'ok', fresh: 'fresh' });
    s.fresh = 'none';
    s.at = null;
    expect(opsBanner(s)).toEqual({ level: 'unk', tone: 'warning', fresh: 'none', title: '아직 상태를 한 번도 확인하지 못했습니다.', sub: '확인 작업(neodb-job-worker)이 시작되었는지 서버에서 neodb.sh status로 확인하세요.' });
    s.fresh = 'error';
    s.at = ago(3);
    expect(opsBanner(s)).toEqual({ level: 'unk', tone: 'warning', fresh: 'error', title: '상태 확인 결과를 읽지 못했습니다.', sub: '잠시 뒤 새로 고침하세요. 계속되면 서버에서 neodb.sh status로 확인하세요.' });
    const titles = (['stale', 'none', 'error'] as const).map((f) => opsBanner({ ...okStatus(), fresh: f, at: f === 'none' ? null : ago(20) }).title);
    expect(new Set(titles).size).toBe(3);
    // 점검 전체는 신선하지만 저장 공간 요약이 오래됨 · 대기열을 못 읽음 → 정상 배너 대신 ‘일부 항목 확인 안 됨’
    const p = okStatus();
    p.cards.disk = { at: ago(75), fresh: 'stale' };
    p.cards.queue = { at: null, fresh: 'error' };
    // fresh = 신선하지 않은 카드 가운데 가장 나쁜 것(읽기 실패 > 측정 안 됨 > 오래됨)
    expect(opsBanner(p)).toEqual({ level: 'unk', tone: 'warning', fresh: 'error', title: '일부 항목을 확인하지 못했습니다 — 저장 공간 · 작업 대기열.', sub: '해당 카드 머리의 ‘오래됨’ · ‘측정 안 됨’ · ‘읽기 실패’를 보고, 서버에서 neodb.sh status로 확인하세요.' });
    // 열린 장애 알림이 있으면 그쪽이 먼저(일부 확인 안 됨보다)
    p.alerts = [alert('backup.run', 'fail')];
    expect(opsBanner(p).level).toBe('fail');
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
