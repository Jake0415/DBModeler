역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-11a 리뷰 — E2E 기반 설정(Playwright 1.65.2 고정 · playwright.config.ts · e2e:db:prepare · e2e:install · e2e:agents · Test Agents)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-11a.md(조정자 판정 포함) · docs/impl/03-test-plan.md G6 ① · docs/impl/02-orca-runbook.md §12 · docs/arch/02-dev-setup.md
검토 대상: worktree t-p1-11a(브랜치 Jake0415/t-p1-11a) · 범위 19786a6..c02b108
명령: `git diff 19786a6..c02b108 --stat` 뒤 필요한 파일만 `git diff 19786a6..c02b108 -- <파일>`
추적 ID: 없음

조정자 답(지적하지 않음):
- Playwright 판 둘(루트 1.65.2 + @playwright/cli 안쪽 1.66.0-alpha)은 받아들인다 — cli 0.1.25가 정확한 판을 요구하고 overrides로 모으면 playwright-cli가 깨짐. 루트 playwright · playwright-core 직접 고정도 받아들인다.
- 루트 .mcp.json 미커밋 + .gitignore 등록은 지시서대로(사람 확인 대기).
- Test Agents 정의의 model: sonnet은 후속(F-180)으로 따로 정한다.
- webServer에 `npx tsc -b packages/api-client`를 앞세운 것 · vite 기본 포트 3000 ↔ 4310은 후속(F-179).

중점:
1. e2e:db:prepare 안전성 — worktree 거부가 우회되지 않는가(git rev-parse 판정 · 하위 폴더 · 심볼릭 경로), DB 이름 허용 목록이 개발 DB(neodb)나 worktree DB를 지우지 못하게 막는가, DROP · CREATE 대상이 neodb_gate · neodb_gate_tpl로만 제한되는가, 명령 줄 · 로그에 비밀번호가 나오지 않는가, 중간 실패 시 멈추는가, .env를 바꾸지 않는가(--write-env는 백업 뒤에만).
2. 환경 우선순위 — 프로세스 환경 > .env 규칙이 packages/db 스크립트와 같은가, 관문 DB 주소가 앱 · 시드 두 주소(neodb_app · neodb_owner)를 올바로 쓰는가.
3. playwright.config.ts — forbidOnly · 재시도 · 결과 JSON 경로가 trace:test · test:record와 맞는가, 건너뜀 · fixme가 통과로 세지지 않는가, seed.spec가 평소 실행에 섞이지 않는가, 포트가 worktree-env.ps1 배정(API_PORT · WEB_PORT)을 따르는가.
4. healer 덧붙임 — test.skip · fixme · fail 금지 규칙이 원문 지시보다 우선으로 실제 들어갔는가(md · toml 둘 다), 다시 만들 때 빠지면 --check가 잡는가.
5. 잠금 파일 · package.json — 의도한 변경(+@playwright/test · playwright · playwright-core 1.65.2) 밖의 판 변경이 없는가, 설치 스크립트 · postinstall 추가가 없는가.
6. 범위 밖 파일 없음(apps/* · packages/* · .codex/config.toml · .claude/settings.json 변경 0) · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · e2e 실행 · e2e:db:prepare 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run scripts/test/e2e-db-prepare.test.ts scripts/test/e2e-install.test.ts scripts/test/e2e-agents.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP111A-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
