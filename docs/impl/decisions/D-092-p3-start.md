# D-092 — P3 시작: 작업 나눔 · 확인 항목 결정 (2026-12-10, 조정자 · 위임 모드)

## 배경
- P2 G6 2회차 뒤 P3(W1 마무리, 설계 B2)로 넘어간다. 작업 나눔: [p3-task-list.md](../p3-task-list.md) — 작업 78(G6 남은 실패 023 ~ 026 포함, 계약 13 · 공동 편집 4 · BE 15 · FE 26 · UX 1 · QA 11 · 역할 시나리오 3 · 권한 감사 1), P3 추적 893행 = 배정 877 + 제외 16(미배정 0), P3 열린 followups 211 = 배정 208 + 조정자 몫 2 + F-779.
- P2 정리(사용자 요청 2026-12-10 ‘불필요한 것 삭제’): 병합된 worktree 98개 제거(접합은 비재귀로 떼고 `-Drop` 뒤 `orca worktree rm`, main node_modules 610 그대로 확인), worktree DB · 템플릿 모두 삭제(남은 DB = neodb · neodb_gate · neodb_gate_tpl), 작업자 터미널 0. 브랜치는 남김(모두 main에 병합됨).

## 결정(추천안)
1. **followups 셈 기준**: 처리 시점 칸 또는 상태 칸에 P3가 있는 열린 행 전부(211)를 P3 관문에서 센다(더 엄격한 쪽).
2. **공동 편집 012 동시 진행**: 허용. ‘공용 패키지는 하나씩’은 잠금 파일(package.json · package-lock) 충돌을 막는 규칙 — 012가 package.json · 잠금 파일을 바꾸지 않는 동안 계약 줄과 함께 돈다. 바꿔야 하면 계약 줄 차례를 기다린다.
3. **Chromium 의존성**: package.json · 잠금 파일 변경은 계약 담당(501). `infra/`(글꼴 · 이미지 · nginx F-392)는 BE(502, 도구 · 운영 성격 — 수정 2회 규칙).
4. **전체 검색 API(708)**: 지시서에서 먼저 있는지 확인하게 하고, 없으면 `orca orchestration ask` → 조정자가 계약 작업(801 또는 901 뒤)에 덧붙인다.
5. **BH-approvals-131 · 132(F-690)**: 작업 시작 때 assign.json · requirements.json으로 배정 단계를 확인해 004/005 지시서에 넣는다.
6. **공식 ERD 인쇄 기준**: outputs.html ERD 카드 + erd.html 화면을 함께 기준으로, UX 019가 추적 행이 0인 이유를 확인해 필요하면 동작 목록에 넣는다.
7. **새 시나리오 S-26(타입 요청) · S-27(새 판 충돌) · S-28(알림)**: 채택.
8. **E2E 작성 주체**: P2 관행대로 지시서마다 정한다(구현자가 맡은 E2E 파일 · QA는 시나리오 · 관문 보강).
9. **성능 F-372 · F-466**: 952에서 다시 잰다. 기준을 넘으면 결정 기록 뒤 P6(속도 규칙 3).
10. **UX 019 쓰기 범위**: `docs/impl/trace/behaviors/*.json` 수정 허용(계획 §15 — UX가 동작 목록을 고치고 조정자가 trace:extract). 이 작업에 한한 범위 예외.
11. **F-779(높음, 설정 › 기관 · SMTP)**: 화면 · 메일 묶음이 P4 → 처리 시점을 P4로 넘긴다(followups 행에 `D-092 → P4`).

## 되돌리기
- 각 항목은 지시서 · followups 문구만 바꾸면 되돌릴 수 있다. 권한표 변경(301 `rules.edit`)은 그 작업 때 따로 결정 기록 + `npm run rbac:matrix` 차이를 붙인다.

## 덧붙임 1 (12-10) — 첫 묶음 지시서의 확인 항목
12. **T-P3-016 시험 파일 쓰기 범위 예외**: `packages/db/test/integration/judge.integration.ts`(F-563 · F-564) · `apps/collab/test/integration/batch.bulk.test.ts`(F-613 · F-623) · `apps/collab/test/integration/work-touch.test.ts`(F-806) 세 파일만 BE가 고친다(선례 D-091 덧붙임 5). 제품 코드는 범위 그대로.
13. **F-388**(`packages/domain`): 016에서 빼고 계약 작업 T-P3-007에 덧붙인다.
- 그 밖의 확인 필요(001 openapi.json 검사 범위 · 012 SCHEMA_VER · 016 F-521 정책 · 017 F-722 · F-733 겹침 · 019 erd 동작 목록 스크립트)는 작업자가 `orca orchestration ask`로 물으면 조정자가 그때 정한다.

## 덧붙임 2 (12-10) — T-P3-001 계약 검사 C14 적용 범위
- C14(쓰기 operation은 x-errors SESSION_ACTOR_MISMATCH · 409 · 행위자 헤더 parameter)를 checkContract에 항상 두되, CLI 기본 입력(서버 문서 apps/api/openapi/openapi.json)일 때만 코드 분기로 끈다 — 002(BE)가 서버 문서에 내보내기 전까지 main vitest를 깨지 않기 위해. 조각 · 시험 문서는 항상 적용.
- 되돌리기 · 마무리: T-P3-002 병합 때 그 분기를 지운다(002 지시서에 넣음).

## 덧붙임 3 (12-10) — T-P3-023 뒤 단계 행 보류(D-090 fixme 단독 예외)

- BH-approvals-131 · 132(대기함 알림 실행 취소, 5건): 결재 되돌리기 API가 계약에 없음 → test.fixme 단독(행 태그 유지). 해제 = T-P3-004 · 005 · 006(F-690). FE 가짜 단추 금지.

- BH-approvals-081(사전 문서 신청 시점 vA): vA=vB 단언만 떼어 fixme 단독, [기준 보기] 링크 단언은 통과 시험으로 유지. 해제 = P4 검수 기준 저장 표(F-842).

- BH-approvals-114(처리 이력 재검사 사유, 2건): 서버 why 나눔이 목업과 다름 → BE 몫 T-P3-005(F-841). 단언은 목업 895줄 그대로 두고 fixme 단독.

- 이유: 뒤 단계 기능을 FE 시험에서 기다리지 않고 G1을 닫는다. 판정 기준은 낮추지 않음 — 해제 작업 지시서에 fixme 해제를 넣고 P3 끝 G6에서 확인. 163 standardize area 미전송은 F-843(T-P3-018).

## 덧붙임 4 (12-10) — T-P3-001 · 002 함께 병합

- 001(계약)만 main에 넣으면 apps/api 계약 대조 시험 4개(model-work · model-versions · model-checkpoints · std-align -contract.test)가 조각 ↔ 앱 문서 차이로 실패해 G4가 빨개진다(001 수정 1 보고). 그래서 **001은 재리뷰 통과 뒤 병합하지 않고 대기**, 002(BE)는 main + Jake0415/t-p3-001을 합친 worktree에서 시작해 앱 문서 · 대조 시험 · C14 서버 문서 분기 삭제 · api:export · api:generate까지 한다. 병합은 001 → 002 연속, G4(G4I=1)는 둘 다 넣은 뒤 한 번.

- 범위 예외: 002가 packages/api-client/src/cli/shared.ts의 DEFAULT_INPUT 분기 한 곳만 지움(덧붙임 2 마무리) · 생성물(api:generate) 커밋.

- 영향: 계약 줄 다음(007)은 001 병합 뒤 시작한다(같은 contract-check · domain을 건드림, F-838 · F-839를 007에 붙임). 그동안 계약 자리는 비워 둔다.

- 되돌리기: 001만 먼저 병합하려면 apps/api 대조 시험 4개를 002 몫으로 넘기는 fixme 결정이 필요 — 하지 않음.

## 덧붙임 5 (12-10) — 확정 신청 단추: 권한 없으면 숨김

- 충돌: 03-erd-editor.md 302줄 · 02-flows 435줄(29 R-17 — 권한 없으면 숨김) ↔ 목업 model.html 45줄 단추 보임 + 1518줄 누르면 ‘권한 없음’ 토스트. T-P3-025가 s25 · s06 · s18에서 찾음.

- 결정: **R-17대로 숨김**(model.submit 없는 역할). 문서 규칙이 목업 동작보다 나중이고 권한 화면 원칙(숨김 · 흐리게+이유)과 맞음. FE = T-P3-022, 목업 정정 = UX 정정 묶음 2(F-858). 시험 기대(DOM 0) 그대로.

- 되돌리기: 보이게 + 토스트로 바꾸려면 R-17 개정과 시나리오 기대 변경.

## 덧붙임 6 (2026-12-10) — T-P3-002의 packages/api-client 범위 예외
- 사정: 002가 서버 문서에 행위자 헤더(필수 header parameter)를 내보내고 api:generate를 하면, 생성 타입이 모든 쓰기 호출에 `X-NeoDB-Actor`를 필수로 요구 → apps/web 타입 오류 38건 + real-contract.test.ts 2건 실패. 001 계약 의도는 ‘클라이언트가 config.actor로 붙임’.
- 결정: 002에 **packages/api-client/src/fetch.ts CallArgs 타입만**(런타임 변경 없음) + **test/real-contract.test.ts @session 단언 정밀화**를 허락. 단언은 약하게 하지 않고, 헤더 없이 쓰기 호출이 타입상 가능한지 확인 1건 추가.
- 이유: 그대로 두면 001 + 002 병합 G4 build가 빨개진다. 계약 작업(007)을 따로 돌리면 병합이 늦어진다. 공용 패키지를 동시에 바꾸는 다른 작업이 없다(003은 apps/web만).
- 되돌리기: 해당 커밋의 두 파일 되돌림. 리뷰에서 계약 의도와 맞는지 확인.
