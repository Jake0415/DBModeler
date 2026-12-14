import { describe, expect, it } from 'vitest';
import { adminRequestAudit } from '../../src/org/org-store.js';

// T-P4-203 수정 2 — 관리 변경 확인 요청을 만들 때 감사 act · 대상 · 사유(종류별).
// 이름 · 부서(profile) = 목업 mypage.html 204줄 ‘이름 · 부서 수정 요청’ · 대상 ‘이름 (id)’ · 사유 ‘바뀐 칸 · 신청 사유’(org-contract orgCreateMyProfileRequest),
// 역할 · 담당(role_change) = org-contract orgCreateMyRoleRequest ‘역할 · 담당 변경 요청’, 그 밖(정책 · 역할 부여 · 담당 넓히기) = ‘관리 변경 확인 요청’ 그대로
describe('adminRequestAudit — 요청 종류별 감사 act · 대상 · 사유', () => {
  it('[BH-mypage-074] 이름 · 부서 수정 요청 = ‘이름 · 부서 수정 요청’ · 대상 지금 이름 (id) · 사유 바뀐 칸 · 신청 사유', () => {
    const r = { kind: 'profile', no: 'AR-7', title: '이름 · 부서 수정 — 이름 시험 tmod → 새이름', target: 'tmod', why: '개명', before: { name: '시험 tmod', org: '시험팀' }, after: { name: '새이름', org: '새팀' } };
    expect(adminRequestAudit(r)).toEqual({ act: '이름 · 부서 수정 요청', target: '시험 tmod (tmod)', why: '이름 시험 tmod → 새이름 · 부서 시험팀 → 새팀 · 개명' });
  });

  it('[TP4201-05] 역할 · 담당 변경 요청 = ‘역할 · 담당 변경 요청’ · 대상 제목 · 사유 요청 번호 · 신청 사유', () => {
    const r = { kind: 'role_change', no: 'AR-9', title: '역할 · 담당 변경 요청 — 시험 tmod: DA 추가', target: 'tmod', why: '결재 참여', before: {}, after: {} };
    expect(adminRequestAudit(r)).toEqual({ act: '역할 · 담당 변경 요청', target: '역할 · 담당 변경 요청 — 시험 tmod: DA 추가', why: 'AR-9 · 결재 참여' });
  });

  it('[BH-approvals-151] 정책 느슨해짐 · 역할 부여 · 담당 넓히기 = ‘관리 변경 확인 요청’ · 대상 요청 번호 제목 · 사유 그대로', () => {
    for (const kind of ['policy_loosen', 'role_grant', 'role_widen']) {
      const r = { kind, no: 'AR-8', title: '역할 부여 — tda', target: 'tda', why: '겸임', before: {}, after: {} };
      expect(adminRequestAudit(r)).toEqual({ act: '관리 변경 확인 요청', target: 'AR-8 역할 부여 — tda', why: '겸임' });
    }
  });
});
