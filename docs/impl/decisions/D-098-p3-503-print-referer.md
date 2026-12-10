# D-098 T-P3-503 인쇄 경로 rt의 Referer 잔여 위험 — 수용(조정자 결정)

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상(보안 관련)
- 근거: T-P3-503 재리뷰 1 TP3503-R1-01 — 인쇄 화면은 rt를 읽은 즉시 주소에서 지우고 렌더 입력 API 요청을 no-referrer로 보낸다. 다만 문서 정책은 React가 실행된 뒤에 걸리므로, HTML이 처음 부르는 같은 출처 자산(스크립트 · 스타일) 요청에는 `?rt=`가 붙은 주소가 Referer로 실린다.

## 결정
- **남은 위험을 받아들인다. 503은 이 건을 고치지 않는다**(수정 2는 R1-02만).
- 이유:
  1. 그 Referer는 같은 출처(우리 nginx · web)로만 간다. 이 서버는 rt가 붙은 원래 페이지 요청(`GET /print/erd/:id?rt=`)을 이미 받았으므로, Referer가 새로 드러내는 정보는 없다.
  2. 다른 출처로 가는 요청에는 nginx 정책 `Referrer-Policy: strict-origin-when-cross-origin`(infra/nginx/neodb/security-headers.conf) 때문에 출처만 실린다.
  3. 토큰은 한 번만 쓸 수 있다(render_nonce를 소비한다). 수명은 120초이고, 경로 id와 묶여 있다.
- 남은 일: 토큰이 nginx 접근 로그(요청 줄 · Referer)에 남지 않게 하려면 인쇄 주소를 `#rt=`(fragment)로 바꾼다. 이 경우 worker의 erdUrl · 계약 설명 · 인쇄 화면을 함께 바꿔야 한다 → **F-1054, P6**.

## 되돌리는 방법 · 강화
- 강화하려면 F-1054를 적용한다(인쇄 주소를 fragment로 바꾼다). 또는 nginx에 `location /print/`를 두고 `Referrer-Policy: no-referrer`를 건다. 이때 `add_header` 상속이 끊기므로 security-headers.conf를 다시 include해야 한다.
