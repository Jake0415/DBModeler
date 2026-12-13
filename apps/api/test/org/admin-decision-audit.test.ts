import { describe, expect, it } from 'vitest';
import { adminDecisionAudit } from '../../src/org/admin-requests.service.js';

// T-P4-102f · F-1387 — 관리 변경 확인 요청 결정의 감사 이름. 이름 · 부서 수정(profile)은 목업 settings.html 744 · 746 · 753 문구,
// 다른 종류(역할 부여 · 정책 느슨하게)는 그대로
const profile = { kind: 'profile', no: 'AR-7', title: '이름 · 부서 수정 — 이름 시험 tmod → 새이름', target: 'tmod', why: '개명', before: { name: '시험 tmod', org: '시험팀' }, after: { name: '새이름', org: '시험팀' } };
const grant = { kind: 'role_grant', no: 'AR-8', title: '역할 부여 — tda', target: 'tda', why: '겸임', before: { roles: [] }, after: { roles: ['da'] } };

describe('adminDecisionAudit — 결정별 감사 act · 대상 · 사유', () => {
  it('[BH-settings-157] 이름 · 부서 수정 승인 = ‘이름 · 부서 수정(본인 요청 승인)’ · 대상 새 이름 (id) · 사유 바뀐 칸 · 신청 사유', () => {
    expect(adminDecisionAudit(profile, 'ok', null)).toEqual({ act: '이름 · 부서 수정(본인 요청 승인)', target: '새이름 (tmod)', why: '이름 시험 tmod → 새이름 · 개명' });
  });
  it('[BH-settings-158] 이름 · 부서 수정 거절 = ‘이름 · 부서 수정 요청 거절’ · 사유 바뀐 칸 · 거절 사유', () => {
    expect(adminDecisionAudit(profile, 'no', '근거 없음')).toEqual({ act: '이름 · 부서 수정 요청 거절', target: '시험 tmod (tmod)', why: '이름 시험 tmod → 새이름 · 근거 없음' });
  });
  it('이름 · 부서 수정의 취소 · 값이 바뀜도 목업 문구(settings.html 746 · 본인 취소와 같은 이름)', () => {
    expect(adminDecisionAudit(profile, 'withdrawn', null)).toEqual({ act: '이름 · 부서 수정 요청 취소', target: '시험 tmod (tmod)', why: '이름 시험 tmod → 새이름' });
    expect(adminDecisionAudit(profile, 'stale', null)).toEqual({ act: '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜', target: '시험 tmod (tmod)', why: '이름 시험 tmod → 새이름' });
  });
  it('[BH-settings-158][TP4102f-01] 요청 뒤 이름이 바뀌면 거절 · 값이 바뀜 · 취소의 감사 대상 = 처리 시점 이름(목업 settings.html 744 · 745 u.name), 사유는 요청 당시 바뀐 칸 글', () => {
    expect(adminDecisionAudit(profile, 'no', '근거 없음', '바뀐이름')).toEqual({ act: '이름 · 부서 수정 요청 거절', target: '바뀐이름 (tmod)', why: '이름 시험 tmod → 새이름 · 근거 없음' });
    expect(adminDecisionAudit(profile, 'stale', null, '바뀐이름')).toEqual({ act: '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜', target: '바뀐이름 (tmod)', why: '이름 시험 tmod → 새이름' });
    expect(adminDecisionAudit(profile, 'withdrawn', null, '바뀐이름')).toMatchObject({ target: '바뀐이름 (tmod)' });
    // 승인은 적용 뒤 이름(요청한 새 이름) 그대로
    expect(adminDecisionAudit(profile, 'ok', null, '바뀐이름')).toMatchObject({ target: '새이름 (tmod)' });
  });
  it('다른 종류는 그대로 — 관리 변경 확인 — 적용 · 관리 변경 거절 · 관리 변경 확인 요청 취소 · 관리 변경 적용 안 함', () => {
    expect(adminDecisionAudit(grant, 'ok', null)).toEqual({ act: '관리 변경 확인 — 적용', target: '역할 부여 — tda', why: 'AR-8' });
    expect(adminDecisionAudit(grant, 'no', '겸임 불가')).toEqual({ act: '관리 변경 거절', target: '역할 부여 — tda', why: 'AR-8 · 겸임 불가' });
    expect(adminDecisionAudit(grant, 'withdrawn', null)).toEqual({ act: '관리 변경 확인 요청 취소', target: '역할 부여 — tda', why: 'AR-8' });
    expect(adminDecisionAudit(grant, 'stale', null)).toEqual({ act: '관리 변경 적용 안 함 — 값이 바뀜', target: '역할 부여 — tda', why: 'AR-8' });
  });
});
