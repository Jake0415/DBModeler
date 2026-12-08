역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-707f.md, 리뷰 원문 docs/impl/reviews/T-P2-707f-review.md
작업: T-P2-707f 수정 1 — 같은 worktree t-p2-707f · 브랜치에서 이어서. 리뷰(sol medium)의 높음 2건 + 같은 함수 · 같은 시험의 중간 2건을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 4건 모두 채택
- **01(높음)** import-build.ts:170 — 부모만 지웠다가 다시 가져올 때(자식은 살아 있음 · 파일에 없거나 ‘건너뜀’), 부모와 **같은 삭제 묶음에서 함께 지워진 관계**도 양 끝 · FK 속성이 살아 있으면 같은 id로 되살리고 새 가져오기 묶음(imp)에 기록한다(목업 import-excel.html 549 ~ 554 · assets/app.js 2128 ~ 2133 keepBack). 앞 보고의 ‘keepBack 해당 없음’ 판단은 이 근거로 뒤집는다. 부모만 되살리는 시험 추가.
- **02(높음)** apps/collab/src/batch/kinds/import-excel.ts:83 — 기존 id를 재사용(되살림 · 칸 덮어쓰기)하는 관계를 동시 편집 검사 `watch`에 넣는다(batch/tx.ts 118 ~ 124). 미리보기 이후 그 관계만 동료가 편집하면 재검토가 돌아오는지 통합 시험으로 단언(§13.1 동료 편집 보호).
- **03(중간, 같은 함수)** import-build.ts:219 — 살아 있는 같은 관계(같은 부모 · 자식 · FK 짝)가 이미 있으면 되살리거나 새로 만들지 않고 건너뛴다(26-erd-excel-import.md 156줄). 기존 관계의 imp는 그대로, 새 묶음 취소 대상에 들어가지 않음을 단언.
- **04(중간, 같은 시험)** batch.import.test.ts:351 — 두 번째 취소는 removeIds를 직접 넣지 말고 저장된 묶음 항목(`created_ids`)으로 계산되게(실제 API 경로 model-imports.service.ts 447 ~ 460과 같은 방식 — collab 시험 안에서 할 수 있는 만큼). 두 번째 묶음 `created_ids`에 되살린 관계 id가 있음 · Y.Doc imp · 취소 뒤 undone_by · 묶음 상태를 단언.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run packages/model-doc apps/collab`
- 통합: batch.import · batch.bulk · checkpoint.restore 파일만
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TP2707f-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
