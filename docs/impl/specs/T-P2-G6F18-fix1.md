역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F18-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F18.md(할 일 3), 설계 docs/arch/01-backend-architecture-v1.md §13.2
작업: T-P2-G6F18 수정 1 — 같은 worktree · 브랜치(t-p2-g6f18 · Jake0415/t-p2-g6f18, 마지막 3439f75f)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/contract.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F18-01(높음) — `stdEst.pend` 설명이 결재 중 사전 신청 수를 열람 필터 없이(기관 전체) 센다고 적음 → 호출자가 볼 수 없는 신청의 존재가 수에 반영됨(model-imports.openapi.json 4263) — §13.2는 집계에도 열람 필터 | **고친다** — `pend`는 **호출자가 볼 수 있는** 진행 중 단어 · 용어 추가 신청 문서 수(결재 열람 판정 `canUserSeeDoc`/`docMatchesVisibility`와 같은 규칙)라고 조각 설명 · domain 주석에 못박는다. 목업 문구와 뜻이 달라지면 그 차이를 보고에 적는다. 생성물 다시 만들기 |
| TPG6F18-02 · 03(중간) · 04(낮음) — 묶음 합 불일치 때 메타 전체 null · noEditor 설명의 역할 목록 · 옛 요청 호환 단언 | 넘김(followups) — 고치지 않는다 |

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client packages/domain` + 고친 대조 시험 파일
- 시험 한 건: 조각의 pend 설명에 열람 조건이 있는지(조각 시험 꼴 그대로). 시도는 3번 · 30분 안에서.
쓰기 범위: packages/api-client(조각 · 생성물 · 시험) · packages/domain(주석) + apps/api 대조 사본 · openapi 사본. 그 밖 금지.
보고 → `worker_done`: 고친 파일 · 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
