역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview3.md, 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix3.md, 계약 apps/api/src/model-versions/model-work-contract.ts 110 부근(409 detail.work — 기록 없으면 null, 화면을 그 값으로 맞춤)
작업: T-P2-G6F12c 수정 4 — 같은 worktree · 브랜치(t-p2-g6f12c · Jake0415/t-p2-g6f12c, 마지막 71184b78)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 4)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R3-01(높음 · 회귀) — PUT 409 `detail.work: null`을 applyWork가 rev 0으로 보고 버림 → 배지 그대로 · ‘화면을 새로 맞췄습니다’ · 재시도 expectRev 2 | **고친다** — 409(그리고 PUT 성공) 응답은 **그 PUT을 보낸 뒤 화면 작성 상태가 바뀌지 않았으면** rev 비교 없이 그대로 반영(work null 포함 — 계약 F3-07). 보낸 뒤 다른 경로(포커스 GET 등)로 화면이 이미 바뀌었으면 지금처럼 applyWork 비교. 방법은 작업자 판단(예: PUT 보낼 때 화면 rev · 상태를 기억해 응답 때 비교). 시험: 화면 done rev2 → 409 work null → 배지 · 버튼이 ‘작성 기록 없음’ 상태 · 재시도 expectRev가 그 값 기준 / PUT 대기 중 포커스 GET rev3 반영 → 늦은 409 rev2는 버림(기존 R2-05 시험 유지) |
| R3-02 · R3-03(중간 · 참고) | 넘김(F-733에 더함) — 고치지 않는다 |

## 범위
- apps/web/src/pages/model/ModelPage.tsx + test/model-work.test.ts만.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model- apps/web/test/work-rules.test.ts`
- RED → GREEN 증거(새 시험). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
