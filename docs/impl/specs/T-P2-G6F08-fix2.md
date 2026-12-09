역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08-fix1.md
작업: T-P2-G6F08 수정 2 — 같은 worktree · 브랜치(t-p2-g6f08 · Jake0415/t-p2-g6f08, 마지막 2bc66a58)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지 — 무인 세션이라 승인되지 않는다), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-05 · R1-07(높음 · 회귀) — judgeBase가 ‘서버 판정 값이 앞 조회와 달라짐’으로만 갱신을 판단해, 같은 상태값으로 다시 판정되면(예: REG_DT 비대상 → ‘대상’으로 바꾼 뒤 자동 비대상 규칙으로 다시 na) 로컬 표시가 계속 이겨 상태 열 ‘미등록’ · [비대상] 거르기에서 빠짐(gridModel.ts 21 ~ 39 · 37 · 132, std-judge.ts 145 ~ 146) | **고친다** — 판정 갱신 여부를 **판정 응답의 기준(문서 시퀀스 · 버전 · 생성 시각 등 응답에 이미 있는 값)**으로 판단: 판정 기준이 로컬 변경 이후 문서를 반영했으면 서버 판정을 따른다. 응답에 그런 값이 없으면 멈추고 조정자에게 묻는다(계약 몫). 시험: 같은 상태값으로 다시 판정 → 서버 값 표시 · 거르기 포함, 아직 갱신 전 → 로컬 표시 |
| R1-08(중간) — 도메인 조회 뒤 표준 잠금이 조회 시작 때 판정(jm)을 씀(AttrTab.tsx 230) | 넘김(followups) |

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-g6f08-units.test.ts` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-grid-page.test.ts`
- RED → GREEN 증거. E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · 판정 기준으로 쓴 값 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
