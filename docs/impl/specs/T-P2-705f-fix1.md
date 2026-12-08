역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-705f.md, 리뷰 원문 docs/impl/reviews/T-P2-705f-review.md
작업: T-P2-705f 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-705f, 마지막 7d9f520)에서 이어서. 리뷰(sol medium, 범위 ead7c22...7d9f520)의 높음 3건을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 3건 채택(막는 실패)
- **TP705f-01** ModelFlowBand.tsx:46 — 판정이 ready가 된 뒤 같은 영역에서 엔터티 · 속성 이름을 바꿔도 ② · ③ 건수와 현재 단계가 그대로다. 문서 변경이 서버에 반영되면 판정 머리를 다시 읽고, 첫 응답이 building · stale이면 StandardizePage(131 ~ 138줄)처럼 다시 읽는다(BH-model-472, 02-flows 433줄). StandardizePage 파일은 손대지 않는다 — 같은 규칙을 모델 쪽에서 따른다.
- **TP705f-02** ModelPage.tsx:1055 — 띠에 주 버튼이 실제로 보이면 머리의 [확정 신청]을 보조 버튼으로, 띠를 닫으면 되돌린다. confirmHostOf의 flowbandPrimary를 띠 상태에 연결한다(BH-model-498, model.html 492줄).
- **TP705f-03** ModelPage.tsx:1100 — 결재 중 제출본 열람 제한(reviewHidden · 첫 확정본 없음 → 빈 문서) 상태와 열람 판정 대기 중에는 띠를 숨긴다(02-flows 433줄, assets/app.js 1862 · 1876줄, docSource.ts 44 ~ 45줄). ?snap= 검사만으로 숨기지 않는다.
- 중간 04(실시간 잠금이 띠에 늦게 반영) · 05(check=1 패널이 재마운트 때 다시 열림)는 followups F-669 · F-670로 보냈다 — 고치지 않는다. 01 ~ 03을 고치며 자연히 풀리면 그렇게 적는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양(목업 · 02-flows · BH)과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- FC1 파일(apps/web/src/pages/standardize/* · model/imports/ImportUndo.tsx)은 여전히 손대지 않는다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run` 바꾼 화면 시험 파일(model-page 등) + 새 시험
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트 · sed로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TP705f-01 · 02 · 03’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
