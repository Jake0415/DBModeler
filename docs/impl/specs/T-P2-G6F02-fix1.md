역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6F02.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-review.md(main 체크아웃), 결정 D:/project/DBModeler/docs/impl/decisions/D-057*.md(표준 판정) · D-070*.md, 목업 docs/ux/mockups/model.html(1262 ~ 1292 · 1474 · 1506 ~ 1525) + assets/app.js(목업 = 사양).
작업: T-P2-G6F02 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f02, 마지막 8d1d922)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)

## 조정자 판정 — 높음 5 모두 채택 + 합격 행 · 권한 표시 2건(지적마다 실패하는 단위 시험 먼저 → 고침)
- **01 표준 판정을 문서 번호만으로 덮음**(stdJudgePort.ts 66 · ConfirmPanel.tsx 98): 신청할 수 있는지는 **검증된 항목 판정**(packages/rules std-judge 100 · 134 — 항목의 종류 · 이름 · 반려 여부)으로 정하고, 연결 문서의 단계 표시는 따로 둔다. ① `s=req` + `reqDoc`가 있어도 최신 투영이 `unreg` · `comb`면 막음 항목을 숨기지 않는다 ② 연결 문서가 반려 · 회수됐어도 그 용어 항목이 없고 같은 용어의 유효한 신청이 있으면 막지 않는다. 지금 `model-confirm-g6f02.test.ts` 85(문서 번호만으로 req)는 이 규칙에 맞게 고친다. 두 방향 모두 회귀 시험.
- **02 낡은 · 모자란 투영이 신청 가부를 정함**(useConfirmCtl.ts 99 · 104 · 168 · stdJudgePort.ts 102): 지금 영역 · 버전 · 저장 순번과 맞는 **끝까지 읽은** 판정만 신청 가부에 쓴다. 이전 순번 · `stale`은 쓰지 않는다. 투영이 준비 중 · 조회 실패 · 20쪽 뒤에도 커서가 남음 = ‘판정 없음’ — 표준 막음이 빠진 건수로 신청을 열지 않고, 다시 조회할 수 있는 상태(문구 · 다시 시도)를 보인다(목업 1511 — 패널과 제출 직전 판정이 같아야 한다).
- **03 화면 검사는 Oracle, 서버는 시스템 DBMS**(modelCheckPort.ts 54): 화면 검사 입력에 이 시스템의 DBMS를 넘긴다(서버 model-versions.service.ts 267과 같은 값). PostgreSQL 시스템에서 `ROWNUM`은 통과 · `LIMIT`는 막음이 되는지 양방향 시험. 화면이 시스템 DBMS를 읽을 응답 칸이 없으면 고치지 말고 `orca orchestration ask`로 묻는다.
- **04 연속 클릭 · 늦은 응답**(ConfirmPanel.tsx 94 · 112 · 133): 첫 조회 전에 실행 잠금과 요청 토큰을 잡는다. POST 직전에 최신 대상 · 권한 · 저장 상태를 다시 확인하고(패널 닫힘 · 권한 회수 · 저장 안 됨이면 보내지 않는다), 성공 뒤 담당자 조회 · 중복 뒤 버전 다시 읽기 뒤에도 화면을 바꾸기 전에 토큰을 확인한다. 두 번 눌러도 POST 한 번 · 늦은 응답이 새 패널을 닫거나 옛 알림을 띄우지 않음을 시험.
- **05 처리 중 409를 ‘이미 신청됨’으로 표시하고 키를 버림**(confirmRules.ts 323 · ConfirmPanel.tsx 151): `CONFLICT_DUPLICATE`의 사유를 나눈다 — `idempotency_in_progress`면 같은 본문 · 같은 키를 유지하고 ‘처리 중 — 잠시 뒤 다시’ 안내, `idempotency_key_reused`와 실제 버전 중복(이미 진행 중인 확정 신청)은 각각 처리(docs/arch/05-api-contract.md 31 · idempotency.interceptor.ts 186 · F-318). 응답 유실 → 처리 중 409 → 같은 키 재시도 → 원래 결과를 받는 시험.
- **09(합격 행 BH-model-465) [관계 열기]가 작업 패널에 가려짐**(ModelPage.tsx 1070 · 1244): 관계를 열 때 작업 패널 상태도 정리해 실제 관계 패널이 보이게 한다(목업 1474). 시험은 콜백 호출이 아니라 관계 패널이 표시되는지로.
- **07(권한 표시) 편집할 수 없는 사용자에게 [입력] · [예외…]가 켜져 보임**(CheckPanel.tsx 111 · ModelPage.tsx 1063): 목업 1262 ~ 1269대로 `!canEdit`(담당 범위 밖 · 잠금)이면 두 동작을 **숨긴다**. 쓰기 직전 가드는 그대로 둔다.

## 함께 볼 것(처음 보고에서 남은 것)
- **BH-model-453**: 리뷰 참고 — `useConfirmCtl.ts` 104에서 투영이 `building`이면 표준 행이 비어 [고치기] · [예외…]가 투영이 올 때까지 나타나지 않는다. 02를 고치면서 투영이 준비되면 행이 다시 그려지는지 확인하고 453 E2E를 다시 돌려 원인을 확정한다.
- **docView.ts가 표준 표시 칸을 읽지 않는 결함**(처음 보고): apps/web 안에서 고칠 수 있으면 고친다. `packages/*` 변경이 필요하면 고치지 말고 보고.
- 넘긴 것(고치지 않는다): 06 · 08 → F-688. 525(머리 ‘신청 전 풀 것 n · 경고 n’의 물리 기준 입력) · 450 · 370 · 343은 다른 작업 · 결정 몫(F-689).

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/src/pages/model-confirm apps/web/src/pages/model`(바뀐 경로)
- 합격 시험(처음 회차에 판정이 없던 행 451 · 465 · 490 · 495 · 453 + g6b07-b 남은 부분 · g6b01): 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분) 뒤 파일 하나씩 `npx playwright test <파일> --workers=1 -g <행>`. 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · worker · 브라우저를 끈다. 가져온 시험 파일은 커밋하지 않는다.
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고 → `worker_done`: 지적별 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 행별 결과(통과 / 실패 + 원인 / 판정 없음) · 453 원인 · 스스로 정한 것 · 커밋 해시.
