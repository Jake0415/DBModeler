import { describe, expect, it } from 'vitest';
import {
  ADMIN_REQUEST_ACTIONS, ADMIN_REQUEST_CONFLICTS, ADMIN_REQUEST_DENY, ADMIN_REQUEST_DENY_TEXT, ADMIN_REQUEST_FIELD_LABEL, ADMIN_REQUEST_KIND_LABEL, ADMIN_REQUEST_KINDS,
  ADMIN_REQUEST_STATUSES, ADMIN_REQUEST_TTL_DAYS_DEFAULT, ADMIN_REQUEST_TTL_DAYS_MAX, ADMIN_REQUEST_TTL_ENV, ORG_INFO_LIMITS, PROFILE_REQUEST_LIMITS, PROJECT_CLOSE_CONFLICTS,
  PROJECT_KINDS, PROJECT_LIMITS, adminRequestDeadline, adminRequestNo, adminRequestStatusLabel, adminRequestTtlDays, isAdminRequestOpen, parseOrgInfo,
  parseProfileRequest, parseProjectCreate, projectNo,
} from '../src/index.js';

/** T-P4-101 — 사업 · 관리 변경 확인 요청 · 기관 정보의 domain 몫(F-779 · D-017 · D-123 ⑥ ⑦) */
describe('T-P4-101 관리 변경 확인 요청 — 종류 · 상태 · 기한', () => {
  it('[D-123-7] 종류 = 정책 느슨해짐 · 높은 역할 부여 · 높은 역할 담당 넓히기 · 이름 · 부서 수정(한 표에 합친다)', () => {
    expect(ADMIN_REQUEST_KINDS).toEqual(['policy_loosen', 'role_grant', 'role_widen', 'profile', 'role_change']); // role_change = T-P4-201 역할 · 시스템 변경 요청(F-1260)
    expect(ADMIN_REQUEST_KIND_LABEL).toEqual({ policy_loosen: '결재 정책 느슨해짐', role_grant: '높은 역할 부여', role_widen: '높은 역할 담당 넓히기', profile: '이름 · 부서 수정', role_change: '역할 · 담당 변경' });
  });
  it('상태 · 동작 — 목업 approvals.html ST(확인 대기 · 확인됨 · 적용 · 거절 · 요청 취소 · n일 지나 자동 취소 · 값이 바뀌어 적용 안 함)', () => {
    expect(ADMIN_REQUEST_STATUSES).toEqual(['wait', 'ok', 'no', 'withdrawn', 'expired', 'stale']);
    expect(ADMIN_REQUEST_ACTIONS).toEqual(['confirm', 'reject', 'withdraw', 'expire']);
    expect(['wait', 'ok', 'no', 'withdrawn', 'expired', 'stale'].map((s) => adminRequestStatusLabel(s as never))).toEqual(['확인 대기', '확인됨 · 적용', '거절', '요청 취소', '7일 지나 자동 취소', '값이 바뀌어 적용 안 함']);
    expect(adminRequestStatusLabel('expired', 3)).toBe('3일 지나 자동 취소');
    expect(isAdminRequestOpen('wait')).toBe(true);
    for (const s of ['ok', 'no', 'withdrawn', 'expired', 'stale'] as const) expect(isAdminRequestOpen(s)).toBe(false);
  });
  it('[D-123-6] 기한은 설정값 — 기본 7일, 환경 변수로 당기거나(시험) 늘린다(30일까지), 잘못된 값은 기본값', () => {
    expect(ADMIN_REQUEST_TTL_DAYS_DEFAULT).toBe(7);
    expect(ADMIN_REQUEST_TTL_ENV).toBe('NEODB_ADMIN_REQUEST_TTL_DAYS');
    expect(ADMIN_REQUEST_TTL_DAYS_MAX).toBe(30);
    expect(adminRequestTtlDays(undefined)).toBe(7);
    expect(adminRequestTtlDays('')).toBe(7);
    expect(adminRequestTtlDays('3')).toBe(3);
    expect(adminRequestTtlDays('0.001')).toBe(0.001);
    for (const bad of ['0', '-1', 'abc', '31', 'Infinity', '1e9']) expect(adminRequestTtlDays(bad)).toBe(7);
    expect(adminRequestDeadline('2026-12-01T00:00:00.000Z', 7)).toBe('2026-12-08T00:00:00.000Z');
    expect(adminRequestDeadline('2026-12-01T00:00:00.000Z', 0.5)).toBe('2026-12-01T12:00:00.000Z');
  });
  it('번호 — AR-001부터(목업 createAdminReq), 사업 번호 PJ-01부터', () => {
    expect(adminRequestNo(1)).toBe('AR-001');
    expect(adminRequestNo(1234)).toBe('AR-1234');
    expect(projectNo(3)).toBe('PJ-03');
    expect(projectNo(120)).toBe('PJ-120');
    expect(() => adminRequestNo(0)).toThrow();
    expect(() => projectNo(1.5)).toThrow();
  });
  it('[BH-approvals-150] 확인할 수 없는 이유 문구 — 신청자 · 받는 사람 · 권한 없음(목업 approvals.html 문구)', () => {
    expect(ADMIN_REQUEST_DENY).toEqual(['self_request', 'self_target', 'no_perm']);
    expect(ADMIN_REQUEST_DENY_TEXT).toEqual({
      self_request: '내가 신청한 변경은 확인할 수 없습니다',
      self_target: '나에게 주는 역할은 내가 확인할 수 없습니다',
      no_perm: '기관 담당자가 확인합니다',
    });
    expect(ADMIN_REQUEST_CONFLICTS).toEqual(['already_decided', 'no_confirmer', 'pending_exists', 'no_change', 'stale', 'request_changed', 'not_applied']);
    expect(ADMIN_REQUEST_FIELD_LABEL).toEqual({ roles: '역할', systems: '담당 시스템', areas: '할당 업무 영역', finalDict: '사전 최종 승인', finalModel: '모델 확정 최종 승인', selfAppr: '자기 승인', name: '이름', org: '부서명' });
  });
});

describe('T-P4-101 이름 · 부서 수정 요청(BH-mypage-074 ~ 076, D-123 ⑦)', () => {
  it('이름 30자 · 부서명 50자 · 사유 필수(목업 mypage.html maxlength), 바뀐 것이 없으면 거절', () => {
    expect(PROFILE_REQUEST_LIMITS).toEqual({ name: 30, org: 50, why: 1000 });
    expect(parseProfileRequest({ name: ' 김모델 ', org: '정보화팀', why: '개명' }, { name: '김모델', org: '기획팀' })).toEqual({ ok: true, value: { name: '김모델', org: '정보화팀', why: '개명' } });
    expect(parseProfileRequest({ name: '', org: 'a', why: 'b' }, { name: 'x', org: 'y' })).toEqual({ ok: false, field: 'name', code: 'VALIDATION_REQUIRED_INPUT', message: '이름을 입력하세요' });
    expect(parseProfileRequest({ name: 'a', org: ' ', why: 'b' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'org', message: '부서명을 입력하세요' });
    expect(parseProfileRequest({ name: 'x', org: 'y', why: 'b' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_FORMAT', message: '바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요' });
    expect(parseProfileRequest({ name: 'a', org: 'y', why: '' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'why', message: '사유를 입력하세요' });
    expect(parseProfileRequest({ name: 'a'.repeat(31), org: 'y', why: 'w' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_FORMAT' });
    expect(parseProfileRequest({ name: 'a', org: 'b'.repeat(51), why: 'w' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'org', code: 'VALIDATION_FORMAT' });
    expect(parseProfileRequest({ name: 'a', org: 'b', why: 'w'.repeat(1001) }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'why', code: 'VALIDATION_FORMAT' });
    expect(parseProfileRequest({ name: 'a', org: 'b', why: 'w', extra: 1 }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseProfileRequest(null, { name: 'x', org: 'y' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseProfileRequest({ name: 1, org: 'b', why: 'w' }, { name: 'x', org: 'y' })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_FORMAT' });
  });
});

describe('T-P4-101 사업(N-03) · 기관 정보(F-779)', () => {
  it('[F-779] 기관 정보 = 기관명 · 기관 사전 이름(SMTP는 301 몫이라 받지 않는다)', () => {
    expect(ORG_INFO_LIMITS).toEqual({ name: 100, dictName: 50 });
    expect(parseOrgInfo({ name: ' 한국데이터진흥원 ', dictName: 'KDA 표준사전' })).toEqual({ ok: true, value: { name: '한국데이터진흥원', dictName: 'KDA 표준사전' } });
    expect(parseOrgInfo({ name: '', dictName: 'x' })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_REQUIRED_INPUT' });
    expect(parseOrgInfo({ name: 'x', dictName: '  ' })).toMatchObject({ ok: false, field: 'dictName', code: 'VALIDATION_REQUIRED_INPUT' });
    expect(parseOrgInfo({ name: 'x'.repeat(101), dictName: 'x' })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_FORMAT' });
    expect(parseOrgInfo({ name: 'x', dictName: 'x'.repeat(51) })).toMatchObject({ ok: false, field: 'dictName', code: 'VALIDATION_FORMAT' });
    expect(parseOrgInfo({ name: 'x', dictName: 'y', smtpHost: 'mail' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseOrgInfo('x')).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('사업 등록 — 사업명 · 시작일 · 종료일(시작일 뒤) 필수, 구분 외주 · 감리, 대상 시스템 하나 이상(목업 pj-add)', () => {
    expect(PROJECT_KINDS).toEqual(['out', 'aud']);
    expect(PROJECT_LIMITS).toEqual({ name: 100, vendor: 100, systems: 50 });
    const ok = { name: ' 통합ERP 고도화 3단계 ', vendor: '(주)한빛정보', kind: 'out', from: '2027-01-01', to: '2027-06-30', systems: ['ERP'] };
    expect(parseProjectCreate(ok)).toEqual({ ok: true, value: { ...ok, name: '통합ERP 고도화 3단계' } });
    expect(parseProjectCreate({ ...ok, vendor: undefined })).toEqual({ ok: true, value: { ...ok, name: '통합ERP 고도화 3단계', vendor: '' } });
    const msg = '사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요';
    expect(parseProjectCreate({ ...ok, name: ' ' })).toEqual({ ok: false, field: 'name', code: 'VALIDATION_REQUIRED_INPUT', message: msg });
    expect(parseProjectCreate({ ...ok, to: '2026-12-31' })).toEqual({ ok: false, field: 'to', code: 'VALIDATION_FORMAT', message: msg });
    expect(parseProjectCreate({ ...ok, from: '2027-13-01' })).toMatchObject({ ok: false, field: 'from', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, kind: 'in' })).toMatchObject({ ok: false, field: 'kind', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, systems: [] })).toMatchObject({ ok: false, field: 'systems', code: 'VALIDATION_REQUIRED_SELECT' });
    expect(parseProjectCreate({ ...ok, systems: ['ERP', 'ERP'] })).toMatchObject({ ok: false, field: 'systems', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, systems: ['전체'] })).toMatchObject({ ok: false, field: 'systems', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, name: 'x'.repeat(101) })).toMatchObject({ ok: false, field: 'name', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, vendor: 'x'.repeat(101) })).toMatchObject({ ok: false, field: 'vendor', code: 'VALIDATION_FORMAT' });
    expect(parseProjectCreate({ ...ok, id: 'PJ-09' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
    expect(parseProjectCreate([])).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED' });
  });
  it('[BH-settings-030] 사업 종료 충돌 이유 — 인수자 필요 · 인수자 결재선 · 마지막 Admin · 이미 끝남 · 고른 계정 없음', () => {
    expect(PROJECT_CLOSE_CONFLICTS).toEqual(['pick_required', 'heir_required', 'heir_invalid', 'heir_in_line', 'last_admin', 'project_ended']);
  });
});
