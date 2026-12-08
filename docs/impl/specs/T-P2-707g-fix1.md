역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 작업 지시서 docs/impl/specs/T-P2-707g.md, 리뷰 원문 docs/impl/reviews/T-P2-707g-review.md
작업: T-P2-707g 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-707g, 마지막 225f820)에서 이어서. 리뷰(sol medium)의 높음 1건만 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **TP707g-01 높음(채택)** `apps/api/src/model-imports/model-imports.service.ts:620` — 관계 id가 삭제 집합에 직접 있으면 양 끝 엔터티가 모두 남아도 ‘함께 지워지는 관계’로 센다(예: 가져온 두 엔터티를 고쳐 남기고 그 사이 관계는 안 고침 → 미리 보기 remove 0 · relations 1, 목업은 0 · 0). **요약 relations는 양 끝 중 지울 엔터티가 있는 관계만** 센다(목업 import-excel.html 727 goes). 실제 삭제 집합(removeIds)은 바꾸지 않는다. 시험: 양 끝을 모두 남기는 사례에서 요약 숫자(0 · 0)와 removeIds(관계 포함 여부 — 지금 동작 그대로)를 각각 단언.
- 중간 02(collab 시험 removeIds 전체 비교)는 followup F-658로 보냈다 — 손대지 않는다. 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
## 검사(수정 회차 — 고친 범위만)
- `npm run typecheck` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/model-imports` · 통합 model-imports 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TP707g-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
