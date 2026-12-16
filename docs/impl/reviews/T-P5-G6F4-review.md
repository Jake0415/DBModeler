# T-P5-G6F4 리뷰

## 리뷰 1 — gpt-6.2-sol · medium · 8a792a24

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP5G6F4-01] 높음 · [pn33.tsx:41](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/standardize/pn33.tsx:41)**  
문제 · 서버가 아직 판정 행을 만들지 않았으면 패널이 재조회를 시작하지 않습니다. 신규 속성을 추가한 직후 첫 응답에서 그 속성만 빠지거나 목록 전체가 비어 있으면 `some(staleRow)`가 `false`가 됩니다. 패널을 열어 둔 동안 worker가 판정을 완료해도 서버 판정이 표시되지 않습니다. 트리는 누락된 속성도 대기 대상으로 셉니다.  
고칠 방향 · 현재 엔터티에서 판정이 예상되는 속성을 기준으로 행 누락과 지문 불일치를 함께 검사하고, 둘 다 3초 간격과 횟수 상한을 적용하세요. 첫 응답이 비어 있다가 다음 응답에 판정이 들어오는 경우를 회귀 테스트에 추가하세요. [트리의 대기 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/shell/objTreeRows.ts:69)

**[TP5G6F4-02] 중간 · [pn33.tsx:40](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/standardize/pn33.tsx:40)**  
문제 · `placeholderData`가 이전 엔터티의 판정도 넘깁니다. 속성 ID가 겹치는 문서에서 첫 엔터티의 속성 탭을 본 뒤 둘째 엔터티를 선택하면, 둘째 엔터티의 지문 맵에도 첫 엔터티의 속성 지문이 들어가므로 첫 엔터티의 판정이 새 응답이 올 때까지 표시될 수 있습니다. 기존 투영 규칙상 둘째 엔터티는 문서 값으로 표시해야 합니다.  
고칠 방향 · 영역·버전·엔터티가 같고 지문만 바뀔 때 이전 응답을 유지하세요. [속성 지문 소유 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/model/grid/gridModel.ts:78)

**[TP5G6F4-03] 중간 · [pn33.tsx:27](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/standardize/pn33.tsx:27)**  
문제 · API가 지원하는 `sig` 없는 행은 패널에서 항상 신선한 것으로 처리됩니다. 예를 들어 속성 이름을 바꾼 직후 옛 이름이 담긴 응답을 받으면, 트리는 이름 불일치로 그 행을 제외하지만 패널은 옛 판정을 표시하고 재조회도 시작하지 않습니다.  
고칠 방향 · 지문이 없는 행에는 트리와 같은 이름 비교를 적용하고, 이름이 다른 행도 재조회 대상으로 세세요. [API의 지문 호환 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/api/src/std-align/std-align-calc.ts:418) · [트리의 이름 비교](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/shell/objTreeRows.ts:62)

`Canvas.tsx`의 `.sysc` 제외는 통합 배율 계산용 논리 측정 사본에만 적용됩니다. `마일금액 / MILE_AMT`는 목업의 미등록 후보 조건에 맞고 기존 `· 후보` 단언도 유지됩니다. `mode=L`은 BH-model-012의 주소 우선 규칙에 맞으며 BH-model-555~557 단언은 그대로입니다. 화면 이탈 시 재조회는 쿼리 구독 수명에 따르고 요청에 `AbortSignal`을 전달합니다.

`main...8a792a24`를 정적으로 검토했고 `git diff --check`를 통과했습니다. E2E는 직접 실행하지 않았습니다.

## 조정자 판정
- 높음 TP5G6F4-01(엔터티 패널 판정 행 누락 시 재조회 없음) → 수정 1(Opus medium).
- 중간 TP5G6F4-02 · 03 → followups F-1720 · F-1721(수정 1에서 같은 함수를 고치며 자연히 풀리면 함께 닫는다).


## 재리뷰 1 — gpt-6.2-sol · medium · e9dc66d0

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP5G6F4-01 고침.** `AttrTab`이 현재 엔터티의 속성 ID와 이름을 전달합니다. 패널은 트리와 같은 `judgeWaits`로 판정 행 누락과 지문 불일치를 판단하고, 3초 간격으로 최초 조회를 포함해 최대 5회 조회합니다. 회귀 시험은 첫 응답이 비어 있거나 일부 행이 빠졌을 때 후속 응답의 판정이 표시되는지 확인합니다.
- **TP5G6F4-03(F-1721) 고침.** 지문이 없는 행은 현재 속성 이름과 비교합니다. 회귀 시험은 옛 이름의 판정이 숨겨지고 새 이름의 판정이 도착하면 표시되는지 확인합니다.

`e9dc66d0`에서 패널·트리 관련 Vitest **40개 통과**를 확인했습니다. 조회가 5회에서 멈추는 시험도 포함됩니다. `git diff --check`를 통과했으며, E2E는 이번 재리뷰에서 재실행하지 않았습니다.

## 조정자 판정
- 통과 → 병합. TP5G6F4-03(F-1721)도 고쳐짐 → F-1721 닫음.

## 병합 · G4
- 72f8e387 main 병합 → G4 build · typecheck · lint · vitest(724파일 · 12415건) 모두 0 — 2026-12-16 18:31 통과 · push.
