역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12b-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12b-fix1.md(**조정자 판정 표 — 03은 구현(403)을 그대로 두고 계약 조각을 맞춤, 04는 넘김**), 설계 docs/arch/01-backend-architecture-v1.md §13.2
작업: T-P2-G6F12b 재리뷰 1 — 수정 커밋 `1796fab0`만 본다(`git show 1796fab0` — apps/api/src/model-versions/area-work.sql.ts · work-state.ts · model-work-contract.ts · catalog/catalog.service.ts · openapi/openapi.json · test/integration/model-work.test.ts · test/openapi.test.ts, packages/api-client/contract/fragments/model-work.openapi.json). main 받기 커밋 `ad567a0c`는 **생성물 충돌 풀이만** 본다(packages/api-client/src/generated/index.ts · operations.gen.ts — 손으로 고친 흔적 없이 명령으로 다시 만든 결과인지). worktree t-p2-g6f12b.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 3건(TPG6F12B-01 · 02 · 03)이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- TPG6F12B-04(감사 시스템 코드)는 followups(F-718)이니 다시 적지 않는다.
## 중점
- **01**(area-work.sql.ts 81 ~ 87 `areaWorkFields` · work-state.ts 51 `HIDDEN_AREA_WORK` · catalog.service.ts 353 ~ 363 `areasOut`): 호출자의 `model.view` 범위를 **읽기 전에** 판정하는지(볼 수 없는 영역의 작업본 · 확정본 · 제출 사본을 아예 읽지 않음), 목록 · 한 건 · 만들기 · 고치기(바뀐 것 없음 포함) 네 응답이 **이 함수 하나**를 지나는지(따로 계산하는 응답이 남았는지), 볼 수 없을 때 `tables 0 · ownerName null · reviewStep null · submittedAt null · version.work null`이 나가는지. 판정에 쓰는 ‘호출자’가 요청의 인증 계정인지(트랜잭션 · 세션 변수에서 읽는다면 다른 계정 값이 섞이는 길). `version`의 `ver · state · baseVer · rev`와 `owner`(id)는 전부터 있던 영역 칸이라 그대로 나간다 — 조정자가 받음(지적하지 않는다).
- **02**(area-work.sql.ts 40 ~ 48 `baseSnaps` · 58 ~ 77 `storedWorkTables` · 96 ~ 106): 체크포인트 · 갱신이 없는 작업 버전을 세는 기준이 collab이 처음 열 때 쓰는 기준(apps/collab — `store.baseSnapshot`: base_ver, 없으면 그보다 앞선 마지막 확정 버전)과 **같은 규칙**인지, 그 기준 확정본에도 01의 열람 판정이 걸리는지(볼 수 없는 확정본 수가 새는 길 — 있으면 치명), 기준이 없으면 0. 질의 수가 영역 수와 무관한지(영역마다 도는 질의가 새로 생겼는지).
- **03**(model-work.openapi.json `modelVersionsSetWork` — 설명 16 · 403 응답 156 · 404 응답 198): 조각이 구현(지운 · 없는 영역 403 FORBIDDEN_SCOPE · 없는 버전 404)과 일치하는지, **이 한 연산 밖의 조각 변경이 없는지**(있으면 막는 실패 — packages/*는 계약 담당 범위, 이번은 허용 예외 한 건). 생성물이 조각과 맞는지.
- **회귀**: 기존 통합 16건의 기대값이 그대로인지(시험 파일 변경이 더하기뿐인지), openapi.test.ts의 라우트 수 72가 main 받기로 생긴 값인지.
- **시험**(model-work.test.ts 새 4건): 범위 밖 Admin의 POST · PATCH(바꿈 · 안 바꿈)가 실제로 엔터티가 있는 작업본 · 확정본을 둔 영역에서 ‘볼 수 없을 때’ 값을 단언하는지(엔터티가 0이라 항상 통과하는 시험이 아닌지), 02 시험이 v2에 본문을 넣지 않은 상태를 단언하는지.
- 조정자가 아는 것(지적하지 않음 — followups로 올림): 조각의 `WorkSetDenyReason` 스키마 설명에 ‘deleted(지운 영역)는 404 NOT_FOUND’ 문장이 남음(연산 밖 — 계약 담당 몫) · 통합 전체는 이 브랜치에서 돌리지 않음(병합 G4에서 돌림) · 범위 밖 Admin의 목록 · 상세 GET은 기존 규칙대로 403 · 알림 통로 · collab 자동 기록(F-716).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F12B-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
