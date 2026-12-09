역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record(실제 실행) 하지 않음. 단위 시험으로 확인.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F31-review.md, 처음 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F31.md, 결정 D-090 · D-022(덧붙임 1)
작업: T-P2-G6F31 수정 1 — 같은 worktree · 브랜치(t-p2-g6f31 · Jake0415/t-p2-g6f31, 마지막 a08a9bf8)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1 · 도구 작업 — 수정 2회까지)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F31-01(높음) ci:e2e futureRowFixme는 **생성된 추적표 단계**(assignedPhasesOf(req) — 참조 행을 따라 올라간 값)를 보류 근거로 써서, 원본 assign.json은 P2인데 추적표가 P4인 행(예: BH-approvals-001)이 ci:e2e에서는 보류 · test:record에서는 실패로 갈림. 또 ci:e2e는 fixme와 다른 건너뜀 주석이 섞여도 보류할 수 있음 | **고친다** — ci:e2e의 보류 근거를 test:record와 **같은 원본 assign.json 판정**(assignBasisOf · D-022 덧붙임 1)으로 바꾼다. 가능하면 판정 함수를 한 곳(예: test-record-lib에서 export)에 두고 두 곳이 같이 쓴다. 주석은 **fixme만** 있을 때만 보류(skip 등 다른 건너뜀 주석이 섞이면 실패) |

## 시험(RED → GREEN)
- 원본 P2 · 추적표 P4 행의 fixme → ci:e2e · test:record 양쪽 모두 실패.
- fixme + 다른 skip 주석이 섞인 결과 → ci:e2e 실패.
- 기존 보류 통과 사례(원본 뒤 단계 배정 BH · MD · MS)는 양쪽 그대로 통과.

## 범위
- scripts/ci-e2e-lib.mjs · scripts/test-record-lib.mjs · scripts/test/ 해당 시험. 제품 코드 · e2e · packages · docs 금지.

## 검사
- `npm run lint` · `npm run typecheck` · `VITEST_MAX_FORKS=2 npx vitest run scripts/test/ci-e2e.test.ts scripts/test/test-record-deferred.test.ts scripts/test/test-record.test.ts`
- 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 바꾼 줄 · 두 관문 판정 대조 표 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
