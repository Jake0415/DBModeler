// 모의 IdP 고정 시험 사용자(T-P4-306) — 발급자(서버의 issuer) + 불변 식별자(sub). 비밀번호는 없다(로그인 화면에서 고르기만).
// loginId = 우리 서비스 로그인 ID와 같은 값(OIDC preferred_username · SAML uid 속성 — SAML NameID는 불변 식별자 sub(persistent)). 이메일 클레임은 주지 않는다(domain SSO_FORBIDDEN_ID_CLAIMS).
// e2e/fixtures/mock-idp.ts MOCK_IDP_USERS와 같아야 한다(scripts/test/mock-idp.test.ts가 확인).
export const MOCK_IDP_USERS = Object.freeze([
  { key: 'tsso1', sub: 'mock-sub-0001', loginId: 'tsso1', employeeNo: 'E1001', name: 'SSO 시험 사용자 1', note: 'SSO 계정(연결 클레임으로 첫 연결)' },
  { key: 'tsso2', sub: 'mock-sub-0002', loginId: 'tsso2', employeeNo: 'E1002', name: 'SSO 시험 사용자 2', note: 'SSO 계정' },
  { key: 'tsso1-reused', sub: 'mock-sub-9001', loginId: 'tsso1', employeeNo: 'E1001', name: 'SSO 재할당 ID', note: 'IdP가 같은 로그인 ID를 다른 불변 식별자로 재사용 → link_conflict' },
  { key: 'tadm', sub: 'mock-sub-0100', loginId: 'tadm', employeeNo: 'E0100', name: '로컬 관리자', note: 'ID · 비밀번호 계정 → local_account(자동 연결 안 함)' },
  { key: 'tstop', sub: 'mock-sub-0101', loginId: 'tstop', employeeNo: 'E0101', name: '중지 계정', note: '중지 계정 → stopped' },
  { key: 'texp', sub: 'mock-sub-0102', loginId: 'texp', employeeNo: 'E0102', name: '기한 지난 계정', note: '사용 기한 지남 → account_expired' },
  { key: 'nobody', sub: 'mock-sub-0404', loginId: 'nobody-sso', employeeNo: 'E0404', name: '없는 계정', note: '우리 쪽 계정 없음 → unlinked' },
]);
