역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P2-505w-fix1.md, 재리뷰 1 원문 docs/impl/reviews/T-P2-505w-rereview1.md
작업: T-P2-505w 수정 2 — 같은 worktree · 브랜치(t-p2-505w, 마지막 45c57f6)에서 이어서. 재리뷰 1의 ‘04 안 고침’ 남은 부분만. 시험 보강이 중심이다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
쓰기 범위: 수정 1과 같음(`apps/web` · `e2e/behaviors/standardize.spec.ts`).
## 조정자 판정
- **04 남은 부분(높음)**:
  - 단위(화면) 시험: 판정 만드는 중 · 판정 실패 · 과거 판 보기 각각에서 진행 띠가 **보이지 않음**을 단언한다(확정 이력 영역 숨김은 이미 있음). E2E로 만들 수 없는 상태라 단위로 덮는 것이 조정자 결정이다.
  - BH-standardize-060 후보 등록 경로: E2E에서 [후보 등록] 선택지가 비활성인 **이유**를 확인한다. ① 목업 · 사양상 그 행 상태에서 비활성이 맞으면 후보 등록이 활성인 행(목업 기준 조건)을 시험 데이터로 만들어 E2E 단언 ② 구현 결함(활성이어야 하는데 비활성)이면 고치지 말고 재현 · 근거를 보고 ③ E2E로 만들 수 없으면 단위 시험으로 덮고 보고. skip · fixme 금지.
- **R1-02 함께(낮음, 같은 핸들러 한 줄)** FlowBand.tsx:29 — 보조 키(Ctrl · Cmd · Shift · 가운데 버튼) 클릭은 가로채지 않는다.
- R1-01(모델 맥락 e · a 남음)은 F-641로 미룬다 — 고치지 않는다.
- 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · `npx tsc -p apps/web/tsconfig.json --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize`
- `npx playwright test e2e/behaviors/standardize.spec.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 고치기 금지 — 승인 대기로 멈춘다). 커밋 메시지에 ‘수정 2 · opus medium · TP2505w-04 · R1-02’.
보고: 지적마다 고침 / 안 고침(근거) · 후보 등록 비활성 이유 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 → worker_done.
