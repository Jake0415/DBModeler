치명 0 · 높음 2 · 중간 2 · 낮음 0

T-P2-G6F04 재리뷰 4 · `fe51a8f...dd3aa8a` · outcome `failed`

- **TPG6F04-R3-01 안 고쳐짐.** 이름을 먼저 바꿔도 불러온 이름을 조회하지만, 조회가 끝나기 전에 잠금이 확정되는 경로가 남아 있습니다. [DictGridPage.tsx:301](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:301) · [grid.ts:206](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:206)
- **TPG6F04-R3-02 고쳐짐.** 저장본의 `abbrT`와 `ld`를 그대로 복원합니다. 이미 잠긴 행은 잠금을 유지하고, 남은 `ld`는 단어 조회 경로에서 처리합니다. [DictGridPage.tsx:126](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:126)

### 막는 지적

- **[TPG6F04-R4-01] 높음(회귀) · `grid.ts:206`** — `고객/CUST` 용어를 불러와 단어 조회가 진행 중일 때 단어 탭에 `고객`을 약어 없이 입력하면, 분해 결과에서 `고객`이 알려진 단어로 바뀝니다. 그 결과 조회 성공을 기다리지 않고 `CUST`와 `?`를 비교해 약어를 잠그고 `ld`를 지웁니다. 이후 조회가 성공해도 잠금이 유지됩니다. 규칙 1·2에 맞게 이미 시작한 불러온 이름의 조회가 성공할 때까지 미정을 유지해야 합니다. [grid.ts:175](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:175) · [DictGridPage.tsx:369](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:369)
- **[TPG6F04-R4-02] 높음(회귀) · `DictGridPage.tsx:372`** — `고객/CUST` 용어가 따라감으로 판별된 뒤 단어 탭의 `고객` 약어를 `CLIENT`로 바꾸면, 용어 행을 건드리지 않아도 용어 약어가 `CLIENT`로 바뀌어 행 서명이 달라집니다. `ld`를 지운 뒤에는 불러온 이름을 보존하는 조건이 적용되지 않습니다. 규칙 4에 맞게 판별 뒤에도 불러온 이름이 그대로인 동안 약어를 보존해야 합니다. [grid.ts:229](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:229) · [grid.ts:719](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:719)

### 참고

- **[TPG6F04-R4-03] 중간 · `DictGridPage.tsx:837`** — 기존 경로에서 약어 칸에 같은 값을 한 칸으로 붙여넣으면 표 붙여넣기 처리를 통과하고 값 변화도 없어 잠금이 기록되지 않습니다. 값이 바뀌는 입력과 여러 칸 붙여넣기는 `ld`를 지우며, 늦은 판별 결과는 이를 확인합니다. [DictGridPage.tsx:370](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:370) · [DictGridPage.tsx:837](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:837)
- **[TPG6F04-R4-04] 중간 · `DictGridPage.tsx:314`** — 단어 검색이 빠르게 실패하면 요청 표시가 지워져, 다음 표 입력마다 같은 검색어 묶음을 다시 요청할 수 있습니다. 실패 응답만으로는 재렌더링이 생기지 않습니다. 재시도 간격을 두면 입력마다 요청이 반복되는 경로를 막을 수 있습니다. [DictGridPage.tsx:314](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:314) · [DictGridPage.tsx:345](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:345)

복제 행은 원본의 `ld`를 복사하며, 판별 효과는 두 행을 각각 처리합니다. 수정 3 시험의 기대값 두 건은 조정자 규칙 1·5와 일치합니다. R3-04 시험은 정상 50건에서 51건으로 바뀔 때 표시 행 50개, 전체 건수, ‘더 있음’ 안내를 직접 단언합니다. [DictGridPage.tsx:965](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:965) · [dict-grid-fix3.test.ts:141](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/test/dict-grid-fix3.test.ts:141) · [dict-grid-fix4.test.ts:263](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/test/dict-grid-fix4.test.ts:263)

지정된 네 파일을 정적으로 검토했습니다. `git diff --check`는 종료 코드 0이며, 시험은 실행하지 않았습니다.