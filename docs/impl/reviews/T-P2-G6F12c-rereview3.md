치명 0 · 높음 1 · 중간 2 · 낮음 0

`71184b78` 재리뷰 3 · outcome `failed`

- **R2-01 고쳐짐.** `guard()`는 재확인 완료를 기다리지 않고 화면이 아는 작성 상태로 판정합니다. [ModelPage.tsx:473](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:473)
- **R2-02 고쳐짐.** 메모 저장·삭제는 가드 직후 실행되며, 삭제된 대상을 나중에 재실행하는 경로가 제거됐습니다. [ModelPage.tsx:1005](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:1005)
- **R2-03 고쳐짐.** 끌기 범위 검사를 이동 중과 놓는 시점에 유지하고, 통과하면 같은 이벤트에서 저장합니다. 끌기·미리보기·메모는 `877b23e9` 직전과 같은 동작을 확인했습니다. [ModelPage.tsx:821](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:821)
- **R2-04 고쳐짐.** 페이지 조회가 먼저 캐시에 넣은 다른 버전이나 더 높은 rev를 늦은 포커스 GET이 덮지 않습니다. 캐시와 화면 모두 `null`을 rev 0으로 계산하고 같은 rev를 허용합니다. [ModelPage.tsx:418](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:418)
- **R2-05 고쳐짐.** PUT 성공·409 모두 `applyWork`를 거쳐 낮은 rev로 화면을 되돌리지 않습니다. 같은 rev는 반영됩니다. 계약상 유효한 `409 work: null`의 회귀는 아래와 같습니다. [ModelPage.tsx:449](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:449)

**[TPG6F12C-R3-01] 높음(회귀) · `ModelPage.tsx:458`**  
화면에 `done` rev 2가 있고 PUT이 `409 { detail: { work: null } }`을 반환하면, 새 `applyWork` 호출이 응답을 rev 0으로 보고 버립니다. 배지와 버튼은 그대로인데 ‘화면을 새로 맞췄습니다’가 뜨고, 재시도도 `expectRev: 2`를 보냅니다. 이전 코드는 이 응답을 반영했습니다.  
F3-07 계약은 기록이 없으면 `null`을 반환하고 화면을 그 값으로 맞추도록 명시합니다. 충돌 응답을 기다리는 동안 화면 상태가 갱신됐는지 확인해, 그 사이 갱신이 없는 경우 `null`을 반영하는 회귀 시험을 추가할 수 있습니다. [API 계약:110](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/api/src/model-versions/model-work-contract.ts:110)

- **[TPG6F12C-R3-02] 중간·참고 · `ModelPage.tsx:420`** 화면만 PUT으로 rev 3이 되고 캐시는 rev 1인 경우, 늦은 GET rev 2를 화면은 거부하지만 캐시는 저장합니다. 기존 R1-02 시험은 배지·버튼만 확인합니다. [model-work.test.ts:309](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/test/model-work.test.ts:309)
- **[TPG6F12C-R3-03] 중간·참고 · `ModelPage.tsx:420`** 수정 3 지시서의 버전 불일치 폐기 규칙은 캐시가 여전히 v3일 때 서버가 돌려준 최신 v4도 폐기합니다. 포커스 재확인만으로는 새 버전이 반영되지 않습니다. [수정 3 지시서:12](D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix3.md:12)

`git diff --check` 종료 코드 0. 모델 관련 시험 28개 파일·843건 통과, 건너뜀 0은 커밋의 보고입니다. 이번 재리뷰는 정적 검토로 진행했습니다.