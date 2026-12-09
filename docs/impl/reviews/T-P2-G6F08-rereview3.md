치명 0 · 높음 2 · 중간 1 · 낮음 0

**T-P2-G6F08 재리뷰 3 · `c08f65dd` · 결과 `failed`**

- **R1-05 · 고쳐짐.** 단독 로컬 편집의 미확정 구간에는 문서 표시를 쓰고, ACK 순번에 도달한 판정은 상태 열과 필터에 반영합니다. [gridModel.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:83)
- **R1-07 · 고쳐짐.** `REG_DT`가 같은 `na`로 재판정돼도 순번으로 수용합니다. 상태 열과 [비대상] 필터를 함께 단언하는 시험이 있습니다. [model-g6f08-units.test.ts:169](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/test/model-g6f08-units.test.ts:169)
- **R2-01 · 안 고쳐짐.** 단독 로컬 편집의 ACK·판정 도착 순서 문제는 해소됐습니다. 원격 변경은 이전 투영도 수용합니다. [gridModel.ts:56](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:56)
- **R2-02 · 안 고쳐짐.** 중간 판정이 아직 대기 중이면 실행 취소 즉시 기존 값을 복원합니다. 중간 판정을 먼저 수용했다면 복원할 값이 사라집니다. [gridModel.ts:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:79)
- **R2-03 · 안 고쳐짐.** 조회 키가 같아도 재조회는 시작합니다. 행별 판정이 없는 응답이 한 번 오면 대기 행이 남아 있어도 재조회가 멈춥니다. [AttrGrid.tsx:102](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/AttrGrid.tsx:102)

**[TPG6F08-R3-01] 높음(회귀) · 원격 변경에 이전 판정을 덮어씀**

원격 비대상 편집이 탭에 반영된 뒤에도 API는 이전 투영을 반환할 수 있습니다. 새 코드는 조회가 변경 관측 뒤에 시작됐다는 이유로 이전 판정을 수용하고 대기를 지웁니다. 같은 사용자의 다른 탭과 재접속도 이 경로를 탑니다. 로컬·원격 편집이 한 렌더에 섞이면 모든 변경 행에 이 탭의 ACK 하한을 적용해 원격 변경을 반영하지 않은 판정을 수용할 수 있습니다. 수정 3 지시서의 원격 변경 신선도 기준과 BH-model-372에 따라, 행별 변경 출처를 추적하고 변경을 포함한 저장 순번까지 대기를 유지해야 합니다. [gridModel.ts:56](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:56) · [gridModel.ts:69](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:69) · [std-align.service.ts:107](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/api/src/std-align/std-align.service.ts:107)

**[TPG6F08-R3-02] 높음(회귀) · 표준 표시만 같아도 오래된 판정을 복원함**

자동 비대상 행의 논리명을 바꾼 뒤 일괄 편집으로 `s`만 기존 `unreg`로 돌리면, 변경 전 `na`가 다시 표시되어 [비대상] 필터에 들어갑니다. 자동 비대상 규칙은 논리명과 물리명도 봅니다. 반대로 중간 판정이 이미 수용된 뒤 실제로 실행 취소하면 편집 전 판정을 즉시 복원할 수 없습니다. 수정 3 지시서의 실행 취소 기준과 BH-model-120·372에 따라, 실제 판정 입력이 일치할 때만 해당 입력의 판정을 복원해야 합니다. [gridModel.ts:55](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:55) · [gridModel.ts:85](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:85) · [gridModel.ts:97](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/gridModel.ts:97) · [std-judge.ts:25](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/packages/rules/src/std-judge.ts:25)

**[TPG6F08-R3-03] 중간(참고) · 재조회 종료 조건이 응답 형태에 좌우됨**

행별 판정이 계속 오더라도 `srcSeq=null`이면 로컬 ACK 하한을 충족할 수 없어 열린 탭에서 3초마다 계속 조회합니다. 반대로 행별 판정이 비면 대기 행이 남아 있어도 조회를 중단합니다. 언마운트 시에는 트랜잭션 구독을 해제하고 조회 타이머는 `useQuery`가 관리합니다. 대기 행을 기준으로 재시도를 유지하되, 순번을 계속 확인할 수 없는 응답에는 재시도 상한을 두는 편이 맞습니다. [AttrGrid.tsx:67](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/AttrGrid.tsx:67) · [AttrGrid.tsx:107](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f08/apps/web/src/pages/model/grid/AttrGrid.tsx:107)

`git show --format= --check c08f65dd` 종료 코드 0. 변경분과 관련 사양을 정적으로 검토했으며 테스트는 실행하지 않았습니다.