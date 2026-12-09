치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**[TPG6F31-R1-01] 이전 지적 01 고쳐짐.** `ci:e2e`와 `test:record`가 원본 `assign.json`을 같은 `deferralRowPhases`로 판정합니다. 원본 P2·생성 추적표 P4인 행은 P2 관문에서 건너뜀으로 집계됩니다. 입력 파일을 읽지 못하면 빈 `Map`을 반환해 보류를 허용하지 않습니다. [ci:e2e](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/scripts/ci-e2e-lib.mjs:219) · [test:record](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/scripts/test-record-lib.mjs:527)

`fixmeSkipped`는 시험과 각 시도의 주석을 합쳐 `fixme`만 있는 경우에 보류를 허용합니다. `skip`이 섞이면 관문이 실패합니다. `b7599c6f`에서 `assignedPhasesOf` 참조는 0건입니다. [주석 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/scripts/test-record-lib.mjs:365) · [실패 집계](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/scripts/ci-e2e-lib.mjs:261)

**결과 `succeeded`** · `a08a9bf8` → `b7599c6f` 정적 재리뷰. `git diff --check` 종료 코드 0. 시험은 실행하지 않았습니다.