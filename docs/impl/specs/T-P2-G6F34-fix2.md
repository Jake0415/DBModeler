역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P2-G6F34-fix1.md, 재리뷰 docs/impl/reviews/T-P2-G6F34-rereview1.md
작업: T-P2-G6F34 수정 2 — 재리뷰 치명 1(이전 01 덜 고침) · 높음 1(이번 수정 회귀)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
worktree: 기존 t-p2-g6f34(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F34-R1-01 (치명)** apps/web/src/pages/dictionary/request/drafts.ts 44줄: 보완 바구니에서 약어 중복 허용 사유(dupWhy)만 고치고 같은 ?redo 링크를 다시 열면 자동 보관은 되지만 초안에 dupWhy가 저장되지 않아 입력이 사라진다. 고침: 초안 저장 · 불러오기에 dupWhy를 포함(바구니 행의 사용자 입력 칸 전부가 초안에 들어가는지 함께 점검 — redoArchives 비교 칸과 초안 저장 칸이 같은 목록을 쓰게). 단위 시험 RED→GREEN(dupWhy만 고침 → 보관 → 불러오면 그 값).
2. **TPG6F34-R1-02 (높음 — 회귀)** apps/web/src/pages/approvals/checkPort.ts 109줄: 반려 표시 후 POST 재검사로 바꾸면서, 설명만 바꾼 기존 용어도 `after.dom`이 없으면 ‘도메인이 비어 있음’이 된다(상세 재검사는 원본 + 변경 칸을 합쳐 판정). 고침: 반려 항목을 뺀 묶음도 상세 재검사와 같은 방식(원본과 변경 칸 합침)으로 서버 검사에 보낸다 — 목업 approvals.html 415 · 471 · 644. 단위 시험 RED→GREEN(설명만 바꾼 용어 + 다른 항목 반려 → 도메인 막음 없음).
- 중간 R1-03(성능 시험 480초 · DOM 100 상한) · R1-04(대기열 안 취소 단언)는 followups F-824 · F-825 — 고치지 않아도 된다.

## 범위
- apps/web(위 두 파일과 그 시험).

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험 파일>` · `npx playwright test e2e/behaviors/dictionary-g6b09.spec.ts -g "BH-dictionary-201"` · `npx playwright test e2e/behaviors/approvals-g6b10.spec.ts`. 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 30분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
