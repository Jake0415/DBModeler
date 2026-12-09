치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TPG6F28-R1-01] 높음(회귀) · [req-g6b16-c.spec.ts:723](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-c.spec.ts:723)**  
수정 2에서 추가한 DDL `fixme`는 P2 `ci:e2e`에서 허용되지만, G6 실행 기록에서는 건너뜀으로 집계되어 판정이 실패합니다. `test:record`의 보류 대상은 여전히 MS 행으로 제한됩니다. G6 직접 확인 기준도 MS만 예외로 둡니다. 두 관문에서 적용할 보류 기준을 맞춰야 합니다. [실행 기록 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/scripts/test-record-lib.mjs:532) · [G6 기준](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/docs/impl/03-test-plan.md:47)

**[TPG6F28-R1-02] 중간(참고) · [req-g6b16-c.spec.ts:734](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-c.spec.ts:734)**  
DDL 시험은 영역 목록과 기본 선택값을 검사합니다. `BH-import-015`가 요구하는 버전 표시, 편집 불가 옵션의 비활성화와 안내, `?area=`로 전달된 작업 영역의 사전 선택은 확인하지 않습니다. P5에서 활성화할 때 해당 단언을 보완해야 합니다. [BH-import-015](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/docs/impl/trace/requirements.json:26423)

**이전 지적**

- **01 안 고쳐짐(G6 기준).** `futureRowFixme` 자체는 제목의 모든 행 태그가 뒤 단계에 배정되어야 허용합니다. 현재·이전 단계, 미배정, 추적표 밖 태그가 하나라도 섞이면 거부합니다. `BH-import-001`과 `BH-import-015`는 둘 다 P5입니다. G6 실행 기록의 제한은 위 지적에 남아 있습니다. [ci-e2e-lib.mjs:212](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/scripts/ci-e2e-lib.mjs:212)
- **02 고쳐짐.** MD-36은 데이터 행의 ID를 읽고, 스크롤 후 마지막 행 순번이 표시 건수에 도달하는지 확인합니다. [req-g6b16-a.spec.ts:30](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-a.spec.ts:30)
- **03 고쳐짐.** 첫 클릭 전 중복 사유 입력과 버튼 활성화를 함께 기다리고, POST가 시작되면 재클릭을 멈춥니다. 감지 조건은 경로와 메서드만 보지만, 확인한 호출 흐름에서 같은 페이지의 다른 동일 경로 POST는 발견하지 못했습니다. [support.ts:116](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/scenarios/support.ts:116) · [RequestPanel.tsx:219](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/apps/web/src/pages/dictionary/request/RequestPanel.tsx:219)
- **04 고쳐짐.** ERP 목록 맨 앞에 편집 불가 영역이 있음을 확인한 뒤, 표준 맞추기와 엑셀 가져오기 두 P2 진입점에서 담당 시스템과 기본 영역을 모두 단언합니다. [req-g6b16-c.spec.ts:675](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f28/e2e/behaviors/req-g6b16-c.spec.ts:675)

**outcome `failed`** · `55b730d8..eaad522a` 정적 검토 및 `git diff --check` 완료. 시험은 실행하지 않았습니다.