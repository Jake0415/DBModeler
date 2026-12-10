# T-P3-503 리뷰

## 리뷰 1(Sol medium, 2026-12-11)

치명 0 · 높음 5 · 중간 2 · 낮음 0

- TP3503-01 높음 · `PrintErdPage.tsx:25` · 문제: `rt`가 브라우저 기록에 남고 기본 정책상 동일 출처 요청의 Referer에도 들어간다. 근거: D-095 일회 토큰, `security-headers.conf:8`. 제안: 문서 응답에 `no-referrer`를 적용하고 토큰을 읽은 직후 현재 기록에서 제거한다.
- TP3503-02 높음 · `PrintErdPage.tsx:58` · 문제: 배포 CSP가 인라인 `@page`와 SVG 스타일을 차단해 용지 설정과 관계선 스타일이 빠진 상태로 `__erdReady`가 선다. 근거: `security-headers.conf:6`, T-P3-503 §할 일 4. 제안: 인쇄 스타일을 CSP가 허용하는 방식으로 적용한다.
- TP3503-03 높음 · `OutputsPage.tsx:162` · 문제: 2,001개 이상을 골라도 [만들기]가 활성화되어 계약 위반 요청을 보낸다. 근거: F-808, `outputs.openapi.json:3254`. 제안: `EXPORT_PICK_MAX` 초과를 차단하고 2,000개와 2,001개 경계를 단언한다.
- TP3503-04 높음 · `OutputsPage.tsx:199` · 문제: 트리에서 다른 테이블을 눌러도 해당 시트가 열리지 않고 이전 선택까지 내보내기 범위에 누적된다. 근거: `outputs.html:127`, `outputs.html:164–167`의 단일 `pickEnt` 동작. 제안: 트리에서 누른 테이블의 시트를 표시하고 범위 선택은 명시적 조작에 연결한다.
- TP3503-05 높음 · `OutputsPage.tsx:298` · 문제: 모델러가 최근 목록의 개인정보 파일을 누르면 내려받기 요청이 전송되고 가짜 서버는 파일을 반환한다. 근거: `outputs.openapi.json:2023`, `outputsServer.ts:551–557`. 제안: `canExportKind`로 버튼과 핸들러를 차단하고 가짜 서버의 403과 화면의 요청 0건을 단언한다.
- TP3503-06 중간 · `print-erd.test.ts:126` · 문제: 404 시험이 계약상 401 `malformed`인 토큰으로 404를 기대한다. 근거: `outputs.openapi.json:2228`, `outputsServer.ts:534–537`. 제안: 가짜 서버도 토큰 형식과 경로 ID를 먼저 검사하고, 404에는 대상 ID와 일치하는 유효 토큰을 사용한다.
- TP3503-07 중간 · `outputsRules.ts:22` · 문제: 변경 이력 카드에 비교 버전 또는 이전 확정본 안내가 빠져 있다. 근거: `outputs.html:115`. 제안: 현재 버전과 확정본 정보를 써서 목업 문구를 표시한다.

outcome `failed` · 지정 diff 정적 리뷰. 시험 실행은 요청대로 생략.

- 조정자 판정: 높음 5건(01 ~ 05) 막는 실패 → 수정 1. 02 확인: CSP style-src 'self' — <style> 요소 · 마크업 style 속성은 막히고 JS(CSSOM) 스타일 설정은 허용된다. 중간 06(가짜 서버 토큰 검사 순서) → F-1041, 07(변경 이력 카드 버전 안내) → F-1042. 수정 1에 F-1035(502와 약속 맞추기 — svg 뿌리에 data-erd-root) 함께.
