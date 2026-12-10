
## 리뷰 1 (gpt-6.2-sol · medium, `git diff 3ad8a774..3d1ddeab`)

치명 0 · 높음 5 · 중간 4 · 낮음 0

- **TP3101-01 높음 · `packages/rules/src/dict-batch.ts:290`** — 같은 ID의 변경 신청이 진행 중이어도 `checkItem`은 기존 항목에 대한 변경 예약을 검사하지 않아 행이 `chg`로 남습니다. 근거는 목업 `excel-import.html:371`과 왕복 설계 E2입니다. 항목 ID로 예약을 확인하고, 보류 해제용 문서 ID와 권한에 따라 표시할 신청번호를 분리하세요.
- **TP3101-02 높음 · `packages/rules/src/dict-batch.ts:291`** — 대체 분해 후보를 고르면 엑셀 판정은 `naming.compose` 오류를 건너뛰지만 결재 재검사는 같은 약어를 막을 수 있습니다. 근거는 MD-09와 설계 §13.4입니다. 선택한 분해를 결재 입력까지 전달하고 공용 검사에서 검증하세요.
- **TP3101-03 높음 · `packages/rules/src/dict-batch.ts:451`** — V2 파일과 현재 V3 값을 병합해도 신청에 V2가 전달되어 결재의 버전 검사에서 거절됩니다. 근거는 왕복 설계 E2와 `approvals.service.ts:489`입니다. 기준본 버전과 신청에 쓰는 현재 버전을 따로 유지하세요.
- **TP3101-04 높음 · `packages/api-client/contract/fragments/dict-batch.openapi.json:1891`** — 제출 계약은 묶음당 문서 한 건과 `batch_part=0`을 고정하지만 목업 `excel-import.html:957`은 코드 그룹마다 결재 문서 한 건을 표시합니다. 코드 그룹별 문서 생성과 부분 번호를 계약에 명시하세요.
- **TP3101-05 높음 · `packages/rules/src/dict-batch.ts:321`, `:439`** — 동일 ID가 반복되거나 코드값이 한 그룹에 몰리면 행마다 누적 배열을 복사해 처리량이 제곱으로 늘어납니다. 근거는 T-P3-101의 10만 행 요구입니다. ID별 건수와 대표 행을 기록하고, 코드 그룹 배열에는 행을 제자리에서 추가하세요.
- **TP3101-06 중간 · `packages/api-client/src/fetch.ts:106`** — F-435의 `api.call`은 생성된 객체 본문 타입을 요구해 `ModelImportsUploadData`에 `FormData`를 넘길 수 없습니다. 추가 시험은 `request`만 호출합니다. multipart 연산의 호출 타입을 보강하고 `api.call` 경로를 검증하세요.
- **TP3101-07 중간 · `packages/domain/src/intake.ts:167`** — F-418의 데이터 행 기준을 공용 함수로 정의했지만 `apps/worker/src/intake/xlsx-reader.ts:225`는 머리글을 포함해 비교합니다. 정의서 읽기 경로에도 적용하고 머리글 1행과 데이터 100,000행의 경계를 검증하세요.
- **TP3101-08 중간 · `packages/api-client/contract/fragments/model-imports.openapi.json:1961`** — F-386 설명과 예시는 `gate=blocked`에 `whole`을 싣지만 서버는 `gate`만 반환합니다. `model-imports.service.ts:341`에 맞춰 응답 예시를 수정하세요.
- **TP3101-09 중간 · `packages/api-client/contract/fragments/dict-batch.openapi.json:2199`** — `DICT_BATCH_CHANGED` 예시는 정책 버전 또는 사전 변경을 알려 주고 새로고침을 안내하는 목업 1012행의 문구를 반영하지 않습니다. 두 경우의 예시를 `dictBatchStale`과 맞추세요.

결과 `failed`. 지정 커밋 범위를 정적으로 검토했고 `git diff --check`를 통과했습니다. 시험은 실행하지 않았습니다.

### 조정자 판정
- 막는 실패 4: TP3101-01 · 02 · 03 · 05 → 수정 1(medium).
- TP3101-04 방향 정정: 목업 excel-import.html 957은 ‘결재 항목 n건 — 코드 그룹 하나가 결재 항목 하나’ — 문서 여러 건이 아니라 **한 문서 안 항목 = 코드 그룹 하나**. 계약 · 신청 계획이 그렇게 만드는지 확인하고 아니면 고침(수정 1에 포함). batch_part는 그대로.
- 중간 06 ~ 09 → followups F-976 ~ F-979.

## 재리뷰 1 (gpt-6.2-sol · medium, `git diff 3d1ddeab..ae643678`)

치명 0 · 높음 1 · 중간 0 · 낮음 0
- TP3101-01 고쳐짐. `ctx.edits`에 같은 항목의 변경 예약이 있으면 `waitDiff`로 판정하고, 열람용 `doc`과 보류 해제용 `waitDoc`을 분리합니다.
- TP3101-02 남음. **[TP3101-R1-01] 높음 · `apps/api/src/dict/dict-check.ctx.ts:44`** — 문제는 `toCheckItem`이 `parts`를 검사 입력에 복사하지 않아 결재 재검사가 기본 분해로 돌아가는 점입니다. 근거는 MD-09와 `item-check.port.ts:40`입니다. 제안은 `parts`를 변환 결과에 전달하고 목업의 두 번째 후보로 결재 재검사를 검증하는 것입니다.
- TP3101-03 고쳐짐. 기준본은 `itemVer`, 변경·미사용 신청의 기대 버전은 `curVer`를 사용합니다.
- TP3101-04 고쳐짐. 한 문서 안에서 코드 그룹마다 결재 항목 하나를 만들고, 행 수와 항목 수가 다를 때 목업 1025와 같이 `(항목 m)`을 붙입니다. `batch_part`는 0입니다.
- TP3101-05 고쳐짐. ID별 처음 두 행을 보관하고 그룹에 `push`합니다. 10배 입력에 30배 미만을 요구하는 단언은 큰 제곱 시간 회귀를 감지하는 기준입니다.
- followup 후보 [TP3101-R1-02] `packages/rules/src/dict-batch.ts:245` — 기존 코드 그룹의 값 변경도 해당 코드 ID에 수정 예약이 있으면 보류하도록 검토합니다.
- followup 후보 [TP3101-R1-03] `packages/rules/test/dict-batch.test.ts:297` — 10만 행 시험에 저장된 코드값을 넣어 `Map` 조회 경로도 검증합니다.
- `outcome: failed`. 지정 diff의 정적 검토와 `git diff --check`를 마쳤으며, 시험은 실행하지 않았습니다.

### 조정자 판정
- **통과로 판정.** TP3101-R1-01(apps/api dict-check.ctx.ts toCheckItem parts 전달)은 계약 작업 범위(packages/*) 밖의 API 일이고, T-P3-103 지시서 할 일 4에 이미 배정돼 있다 — 엑셀 일괄 신청 경로는 103 전에는 없으므로 지금 병합해도 사용자 영향 없음. 103 리뷰에서 확인한다.
- R1-02 · R1-03 → F-993 · F-994.
