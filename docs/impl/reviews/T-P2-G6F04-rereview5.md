치명 0 · 높음 1 · 중간 0 · 낮음 0

T-P2-G6F04 재리뷰 5 · `dd3aa8a...1269255` · outcome `failed`

**TPG6F04-R4-01 고쳐짐.** 기존 `고객/CUST` 재현 경로에서는 단어 탭에 `고객`을 입력하거나 지워도 조회 성공 전까지 `ld`가 유지됩니다. 판별할 때는 약어가 빈 표 행을 제외하고, 약어가 있는 표 단어는 같은 이름의 사전 값보다 우선합니다. [grid.ts:202](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:202)

**[TPG6F04-R5-01] 높음(회귀) · grid.ts:216**

- **문제** — 표 단어 `고객번/CLNT`와 용어 `고객번호/CLNT_HO`를 함께 불러온 뒤, 사전 조회에서 `고객`·`번호`를 찾고 `호`만 실패하면 `ldKeys`가 비게 됩니다. 약어 비교는 `고객번`·`호`로 분해하므로 `CLNT_?`와 비교해 용어를 잠그고 `ld`를 지웁니다. 이후 `호/HO` 조회가 성공해도 잠금이 남습니다. [grid.ts:216](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/grid.ts:216) · [DictGridPage.tsx:371](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f04/apps/web/src/pages/dict-grid/DictGridPage.tsx:371)
- **근거** — 수정 4에서는 조회 완료 판정과 약어 비교에 같은 분해 결과를 써서 `호`가 실패하면 미정을 유지했습니다. 수정 4 잠금 규칙 1·2는 불러온 이름의 조회가 성공한 뒤에 판별하도록 요구합니다. [수정 4 지시서](/D:/project/DBModeler/docs/impl/specs/T-P2-G6F04-fix4.md:13)
- **제안** — 약어 비교에 필요한 조각의 조회가 실패하면 미정을 유지하고, 해당 조각만 실패했다가 성공하는 화면 시험을 추가합니다.

수정 5 시험 1·2·4는 화면에서 조회 응답을 보류한 상태와 성공 이후를 각각 단언합니다. 시험 5의 제목과 단언은 목업 426~429행의 동작과 일치합니다. 수정 3·4 시험 파일과 세대·표시 상한·저장본 복원 코드는 변경분에 없습니다. `git diff --check`는 종료 코드 0이었으며, 위 회귀는 코드로 추적했습니다. 시험은 실행하지 않았습니다.