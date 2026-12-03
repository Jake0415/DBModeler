역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-F083 재리뷰 1 — 수정 1(TPF083-01 test:record가 필수 러너 실행 사실 · 0건 · 건너뜀을 직접 확인, 통과 요약일 때만 종료 0) 확인
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-F083-fix1.md · 원래 지시서 T-P1-F083.md · docs/impl/03-test-plan.md §0-2 · §6-1
검토 대상: worktree t-p1-f083(브랜치 Jake0415/t-p1-f083) · 범위 dbbfcc5..d4e2da9(5cce641 수정 · d4e2da9 G1 요약)
명령: `git diff dbbfcc5..d4e2da9 --stat` · `git diff dbbfcc5..d4e2da9 -- scripts docs/impl/test-runs`
추적 ID: 없음 — 도구 작업

구현자 요약: trace-runner runFactContentProblems(상태는 trace-lib taskStatus 재사용) · buildSummary가 필수 러너마다 실행 사실 있음 · 1건 이상 · 건너뜀/todo/실행 안 함/예상된 실패 0 · 결과 JSON 0건 확인 → 어기면 ‘실패’ 요약 저장 · test-record.mjs는 verdict ≠ 통과면 종료 1(‘불안정 — 확인 필요’도 1). 본체를 test-record-lib recordLatestRun으로 옮김. 직접 확인: 통합 실행 사실 옮김 → 종료 1 · 깨끗한 실행 종료 0(755 통과).

볼 것: ① TPF083-01 해결 여부 — 실행 사실은 있는데 결과 JSON이 다른 실행 것(실행 id · 시각 대조)인 경우 · 실행 사실과 결과 JSON 건수가 서로 다를 때 · 단위만 있고 통합 결과 JSON 없음 · Playwright 설정이 생기면(T-P1-11a) 필수 러너가 아닌 러너의 실패가 무시되지 않는가 ② 종료 코드 경로 — 예외 · 저장 실패 때 0으로 끝나지 않는가 ③ 시험이 하위 프로세스 종료 코드를 실제로 단언하는가 ④ 새 결함 · 범위 밖 파일(apps/* · packages/* · package.json · lock) · G1 요약 비밀 값 · 홈 경로.
- 후속 F-162(같은 밀리초 실행 폴더)는 다시 올리지 않는다. 범위 기준점은 이번에는 브랜치 커밋(dbbfcc5)이다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration 실행. 읽기 · git diff · git show · `npx vitest run scripts/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적에 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TPF083-, 04부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
