역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, 원래 지시서 docs/impl/specs/T-P2-G6F40.md, 리뷰 docs/impl/reviews/T-P2-G6F40-review.md
작업: T-P2-G6F40 수정 1 — 리뷰 높음 2건(TPG6F40-01 · 02)
난이도: L2 (도구 작업 — 수정 2회까지. 이번이 1회)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f40(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F40-01 (높음)** e2e/fixtures/scenario-db.ts 214줄 부근: ‘시험이 안 돌았으면 되돌림 생략’ 때문에, 시드 초기화가 성공한 뒤 다른 beforeAll(예: approvals-g6b10.spec.ts 114 준비 훅 — 결재 문서 생성)이 DB를 바꾸고 실패하면 복원 · 지문 확인 없이 잠금을 푼다 → 다음 파일이 더럽혀진 DB에서 시작(TP113-03 위반). 고침: 시작 지문을 확보했다면 **시험 본문 실행 여부와 상관없이** 파일 끝에 복원 + 지문 확인. 초기화가 끊겨 다시 만든 경로도 잠금을 풀기 전에 시드 지문을 확인. 회귀 시험: ‘다른 beforeAll이 DB를 바꾸고 실패’ 경우를 probe에 더해 RED→GREEN.
2. **TPG6F40-02 (높음)** e2e/fixtures/restart-probe/probe.config.ts 7줄: 바깥 회귀 시험(scenario-db-restart.spec.ts)이 기본 chromium 프로젝트 · trace:test에 수집되는데(playwright.config.ts 45 · 63), 안쪽 Playwright 실행이 outputDir 없이 저장소 기본 test-results를 비워 바깥 관문의 실패 첨부와 collab RPC 비밀 파일(scripts/playwright-reporters.mjs 38)을 지울 수 있음. 고침: 안쪽 실행의 outputDir · JSON 보고 경로를 시험별 임시 폴더(os.tmpdir 아래)로 고정하고, 끝나면 그 임시 폴더만 지운다. 바깥 test-results를 건드리지 않음을 시험으로 확인(실행 전후 표식 파일).

## 범위
- e2e/fixtures/scenario-db.ts · e2e/fixtures/scenario-db-restart.spec.ts · e2e/fixtures/restart-probe/*. 다른 파일이 필요하면 ask.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npx playwright test e2e/fixtures/scenario-db-restart.spec.ts` · `npx playwright test e2e/behaviors/approvals-g6b10.spec.ts`(정상 실행이 그대로 — 남은 6건 실패는 G6F34 범위라 숫자만 보고). 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 60분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
