치명 0 · 높음 3 · 중간 2 · 낮음 0

**[TPFC1-01] 높음 · [ImportUndo.tsx:172](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/model/imports/ImportUndo.tsx:172)**

- **문제** 고친 항목을 ‘함께 지우기’로 선택하면 ‘남김’ 수만 줄어듭니다. ‘지울 것’과 ‘함께 지워지는 관계’는 처음 조회한 수를 그대로 표시하는데, 실제 실행은 선택을 반영해 삭제 범위를 다시 계산합니다.
- **근거** 가져오기 사양 §8-1은 확인 창에서 삭제 범위를 보여 주도록 합니다. 서버는 `alsoRemove`를 반영해 항목과 관계를 계산하며, 새 테스트는 체크 후에도 삭제 수가 그대로인 값을 기대합니다. [가져오기 사양 §8-1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/ux/26-erd-excel-import.md:178) · [서버 계산](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/api/src/model-imports/model-imports.service.ts:609) · [테스트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/model-recover-page.test.ts:433)
- **제안** 선택을 반영한 `dryRun` 결과로 세 수치를 갱신하고, 그 결과를 기준으로 실행을 확인받으세요.

**[TPFC1-02] 높음 · [flow.ts:273](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/standardize/flow.ts:273)**

- **문제** 도메인 이름을 기다리는 동안 신청 행이 사라지거나 제안이 바뀌고, 이전 도메인 조회가 실패하면 최신 행을 대조하기 전에 `invalid`로 끝납니다. 사라진 행 때문에 남아 있는 정상 행의 처리도 막힙니다.
- **근거** T-P2-504r은 바뀐 행을 다시 고르게 하고, 사라진 행은 제외하도록 합니다. 삭제된 경합 시험 5건은 모두 제거된 결재함 조회를 기다리는 시험이었으며, 새 도메인 조회 시험은 대기 중 목록이 갱신되는 경우를 다루지 않습니다. [행 고정 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/impl/specs/T-P2-504r.md:9) · [도메인 조회 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/standardize/page.test.ts:315)
- **제안** 이름 조회 직후 최신 행을 대조하고, 살아 있는 신청 행만 검증하세요. 조회를 지연시킨 뒤 행을 삭제하거나 제안 도메인을 바꾸는 회귀 시험을 추가하세요.

**[TPFC1-03] 높음 · [ModelPage.tsx:1193](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/model/ModelPage.tsx:1193)**

- **문제** `ver` 판정은 취소 버튼에만 적용됩니다. 작업본 기록의 ‘가져오기’ 목록과 탭 숫자에는 다른 버전이나 `ver: null`인 적용 건이 포함되고, 같은 버전의 취소 완료 건은 조회 단계에서 빠집니다.
- **근거** 목업은 `importLog(AREA, VER)`로 현재 버전의 이력을 표시하고, 취소 완료 건에는 ‘취소함’을 표시합니다. 새 시험은 ‘지운 항목’ 탭을 연 상태에서 가져오기 취소 버튼이 없다는 점만 확인합니다. [모델 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/ux/mockups/model.html:2440) · [새 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/model-recover-page.test.ts:472)
- **제안** 이력 목록을 현재 `ver`로 거르고 취소 완료 행을 표시하세요. 취소 가능 여부는 버튼에서 판정하고, 머리 띠에는 `undoableHere`를 적용하세요.

**[TPFC1-04] 중간 · [StandardizePage.tsx:568](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/standardize/StandardizePage.tsx:568)**

- **문제** 셸 토스트가 도착 경로에 묶이지 않습니다. 모델로 돌아온 직후 다른 영역으로 이동해도 [실행 취소]가 남아 있어, 누르면 이전 영역의 작업본을 되돌립니다.
- **근거** 기존 이동 토스트는 도착 화면에서 한 번 표시되고 화면을 떠날 때 닫힙니다. 새 시험은 도착 후 성공 토스트만 확인합니다. [이동 토스트 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/shell/Toast.tsx:68) · [실행 취소 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/standardize/page.test.ts:233)
- **제안** 도착이 확정된 뒤 토스트를 띄우고 해당 영역이나 화면을 떠날 때 닫으세요.

**[TPFC1-05] 중간 · [rules.ts:216](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/standardize/rules.ts:216)**

- **문제** `checkpointId: null`이면 [실행 취소]는 숨지만, 적용 건수가 양수이면 성공 토스트에 ‘적용 직전 시점을 작업본 기록에 남겼습니다’가 표시됩니다.
- **근거** CB1 계약에서 `null`은 시점이 없음을 뜻합니다. 새 시험도 시점이 없을 때 이 문구를 기대합니다. [CB1 §할 일 1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/impl/specs/T-P2-CB1.md:9) · [null 응답 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/standardize/page.test.ts:244)
- **제안** 시점 기록 안내를 `checkpointId` 유무로 결정하고, null 응답에서 문구와 버튼이 모두 빠지는지 확인하세요.

**결과 `failed`**. `c6ec052...7d11622`를 읽기 전용으로 검토했습니다. 워크트리에 `T-P2-FC1.md`가 없어 대화에 제공된 지시를 기준으로 삼았습니다. `git diff --check` 종료 코드는 0이며, 시험은 실행하지 않았습니다.