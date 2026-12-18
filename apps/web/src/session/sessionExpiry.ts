/**
 * 세션 만료 표지(F-1203 · D-200 · TP6G7D-02 · 03) — 이 탭의 세션이 서버에서 끝났다(401)고 확인한 순간 세운다.
 * 영역 창 입력 보관은 이동한 주소(/login)가 아니라 이 표지로만 판정한다 — 비밀번호 변경 전용 세션 403 · 일반 로그인 이동 · 직접 로그아웃은 표지가 없다.
 * - 세우는 곳: 인증 분기(authRedirect)의 401 · 나 확인(useMe) 401 — 셸을 내리기 전(캐시 비우기 · 이동보다 먼저) · 유휴 만료(IdleWatch)
 * - 지우는 곳: 나 확인 성공(다시 로그인 · 같은 세션 확인) — 남은 표지가 다음 일반 이동에 새지 않게
 * 메모리 값이다(새로고침이면 없어짐 — 그때는 창도 없다).
 */
let expired = false;

export function markSessionExpired(): void {
  expired = true;
}

export function sessionExpired(): boolean {
  return expired;
}

export function clearSessionExpired(): void {
  expired = false;
}
