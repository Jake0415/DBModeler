역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P2-G6F38.md, 리뷰 docs/impl/reviews/T-P2-G6F38-review.md, 결정 D-091(덧붙임 3 · 15)
작업: T-P2-G6F38 수정 1 — 리뷰 높음 TPG6F38-01(자리표시 문법 호환)
난이도: L2 (계약 — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f38. db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F38-01 (높음)** packages/rules/src/naming.ts 23줄: 정규식을 `[A-Za-z][A-Za-z0-9]*`로 넓혀, 예전에 저장할 수 있었던 사용자 템플릿 `%(Table1)` 같은 글자가 이제 ‘모르는 자리표시’로 잡혀 미리보기 · 정책 저장(apps/api/src/catalog/catalog-input.ts:73, 웹 시스템 설정 158줄)이 거부됨. 고침: 기존 문법(`[A-Za-z]+`)은 그대로 두고 **Seq2만** 추가로 알아보게(예: `Seq2|[A-Za-z]+`). 회귀 시험: `%(Table1)`(예전처럼 글자 그대로 · 경고 없음 · 저장 가능), `%(Seq)2`(예전과 같은 치환), `%(Seq2)`(두 자리) — RED→GREEN.
- TPG6F38-02(이미 시드된 DB의 default 1판은 옛 패턴)는 조정자 결정으로 이번에 고치지 않는다(D-091 덧붙임 15 · F-807): 첫 출시 전이라 설치된 DB가 없고, 개발 · worktree DB는 다시 시드한다.

## 범위
- packages/rules(naming · 그 시험). 다른 파일이 필요하면 ask.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/web/test/model-rel-units.test.ts apps/web/test/model-rel-page.test.ts`. 출력은 파일로 받아 `grep -a "Test Files\|Tests \|FAIL"`만. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
