치명 0 · 높음 3 · 중간 1 · 낮음 0

**[TPG6F28-01] 높음 · [req-g6b16-a.spec.ts:286](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-a.spec.ts:286)**
- 문제 — MD-07·R-19·R-20의 P3·P6 재배정은 D-074와 일치합니다. 세 시험을 `test.fixme`로 선언하면 P2에서도 건너뛴 시험으로 집계되어 G6의 Playwright 기준을 위반합니다.
- 근거 — `docs/impl/03-test-plan.md:47`, `scripts/ci-e2e-lib.mjs:212`의 예외는 후속 단계의 `MS` 시험에 한정됩니다.
- 제안 — P2 실행 목록에서 세 시험을 제외하고, 배정된 단계에서 활성 시험으로 수집되도록 하세요.

**[TPG6F28-02] 높음 · [req-g6b16-a.spec.ts:35](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-a.spec.ts:35)**
- 문제 — MD-36의 `#rows tr`에는 가상화 여백과 다음 페이지 감시 행이 포함됩니다. 마지막 요소가 빈 감시 행이면 첫 반복에서 `t === last`가 성립해 마지막 데이터 행을 읽기 전에 종료합니다. 새로고침 전후에 같은 빈 문자열을 비교해도 통과합니다.
- 근거 — D-074의 MD-36 결정과 `DictionaryPage.tsx:717`, `DictionaryPage.tsx:765`.
- 제안 — 스크롤이 필요한 검색 결과를 준비하고, 마지막 페이지가 로드된 뒤 마지막 `tr[data-id]`의 식별자와 표시 건수를 비교하세요.

**[TPG6F28-03] 높음 · [support.ts:129](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/scenarios/support.ts:129)**
- 문제 — 빈 중복 사유 칸을 한 번 확인한 뒤 제출 버튼이 활성화되기를 기다립니다. 그 사이 지연된 검증 응답이 `#dup-why`를 표시하고 버튼을 비활성화하면, 사유를 채우는 분기로 돌아가지 못해 첫 클릭 전에 시간 초과합니다. 같은 제출 경로를 `model-g6b03`·`s03`·`s18`이 사용합니다.
- 근거 — F-725 ①과 `RequestPanel.tsx:514`, `RequestPanel.tsx:545`, `RequestPanel.tsx:1412`.
- 제안 — 첫 클릭 전에도 중복 사유 입력과 제출 가능 상태를 함께 기다리세요. 클릭 후에는 POST가 시작되면 응답을 기다리고, 제출 없이 새 확인 상태가 나타났을 때만 다시 누르세요.

**[TPG6F28-04] 중간 · [req-g6b16-c.spec.ts:690](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-c.spec.ts:690)**
- 문제 — R-18은 편집 가능한 첫 영역과 선택값을 비교하지만, 목록 맨 앞에 편집 불가 영역이 있다는 전제를 검증하지 않습니다. 첫 영역부터 편집 가능한 데이터에서는 무조건 첫 영역을 선택하는 구현도 통과합니다.
- 근거 — F-698 ④와 `docs/ux/29-rbac-r2.md:60`.
- 제안 — 편집 불가 영역을 앞에 두고, 세 진입점이 그다음 편집 가능 영역을 선택하는지 확인하세요.

**outcome `failed`** · `55b730d8`까지 정적 검토했습니다. `git diff --check`는 통과했고, 변경분에 DB 직접 삽입은 없었습니다. Playwright는 실행하지 않았습니다.