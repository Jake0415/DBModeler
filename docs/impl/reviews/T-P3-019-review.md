치명 0 · 높음 5 · 중간 4 · 낮음 1
`outcome: failed` · T-P3-019 첫 리뷰 · `fdae2966`

- **TP3019-01 높음 · `docs/ux/mockups/dictionary.html:659`** — 문제는 줄 중간 `//`가 후보 선택, 라디오 갱신, `susHold` 해제를 모두 주석 처리한다는 점입니다. 의심 후보를 눌러도 약어가 비어 있어 바구니에 담을 수 없습니다. 근거는 MD-06과 `BH-dictionary-220`입니다. 주석을 독립 줄로 옮기고 후보 확인 후 담기까지 검증하세요.
- **TP3019-02 높음 · `docs/ux/mockups/model.html:2191`** — `spreadKey()`는 보기 전환 때만 확인합니다. 통합 보기에서 속성명을 고쳐도 `render()`는 재측정을 예약하지 않습니다. 근거는 28 §7-1과 `BH-model-538`입니다. 통합 보기의 편집 렌더 경로에서 키 변경을 감지하세요.
- **TP3019-03 높음 · `docs/ux/mockups/assets/app.js:1792`** — 같은 이름의 활성 사전 항목만 있어도 연결로 간주하고 `e.st`만 있어도 신청 중으로 셉니다. `packages/rules/src/compliance.ts:117`은 용어 연결 ID와 `reqDoc`을 확인합니다. D-074의 MD-54 판정이 모델·홈·시스템·영역 배지·산출물에서 달라질 수 있습니다. 연결과 신청 판정을 rules의 데이터 의미에 맞추세요.
- **TP3019-04 높음 · `docs/ux/mockups/model.html:2187`** — 새 집계가 용어 미지정 엔터티를 세더라도 [미준수] 링크는 `comb`·`unreg` 속성만 찾습니다. `미준수 1`을 눌러도 ‘미준수 항목이 없습니다’가 나올 수 있습니다. 근거는 `BH-model-064`·`065`입니다. 이동 대상도 집계와 같은 판정으로 찾으세요.
- **TP3019-05 높음 · `docs/ux/mockups/assets/app.js:990`** — 페이지 초기화보다 먼저 실행되는 공통 범위 검사에 `scope`가 빠져 기존 역할 요청 403으로 이동합니다. `BH-error-022`의 예시 URL도 기본 계정이 이미 담당하는 RQMS를 사용해 요청 양식이 미리 채워지지 않습니다. R-11의 공통 진입 경로와 실제 범위 밖 계정으로 확인하고, 모델 주소의 첫 영역 이동 결정(D-084 §①)도 반영하세요.
- **TP3019-06 중간 · `docs/ux/mockups/model.html:2936`** — PK가 없는 자식은 고쳤지만, PK가 FK의 일부인 경우에도 `every()`가 UK를 생략합니다. `BH-model-194`는 컬럼 집합이 정확히 일치할 때, 관계 시나리오 §1은 식별 1:1일 때만 예외를 둡니다. 두 조건을 코드와 동작 목록에 일치시키세요.
- **TP3019-07 중간 · `docs/ux/mockups/assets/app.js:2727`** — 분류 신청 안내는 `dict.request`와 일치합니다. 같은 줄의 ‘그룹은 DA · Admin’은 별도 권한인 `dict.group`의 DA 전용 규칙과 어긋납니다. `BH-dictionary-124`의 역할도 여전히 ‘모델러 · DA’로 적혀 있습니다. PERMS와 29-rbac-r2 F-39에 맞춰 각각 고치세요.
- **TP3019-08 중간 · `docs/ux/mockups/import-excel.html:416`** — 조회 전용의 올리기 영역은 숨겨집니다. 담당 범위 밖 업무 담당자가 미리보기까지 가면 ‘모델러가 담당 시스템에서만 가져올 수 있습니다’가 나옵니다. `model.edit`과 29-rbac-r2 F-541에 맞춰 담당 범위가 막힌 이유를 안내하고 `BH-import-excel-060`도 맞추세요.
- **TP3019-09 중간 · `docs/impl/trace/behaviors/approvals.json:2166`** — v1의 상세 링크·제출 사본 안내·비교 버튼 툴팁이 바뀌었지만 `BH-approvals-048`·`160`·`161`에 이전 기대가 남았습니다. 근거는 F-677과 `approvals.html:592`·`:594`·`:721`입니다. 세 행에 v1 문구를 반영하세요.
- **TP3019-10 낮음 · `docs/ux/03-erd-editor.md:54`** — 본문은 미니맵 자동 접힘을 760px 미만으로, 변경 기록과 `BH-model-237`은 900px 미만으로 명시합니다. 본문의 접힘 기준을 900px로 맞추세요.

변경된 UX 문서 4개의 변경 기록을 확인했습니다. 동작 JSON의 ID 2,530개에 중복이 없고 신규 6개는 `main`에 없었습니다. 변경 스크립트 11개는 구문 파싱을 통과했으며 TP3019-01은 구문상 유효한 주석으로 발생합니다. E2E는 실행하지 않았습니다. D-092 §6의 `erd.html`은 `model.html`로 이동하는 호환 주소이고 추출기는 `erd.json`을 읽을 수 있습니다. D-091에서 E2E를 제외한 `BH-model-237`은 900px 기준으로 재배정 검토가 필요합니다.

**E2E 기대가 바뀌는 BH id**

- 기존 단언을 갱신할 행은 `BH-dictionary-093`, `BH-import-excel-060`, `BH-ddl-001`, `BH-outputs-001`입니다. `BH-approvals-134`·`160`·`161`도 갱신 대상이며, 세 행은 직전 G6 기록에 실패가 있습니다.
- FE 반영 시 함께 대조할 행은 `BH-_shell-113`, `BH-approvals-048`·`076`, `BH-dictionary-124`·`192`·`193`, `BH-domain-groups-039`, `BH-model-002`·`064`·`065`·`076`·`127`·`194`·`393`입니다. `BH-model-104`는 제거된 동작의 면제 행입니다.

## 재리뷰 1 (dc7e80f3)
치명 0 · 높음 3 · 중간 0 · 낮음 0
T-P3-019 재리뷰 1 · `fdae2966..dc7e80f3` · outcome `failed`. 정적 검토를 수행했고 Playwright는 실행하지 않았습니다.

- **TP3019-R1-01 · 높음 · `docs/ux/mockups/model.html:2761`** — 승인된 엔터티 용어를 반영할 때 `e.reqDoc`를 지우면서 `e.term`을 남기지 않아 승인 직후 미준수로 바뀝니다. 표준 맞추기의 [반영]도 같은 경로를 탑니다. MD-54와 `BH-standardize-057`에 맞춰 승인된 용어 ID를 저장한 뒤 신청 표시를 정리하세요. `assets/app.js:2159`의 재판정 경로도 같습니다.
- **TP3019-R1-02 · 높음 · `docs/ux/mockups/assets/app.js:1802`** — 이전 버전에서 기관 엔터티 용어를 적용한 작업본은 해당 용어가 `DICT0`에 없으면 연결을 잃습니다. 기존 결재 사본은 `areaView`와 산출물에서 보정 없이 집계되어 같은 문제가 생깁니다. D-074와 `BH-model-064`에 맞춰 기존 적용 근거가 있는 연결을 작업본과 결재 사본의 읽기 경로에서 복원하세요.
- **TP3019-R1-03 · 높음 · `docs/ux/mockups/model.html:243`** — 공통 검사가 모델의 `area`를 넘겨도, 범위 밖 보관 영역은 초기 영역으로 선택되어 다시 403으로 갑니다. `snap`이 붙은 주소는 안내를 건너뛰고 문서 영역으로 반복 이동할 수 있습니다. D-084 §①과 `BH-model-001`에 맞춰 보관 영역 선택과 문서 이동 전에 조회 범위를 확인하고 첫 허용 영역에서 안내하세요.

- **TP3019-01 고쳐짐** — 후보 클릭 처리문이 실행되며 `add()`의 지역 변수 `have`가 이스케이프 함수 `ex`를 가리지 않습니다.
- **TP3019-02 고쳐짐** — 통합 보기에서 편집으로 `spreadKey()`가 바뀌면 배율을 다시 잽니다.
- **TP3019-03 남음** — 판정식의 연결 ID·`reqDoc` 우선순위는 `compliance.ts`와 일치합니다. 승인 반영과 기존 사본에서 연결이 빠집니다.
- **TP3019-04 고쳐짐** — 미준수 집계와 이동이 같은 엔터티·속성 판정을 씁니다.
- **TP3019-05 남음** — 공통 403의 `scope` 전달과 요청 폼 자동 채움은 연결됐습니다. 모델의 보관 영역·스냅샷 경로에 예외가 남습니다.
- **TP3019-09 고쳐짐** — v1 버튼·안내·툴팁이 결재 목업과 일치합니다.
- **followup 후보 · `docs/impl/trace/behaviors/error.json:285`** — `jung`은 RQMS 담당자는 아니지만 기관 전체 조회 계정입니다. 실제 범위 제한 계정으로 예시를 바꾸세요.

E2E 기대 변경 BH ID — `BH-model-001`, `BH-model-064`, `BH-model-065`, `BH-error-021`, `BH-error-022`, `BH-approvals-048`, `BH-approvals-160`, `BH-approvals-161`

## 재리뷰 2 (eac02859)

치명 0 · 높음 2 · 중간 0 · 낮음 0

- **TP3019-R2-01 · 높음 · `docs/ux/mockups/assets/app.js:1815`** — 승인 후 용어 이름이 바뀌면 현재 이름으로 조회하는 `entTermLink`가 승인된 ID를 찾지 못해도 신청 표시가 지워집니다. 옛 이름으로 새 용어가 등록되면 그 ID가 연결됩니다. **근거** MD-54 · BH-standardize-057. **제안** 승인 문서 항목 ID나 해당 문서의 사전 반영 이력으로 연결을 확정한 뒤 신청 표시를 지우세요.
- **TP3019-R2-02 · 높음 · `docs/ux/mockups/model.html:248`** — `area`가 범위 밖이고 `snap`의 문서 영역은 범위 안이면, 기존에는 문서 영역으로 이동했지만 수정 2에서는 `snap`을 지우고 작업본을 엽니다. **근거** BH-model-005 · 범위 안 `snap` 이동 유지 조건. **제안** 유효한 `snap`이 있으면 문서 영역의 조회 권한으로 이동 여부를 판단하세요.
- **TP3019-R1-01 남음** — 모델 열기와 `stdRejudge`가 같은 함수를 쓰고 [반영]도 모델 열기를 거치지만, 세 경로 모두 승인된 ID를 확정하지 못하는 경우가 남습니다.
- **TP3019-R1-02 고쳐짐** — 연결 칸이 없는 옛 작업본과 결재 사본을 같은 기준으로 판정합니다. 기존 연결은 `null`까지 보존하며 테이블명이 다른 동명 용어는 준수로 세지 않습니다.
- **TP3019-R1-03 남음** — 범위 밖 보관 영역과 범위 밖 사본은 첫 허용 영역으로 보내고 한 번 안내하지만, 범위 안 사본의 이동에 회귀가 생겼습니다.

`outcome: failed` · `dc7e80f3..eac02859` 정적 검토 · E2E 미실행  
E2E 기대 변경 BH ID — `BH-model-001`, `BH-model-064`, `BH-standardize-057`

### 조정자 판정
- 막는 실패 남음 → 수정 3(high, docs/impl/specs/T-P3-019-fix3.md).

## 재리뷰 3 (0eb0e7e0 · Sol high)

치명 0 · 높음 2 · 중간 0 · 낮음 0

- **TP3019-R3-01 · 높음 · `docs/ux/mockups/assets/app.js:1820`** 문제는 한 문서에서 엔터티 용어 A·B를 승인하고 A를 영구 삭제하면, A를 기다리던 엔터티에 남은 B의 ID를 저장하고 신청 표시를 지운다는 점입니다. 여러 후보가 있을 때도 `old[0]`을 변경 가능한 엔터티 이름과 비교하므로, 신청 후 이름이 바뀌면 다른 항목을 고를 수 있습니다. 근거는 수정 3 지시서 §1과 BH-standardize-057입니다. 신청 당시 문서 항목의 식별자로 연결을 확정하고, 확정할 수 없으면 신청 표시를 유지하세요.
- **TP3019-R3-02 · 높음 · `docs/ux/mockups/model.html:252`** 문제는 `area=A&snap=<B 문서>`에서 주소와 본문은 B로 바뀌어도, 먼저 그려진 모델 트리는 A를 `aria-current`로 표시한다는 점입니다. 근거는 `assets/app.js:3013`, `:3937`과 `12-model-tree-plan.md` §9.5입니다. 트리를 그리기 전에 조회 가능한 사본의 문서 영역을 확정하세요.

- **TP3019-R2-01 남음** — 모델 열기·`stdRejudge`·표준 맞추기 [반영]은 같은 정리 함수를 거칩니다. 이력이 없으면 신청 표시를 유지하지만, 후보 선택에 오연결이 남습니다.
- **TP3019-R2-02 고쳐짐** — 유효한 사본은 문서 영역의 조회 범위로 판단합니다. 범위 밖이면 첫 허용 영역으로 이동해 안내 한 번과 `snap` 제거를 수행합니다. 범위 밖 `area` 단독·보관 영역과 잘못된 `snap`의 기존 분기도 유지됩니다. 트리 표시는 R3-02에 기록했습니다.
- **followup 후보 · `docs/ux/mockups/standardize.html:484`** — [반영] 결과 토스트가 용어를 확정하지 못해 신청 표시가 남은 행도 적용 건수에 포함합니다.

`outcome: failed` · 재리뷰 2는 요청에 적힌 요지를 사용했습니다. 지정 diff와 사양을 정적으로 대조했으며 E2E는 실행하지 않았습니다.  
E2E 기대 변경 BH ID — `BH-model-001`, `BH-model-005`, `BH-standardize-057`

### 조정자 판정
- 높음 2(R2-01 남음 · R3-02 이번 수정의 회귀) → 막는 실패. 수정 3 뒤 원인 점검(D-092 덧붙임 8): 사양 모호 → 식별자 연결 규칙 확정 · 추정 규칙 삭제. 수정 4(high, specs/T-P3-019-fix4.md).

## 재리뷰 4 (8940b427 · Sol high)

치명 0 · 높음 3 · 중간 0 · 낮음 0

- **TP3019-R4-01 · 높음** — 표준 맞추기에서 이름과 약어가 같은 테이블명 행과 속성 행을 함께 신청하면 수정 4부터 두 항목이 만들어집니다. BH-standardize-042는 한 항목을 요구하며, 승인 반영에서는 두 유형이 같은 사전 키를 써 두 번째 항목이 실패합니다. 신청 항목을 합칠 때 엔터티의 `ent`도 보존하세요. [standardize.html:453](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/standardize.html:453)
- **TP3019-R4-02 · 높음** — 승인 띠를 연 뒤 모델에서 신청 반영을 실행 취소하면, 이름이 같은 행은 재검토를 통과하고 `reqDoc`이 없어도 적용 건수에 들어갑니다. BH-standardize-057에 맞춰 모델에서 실제 연결이 완료된 행으로 토스트 건수를 계산하세요. [standardize.html:488](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/standardize.html:488)
- **TP3019-R4-03 · 높음** — 조회 가능한 보관 영역 B의 사본을 `area=A&snap=<B 문서>`로 열면, 현재 영역 값은 B가 되지만 트리 목록에서 B를 빼므로 `aria-current`가 사라집니다. BH-model-005와 트리 계획 §9.5에 맞춰 트리를 그리기 전에 조회 가능한 사본 영역을 트리 목록에도 반영하세요. [app.js:3021](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/assets/app.js:3021)

- **TP3019-R3-01 남음** — 세 경로가 같은 `ent → termId` 정리 함수를 사용하며, 이 함수는 삭제된 용어나 식별자가 빠진 승인 문서의 신청 표시를 유지합니다. 시드는 `ent`를 기록하지만, 신청 묶음과 적용 집계에 위 지적이 남습니다.
- **TP3019-R3-02 남음** — 같은 시스템의 활성 B에는 `aria-current`가 표시됩니다. 범위 밖 영역과 잘못된 `snap`의 기존 분기는 유지되며, 조회 가능한 보관 B에는 위 지적이 남습니다.
- **followup 후보** — 자동분석은 같은 제안명으로 행을 묶을 때 속성 행이 먼저면 일반 용어로 분류해, 함께 묶인 테이블명 행의 `ent`를 누락합니다. [term-wizard.html:680](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/term-wizard.html:680)
- **followup 후보** — `term` 필드가 없는 기존 작업본을 읽을 때 이름과 물리명으로 연결을 복원하는 경로가 신청 중 엔터티에도 적용됩니다. [app.js:1808](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/assets/app.js:1808)

`outcome: failed` · 지정 diff를 정적으로 검토했습니다. E2E는 실행하지 않았습니다.  
E2E 기대 변경 — `BH-model-001`, `BH-model-005`, `BH-standardize-057`

### 조정자 판정
- 높음 3(R4-01 이번 수정의 회귀 · R4-02 토스트 건수 남음 · R4-03 보관 영역 트리 남음) → 마지막 수정 5(high, specs/T-P3-019-fix5.md). 재리뷰 5 뒤 남는 것은 조정자 결정(채택 · 범위 축소). followup 후보 2 → F-883 · F-884.

## 재리뷰 5 (6d49452e · Sol high)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP3019-R4-01 고쳐짐** — 이름과 약어가 같은 테이블명·속성 행은 한 신청 항목으로 합쳐집니다. 테이블명 행이 있으면 엔터티 용어로 등록하고 `ent`를 보존해 승인 후 `termId`로 연결합니다. [standardize.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/standardize.html:455)
- **TP3019-R4-02 고쳐짐** — 승인 토스트는 연결 정리가 완료되거나 이미 해당 `termId`에 연결된 엔터티를 셉니다. 신청 반영을 실행 취소해 연결이 없는 엔터티는 적용 건수에서 빠집니다. [standardize.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/standardize.html:490)
- **TP3019-R4-03 고쳐짐** — 조회 가능한 보관 영역 B가 트리를 그리기 전에 목록에 들어가며, 펼친 트리와 접힌 레일에 `(보관)`과 `aria-current`가 표시됩니다. 잘못된 `snap`과 조회 범위 밖 분기도 확인했습니다. [app.js](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/assets/app.js:3019)
- **followup 후보 TP3019-R5-F01** — 신청 문서 제목은 중복을 합친 항목 수를 표시하지만, 모델 복귀 토스트의 ‘용어 신청 N건’은 기존 방식대로 선택 행 수를 표시합니다. `BH-standardize-042`의 신청 항목 수와 맞추려면 문서의 건수를 전달하면 됩니다. [standardize.html](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-019/docs/ux/mockups/standardize.html:466)

`outcome: succeeded` · 지정 diff를 정적으로 검토했습니다. 동작 목록과 변경 기록에서 세 수정 사항을 확인했습니다. E2E는 미실행입니다.  
E2E 기대 변경 — `BH-standardize-042`, `BH-standardize-057`, `BH-model-005`

### 조정자 판정
- 통과 → 병합 · trace:extract. R5-F01(모델 복귀 토스트 건수) → F-894.
