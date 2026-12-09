치명 1 · 높음 5 · 중간 2 · 낮음 0

[TPG6F15-01] **치명** · [approvals.openapi.json:1347](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f15/packages/api-client/contract/fragments/approvals.openapi.json:1347)  
문제 — 의견만 남긴 사람도 이후 결재선에서 빠졌을 때 문서를 계속 열람할 수 있습니다. 기존 상세와 목록은 작성자가 일치하는 모든 이력 행을 결재 참여로 인정합니다.  
근거 — 설계 §13.2, 목업 `approvals.html:699,773`은 의견을 `d.comments`에 저장하고, 열람 판정은 `d.hist`를 봅니다(`assets/app.js:1679`). 현행 BE도 `access.ts:171`, `approvals.sql.ts:31`에서 act를 가리지 않습니다.  
제안 — G6F16 계약에 `comment`를 상세·목록의 결재 참여 판정에서 제외하도록 명시하고, 의견 작성 후 결재선 권한이 회수된 경우 상세 404와 목록 제외를 확인합니다.

[TPG6F15-02] **높음** · `approvals.openapi.json:2802`  
문제 — `impact.use`에는 범위 필터가 있지만 용어 삭제의 `impact.warn`에도 작업본·결재 중·확정본 건수가 들어갈 수 있습니다. 이 건수에 동일한 제한이 없습니다.  
근거 — 설계 §13.2는 집계에도 열람 필터를 요구합니다. 목업 `approvals.html:494`가 쓰는 `termImpact`는 세 건수를 따로 계산합니다(`assets/app.js:685–689`).  
제안 — 경고의 각 집계에도 영역과 문서의 열람 판정을 적용하도록 계약에 명시합니다.

[TPG6F15-03] **높음** · `approvals.openapi.json:3064`  
문제 — `recheck`는 상세 문서의 열람만 확인합니다. 재검사 문구에 다른 진행 중 신청번호가 들어갈 때 그 문서의 열람 범위를 적용한다는 규칙이 없습니다.  
근거 — 설계 §13.2, `dict-check.ts:330–332`. 기존 검사 문맥은 이 경우 `canUserSeeDoc`으로 번호를 가립니다(`dict-check.ctx.ts:194–200`).  
제안 — 다른 문서를 참조하는 검사 결과에도 같은 판정을 적용하고, 숨겨진 신청은 번호 없는 문구로 반환하도록 명시합니다.

[TPG6F15-04] **높음** · `approvals.openapi.json:2308`  
문제 — `actions.approve=false`만으로는 자기 승인 차단 사유를 결정할 수 없습니다. DA 승인 권한이 없는 신청자나 이미 끝난 문서에도 정책 또는 최종 승인자 유무를 노출할 수 있습니다.  
근거 — BH-approvals-108, `access.ts:88–91`, `approval-flow.ts:156–172`. 전이 규칙은 진행 상태·현재 단계·행위자 권한을 확인한 뒤 자기 승인 조건을 판단합니다.  
제안 — 진행 중인 DA 단계에서 해당 자기 승인 조건만 승인 가능 여부를 바꾸는 경우에 사유를 반환하도록 명시합니다.

[TPG6F15-05] **높음** · `approvals.openapi.json:3064`  
문제 — 모델 상세는 현재 검수 기준을 사용하면서 실제 승인과 같은 판정이라고 약속합니다. 현행 승인은 제출 사본의 `check_ver`를 사용하므로 두 기준이 달라질 때 계약을 동시에 만족할 수 없습니다.  
근거 — BH-approvals-086과 목업 `approvals.html:462–468`은 현재 기준으로 표시합니다. `model-effects.ts:61–76`은 승인 시 제출 기준을 선택하고, 제출 사본이 없는 구문서도 별도로 처리합니다.  
제안 — 조회와 승인 각각에 적용할 기준을 명시하고, 구문서의 재검사 생략 조건을 적습니다. `recheck`를 반환할 때는 문서 유형에 맞는 `items` 또는 `model` 하나를 요구합니다.

[TPG6F15-06] **높음** · `approvals.openapi.json:2086`  
문제 — 모델 목록의 `n`을 `diffCount.total`로 정해 목업의 건수와 다른 값이 표시됩니다.  
근거 — BH-approvals-023, `approvals.html:272`는 `d.n`을 표시하고 `model.html:1524`는 모델 신청의 `n`에 엔터티 수 `E.length`를 저장합니다.  
제안 — 목록·상세의 `n`을 제출 모델의 엔터티 수로 정의하고, 상세의 변경 건수에는 `diffCount`를 사용합니다.

[TPG6F15-07] **중간** · `approvals.openapi.json:2359`  
문제 — `handledAny`가 승인·반려·항목 반려만 세므로 회수나 재검사 실패 이력만 있는 계정은 목업과 다른 빈 대기함 문구를 받습니다.  
근거 — `approvals.html:273`은 작성자가 일치하는 `d.hist` 행을 act 구분 없이 확인합니다. 재검사 실패와 회수도 이력에 추가합니다(`:895–899,945`).  
제안 — 목업의 이력 범위에 맞추고, BE가 별도로 저장하는 `submit`과 `comment`의 제외를 명시합니다.

[TPG6F15-08] **중간** · `approvals.openapi.json:3095` · `packages/domain/src/approval.ts:48`  
문제 — 스키마의 `maxLength`는 유니코드 코드 포인트를 세고 도메인 함수는 UTF-16 코드 단위를 셉니다. 이모지 경계에서 판정이 달라지며, 현재 함수는 PostgreSQL 텍스트에 저장할 수 없는 NUL도 허용합니다.  
근거 — 목업 `approvals.html:732,769`의 `maxlength`·`trim`, 기존 입력 처리 `approvals-input.ts:29–35`.  
제안 — 목업의 길이 기준과 NUL 거절을 계약과 함수에 함께 반영하고, 400 예시와 경계 시험을 맞춥니다.

**결과 `failed`.** 지정된 20개 파일을 정적으로 검토했습니다. 0018의 기존 행·열 보존, 스냅숏·저널 연결, 되돌리기 SQL과 실제 PostgreSQL을 사용하는 시험 구성을 확인했습니다. 추가 응답 필드는 선택 사항이며 공개된 스키마 사본은 조각과 일치했습니다. `PENDING_OPS`에 남은 경로가 내보낸 문서에 생기면 대조 시험이 실패합니다. 컨트롤러·서비스·PERMS·권한표 변경은 없습니다.

`finalN`은 목업의 기관 담당자 수 표시에 필요하며 이름·계정을 싣지 않습니다. `pendingMine`은 목업의 내 신청 배지에 대응합니다. 모델 문서 의견 409, 200자 상한, 멱등 키 없이 제출마다 의견 한 행을 남기는 동작은 목업과 맞습니다. `CheckProblem` 모양과 `rulesVer`도 기존 검사 출력과 화면 표시에 대응합니다. 요청 범위에 따라 DB 시험과 생성물 재생성은 실행하지 않았습니다.