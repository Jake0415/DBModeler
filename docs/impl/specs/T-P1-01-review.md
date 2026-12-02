역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-01 리뷰 — lint(ESLint) · test:integration(Testcontainers) · npm run ci
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-01.md · docs/impl/03-test-plan.md §0-2(건너뜀 · 실행 안 함 = 통과 아님) · §1 T1 · T3 · T4 · §8
검토 대상: worktree t-p1-01(브랜치 Jake0415/t-p1-01) · 범위 3a560bf..8625c1d(5394e78은 main 329e00d 병합 — docs/impl/progress.md만, 보지 않는다)
바뀐 파일: package.json · package-lock.json(devDependencies 추가 6개 — 내용 검토는 추가 패키지 이름 · 판만) · eslint.config.mjs(새) · vitest.integration.config.ts(새) · vitest.config.ts(exclude) · apps/api/test/integration/pg.ts(새) · apps/api/test/integration/migrate.smoke.test.ts(새) · docs/arch/02-dev-setup.md · docs/impl/test-runs/20261202-1631_T-P1-01_처음.json · .md
명령: `git diff 3a560bf..8625c1d -- package.json eslint.config.mjs vitest.integration.config.ts vitest.config.ts apps docs/arch docs/impl/test-runs` · `git diff 3a560bf..8625c1d --stat -- package-lock.json`
추적 ID: 없음 — 도구 작업

중점:
1. **거짓 통과 경로**: Docker가 없거나 컨테이너 시작이 실패할 때 `npm run test:integration`이 반드시 0이 아닌 종료 코드인가(구현자: beforeAll 실패 → 시험 4개 skipped로 찍히지만 Test Files failed · exit 1). 통합 시험 파일이 0개 · 모두 건너뜀일 때도 실패인가(vitest `passWithNoTests` 등 설정 확인).
2. `npm test`에 통합 시험이 섞이지 않는가(vitest.config.ts exclude) — 반대로 exclude가 넓어 기존 단위 시험이 빠지지 않는가(구현자: 299개로 main과 같음).
3. `npm run ci`가 build → lint → test → test:integration 중 하나라도 실패하면 멈추고 0이 아닌 종료 코드인가(Windows · npm 스크립트 `&&` 동작).
4. lint 설정: 대상 · 제외 glob이 지시서와 맞는가(목업 · spikes · dist 제외, apps/web 자동 포함). 규칙을 사실상 끄는 설정(경고로 낮춤 · 넓은 무시)이 없는가. `ignoreRestSiblings` · `_` 접두 무시 외의 완화가 없는가.
5. 통합 시험 이미지가 infra/docker-compose.dev.yml과 같은 고정값(@sha256)인가 — 정규식으로 읽는 방식이 실패하면(줄 형식 변경) 조용히 다른 이미지(최신 태그)로 넘어가지 않고 실패하는가.
6. 통합 시험이 개발 DB(`neodb`)나 worktree DB를 건드리지 않고 자기 컨테이너만 쓰는가. 컨테이너 정리(afterAll stop).
7. 커밋된 G1 요약(20261202-1631_*)에 비밀 값 · 사용자 이름 · 홈 경로 없음.
8. 범위 밖 파일 변경 없음(packages/domain 포함).
- 구현자 남김(조정자가 후속으로 받을 예정 — 다시 올리지 않아도 됨): trace:test가 통합 시험을 돌리지 않아 G6 요약에 안 들어감 · npm install-scripts 경고 · vitest CJS 경고.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration(컨테이너를 띄움) 실행. 읽기 · git diff · git show · `npx eslint --print-config <파일>` · `npx vitest list`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP101-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
결과 대기(조정자): check --wait 30분, 완료 메일이 없으면 worker-read로 확정.
Placement: this machine (local), the user named it.
