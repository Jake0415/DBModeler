역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F16.md(## 할 일 1 ~ 11 · ## 권한 영향), 계약 조각 packages/api-client/contract/fragments/의 결재 · 사전 조각(G6F15가 넣은 칸 — 계약 = 사양), packages/rules의 결재 판정(selfApprovalHasFinal · canUserAct) · domain의 isApprPartAct · APPR_PART_ACTS · apprCommentText
작업: T-P2-G6F16 리뷰 — worktree t-p2-g6f16. **커밋 `e6e141ec` 하나**(`git diff 9dff09ba..e6e141ec` — 20파일: apps/api/src/approvals/* · apps/api/src/dict/{dict.service · dict-usage · dict-check.ctx}.ts · apps/api/openapi/openapi.json · apps/worker/src/judge/notify.ts + 시험).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **열람 경계(1 · 2 · 6 · 7)**: ‘처리한 적 있음’을 `APPR_PART_ACTS`(의견 제외)로 좁혔는지 — 의견만 남기고 권한을 잃은 계정이 상세 · 4개 box 목록 · 의견에서 모두 빠지는지(404), 승인한 계정은 계속 보는지. 의견 POST의 판정 순서(404 → 401/403 → 409 → 400)가 볼 수 없는 문서의 존재를 드러내지 않는지(검증 오류가 404보다 먼저 나가는 길). `handledAny` · 사전 검색 `pendingDoc` 번호 · `use` · 상세 `impact`가 열람 판정을 통과한 문서 · 버전만 세는지(못 보는 문서 번호 · 수가 새면 치명).
- **approveBlock(4)**: 실행 쪽 403과 **같은 함수**로 정해지는지(화면 표시와 실제 거절이 갈리는 길), `no_final`은 `selfApprovalHasFinal`이 false일 때만인지.
- **recheck(3 · 8)**: 사전 = 서버 안 신청 검사(자기 문서 제외 · 반려 항목 제외)를 그대로 쓰는지(규칙을 새로 만들지 않았는지), 모델 = 제출 사본 + 오늘 기준. 최종 단계 · DA 단계 재검사 실패 → 승인 취소 + 이력 `recheck_fail`(라벨 domain) · `final_unassigned`(결재자 0명) 이력 + 감사. 상세마다 계산하는 비용(문서 항목 수 · 사본 크기에 따른 질의 수 — 항목마다 도는 질의가 생겼는지; 크기 조정 자체는 F-697로 넘겨 지적하지 않음).
- **F-704(10, 높음이었던 것)**: 사전 문서가 끝날 때(회수 · 반려 · 승인) · 항목 반려 때 머리를 **같은 트랜잭션에서** stale로 바꾸는지. worker와 같은 권고 잠금을 쓰면서 **잠금 순서가 거꾸로인 길**(결재 쓰기가 문서 행 FOR UPDATE 뒤 권고 잠금, worker는 권고 잠금 뒤 문서 행 — 교착), 롤백되면 stale도 되돌아가는지, pg_notify가 커밋 뒤에만 나가는지.
- **warnAtSubmit 결함 수정(5)**: apply.service가 최종 반영 때 doc_items.after를 다시 쓰면서 warnAtSubmit을 남기게 한 것이 반영 결과(사전 행 · 변경 이력 after)에 섞이지 않는지.
- **계약 일치(11 · 전체)**: 새 칸 · 오류 코드가 조각과 맞는지(의견 오류 코드 — 작업자가 VALIDATION_MALFORMED · VALIDATION_REQUIRED_INPUT으로 정함, 조각 x-errors 범위 안인지), approvals-contract.ts · openapi.json이 손이 아닌 생성으로 맞춰졌는지.
- **시험**: 고친 옛 기대값 2파일(integration/approvals-g6f11 · dict.check-context)이 계약 G6F15 칸 도입 때문에 바뀐 것뿐인지(기대를 약하게 만든 곳 — 단언 삭제 · skip). 새 통합 13건이 결과(응답 칸 · 상태 코드 · 이력 행 · 머리 상태)를 단언하는지, F-704 시험이 실제 worker 경로를 타는지.
- 조정자가 아는 것(지적하지 않음): 9번 area(계약에 칸 없음 — 조정자가 followups로) · 합격 E2E 107 · 114 · 115 · 118 미실행(메모리) · apps/web 타입 오류 62건(이 브랜치가 main의 픽스처 복구 전이라 생긴 것 — 병합 때 사라짐) · 상세 응답 크기(F-697) · 실행 취소 · 재추가(P3).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 50줄 이내(접두 TPG6F16-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
