역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F11-rereview1.md(main 체크아웃), 수정 1 지시서 docs/impl/specs/T-P2-G6F11-fix1.md, 설계 docs/arch/01-backend-architecture-v1.md §13.2.
작업: T-P2-G6F11 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f11, 마지막 ce78f5a)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 2)

## 조정자 판정 — 재리뷰 1: 02 · 03 · 06 · 07 · 08 고쳐짐, 남은 3건 채택(지적마다 실패하는 시험 먼저 → 고침)
- **R1-01(치명) 권한 판정과 투영 조회가 서로 다른 DB 스냅샷**(apps/api/src/dict/dict-usage.ts 58 · 88 ~ 96): 버전 상태(볼 수 있는지)를 읽은 뒤 투영 행을 따로 읽는다 — 그 사이 같은 버전이 작업본 → 결재 사본으로 바뀌면 사본의 내용이 앞 판정을 이어받아 보인다(목록 · 건수 · 영향 집계 모두). → **판정과 읽기를 같은 스냅샷으로 묶는다**: 한 SQL에서 버전 상태 조건을 함께 걸거나, 한 읽기 전용 트랜잭션(REPEATABLE READ)에서 둘을 읽는다. doc-impact.ts의 집계도 같은 길을 쓴다. 열람 판정 함수(`snapshotDocAccess`)는 그대로 쓴다 — 조건을 다시 적지 않는다. 통합 시험: 판정과 읽기 사이에 버전 상태를 바꾸는 경우(시험에서 두 읽기 사이에 끼워 넣을 수 있는 이음매가 있으면 그것으로, 없으면 ‘두 읽기가 같은 트랜잭션 · 같은 SQL’임을 확인하는 시험).
- **R1-02(높음) 섞인 막음 400에 예약 충돌 항목이 빠짐**(apps/api/src/approvals/approvals.service.ts 281 ~ 293): 수정 대상의 예약 충돌은 `dup`에만 잡히는데 400은 `blocked`만 싣는다. → 400의 detail.items에 예약 충돌 항목도 합친다(BH-dictionary-198 — 화면이 항목마다 이유를 보인다). 시험: **변경 신청(수정 대상)** 예약 충돌 + 다른 항목의 규칙 위반이 함께 → 400 · 두 항목 모두.
- **R1-03(높음) 이미 만들어진 판정 머리가 옛 건수로 남음**(apps/worker/src/judge/plan.ts 44 ~ 49 · apps/api/src/std-align/std-align.service.ts 110 · 156): 원본 · 세대가 그대로인 `fresh` 머리는 다시 계산되지 않아, 02 · 05의 새 규칙(엔터티 역참조 · 엔터티 사유 건수)이 기존 투영에 반영되지 않는다. → **판정 규칙 판(`JUDGE_RULES_VER`)을 한 칸 올린다**. **이 작업에 한해 packages/domain의 그 상수 한 줄(+ 그 값을 기대하는 시험 줄)만 쓰기를 허용한다**(조정자 결정 — 수정 1의 `judgeRefs` 예외와 같은 꼴). 다른 packages/* 줄은 고치지 않는다. 시험: 옛 판으로 만든 `fresh` 머리 → 조회 · worker 한 바퀴 뒤 새 건수 · 엔터티 역참조가 채워짐.
- 참고 R1-04(엔터티 처리 방법이 미리보기에서 건너뛰어짐 · 엔터티 예외 표시 미반영 — rules stdJudge 몫) · R1-05(같은 id의 V1 재생성)는 followups(F-711) — 손대지 않는다.

## 그다음 — main 받기 + 생성물 다시 만들기(병합 준비)
- 위 셋을 커밋한 뒤 `git merge --no-edit main`(G6F15 결재 · 사전 계약이 병합돼 있다 — 0018 마이그레이션 포함). 충돌이 생성물(types.gen · openapi.json · dict-check-context 사본 · 결재 계약 사본)에만 나면 **main 쪽을 받고 다시 생성**한다(평소 쓰는 생성 명령 — api:export · generate 등). 손으로 쓴 코드에 충돌이 나면 멈추고 조정자에게 묻는다.
- 이 worktree DB에 `npm run db:migrate`(0018). db:up 금지.
- 받은 뒤 계약이 바뀌어 형 오류가 나는 곳만 최소로 맞춘다 — **새 칸(impact · recheck · approveBlock · handledAny · 의견 등)을 채우는 구현은 하지 않는다**(G6F16 몫).

## 검사(G1 — main을 받은 뒤 상태로)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api apps/worker packages/rules/test packages/domain` · `npm run test:integration`(바뀐 파일 + 결재 · 사전 · std-align · worker 통합) · `npm run api:check`
- E2E는 돌리지 않는다. 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
보고 → `worker_done`: 지적별 고친 줄 · RED → GREEN 증거 · 병합 충돌 유무와 다시 만든 생성물 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시(수정 커밋과 병합 커밋 따로).
