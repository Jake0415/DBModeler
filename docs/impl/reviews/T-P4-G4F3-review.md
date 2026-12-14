# T-P4-G4F3 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 6592881b)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  [TP4G4F3-01] 높음 · packages/api-client/src/generated/types.gen.ts:97
  OpenAPI의 ApiError.code에는 AUTH_SSO_ONLY와 SESSION_PASSWORD_EXPIRED가 들어갔지만, 생성된 클라이언트 타입에는 두 값
  이 빠져 있습니다. 문서 생성 일치 시험은 통과해도 api:verify는 클라이언트 재생성 차이로 실패합니다. docs/arch/05-api-
  contract.md §4-2에 따라 npm run api:generate 결과를 함께 커밋하세요.
  [TP4G4F3-02] 중간 · apps/web/src/pages/outputs/OutputsPage.tsx:467
  조회 범위를 회수한 뒤 만들기가 403으로 거절되면, 오류 화면은 /auth/me를 다시 요청하면서 캐시된 계정 정보로 셸을 먼저
  그립니다. 응답이 늦으면 이전 권한의 메뉴가 그동안 표시됩니다(apps/web/src/pages/ErrorPage.tsx:250). 403 본문은 즉시
  표시하고, 권한에 따라 달라지는 셸은 재확인 뒤에 표시하세요. apps/web/test/outputs-page.test.ts:430에 계정 응답을 지
  연시켜 메뉴 갱신까지 확인하는 단언을 추가하면 이 경로를 검증할 수 있습니다.
  outbox는 보류 행을 배치 제한 전에 제외하므로 다른 topic의 전달 순서와 재시도 규칙이 유지됩니다. 처리기를 등록하면 보
  류 목록에 남아 있어도 전달되며, 통합 시험이 이 동작을 단언합니다. 다운로드 경로는 파일 403 뒤 산출물 목록을 다시 조
  회하며, 이번 만들기 경로에서 발생한 계정 캐시 초기화 경쟁은 같은 방식으로 발생하지 않습니다. 기존 단언이 약화된 부분
  은 없었습니다.
  직접 실행한 worker·웹 단위 시험 37개와 OpenAPI 생성 일치 시험 1개가 통과했습니다. DB 통합 시험과 전체 api:verify는
  실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-109 · Retrieve Orca task brief
```
