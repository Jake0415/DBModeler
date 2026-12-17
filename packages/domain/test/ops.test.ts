import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  OPS_ALERT_ACK_ACT, OPS_ALERT_KEYS, OPS_ALERT_LEVELS, OPS_BACKUP_KINDS, OPS_DISKS, OPS_JOB_RESULTS, OPS_RUN_RESULTS, OPS_FRESHNESS, OPS_FRESHNESS_NAME, OPS_FRESHNESS_TIP, OPS_JOBS, OPS_LEVELS, OPS_LEVEL_NAME,
  OPS_CARD_KEYS, OPS_CARD_NAME, OPS_RECOVER_WHYS, OPS_RECOVER_WHY_TIP, OPS_CHECK_KEYS, OPS_KEY_RE, OPS_LIMITS, OPS_SERVICES, OPS_TEXT, OPS_THRESHOLDS, ROLE_NAME, isOpsCheckKey,
  opsAgoText, opsAlertWhat, opsAtText, opsBytesText, opsCertText, opsClockText, opsDaysLeftText, opsDurationText, opsUsageText, opsVersionText,
} from '../src/index.js';

/**
 * T-P6-102 계약② — SC-OPS 시스템 상태(목업 ops-status.html) · 점검 페이지(maintenance.html) 형식 · 문구.
 * 기준: docs/arch/04-ops-self-check-plan.md §3 · §8(§8이 앞 절보다 우선), 추적 BH-ops-status-001 ~ 036. 문구는 목업 그대로.
 */
const MOCKUP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/ops-status.html', import.meta.url)), 'utf8');

describe('SC-OPS 값 목록 · 이름', () => {
  it('[BH-ops-status-010][BH-ops-status-022] 상태 4가지 · 신선도 4가지 — 이름 · 툴팁은 목업 그대로', () => {
    expect(OPS_LEVELS).toEqual(['ok', 'warn', 'fail', 'unk']);
    expect(OPS_LEVEL_NAME).toEqual({ ok: '정상', warn: '주의', fail: '장애', unk: '확인 안 됨' });
    expect(OPS_FRESHNESS).toEqual(['fresh', 'stale', 'none', 'error']);
    expect(OPS_FRESHNESS_NAME).toEqual({ fresh: '', stale: '오래됨', none: '측정 안 됨', error: '읽기 실패' });
    for (const f of ['stale', 'none', 'error'] as const) expect(MOCKUP).toContain(`title="${OPS_FRESHNESS_TIP[f]}">${OPS_FRESHNESS_NAME[f]}<`);
  });

  it('[BH-ops-status-017] 알림 수준은 주의 · 장애만, 알림 키는 목업 · 설계 §3.5 키', () => {
    expect(OPS_ALERT_LEVELS).toEqual(['warn', 'fail']);
    for (const k of ['disk.data', 'cert.tls', 'backup.run', 'backup.wal', 'restart', 'checks.stale']) {
      expect(OPS_ALERT_KEYS).toContain(k);
      expect(MOCKUP).toContain(`key: '${k}'`);
    }
    // 키 꼴 — 점 없는 키(restart · clock · queue · version)와 jobs.<작업 키>도 맞는다(DB 제약 checks_key_ck · alerts_key_ck와 같은 식)
    for (const k of [...OPS_CHECK_KEYS, 'jobs.iam.expire-accounts', 'jobs.backup']) expect(OPS_KEY_RE.test(k), k).toBe(true);
    for (const k of ['Disk', 'disk.', '.disk', 'disk data', 'jobs..x']) expect(OPS_KEY_RE.test(k), k).toBe(false);
    expect(isOpsCheckKey('restart')).toBe(true);
    expect(isOpsCheckKey('jobs.backup')).toBe(true);
    expect(isOpsCheckKey('disk.other')).toBe(false);
    expect(OPS_ALERT_ACK_ACT).toBe('운영 알림 확인');
    expect(MOCKUP).toContain(`act: '${OPS_ALERT_ACK_ACT}'`);
  });

  it('[BH-ops-status-023] 서비스 6개(컨테이너 · 하는 일) · [BH-ops-status-026] 저장 공간 3칸 · [BH-ops-status-030] 정기 작업 7개 — 목업 그대로', () => {
    expect(OPS_SERVICES.map((s) => [s.name, s.role])).toEqual([
      ['neodb-web', '사용자 입구 (HTTPS)'], ['neodb-api-1', '업무 API'], ['neodb-api-2', '업무 API (두 번째)'],
      ['neodb-erd-collab', 'ERD 공동 편집'], ['neodb-job-worker', '뒤에서 도는 작업'], ['neodb-postgres', '데이터베이스'],
    ]);
    expect(OPS_DISKS.map((d) => d.name)).toEqual(['데이터 (DB · 파일)', 'WAL 보관 대기', '로그']);
    expect(OPS_JOBS.map((j) => [j.name, j.cycle])).toEqual([
      ['백업 (전체 · 차등)', '매일 02:10'], ['사용 기한 만료 처리', '매일 00:05'], ['관리 변경 확인 7일 만료', '매시 정각'], ['오래된 세션 정리', '매시 30분'],
      ['업로드 보존 기한 정리', '매일 03:30'], ['투영 재검증', '매일 04:00'], ['복구 시험 (분기)', '분기 첫 일요일'],
    ]);
    for (const j of OPS_JOBS) {
      expect(MOCKUP).toContain(`['${j.name}', '${j.cycle}'`);
      expect(j.everyMin).toBeGreaterThan(0);
    }
    expect(new Set(OPS_JOBS.map((j) => j.key)).size).toBe(OPS_JOBS.length);
    expect(OPS_BACKUP_KINDS).toEqual(['full', 'diff', 'wal-check', 'file-replicate', 'file-snapshot', 'restore-test']);
    // §8.10 T-09 — 재시도 성공 · 재시도 소진 · 실행 중 강제 종료 · 다운타임 중 예약 누락을 각각 다르게 기록
    expect(OPS_JOB_RESULTS).toEqual(['running', 'ok', 'retry', 'fail', 'killed', 'missed']);
    expect(OPS_RUN_RESULTS).toEqual(['running', 'ok', 'fail']);
  });

  it('[ARCH-13.7] 기준값 — 설계 §3.5 · §8.4 · §8.6 · §8.7 · 목업 툴팁', () => {
    expect(OPS_THRESHOLDS.disk).toEqual({ warn: 70, fail: 80 });
    expect(OPS_THRESHOLDS.certDays).toEqual({ warn: 60, fail: 30 });
    expect(OPS_THRESHOLDS.queue).toEqual({ waitWarn: 30, fail24Warn: 1, fail24Fail: 5 });
    expect(OPS_THRESHOLDS.restarts1h).toEqual({ warn: 1, fail: 4 });
    expect(OPS_THRESHOLDS.dbConnPct).toEqual({ warn: 70, fail: 90 });
    expect(OPS_THRESHOLDS.clockMs).toEqual({ warn: 2000, fail: 30000 });
    expect(OPS_THRESHOLDS.walMin).toBe(10);
    expect(OPS_LIMITS).toMatchObject({ checkEveryMin: 5, staleMin: 15, hostSummaryStaleMin: 60, checksStoppedMin: 30, renotifyHours: 24, okToResolve: 3, failToOpen: 2, statusTimeoutMs: 2000, checkTimeoutMs: 10000, backupRuns: 5 });
  });
});

describe('SC-OPS 문구 — 목업 글자 그대로', () => {
  it('[BH-ops-status-006 ~ 009] 배너 4가지', () => {
    expect(OPS_TEXT.banner.ok('11-25 14:35')).toEqual({ title: '모든 확인 항목이 정상입니다.', sub: '마지막 확인 11-25 14:35 · 다음 확인 5분 뒤' });
    expect(OPS_TEXT.banner.warn(2)).toEqual({ title: '주의 2건 — 지금 장애는 아니지만 미리 손보세요.', sub: '아래 열린 알림에서 무엇을 해야 하는지 확인하세요.' });
    expect(OPS_TEXT.banner.fail(4)).toEqual({ title: '장애 4건 — 바로 조치가 필요합니다.', sub: 'Admin과 기관 담당자에게 앱 알림을 보냈습니다(메일 설정 시 메일도).' });
    // 목업에 없는 상태(측정 안 됨 · 읽기 실패 · 일부 확인 안 됨)의 배너 — 계약 문구(리뷰 TP6102-02, BH-ops-status-022). 오래됨(unk)과 글이 다르다
    expect(OPS_TEXT.banner.none).toEqual({ title: '아직 상태를 한 번도 확인하지 못했습니다.', sub: '확인 작업(neodb-job-worker)이 시작되었는지 서버에서 neodb.sh status로 확인하세요.' });
    expect(OPS_TEXT.banner.error).toEqual({ title: '상태 확인 결과를 읽지 못했습니다.', sub: '잠시 뒤 새로 고침하세요. 계속되면 서버에서 neodb.sh status로 확인하세요.' });
    expect(OPS_TEXT.banner.partial(['저장 공간', '작업 대기열'])).toEqual({ title: '일부 항목을 확인하지 못했습니다 — 저장 공간 · 작업 대기열.', sub: '해당 카드 머리의 ‘오래됨’ · ‘측정 안 됨’ · ‘읽기 실패’를 보고, 서버에서 neodb.sh status로 확인하세요.' });
    expect(OPS_CARD_KEYS).toEqual(['svc', 'backup', 'disk', 'queue', 'jobs', 'etc']);
    expect(OPS_CARD_NAME).toEqual({ svc: '서비스', backup: '백업', disk: '저장 공간', queue: '작업 대기열', jobs: '정기 작업', etc: '인증서 · 시각 · 버전' });
    expect(OPS_RECOVER_WHYS).toEqual(['verified', 'not-tested', 'wal-fail', 'wal-unk']);
    expect(OPS_RECOVER_WHY_TIP).toEqual({ verified: '', 'not-tested': '복구 시험으로 확인된 복구점이 아직 없습니다.', 'wal-fail': 'WAL 보관이 끊겨 복구 시험 뒤 변경분을 되돌릴 수 있는지 확인되지 않습니다.', 'wal-unk': 'WAL 보관 상태를 확인하지 못해 복구 가능 시점을 확인할 수 없습니다.' });
    expect(OPS_TEXT.banner.unk('13:02')).toEqual({ title: '상태 확인이 오래되었습니다 — 아래 값은 13:02 기준입니다.', sub: '확인 작업(neodb-job-worker)이 멈춘 것 같아요. 서버에서 neodb.sh status로 확인하세요.' });
    for (const s of ['모든 확인 항목이 정상입니다.', '지금 장애는 아니지만 미리 손보세요.', '바로 조치가 필요합니다.', '상태 확인이 오래되었습니다 — 아래 값은 ', '확인 작업(neodb-job-worker)이 멈춘 것 같아요.']) expect(MOCKUP).toContain(s);
  });

  it('[BH-ops-status-016 · 018 · 019 · 004 · 032 · 027 · 029] 빈 알림 · 확인 창 · 토스트 · 하단 안내 · 측정 안 됨 문구', () => {
    expect(OPS_TEXT.alertsEmpty).toEqual({ title: '열린 알림이 없습니다', sub: '백업 실패 · 저장 공간 80% · 인증서 30일 전 · 반복 재시작 같은 일이 생기면 여기에 열리고 Admin에게 앱 알림이 갑니다.' });
    expect(OPS_TEXT.alertsNote).toBe('해결되면 자동으로 닫힘 · 열려 있으면 24시간마다 다시 알림');
    expect(OPS_TEXT.ackTitle).toBe('알림 확인');
    expect(OPS_TEXT.ackBody('디스크')).toBe('“디스크” 확인하면 24시간마다 다시 알리는 것이 멈춥니다. 원인이 해결되기 전에는 알림이 닫히지 않습니다.');
    expect(OPS_TEXT.ackDone).toBe('알림을 확인했습니다. 원인이 해결되면 자동으로 닫힙니다.');
    expect(OPS_TEXT.ackedBy('김관리', '14:40')).toBe('김관리 · 14:40 확인함');
    expect(OPS_TEXT.refreshed).toBe('마지막 확인 결과를 다시 불러왔습니다.');
    expect(OPS_TEXT.diskMissing).toBe('서버(호스트)가 보내는 저장 공간 요약이 1시간 넘게 오지 않았습니다. 서버에서 neodb.sh status로 확인하세요.');
    expect(OPS_TEXT.queueMissing).toBe('작업 대기열을 읽지 못했습니다.');
    for (const s of [OPS_TEXT.alertsEmpty.sub, OPS_TEXT.alertsNote, '확인하면 24시간마다 다시 알리는 것이 멈춥니다. 원인이 해결되기 전에는 알림이 닫히지 않습니다.', OPS_TEXT.ackDone, OPS_TEXT.refreshed, OPS_TEXT.queueMissing, OPS_TEXT.diskNote, OPS_TEXT.recoverTip, OPS_TEXT.certTip, OPS_TEXT.ackTip, OPS_TEXT.ackedTip, OPS_TEXT.refreshTip, OPS_TEXT.adminTip, OPS_TEXT.ntpTip]) expect(MOCKUP, s).toContain(s);
    expect(MOCKUP.replace(/<[^>]+>/g, '')).toContain(OPS_TEXT.footer);
    expect(MOCKUP.replace(/<[^>]+>/g, '')).toContain(OPS_TEXT.diskMissing);
  });

  it('[BH-ops-status-010 ~ 014] 요약 칸 · 서비스 상태 글', () => {
    expect(OPS_TEXT.tile).toEqual({ svc: '서비스', backup: '백업', disk: '저장 공간', queue: '작업 대기열', cert: '인증서' });
    expect(OPS_TEXT.svcAll).toBe('모두 응답함');
    expect(OPS_TEXT.svcBad(['neodb-job-worker'])).toBe('neodb-job-worker 확인 필요');
    expect(OPS_TEXT.svcLevel).toEqual({ ok: '응답함', fail: '응답 없음', unk: '확인 안 됨' });
    expect(OPS_TEXT.backupSub('1분 전')).toBe('마지막 성공 · WAL 보관 1분 전');
    expect(OPS_TEXT.queueSub(1, 0)).toBe('대기 · 실행 1 · 24시간 실패 0');
    expect(OPS_TEXT.diskSub('1.84 / 4.0 TB')).toBe('데이터 · 1.84 / 4.0 TB');
    expect(OPS_TEXT.certSub('2027-08-31')).toBe('만료 2027-08-31');
    expect(OPS_TEXT.unknown).toBe('확인 안 됨');
  });
});

describe('SC-OPS 표시 글 만들기(화면 · 알림 공통)', () => {
  it('시각 · 경과 · 실행 시간 — KST · 목업 모양', () => {
    expect(opsAtText('2026-11-25T05:35:00Z')).toBe('11-25 14:35');
    expect(opsAtText(null)).toBe('—');
    expect(opsAgoText(1)).toBe('1분 전');
    expect(opsAgoText(47)).toBe('47분 전');
    expect(opsAgoText(0)).toBe('방금');
    expect(opsDurationText(9 * 86400 + 4 * 3600 + 120)).toBe('9일 4시간');
    expect(opsDurationText(2 * 3600 + 11 * 60)).toBe('2시간 11분');
    expect(opsDurationText(14 * 60 + 5)).toBe('14분');
    expect(opsDurationText(3600 + 52 * 60)).toBe('1시간 52분');
    expect(opsDurationText(30)).toBe('1분 미만');
    expect(opsDurationText(null)).toBe('—');
  });

  it('[BH-ops-status-026] 크기 · 사용량 글 — GB · TB(1024 단위)', () => {
    const GB = 1024 ** 3;
    const TB = 1024 ** 4;
    expect(opsBytesText(42.6 * GB)).toBe('42.6 GB');
    expect(opsBytesText(3.1 * GB)).toBe('3.1 GB');
    expect(opsBytesText(1.2 * TB)).toBe('1.2 TB');
    expect(opsBytesText(400 * GB)).toBe('400 GB');
    expect(opsBytesText(null)).toBe('—');
    expect(opsUsageText(1.84 * TB, 4 * TB)).toBe('1.84 / 4.0 TB');
    expect(opsUsageText(12 * GB, 400 * GB)).toBe('12 / 400 GB');
    expect(opsUsageText(42 * GB, 200 * GB)).toBe('42 / 200 GB');
  });

  it('[BH-ops-status-014][BH-ops-status-031] 인증서 · 시각 · 버전 글', () => {
    expect(opsDaysLeftText(279)).toBe('279일 남음');
    expect(opsDaysLeftText(-2)).toBe('만료됨');
    expect(opsCertText('2027-08-31', 279)).toBe('2027-08-31 (279일 남음)');
    expect(opsCertText(null, null)).toBe('확인 안 됨');
    expect(opsClockText(200, true)).toBe('차이 0.2초 (호스트 NTP 동기화됨)');
    expect(opsClockText(3100, false)).toBe('차이 3.1초 (호스트 NTP 동기화 안 됨)');
    expect(opsClockText(null, null)).toBe('확인 안 됨');
    expect(opsVersionText('1.0.0-b20261125', true)).toBe('1.0.0-b20261125 · 모든 서비스 같음');
    expect(opsVersionText('1.0.0-b20261125', false)).toBe('1.0.0-b20261125 · 서비스마다 다름');
  });

  it('[BH-ops-status-017] 알림 글(무엇이 · 무엇을 할지) — 목업 문구 그대로', () => {
    expect(opsAlertWhat({ key: 'disk.data', level: 'warn', pct: 74 })).toBe('데이터 저장 공간 74% — 80%를 넘으면 장애로 바뀝니다. 오래된 업로드 정리 또는 저장 공간 증설이 필요합니다.');
    expect(opsAlertWhat({ key: 'disk.data', level: 'fail', pct: 83 })).toBe('데이터 저장 공간 83% — 저장 공간을 늘리거나 오래된 파일을 정리하세요.');
    expect(opsAlertWhat({ key: 'cert.tls', level: 'warn', days: 36, until: '2026-12-31' })).toBe('HTTPS 인증서가 36일 뒤(2026-12-31) 만료됩니다. 기관 인증서 교체를 요청해 주세요.');
    expect(opsAlertWhat({ key: 'backup.run', level: 'fail', when: '오늘 02:10', why: '백업 저장소 연결 실패', lastOk: '어제 02:10' })).toBe('오늘 02:10 백업이 실패했습니다(백업 저장소 연결 실패). 마지막 성공은 어제 02:10입니다.');
    expect(opsAlertWhat({ key: 'backup.wal', level: 'fail', min: 47 })).toBe('WAL 보관이 47분째 밀려 있습니다. 지금 서버가 멈추면 최대 47분의 변경을 잃을 수 있습니다.');
    expect(opsAlertWhat({ key: 'restart', level: 'fail', service: 'neodb-job-worker', count: 4 })).toBe('neodb-job-worker가 1시간에 4번 다시 시작했습니다. 엑셀 검사 · 산출물 · 메일이 늦어집니다.');
    expect(opsAlertWhat({ key: 'checks.stale', level: 'warn', since: '1시간 33분' })).toBe('1시간 33분 동안 상태 확인이 돌지 않았습니다. neodb-job-worker가 멈췄을 수 있어요. 서버에서 neodb.sh status로 확인해 주세요.');
    for (const s of [
      '데이터 저장 공간 74% — 80%를 넘으면 장애로 바뀝니다.', 'HTTPS 인증서가 36일 뒤(2026-12-31) 만료됩니다.', 'WAL 보관이 47분째 밀려 있습니다.',
      'neodb-job-worker가 1시간에 4번 다시 시작했습니다. 엑셀 검사 · 산출물 · 메일이 늦어집니다.', '동안 상태 확인이 돌지 않았습니다. neodb-job-worker가 멈췄을 수 있어요.',
    ]) expect(MOCKUP).toContain(s);
    // 받는 사람 표시 이름은 역할 이름 그대로(Admin · 기관 담당자)
    expect([ROLE_NAME.admin, ROLE_NAME.owner].join(' · ')).toBe('Admin · 기관 담당자');
  });
});
