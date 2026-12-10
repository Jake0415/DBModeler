# T-P3-023 리뷰 (b9494dd9 · gpt-6.2-sol medium)

치명 0 · 높음 3 · 중간 1 · 낮음 1

- **[TP3023-01] 높음 · [ModelDocParts.tsx:201](/abs/path/placeholder)**  
  문제 — 검사 결과 탭에서 신청 시점 `check`가 없으면 기존 미준수 건수 `d.bad`도 표시하지 않습니다. 표준 예외 건수와 제출 사본을 재검사한다는 안내도 빠졌습니다.  
  근거 — `approvals.html` 462~468행 · BH-approvals-086. 제안 — 기존 문서의 미준수 집계, 표준 예외 행, 재검사 안내를 표시하고 시험에서 확인하세요.
- **[TP3023-02] 높음 · `apps/web/src/pages/approvals/model/SnapItemsTab.tsx:63`**  
  문제 — 검색으로 삭제 쪽 행이 제외되거나 다음 페이지에 있으면 같은 물리명으로 재추가한 행의 경고가 사라집니다.  
  근거 — `approvals.html` 566~591행은 전체 비교에서 재추가를 판정한 뒤 검색을 적용합니다(BH-approvals-166). 제안 — 필터와 페이지 분할 전에 판정하고 결과를 각 행에 전달하세요.
- **[TP3023-03] 높음 · `apps/web/src/pages/approvals/DocPanel.tsx:843` · `e2e/behaviors/approvals-g6b11-b.spec.ts:554`**  
  문제 — 같은 영역에 `model.edit`가 있는 다른 열람자에게도 완료 띠가 표시됩니다. 시험의 비신청자는 `model.edit`도 없어 신청자 조건 누락을 잡지 못합니다.  
  근거 — `approvals.html` 679~681행 및 722행 · BH-approvals-163. 제안 — 신청자 일치 조건을 추가하고 같은 영역의 편집 권한이 있는 비신청자로 숨김을 확인하세요.
- **[TP3023-04] 중간 · `e2e/behaviors/approvals-g6b11.spec.ts:321`**  
  문제 — `.+`가 신청 시점에 들어가는 임의 문구까지 허용합니다. 근거 — D-091의 단언 약화 금지와 D-092 덧붙임 3의 `vA=vB` 단언 보류 범위. 제안 — 실행되는 시험에서 현재 사전 문서의 표시값인 `기록 없음`과 현재 판을 명시적으로 확인하세요.
- **[TP3023-05] 낮음 · `apps/web/src/pages/approvals/apprRules.ts:295`**  
  문제 — `no_final`이면 292행의 분기에서 이미 처리하므로 295행의 중복 분기에는 도달할 수 없습니다. 제안 — 중복 분기를 제거하세요.

`#tm-abbr`의 `toHaveValue`는 목업의 읽기 전용 자동 채움을 확인합니다. 082·086·088의 준비 데이터 변경은 기존 단언을 유지합니다. `fixme` 8건은 D-092가 허용한 행에만 적용됐고, 081의 기준 보기 링크 단언은 실행 대상에 남아 있습니다. 의견 쓰기는 `useApi().call('approvalsComment', …)`로 공용 클라이언트를 사용하며, 자기 승인 `no_final`은 서버의 403 거부 문구를 표시하는 경로로 이어집니다.

**Outcome `failed`** · `b9494dd9` 정적 리뷰 · `git diff --check` 통과 · 테스트 미실행.
