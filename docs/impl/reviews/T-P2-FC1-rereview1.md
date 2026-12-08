치명 0 · 높음 2 · 중간 0 · 낮음 0

- **TPFC1-01 아님.** 선택별 `dryRun`, 재계산 중 실행 차단, 늦은 응답 무시는 반영됐습니다. 실제 응답에서 선택을 되돌릴 수 없고, 재계산 실패 뒤에는 이전 계획으로 실행할 수 있습니다.
- **TPFC1-02 고쳐짐.** 도메인 이름 조회 직후 `pinGate`를 거쳐 바뀐 행은 `stale`로 멈추고, 사라진 행을 제외한 뒤 살아 있는 신청 행만 검증합니다. 두 경합을 확인하는 시험이 추가됐습니다.
- **TPFC1-03 고쳐짐.** 현재 버전 이력만 표시하고 취소 완료 행에는 ‘취소함’을 붙입니다. 탭 숫자는 취소 가능한 건만 셉니다. 바뀐 기존 시험은 띠·메뉴·패널 동작을 계속 확인하고, 새 시험은 다른 버전과 `ver: null` 제외, 상태 표시, 탭 숫자를 검증합니다.

**[TPFC1-R1-01] 높음 · [ImportUndo.tsx:212](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/model/imports/ImportUndo.tsx:212)**  
문제 — ‘함께 지우기’를 체크하고 재계산이 끝나면 체크박스가 비활성화되어 선택을 되돌릴 수 없습니다.  
근거 — §8-1의 체크는 이번 취소의 삭제 범위를 정합니다. 서버의 `edited.removed`는 이번 계획에 포함된 항목에도 `true`이고, 화면은 그 값으로 체크박스를 잠급니다. 변경된 시험 응답은 선택 항목의 `removed`를 그대로 두므로 이 회귀를 잡지 못합니다. [가져오기 사양 §8-1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/ux/26-erd-excel-import.md:185) · [서버 계산](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/api/src/model-imports/model-imports.service.ts:617) · [시험 응답](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/test/model-recover-page.test.ts:422)  
제안 — 이번 계획에 포함된 항목도 체크를 해제할 수 있게 하고, 실제 응답 형태로 체크 해제와 재계산을 검증하세요.

**[TPFC1-R1-02] 높음 · [ImportUndo.tsx:124](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/model/imports/ImportUndo.tsx:124)**  
문제 — 선택을 바꾼 뒤 조회나 `dryRun`이 일시적으로 실패하면, 화면에는 새 체크 상태가 남고 실행 버튼은 다시 활성화됩니다. 두 번 누르면 이전 계획의 `seq`와 `alsoRemove`가 전송됩니다.  
근거 — §8-1은 확인한 삭제 범위로 실행하도록 합니다. 실패 경로는 `recount`를 해제하면서 이전 계획을 보존하고, `press`는 현재 선택과 계획이 일치하는지 확인하지 않습니다. [가져오기 사양 §8-1](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/docs/ux/26-erd-excel-import.md:186) · [실행 조건](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-fc1/apps/web/src/pages/model/imports/ImportUndo.tsx:148)  
제안 — 현재 선택에 대한 재계산이 성공할 때까지 실행을 차단하고, 재계산 실패 뒤 이전 계획이 전송되지 않는지 검증하세요.

**결과 `failed`.** `4bd8725...2845f67`을 읽기 전용으로 검토했습니다. `git diff --check`는 통과했고 시험은 실행하지 않았습니다.