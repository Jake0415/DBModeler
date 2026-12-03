역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F083 리뷰 — trace:test에 통합 시험 러너(integration) 붙이기
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-F083.md · docs/impl/03-test-plan.md §0-2(건너뜀 · 실행 안 함 = 통과 아님) · §0-8 · §2 G1 · G6 · §6-1
검토 대상: worktree t-p1-f083(브랜치 Jake0415/t-p1-f083) · 범위 6007453..dbbfcc5(905a014 구현 + 시험 · dbbfcc5 G1 요약)
명령: `git diff 6007453..dbbfcc5 --stat` · `git diff 6007453..dbbfcc5 -- scripts docs/impl/test-runs`
추적 ID: 없음 — 도구 작업

구현자 요약: 러너 integration = `npx vitest run -c vitest.integration.config.ts`(integrationRunArgs) · 결과 integration.json · 실행 사실 vitest-integration-tasks.json · Allure 같은 폴더 · REQUIRED_RUNNERS = ['vitest','integration'] · 건너뜀 판정은 기존 judgeIntegrationRun 재사용 · trace:check가 단위 · 통합 실행 사실을 합침(mergeTaskFiles) · test-record-lib는 안 고침. 직접 확인: it.skip → 종료 1 · DOCKER_HOST 잘못 → 종료 1.

중점:
1. **거짓 통과 경로**: 통합 러너가 돌지 않았거나(명령 실패 · 결과 파일이 예전 실행 것 · 실행 사실 파일 없음 · 0건) 건너뜀 · todo가 있을 때 trace:test · trace:check end · test:record 셋 다 실패로 끝나는가. CLI `--reporter`가 설정 reporters를 대신한다는 점 — 판정 리포터를 다시 붙인 것이 빠지는 경로가 없는가(설정 파일이 바뀌면 조용히 빠지는지).
2. 결과 파일 섞임: 이전 실행의 integration.json · vitest-integration-tasks.json이 남아 있을 때 새 실행이 실패해도 옛 파일로 통과하지 않는가(실행 전 지우기 · 실행 id 대조). Allure 원본 같은 폴더 — 단위 · 통합 결과가 서로 지워지거나 덮이지 않는가.
3. mergeTaskFiles: 같은 시험 id · 제목이 두 러너에 있을 때 한쪽 실패가 다른 쪽 통과로 덮이지 않는가.
4. 시험이 판정을 실제로 단언하는가(고정값 바꿈 3곳이 판정을 약하게 만든 것은 아닌가 — 합계 2 → 4 등).
5. 범위 밖 파일 변경 없음(package.json · lock · apps/* · packages/* 안 바뀜) · G1 요약에 비밀 값 · 홈 경로 없음.
- 구현자가 남긴 것(다시 올리지 않아도 됨): trace-lib scanTestFiles가 `*.integration.ts`를 모으지 않음 · openapi-no-db 5초 시간 초과(부하 때) · 이제 trace:test에 Docker 필요(의도) · 03-test-plan 문장 수정(조정자 몫).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration(컨테이너를 띄움) 실행. 읽기 · git diff · git show · `npx vitest run scripts/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TPF083-). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
