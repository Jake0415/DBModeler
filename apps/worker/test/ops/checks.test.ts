import { describe, expect, it } from 'vitest';
import { OPS_ALERT_KEYS, OPS_JOBS, OPS_LIMITS } from '@neodb/domain';
import { evaluateChecks, type OpsMeasures } from '../../src/ops/checks.js';

// T-P6-201 — 5분 점검(04 §3.5 · §8.5 · §8.6 · §8.10 T-09): 측정값 → 점검 결과(수준 · 저장 값 · 알림 전이 입력 · 알림 글). 순수 함수.
const NOW = new Date('2026-12-18T03:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const GB = 1024 ** 3;

const base = (over: Partial<OpsMeasures> = {}): OpsMeasures => ({
  now: NOW,
  host: { at: ago(3), disks: { data: { usedBytes: 50 * GB, totalBytes: 100 * GB }, pgwal: { usedBytes: 1 * GB, totalBytes: 10 * GB }, log: { usedBytes: 2 * GB, totalBytes: 10 * GB } }, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 0, uptimeSec: 3600, version: '1.4.2' } } },
  db: { connUsed: 18, connMax: 200, sizeBytes: 5 * GB, driftMs: 120 },
  queue: { wait: 2, run: 1, fail24: 0 },
  backup: { lastTryAt: ago(60), lastTryOk: true, lastTryError: null, lastOkAt: ago(60), lastOkKind: 'diff', walLastAt: ago(2), restoreTestAt: ago(60 * 24 * 10), recoverPoint: ago(60 * 24 * 10) },
  jobs: {},
  cert: { until: '2027-06-30', daysLeft: 194 },
  version: { version: '1.4.2', same: true },
  restarts: {},
  ...over,
});
const byKey = (m: OpsMeasures) => Object.fromEntries(evaluateChecks(m).map((r) => [r.key, r]));

describe('[T-P6-201] 점검 결과(evaluateChecks)', () => {
  it('모두 정상 — 알림 키 전부 · 표시 전용(db.size · backup.verify) · 정기 작업 키(jobs.*)를 낸다, 측정 시각은 출처 시각(호스트 요약은 그 파일 시각)', () => {
    const r = byKey(base());
    for (const k of [...OPS_ALERT_KEYS, 'db.size', 'backup.verify']) expect(r[k], k).toBeDefined();
    for (const j of OPS_JOBS) expect(r[`jobs.${j.key}`], j.key).toBeDefined();
    expect(r['disk.data']).toMatchObject({ level: 'ok', input: 'ok', mode: 'write', measuredAt: ago(3), value: { usedBytes: 50 * GB, totalBytes: 100 * GB, pct: 50 } });
    expect(r['db.conn']).toMatchObject({ level: 'ok', measuredAt: NOW.toISOString(), value: { used: 18, max: 200 } });
    expect(r['checks.stale']).toMatchObject({ level: 'ok', input: 'ok', mode: 'write' });
    expect(r['backup.verify']).toMatchObject({ level: 'ok', value: { at: ago(60 * 24 * 10), point: ago(60 * 24 * 10) } });
    expect(Object.values(r).every((x) => x.what === null || x.level !== 'ok')).toBe(true);
  });

  it('[§3.5] 저장 공간 80% → 장애 · 목업 알림 글(domain opsAlertWhat), 70% → 주의', () => {
    const fail = byKey(base({ host: { ...base().host as object, disks: { data: { usedBytes: 82 * GB, totalBytes: 100 * GB } } } as OpsMeasures['host'] }));
    expect(fail['disk.data']).toMatchObject({ level: 'fail', input: 'fail', what: '데이터 저장 공간 82% — 저장 공간을 늘리거나 오래된 파일을 정리하세요.' });
    const warn = byKey(base({ host: { ...base().host as object, disks: { data: { usedBytes: 71 * GB, totalBytes: 100 * GB } } } as OpsMeasures['host'] }));
    expect(warn['disk.data']).toMatchObject({ level: 'warn', input: 'warn' });
    expect(warn['disk.data']!.what).toContain('71%');
  });

  it('[§8.6] 호스트 요약이 60분 넘게 오래되면 저장 공간은 전이 없음(stale) · 없으면 쓰지 않음(skip) · 못 읽으면 읽기 실패(error)', () => {
    const old = byKey(base({ host: { ...base().host as object, at: ago(OPS_LIMITS.hostSummaryStaleMin + 1) } as OpsMeasures['host'] }));
    expect(old['disk.data']).toMatchObject({ mode: 'write', input: 'stale' });
    const none = byKey(base({ host: null }));
    expect(none['disk.data']).toMatchObject({ mode: 'skip', level: 'unk', input: 'unk' });
    const err = byKey(base({ host: 'error', queue: 'error' }));
    expect(err['disk.data']).toMatchObject({ mode: 'error', level: 'unk', input: 'unk' });
    expect(err.queue).toMatchObject({ mode: 'error', level: 'unk' });
    // 호스트 요약이 없어도 재시작은 DB 시작 기록(ops.service_starts)으로 잰다
    const db = byKey(base({ host: null, restarts: { 'neodb-job-worker': 5 } }));
    expect(db.restart).toMatchObject({ level: 'fail', mode: 'write', what: 'neodb-job-worker가 1시간에 5번 다시 시작했습니다. 엑셀 검사 · 산출물 · 메일이 늦어집니다.' });
  });

  it('[§8.4][T-06] WAL 마지막 보관 10분 초과 → 장애(목업 글) · 백업 마지막 시도 실패 → 장애(목업 글) · 26시간 성공 없음 → 장애', () => {
    const r = byKey(base({ backup: { ...base().backup as object, walLastAt: ago(47), lastTryOk: false, lastTryAt: ago(30), lastTryError: '백업 저장소 연결 실패' } as OpsMeasures['backup'] }));
    expect(r['backup.wal']).toMatchObject({ level: 'fail', what: 'WAL 보관이 47분째 밀려 있습니다. 지금 서버가 멈추면 최대 47분의 변경을 잃을 수 있습니다.' });
    expect(r['backup.run']!.level).toBe('fail');
    expect(r['backup.run']!.what).toContain('백업이 실패했습니다(백업 저장소 연결 실패)');
    const late = byKey(base({ backup: { ...base().backup as object, lastOkAt: ago(27 * 60), lastTryAt: ago(27 * 60) } as OpsMeasures['backup'] }));
    expect(late['backup.run']).toMatchObject({ level: 'fail', what: '백업이 26시간 넘게 성공하지 않았습니다 — 백업 저장소 연결을 확인하세요.' });
  });

  it('[§8.10 T-09] 정기 작업 — 재시도 중 · 재시도 성공은 알림 입력 ok(화면은 주의), 소진 · 누락 · 강제 종료 소진은 fail, 기록 없음은 unk', () => {
    const job = (f: Partial<OpsMeasures['jobs'][string]>) => byKey(base({ jobs: { 'iam.expire-accounts': { lastOkAt: ago(60), lastResult: 'ok', lastAt: ago(60), retryExhausted: false, note: null, ...f } } }))['jobs.iam.expire-accounts']!;
    expect(job({ lastResult: 'retry', note: '1건 다시 시도' })).toMatchObject({ level: 'warn', input: 'ok', value: { note: '1건 다시 시도' } });
    expect(job({ lastResult: 'ok' })).toMatchObject({ level: 'ok', input: 'ok' });
    expect(job({ lastResult: 'killed', retryExhausted: false })).toMatchObject({ level: 'warn', input: 'ok' });
    expect(job({ lastResult: 'killed', retryExhausted: true })).toMatchObject({ level: 'warn', input: 'fail' });
    expect(job({ lastResult: 'fail' })).toMatchObject({ level: 'fail', input: 'fail' });
    expect(job({ lastResult: 'missed' })).toMatchObject({ level: 'fail', input: 'fail' });
    expect(job({ lastResult: 'fail' }).what).toContain('사용 기한 만료 처리');
    const none = byKey(base())['jobs.files.retention']!;
    expect(none).toMatchObject({ level: 'unk', input: 'unk', mode: 'write', value: { lastOkAt: null, lastResult: null, lastAt: null, note: null } });
  });

  it('인증서 · 시각 · 대기열 · DB 연결 · 버전 — 기준값(domain OPS_THRESHOLDS)으로 수준', () => {
    const r = byKey(base({ cert: { until: '2027-01-12', daysLeft: 25 }, db: { connUsed: 190, connMax: 200, sizeBytes: 1, driftMs: 3500 }, queue: { wait: 40, run: 0, fail24: 0 }, version: { version: '1.4.2', same: false } }));
    expect(r['cert.tls']).toMatchObject({ level: 'fail', what: 'HTTPS 인증서가 25일 뒤(2027-01-12) 만료됩니다. 기관 인증서 교체를 요청해 주세요.' });
    expect(r['db.conn']!.level).toBe('fail');
    expect(r.clock).toMatchObject({ level: 'warn', value: { driftMs: 3500, ntpSynced: true } });
    expect(r.queue!.level).toBe('warn');
    expect(r.version!.level).toBe('fail');
    for (const k of ['db.conn', 'clock', 'queue', 'version']) expect(r[k]!.what!.length, k).toBeGreaterThan(5);
    expect(byKey(base({ cert: null }))['cert.tls']).toMatchObject({ level: 'unk', mode: 'skip' });
    expect(byKey(base({ db: 'error' }))['db.conn']).toMatchObject({ level: 'unk', mode: 'error' });
  });

  it('알림 글은 500자 안(DB alerts_what_ck)', () => {
    const r = evaluateChecks(base({ backup: { ...base().backup as object, lastTryOk: false, lastTryError: 'x'.repeat(900) } as OpsMeasures['backup'] }));
    for (const x of r) if (x.what) expect(x.what.length, x.key).toBeLessThanOrEqual(OPS_LIMITS.whatMax);
  });
});
