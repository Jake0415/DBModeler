역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F059 리뷰 — lock dedupe(apps/api/node_modules 없앰) · lint 대상 고정(F-090)
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-F059.md · docs/impl/followups.md F-059 · F-090 행 · docs/impl/03-test-plan.md §0-2
검토 대상: worktree t-p1-f059(브랜치 Jake0415/t-p1-f059) · 범위 0eb7d53..8e9bdb3
바뀐 파일: package.json(lint 스크립트) · package-lock.json(항목 683 → 677, 제거 15 · 추가 9) · eslint.config.mjs · docs/arch/02-dev-setup.md · docs/impl/test-runs/20261202-1656_T-P1-F059_처음.json · .md
명령: `git diff 0eb7d53..8e9bdb3 -- package.json eslint.config.mjs docs` · lock은 `git diff 0eb7d53..8e9bdb3 -- package-lock.json`에서 바뀐 패키지 이름 · 판만

중점:
1. **판을 내린 패키지가 없는가**: lock에서 같은 이름의 판이 낮아진 항목(예: 보고의 cookie 1.1.1,2.0.2 → 2.0.2 · process-warning 4.0.1,5.1.1 → 5.1.1처럼 사본이 줄어든 것은 정상) — 남은 판이 그 패키지를 쓰는 모든 부모의 판 범위를 만족하는가(`npm ls <이름>`으로 invalid 없음). 루트 package.json의 dependencies · devDependencies 이름 목록 · 판 표기가 lint 스크립트 줄 말고는 그대로인가.
2. lock 항목 중 `resolved` 주소가 공개 npm 레지스트리 밖으로 바뀐 것 · `integrity` 빠진 것 · 새 install script 패키지가 생겼는가.
3. lint 대상 고정: `eslint packages apps scripts *.config.ts *.config.mjs` — 전에 검사하던 파일이 빠지지 않았는가(`npx eslint --debug`는 쓰지 말고 `git ls-files`와 eslint.config.mjs files glob을 비교해 판단). 루트에 새 설정 파일이 생겨도(예: `*.config.cjs` · `*.config.js`) 빠지는 빈틈이 중요한가. Windows `npm run`에서 `*.config.ts` glob이 셸 전개 없이 eslint에 넘어가 동작하는가(eslint가 glob을 직접 해석).
4. 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음.

금지: 파일 수정 · 커밋 · npm install/ci · trace:test · test:record · test:integration 실행. 읽기 · git diff · git show · `npm ls <이름>`(읽기만) · `npx eslint --print-config <파일>`만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TPF059-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
