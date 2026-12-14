# T-P4-FEG6 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 높음 2 → 수정 1
```
• 치명 0 · 높음 2 · 중간 2 · 낮음 0
  [TP4FEG6-01] 높음 · apps/web/src/pages/ErrorPage.tsx:262 — 오프라인에서 계정 재조회가 대기하면 isFetching=false여서
  이전 권한의 메뉴가 표시됩니다. F-1404에 따라 대기 상태도 포함해 재조회가 끝날 때까지 셸을 숨기세요.
  [TP4FEG6-02] 높음 · apps/web/test/import-excel-page.test.ts:834 — ?area= 단독 403에 서버가 시스템 코드를 보낸다고 가
  정하고 scope=SCM을 기대합니다. D-123 ⑤와 D-094 §6에 맞춰 scope 없음과 [역할 변경 요청]을 단언하세요.
  [TP4FEG6-03] 중간 · apps/web/src/pages/ErrorPage.tsx:219 — 로그인한 사용자도 404에서 계정 재조회 중 [검색으로 찾기]
  를 누르면 홈으로 이동합니다. docs/ux/mockups/error.html:56의 검색 동작을 유지하도록 재조회가 끝날 때까지 버튼을 비활
  성화하세요.
  [TP4FEG6-04] 중간 · apps/web/src/pages/settings/perms/permsRules.ts:29 — ‘끝난 결재 문서’는 반려·회수까지 포함하는
  표현입니다. D-144 ⑤의 감리 감사 범위에 맞춰 ‘승인 완료된 결재 문서’로 명시하세요.
  BH-model-497의 정의 값 단언은 목업과 일치하며 기존 단언을 유지합니다. git diff --check는 통과했고, 테스트 재실행과
  작업자의 RED 기록 확인은 미완료입니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • TP4FEG6-01 고침 · apps/web/src/pages/ErrorPage.tsx:263 · 오프라인 대기 중 기존 권한의 셸과 메뉴를 숨긴다. 정상 온라인
    이동의 렌더링 조건은 기존과 같다.
  • TP4FEG6-02 고침 · apps/web/src/pages/import-excel/ImportExcelPage.tsx:91 · D-123 ⑤에 따라 ?area= 단독 403은 scope 없
    이 역할 변경 요청으로, 시스템 조회 403은 서버가 돌려준 입력 코드로 담당 시스템 추가 요청으로 연결한다. 둘 다 403이면
    시스템 조회 결과를 우선한다.
  • 검증 · Vitest 두 파일 92건 통과(threads 사용), git diff --check 통과. 실제 브라우저의 포커스와 깜빡임은 미검증.
```
