역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F16-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F16-fix1.md(04번 판정), 결재 계약 packages/api-client/contract/fragments/approvals.openapi.json 2810 부근(ApprovalImpactItem.use · warn)
작업: T-P2-G6F16 수정 2 — 같은 worktree · 브랜치(t-p2-g6f16 · Jake0415/t-p2-g6f16, 마지막 ef280a5b)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F16-R1-01(높음 · 이번 수정의 회귀) — 04 수정 뒤 `ent`(엔터티 행 수)를 **최신 버전에서만** 읽어, 최신 작업본에서 엔터티 용어 참조를 빼고 열람 가능한 **이전 확정본에만** 남긴 경우 삭제 영향의 `warn`이 빈 배열이 됨(수정 전에는 확정본 영향 경고가 나옴)(doc-impact.ts 104) | **고친다** — ‘아직 쓰는 곳이 있음’ 판정용 엔터티 참조는 **열람 가능한 모든 버전**(수정 전과 같은 범위 — 01의 원본 일치 조건 포함)에서 센다. 건수(use · 작업본 · 결재 중 · 확정본 수)는 지금처럼 속성(컬럼)만. 시험: 리뷰가 적은 경우(최신 작업본엔 없음 · 이전 확정본에만 엔터티 참조) → warn에 이전 버전 영향 경고 있음 · use 0 |
| TPG6F16-R1-02(중간 · 참고) — `ent`가 ‘이름 · 약어 · 규격이 바뀜’ 판정에도 쓰임(수정 전부터) | 넘김(F-731에 더함) — 고치지 않는다 |

## 범위
- apps/api/src/approvals/doc-impact.ts + 시험만. 01 ~ 03 고친 곳 · 다른 파일은 건드리지 않는다.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/approvals` · 통합: approvals-g6f16 · dict.usage 두 파일
- RED → GREEN 증거(새 시험 1건). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
