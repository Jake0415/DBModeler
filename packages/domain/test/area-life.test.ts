import { describe, expect, it } from 'vitest';
import {
  AREA_LIFE_ACTS, AREA_LIFE_AUDIT, AREA_LIFE_DENY, AREA_LIFE_DENY_REASONS, AREA_LIFE_STATES, AREA_PURGE_HISTORY_POLICIES, AREA_PURGE_HISTORY_POLICY_DEFAULT,
  AREA_PURGE_JOB, AREA_PURGE_JOB_CRON, AREA_RETIRED_SAVE, ERROR_CODES, HOLD_DAYS_DEFAULT, HOLD_DAYS_ENV, areaLifeDenyMsg, areaLifeDone, areaOpenNotice,
  holdDays, holdExpired, holdLeftDays, holdLeftText, holdPurgeAt, holdPurgeDate, httpStatusOf, kstDate,
} from '../src/index.js';

/** T-P6-101 영역 · 시스템 정리 계약(목업 system.html 160 ~ 300줄 · app.js 280 ~ 380줄 · model.html 262 · 421줄) */
describe('영역 정리 상태 · 행위 · 막는 이유', () => {
  it('상태 셋(사용 · 사용 중지 · 삭제 30일 보관)과 행위 여덟', () => {
    expect(AREA_LIFE_STATES).toEqual(['live', 'off', 'deleted']);
    expect(AREA_LIFE_ACTS).toEqual(['off', 'delete', 'restore', 'revive', 'purge', 'auto_purge', 'move', 'clone']);
  });

  it('막는 이유마다 오류 코드가 domain ERROR_CODES이고 문구가 있다', () => {
    for (const r of AREA_LIFE_DENY_REASONS) {
      expect(ERROR_CODES as readonly string[], r).toContain(AREA_LIFE_DENY[r].code);
      expect(areaLifeDenyMsg(r, { name: '주문', system: '통합ERP', purgeDate: '2027-01-16' }).length, r).toBeGreaterThan(5);
    }
    expect(Object.keys(AREA_LIFE_DENY).sort()).toEqual([...AREA_LIFE_DENY_REASONS].sort());
  });

  it('문구 = 목업 그대로', () => {
    expect(areaLifeDenyMsg('no_perm')).toBe('업무 영역 옮기기 · 복제 · 사용 중지 · 삭제는 Admin만 할 수 있습니다');
    expect(areaLifeDenyMsg('role_changed')).toBe('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
    expect(areaLifeDenyMsg('review')).toBe('결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요');
    expect(areaLifeDenyMsg('review_request')).toBe('결재가 진행 중입니다 — 결재함에서 회수한 뒤 요청하세요');
    expect(areaLifeDenyMsg('not_deleted')).toBe('이미 되살렸거나 영구 삭제한 영역입니다 — 새로고침하세요');
    expect(areaLifeDenyMsg('expired', { purgeDate: '2027-01-16' })).toBe('보관 기간(30일)이 2027-01-16에 끝나 되살릴 수 없습니다 — 자동 영구 삭제 대상입니다');
    expect(areaLifeDenyMsg('name_taken_restore', { name: '주문' })).toBe('같은 이름 ‘주문’의 업무 영역이 있어 다시 쓸 수 없습니다 — 그 영역 이름을 먼저 바꾸세요');
    expect(areaLifeDenyMsg('name_taken_revive', { name: '주문' })).toBe('같은 이름 ‘주문’의 업무 영역이 있어 되살릴 수 없습니다 — 그 영역 이름을 먼저 바꾸세요');
    expect(areaLifeDenyMsg('name_taken_move', { system: '통합ERP' })).toBe('통합ERP에 같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [영역 정보 수정]으로 이름을 바꾸세요');
    expect(areaLifeDenyMsg('name_taken_clone', { system: '통합ERP' })).toBe('통합ERP에 같은 이름의 업무 영역이 있습니다');
    expect(areaLifeDenyMsg('why_required')).toBe('사유를 입력하세요');
    expect(areaLifeDenyMsg('confirm_required')).toBe('되돌릴 수 없다는 것을 확인해 주세요');
    expect(areaLifeDenyMsg('is_off')).toBe('사용 중지한 업무 영역입니다 — 다시 사용으로 바꾼 뒤에 하세요');
    expect(areaLifeDenyMsg('is_deleted')).toBe('삭제(30일 보관)한 업무 영역입니다 — 되살린 뒤에 하세요');
    expect(areaLifeDenyMsg('no_target')).toBe('옮길 수 있는 시스템이 없습니다');
    expect(areaLifeDenyMsg('not_scope')).toBe('내 담당 시스템의 영역만 정리를 요청할 수 있습니다');
    expect(areaLifeDenyMsg('no_admin')).toBe('요청을 받을 Admin이 없습니다 — 기관 Admin에게 직접 알려 주세요');
    expect(areaLifeDenyMsg('not_found')).toBe('업무 영역을 찾지 못했습니다 — 다른 곳에서 지웠을 수 있습니다');
  });

  it('F-1904 · D-196 시스템 사용 중지 · 삭제 — 문구 = 목업 areaSysOffWhy(동사는 영역 상태: 다시 사용 · 되살리기)', () => {
    expect(AREA_LIFE_DENY_REASONS).toContain('system_off');
    expect(AREA_LIFE_DENY_REASONS).toContain('system_deleted');
    expect(areaLifeDenyMsg('system_off', { system: '주문관리', act: 'restore' })).toBe('시스템 ‘주문관리’이(가) 사용 중지돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요');
    expect(areaLifeDenyMsg('system_off', { system: '주문관리', act: 'revive' })).toBe('시스템 ‘주문관리’이(가) 사용 중지돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요');
    expect(areaLifeDenyMsg('system_deleted', { system: '주문관리', act: 'restore' })).toBe('시스템 ‘주문관리’이(가) 삭제(30일 보관)돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요');
    expect(areaLifeDenyMsg('system_deleted', { system: '주문관리', act: 'revive' })).toBe('시스템 ‘주문관리’이(가) 삭제(30일 보관)돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 되살리세요');
    expect([AREA_LIFE_DENY.system_off.code, httpStatusOf(AREA_LIFE_DENY.system_off.code)]).toEqual(['CONFLICT_STATE', 409]);
    expect([AREA_LIFE_DENY.system_deleted.code, httpStatusOf(AREA_LIFE_DENY.system_deleted.code)]).toEqual(['CONFLICT_STATE', 409]);
  });

  it('HTTP 상태 — 권한 403 · 결재 중 409 LOCK_HELD · 이름 409 CONFLICT_DUPLICATE · 입력 400 · 없음 404', () => {
    const st = (r: (typeof AREA_LIFE_DENY_REASONS)[number]) => [AREA_LIFE_DENY[r].code, httpStatusOf(AREA_LIFE_DENY[r].code)];
    expect(st('no_perm')).toEqual(['FORBIDDEN', 403]);
    expect(st('role_changed')).toEqual(['FORBIDDEN_STALE_PERMISSION', 403]);
    expect(st('not_scope')).toEqual(['FORBIDDEN_SCOPE', 403]);
    expect(st('review')).toEqual(['LOCK_HELD', 409]);
    expect(st('name_taken_move')).toEqual(['CONFLICT_DUPLICATE', 409]);
    expect(st('has_history')).toEqual(['CONFLICT_STATE', 409]);
    expect(st('why_required')).toEqual(['VALIDATION_REQUIRED_INPUT', 400]);
    expect(st('confirm_required')).toEqual(['VALIDATION_REQUIRED_SELECT', 400]);
    expect(st('not_found')).toEqual(['NOT_FOUND', 404]);
  });

  it('감사 act · 완료 알림 · 모델 화면 조회 전용 안내 = 목업', () => {
    expect(AREA_LIFE_AUDIT).toMatchObject({ off: '업무 영역 사용 중지', restore: '업무 영역 다시 사용', delete: '업무 영역 삭제(30일 보관)', revive: '업무 영역 되살리기', purge: '업무 영역 영구 삭제', auto_purge: '업무 영역 자동 영구 삭제', move: '업무 영역 시스템 이동', clone: '업무 영역 다른 시스템으로 복제' });
    expect(areaLifeDone('off', { name: '주문' })).toBe('‘주문’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다');
    expect(areaLifeDone('restore', { name: '주문' })).toBe('‘주문’을(를) 다시 씁니다');
    expect(areaLifeDone('purge', { name: '주문' })).toBe('‘주문’을(를) 영구 삭제했습니다 · 감사 로그에 기록');
    expect(areaLifeDone('move', { name: '주문', system: '통합ERP', converted: 3 })).toBe('‘주문’을(를) 통합ERP(으)로 옮겼습니다 · 컬럼 타입 3개 변환 · 감사 로그에 기록');
    expect(areaOpenNotice('off', null)).toEqual({ toast: '사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에서 [다시 사용]', why: '사용 중지 · 삭제한 업무 영역입니다' });
    expect(areaOpenNotice('deleted', '2027-01-16').toast).toBe('삭제한 업무 영역입니다(30일 보관 · 2027-01-16 영구 삭제) — 조회 전용 · 되살리려면 시스템 홈 보관함에서 [되살리기]');
    expect(areaOpenNotice('live', null)).toBeNull();
    expect(AREA_RETIRED_SAVE).toEqual({ reason: 'area_retired', toast: '이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다', state: '영역 정리됨' });
  });
});

describe('30일 보관 기한(F-903 — 만료 시각은 설정값으로 당긴다)', () => {
  const now = new Date('2026-12-17T03:00:00Z'); // KST 12:00

  it('기본 30일 · 운영(production)은 설정값을 보지 않는다 · 개발 · 시험은 -1 ~ 30 정수', () => {
    expect(HOLD_DAYS_DEFAULT).toBe(30);
    expect(HOLD_DAYS_ENV).toBe('NEODB_HOLD_DAYS');
    expect(holdDays(undefined, false)).toBe(30);
    expect(holdDays('', false)).toBe(30);
    expect(holdDays('-1', false)).toBe(-1);
    expect(holdDays('0', false)).toBe(0);
    expect(holdDays('7', false)).toBe(7);
    expect(holdDays('-2', false)).toBe(30);
    expect(holdDays('31', false)).toBe(30);
    expect(holdDays('1.5', false)).toBe(30);
    expect(holdDays('abc', false)).toBe(30);
    expect(holdDays('-1', true)).toBe(30);
    expect(holdDays('7', true)).toBe(30);
  });

  it('예정일 = 오늘(KST) + n일의 00:00 KST(시스템 삭제와 같은 식) · 지남 = 오늘(KST) > 예정일', () => {
    const p = holdPurgeAt(now, 30);
    expect(p.toISOString()).toBe('2027-01-15T15:00:00.000Z');
    expect(holdPurgeDate(p)).toBe('2027-01-16');
    expect(holdPurgeDate(null)).toBeNull();
    expect(holdExpired(p, now)).toBe(false);
    expect(holdExpired(p, new Date('2027-01-16T14:59:00Z'))).toBe(false); // 예정일 당일(KST 23:59)
    expect(holdExpired(p, new Date('2027-01-16T15:00:00Z'))).toBe(true); // 다음 날 00:00 KST
    expect(holdExpired(null, now)).toBe(false);
    expect(holdExpired(holdPurgeAt(now, -1), now)).toBe(true); // 시험: -1 = 이미 지난 예정일
    expect(holdExpired(holdPurgeAt(now, 0), now)).toBe(false);
    expect(kstDate(holdPurgeAt(now, 0))).toBe('2026-12-17');
  });

  it('남은 일수 · 글(목업 leftTxt)', () => {
    const p = holdPurgeAt(now, 30);
    expect(holdLeftDays(p, now)).toBe(30);
    expect(holdLeftText(p, now)).toBe('30일 뒤 영구 삭제');
    expect(holdLeftText(holdPurgeAt(now, 0), now)).toBe('오늘 영구 삭제');
    expect(holdLeftText(holdPurgeAt(now, -1), now)).toBe('보관 기간 지남 — Admin 확인 필요');
    expect(holdLeftDays(holdPurgeAt(now, -1), now)).toBe(0);
  });

  it('자동 영구 삭제 작업 이름 · 주기 · 이력 있는 영역의 영구 삭제 정책 자리(F-431 — 사람 확인 전에는 block만)', () => {
    expect(AREA_PURGE_JOB).toBe('catalog.areas_purge');
    expect(AREA_PURGE_JOB_CRON).toBe('20 15 * * *');
    expect(AREA_PURGE_HISTORY_POLICIES).toEqual(['block', 'keep_snapshots', 'anonymize']);
    expect(AREA_PURGE_HISTORY_POLICY_DEFAULT).toBe('block');
  });
});
