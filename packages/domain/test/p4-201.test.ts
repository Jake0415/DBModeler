import { describe, expect, it } from 'vitest';
import {
  ADMIN_REQUEST_KINDS, ADMIN_REQUEST_KIND_LABEL, APPR_HIST_ACTS, APPR_SLA_DAYS, DELEG_AUDIT_ACTS, DELEG_DENY, DELEG_DENY_TEXT, DELEG_END_KINDS, DELEG_NO_CANDIDATE, OPS_GOAL_AUDIT_ACT,
  OPS_GOAL_DEFAULT, OPS_GOAL_LIMITS, PROXY_DENY, PROXY_DENY_TEXT, ROLE_CHANGE_ROLES, ROLE_CHANGE_WANTS, UNTIL_WARN_DAYS, apprActLabel, apprProxySuffix, daysLeftOf, delegNotice, delegSavedToast,
  delegState, myScopeLine, opsGoalAuditWhy, opsGoalError, opsGoalSaveBlocked, parseDelegationBody, parseOpsGoal, parseRoleChangeRequest, projectPeriodConfirmText, roleChangeLabel, roleChangeTitle,
} from '../src/index.js';

/** T-P4-201 위임 · 감리 · 마이페이지 계약 — 값 목록 · 문구 · 입력 검사(목업 mypage.html · approvals.html 905 · 940줄 · settings.html 85 ~ 88 · 473 ~ 494 · 778줄) */

describe('T-P4-201 결재 위임 — 값 · 문구 · 입력', () => {
  it('[BH-mypage-026][BH-mypage-027][BH-mypage-028] 거절 이유 문구는 목업 토스트 그대로', () => {
    expect([...DELEG_DENY]).toEqual(['not_approver', 'bad_period', 'self', 'not_candidate', 'mutual']);
    expect(DELEG_DENY_TEXT.bad_period).toBe('대리인 · 시작일 · 종료일(시작일 뒤)을 고르세요');
    expect(DELEG_DENY_TEXT.not_candidate).toBe('그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)');
    expect(DELEG_DENY_TEXT.mutual).toBe('그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다');
    for (const k of DELEG_DENY) expect(DELEG_DENY_TEXT[k].length, k).toBeGreaterThan(0);
  });
  it('[BH-mypage-025] 후보 없음 문구', () => {
    expect(DELEG_NO_CANDIDATE).toBe('같은 결재 역할을 가진 다른 사용자가 없습니다 — Admin에게 역할 부여를 요청하세요.');
  });
  it('[BH-mypage-029][BH-mypage-030] 저장 · 끝내기 — 감사 이름 · 알림 · 토스트, 상태(위임 중 · 예약)', () => {
    expect(DELEG_AUDIT_ACTS).toEqual({ set: '결재 위임', end: '결재 위임 끝' });
    expect(delegNotice('김DA', '2026-12-14', '2026-12-20')).toEqual({ t: '결재 위임 — 김DA', m: '2026-12-14 ~ 2026-12-20 · 이 기간에 김DA님 차례의 결재를 대신 처리합니다(본인 신청은 제외)' });
    expect(delegSavedToast('이DA', '2026-12-14', '2026-12-20')).toBe('이DA님에게 2026-12-14 ~ 2026-12-20 결재를 위임했습니다 · 이력에 ‘대리’로 남습니다');
    expect(delegState({ from: '2026-12-13', until: '2026-12-20' }, '2026-12-13')).toBe('active');
    expect(delegState({ from: '2026-12-14', until: '2026-12-20' }, '2026-12-13')).toBe('scheduled');
    expect([...DELEG_END_KINDS]).toEqual(['self', 'period', 'replaced', 'invalid']);
  });
  it('[BH-mypage-026] 본문 검사 — 대리인 id · 날짜 꼴(YYYY-MM-DD, 실제 날짜) · 종료일 ≥ 시작일', () => {
    expect(parseDelegationBody({ to: 'tda2', from: '2026-12-14', until: '2026-12-20' })).toEqual({ ok: true, value: { to: 'tda2', from: '2026-12-14', until: '2026-12-20' } });
    expect(parseDelegationBody({ to: 'tda2', from: '2026-12-14', until: '2026-12-13' })).toMatchObject({ ok: false, field: 'until', code: 'VALIDATION_FORMAT' });
    expect(parseDelegationBody({ to: 'tda2', from: '2026-02-30', until: '2026-12-13' })).toMatchObject({ ok: false, field: 'from', code: 'VALIDATION_FORMAT' });
    // TP4201-02 달력에 없는 날짜(월 · 일 범위 밖)도 RangeError가 아니라 VALIDATION_FORMAT
    for (const bad of ['2026-13-01', '2026-00-10', '2026-12-32', '2026-12-00', '2026-02-30', '9999-99-99']) {
      expect(parseDelegationBody({ to: 'tda2', from: bad, until: '2026-12-20' }), bad).toMatchObject({ ok: false, field: 'from', code: 'VALIDATION_FORMAT' });
      expect(parseDelegationBody({ to: 'tda2', from: '2026-12-14', until: bad }), bad).toMatchObject({ ok: false, field: 'until', code: 'VALIDATION_FORMAT' });
    }
    expect(parseDelegationBody({ to: '', from: '2026-12-14', until: '2026-12-20' })).toMatchObject({ ok: false, field: 'to', code: 'VALIDATION_REQUIRED_INPUT' });
    expect(parseDelegationBody({ from: '2026-12-14', until: '2026-12-20' })).toMatchObject({ ok: false, field: 'to' });
    expect(parseDelegationBody({ to: 'x', from: '2026-12-14', until: '2026-12-20', extra: 1 })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseDelegationBody(null)).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('[BH-approvals-111] 대리 실행 순간 거절 이유 문구(위임 바뀜 · 자기 신청 · 원 담당자 자격 · 독립성)', () => {
    expect([...PROXY_DENY]).toEqual(['not_delegated', 'agent_role', 'own_request', 'orig_cannot', 'independence']);
    expect(PROXY_DENY_TEXT.not_delegated).toBe('위임이 끝났거나 바뀌었습니다 — 원 담당자의 차례를 더 이상 대리할 수 없습니다');
    expect(PROXY_DENY_TEXT.own_request).toBe('자기가 신청한 문서는 대리로 승인할 수 없습니다');
    for (const k of PROXY_DENY) expect(PROXY_DENY_TEXT[k].length, k).toBeGreaterThan(0);
  });
  it('[BH-approvals-089][BH-approvals-124] 결재 이력 ‘대리(원 담당자)’ — 처리 문구 뒤에 ‘ (대리 — 원 담당자)’', () => {
    expect(apprActLabel('da', 'approve') + apprProxySuffix('김DA')).toBe('DA 승인 (대리 — 김DA)');
    // [F-1439] 목업 approvals.html 940줄 — ‘반려’ + (대리 — 원 담당자), 단계 접두 없음
    expect(apprActLabel('final', 'reject') + apprProxySuffix('박기관')).toBe('반려 (대리 — 박기관)');
    expect(apprActLabel('da', 'reject') + apprProxySuffix('김DA')).toBe('반려 (대리 — 김DA)');
    expect(apprProxySuffix(null)).toBe('');
  });
});

describe('T-P4-201 F-1372 사업 종료 인계 이력 act', () => {
  it('[F-1372] 결재 이력 act에 handover(‘인계’)가 있다', () => {
    expect(APPR_HIST_ACTS).toContain('handover');
    expect(apprActLabel('da', 'handover')).toBe('인계');
  });
});

describe('T-P4-201 내 계정(R-09 · R-11 · 목업 mypage 290 ~ 292줄)', () => {
  it('[BH-mypage-012] 사용 기한 남은 날 · 30일 이하 경고 · 조회 범위 문구(기본 · 예외)', () => {
    expect(UNTIL_WARN_DAYS).toBe(30);
    expect(daysLeftOf('2026-12-20', '2026-12-13')).toBe(7);
    expect(daysLeftOf('2026-12-13', '2026-12-13')).toBe(0);
    expect(daysLeftOf(null, '2026-12-13')).toBeNull();
    expect(myScopeLine({ kind: 'out', viewScope: 'sys', viewScopeException: false, viewWhy: null })).toBe('조회 범위: 담당 시스템만 — 외주 기본');
    expect(myScopeLine({ kind: 'in', viewScope: 'org', viewScopeException: false, viewWhy: null })).toBe('조회 범위: 기관 전체 — 내부 기본');
    expect(myScopeLine({ kind: 'aud', viewScope: 'org', viewScopeException: true, viewWhy: '전사 감리' })).toBe('조회 범위: 기관 전체 (예외 — 전사 감리)');
  });
});

describe('T-P4-201 역할 · 시스템 변경 요청(F-1260 · D-123 ⑦ — org.admin_requests 요청 종류 role_change)', () => {
  it('[BH-mypage-016] 종류 · 역할 목록 · 이름', () => {
    expect(ADMIN_REQUEST_KINDS).toContain('role_change');
    expect(ADMIN_REQUEST_KIND_LABEL.role_change).toBe('역할 · 담당 변경');
    expect([...ROLE_CHANGE_ROLES]).toEqual(['owner', 'da', 'modeler', 'admin']);
    expect([...ROLE_CHANGE_WANTS]).toEqual(['role', 'system', 'off']);
    expect(roleChangeLabel({ want: 'role', role: 'owner' }, {})).toBe('기관 담당자 추가');
    expect(roleChangeLabel({ want: 'system', system: 'RQMS' }, { RQMS: '요구사항관리' })).toBe('담당 시스템 추가 — 요구사항관리');
    expect(roleChangeLabel({ want: 'off' }, {})).toBe('역할 해제');
    expect(roleChangeTitle('김모델', '역할 해제')).toBe('역할 · 담당 변경 요청 — 김모델: 역할 해제');
  });
  it('[BH-mypage-017][BH-mypage-018] 본문 검사 — 사유 필수(공백만 = 없음), 종류에 맞는 칸만', () => {
    expect(parseRoleChangeRequest({ want: 'role', role: 'da', why: ' 감사 로그 화면 사용 필요 ' })).toEqual({ ok: true, value: { want: 'role', role: 'da', why: '감사 로그 화면 사용 필요' } });
    expect(parseRoleChangeRequest({ want: 'system', system: 'RQMS', why: 'x' })).toEqual({ ok: true, value: { want: 'system', system: 'RQMS', why: 'x' } });
    expect(parseRoleChangeRequest({ want: 'off', why: 'x' })).toEqual({ ok: true, value: { want: 'off', why: 'x' } });
    expect(parseRoleChangeRequest({ want: 'role', role: 'da', why: '   ' })).toMatchObject({ ok: false, field: 'why', code: 'VALIDATION_REQUIRED_INPUT', message: '사유를 입력해야 합니다' });
    expect(parseRoleChangeRequest({ want: 'role', role: 'auditor', why: 'x' })).toMatchObject({ ok: false, field: 'role' });
    expect(parseRoleChangeRequest({ want: 'system', system: 'bad code!', why: 'x' })).toMatchObject({ ok: false, field: 'system' });
    expect(parseRoleChangeRequest({ want: 'off', role: 'da', why: 'x' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseRoleChangeRequest({ want: 'nope', why: 'x' })).toMatchObject({ ok: false, field: 'want' });
  });
});

describe('T-P4-201 F-1357 운영 목표 — 목표 준수율 · 결재 기한(목업 settings.html 85 ~ 88 · 267 · 473 ~ 494줄)', () => {
  it('[BH-settings-025] 목표 준수율 비움 → ‘값을 입력하세요 (50~100%)’', () => {
    expect(OPS_GOAL_LIMITS.goalPct).toEqual({ min: 50, max: 100, unit: '%' });
    expect(opsGoalError('goalPct', '')).toBe('값을 입력하세요 (50~100%)');
    expect(opsGoalError('goalPct', '  ')).toBe('값을 입력하세요 (50~100%)');
  });
  it('[BH-settings-026] 정수가 아님 → ‘정수로 입력하세요 (50~100%)’', () => {
    expect(opsGoalError('goalPct', '90.5')).toBe('정수로 입력하세요 (50~100%)');
    expect(opsGoalError('goalPct', 'abc')).toBe('정수로 입력하세요 (50~100%)');
  });
  it('[BH-settings-027] 50~100 밖 → ‘50~100% 사이로 입력하세요 — 지금 (값)%’(고치지 않음)', () => {
    expect(opsGoalError('goalPct', '120')).toBe('50~100% 사이로 입력하세요 — 지금 120%');
    expect(opsGoalError('goalPct', '49')).toBe('50~100% 사이로 입력하세요 — 지금 49%');
    expect(opsGoalError('goalPct', '95')).toBeNull();
  });
  it('[BH-settings-028] 결재 기한 비움 · 정수 아님 · 1~30 밖', () => {
    expect(OPS_GOAL_LIMITS.slaDays).toEqual({ min: 1, max: 30, unit: '일' });
    expect(opsGoalError('slaDays', '')).toBe('값을 입력하세요 (1~30일)');
    expect(opsGoalError('slaDays', '2.5')).toBe('정수로 입력하세요 (1~30일)');
    expect(opsGoalError('slaDays', '31')).toBe('1~30일 사이로 입력하세요 — 지금 31일');
    expect(opsGoalError('slaDays', '3')).toBeNull();
  });
  it('[BH-settings-029] 범위 밖이면 아무것도 저장하지 않음 — 저장 막힘 문구 · 서버 입력 검사', () => {
    expect(opsGoalSaveBlocked(2)).toBe('저장하지 않았습니다 — 허용 범위를 벗어난 값 2건을 고쳐 주세요');
    expect(parseOpsGoal({ goalPct: 95, slaDays: 5 })).toEqual({ ok: true, value: { goalPct: 95, slaDays: 5 } });
    expect(parseOpsGoal({})).toEqual({ ok: true, value: {} });
    expect(parseOpsGoal({ goalPct: 101 })).toMatchObject({ ok: false, field: 'goalPct', code: 'VALIDATION_FORMAT', message: '50~100% 사이로 입력하세요 — 지금 101%' });
    expect(parseOpsGoal({ slaDays: 2.5 })).toMatchObject({ ok: false, field: 'slaDays', message: '정수로 입력하세요 (1~30일)' });
    expect(parseOpsGoal({ goalPct: '90' })).toMatchObject({ ok: false, field: 'goalPct' });
  });
  it('[BH-settings-039] 기본값(90% · 3일 = APPR_SLA_DAYS) · 감사 ‘설정 변경 — 운영 목표’(준수율 · 결재 기한 전후)', () => {
    expect(OPS_GOAL_DEFAULT).toEqual({ goalPct: 90, slaDays: APPR_SLA_DAYS });
    expect(OPS_GOAL_AUDIT_ACT).toBe('설정 변경 — 운영 목표');
    expect(opsGoalAuditWhy({ goalPct: 90, slaDays: 3 }, { goalPct: 95, slaDays: 5 })).toBe('운영 목표: 준수율 90% → 95% · 결재 기한 3일 → 5일');
    expect(opsGoalAuditWhy({ goalPct: 90, slaDays: 3 }, { goalPct: 90, slaDays: 5 })).toBe('운영 목표: 결재 기한 3일 → 5일');
    expect(opsGoalAuditWhy({ goalPct: 90, slaDays: 3 }, { goalPct: 90, slaDays: 3 })).toBeNull();
  });
});

describe('T-P4-201 F-1365 사업 기간 변경 확인 문구(목업 settings.html 778줄)', () => {
  it('[F-1365] 기한이 바뀔 계정 수가 있으면 함께 알린다', () => {
    expect(projectPeriodConfirmText('2026 차세대', '2026-12-31', '2027-03-31', 3)).toBe('2026 차세대 종료일을 2026-12-31 → 2027-03-31로 바꿉니다. 이 사업 계정 3명의 사용 기한도 함께 바뀝니다. 바로 적용되고 감사 로그에 남습니다.');
    expect(projectPeriodConfirmText('P', '2026-12-31', '2027-01-31', 0)).toBe('P 종료일을 2026-12-31 → 2027-01-31로 바꿉니다. 바로 적용되고 감사 로그에 남습니다.');
  });
});
