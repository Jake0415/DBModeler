# T-P4-FEG6 수정 1 — 리뷰 1 높음 2(TP4FEG6-01 · 02)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe. 제품 작업 — 회차: 수정 1, 모델 claude-opus-5-5 · medium.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-feg6(지금 317d4a34). DB는 이 worktree 것만.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 리뷰 1 결과(전문)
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

## 고칠 것
- TP4FEG6-01: 계정 재조회가 오프라인 등으로 대기(paused · pending)일 때도 끝날 때까지 셸(낡은 권한 메뉴)을 숨긴다. 대기 상태 RED 시험 먼저.
- TP4FEG6-02: D-123 ⑤ — ?area= 단독 403(영역만 거부)은 scope 없음(존재 숨김) + 역할 문구 + [역할 변경 요청]. ?system= · DDL · 산출물 범위 밖이면 scope=<시스템 코드> + [담당 시스템 추가 요청]. 시험 import-excel-page.test.ts:834 기대를 D-123 ⑤대로 바꾸고, 제품 코드(ImportExcelPage F-1448 고침)가 영역만 거부일 때 scope를 붙이지 않는지 확인 · 필요하면 고친다. 영역 · 시스템 둘 다 403이면 시스템 쪽(서버가 준 scope)을 고르는 F-1448 동작은 유지. 각 갈래를 단언(약하게 하지 않음).
- 중간 03 · 04는 조정자가 followups(F-1456 · F-1457)로 넘김 — 손대지 않는다.

## 검사(G1)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/error-page.test.ts apps/web/test/import-excel-page.test.ts · 관련 E2E 파일이 있으면 하나씩 --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
