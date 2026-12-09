치명 1 · 높음 3 · 중간 2 · 낮음 0

T-P2-G6F26 · `fedcd906` · `be12fd58` · outcome `failed`

**[TPG6F26-01] 치명 · `packages/rules/src/judge-sig.ts:20`**  
문제 — `sig`는 원본 값을 담은 JSON 문자열입니다. 속성의 `req` 표시와 엔터티의 `reqDoc`가 그대로 들어가, API가 열람 권한을 확인해 `doc`를 생략해도 신청 문서 ID가 응답에 남습니다. 이전 투영에 남은 연결도 노출됩니다.  
근거 — `StdAlignRow.doc` 계약과 F-740은 열람할 수 있는 신청 문서만 노출하도록 요구합니다. [계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/packages/api-client/contract/fragments/std-align.openapi.json:2232) · [목록 응답](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/api/src/std-align/std-align.service.ts:136)  
제안 — 지문 비교에 원문 문서 ID를 노출하지 않는 방식을 사용하고, 열람 불가 응답 전체에서 ID가 빠지는지 검증합니다.

**[TPG6F26-02] 높음 · `apps/worker/src/judge/rows.ts:72`**  
문제 — 서로 다른 엔터티에 같은 속성 ID가 있으면 마지막 판정을 두 행에 붙이고 각각의 지문을 저장 대상으로 만듭니다. 같은 묶음의 INSERT는 기본 키 충돌로 실패합니다. 화면도 ID만으로 지문과 판정을 조회해 두 행을 구분할 수 없습니다.  
근거 — 모델은 엔터티 간 동일 속성 ID를 허용합니다. 작업 지시서 §1·3·4는 같은 행의 입력과 판정이 대응해야 한다고 명시합니다. [문서 규칙](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/packages/model-doc/src/std-marks.ts:84) · [DB 기본 키](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/packages/db/src/schema-judge.ts:147) · [화면 지문](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/gridModel.ts:37)  
제안 — 판정과 화면 조회에 엔터티·속성 복합 식별자를 적용하거나, 현재 저장 키로 구분할 수 없는 행의 처리 규칙을 정하고 통합 시험으로 검증합니다.

**[TPG6F26-03] 높음 · `apps/web/src/pages/model/grid/gridModel.ts:38`**  
문제 — 이전 제출·확정 사본의 `body.extra`는 worker 판정에 병합되지만, 화면은 사본을 Y.Doc으로 복원할 때 그 값을 잃습니다. 기존 통합 시험의 `j4`처럼 `s`와 `reqDoc`가 `body.extra`에만 있으면 새 투영을 조회해도 지문이 일치하지 않습니다.  
근거 — 작업 지시서 §1·4의 동일 입력 요구와 기존 사본 호환 경로입니다. [worker 병합](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/worker/src/judge/context.ts:25) · [화면 복원](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/packages/model-doc/src/snapshot.ts:160) · [기존 통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/worker/test/integration/judge.test.ts:407)  
제안 — 화면도 사본의 `extra`를 같은 우선순위로 병합하고, 기존 사본에서 서버와 화면의 지문이 일치하는지 검증합니다.

**[TPG6F26-04] 높음 · `apps/web/src/pages/model/grid/AttrGrid.tsx:114`**  
문제 — 지문 불일치로 재조회하던 중 빈 목록이나 목록 조회 실패가 한 번 오면 `jd`가 사라지고 대기 키가 비워집니다. 재조회는 상한 전에 중단되고 포커스도 재개하지 못합니다.  
근거 — 작업 지시서 §4와 G6F08 R3-03의 대기 유지·재조회 조건입니다. [빈 목록·실패 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/AttrGrid.tsx:84) · [재조회·포커스](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/AttrGrid.tsx:114)  
제안 — 빈 목록과 일시 실패에도 대기 상태와 시도 횟수를 유지하고, 다음 응답에서 판정이 수용되는 흐름을 화면 시험에 추가합니다.

**[TPG6F26-05] 중간 · `apps/web/src/pages/model/grid/AttrGrid.tsx:121`**  
문제 — 최초 응답에서 불일치를 발견하면 그 응답도 재조회 횟수에 들어갑니다. 기존 시험은 `pollNext`만 호출해 실제 요청 수 차이를 잡지 못합니다.  
근거 — 작업 지시서 §4의 재조회 상한과 [상한 단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/test/model-g6f08-units.test.ts:377).  
제안 — 대기 시작 이후에 완료된 재조회만 세고 실제 요청 수를 검증합니다.

**[TPG6F26-06] 중간 · `apps/worker/src/judge/build.ts:221`**  
문제 — 판 4에서 5로 올리는 재구축이 실패하면 `markJudgeHead`의 규칙 판 일치 조건 때문에 `failed`가 기록되지 않습니다. 이전 투영은 트랜잭션 롤백으로 보존되고 다음 훑기가 재예약하지만, API 머리에는 실패가 드러나지 않습니다.  
근거 — [실패 기록](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/worker/src/judge/build.ts:217) · [규칙 판 일치 조건](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/packages/db/src/judge-store.ts:245)  
제안 — 기존 투영을 보존하면서 판 올림 실패를 표시할 수 있도록 하고 실패 후 재시도를 검증합니다.

정적 검증에서 `git diff --check` 종료 코드 0을 확인했습니다. 0021은 nullable `sig text` 두 칸만 추가하며 기존 null은 응답에서 생략합니다. 판 4 → 5는 버전마다 전체 판정과 투영 교체를 수행합니다. 계약 조각과 생성물의 `sig` 타입·설명·선택 여부는 일치했고, OpenAPI 경로·권한 목록은 바뀌지 않았습니다. 읽기 전용 범위에 따라 생성 명령과 테스트는 실행하지 않았습니다.