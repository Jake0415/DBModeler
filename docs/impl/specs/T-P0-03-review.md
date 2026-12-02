역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P0-03 리뷰 — trace:check 태그 없는 시험 · 제외 근거 · 목업 장치 제외 목록
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/03-test-plan.md §0-2 · §0-7 · §0-8 · §2 G6 ⑤ ⑥ · §8 셋째 줄 · docs/impl/00-orchestration-plan.md §15 · 지시서 docs/impl/specs/T-P0-03.md
검토 대상: worktree t-p0-03(브랜치 Jake0415/t-p0-03) · 범위 8325f24..e8b3e8e
바뀐 파일: scripts/trace-check.mjs · scripts/trace-lib.mjs · scripts/test/trace-check.test.ts(새)
명령: `git diff 8325f24..e8b3e8e -- scripts`
추적 ID: 없음 — 도구 작업

중점:
1. end 관문: 태그 없는 시험의 실패 · 건너뜀(skip · todo · fixme · pending) · 예상된 실패(vitest fails · Playwright expectedStatus failed) · 불러오기 실패 · timedOut · interrupted가 실패가 되는가. 행 태그 있는 시험(배정 단계가 뒤인 MS fixme 포함)을 이 규칙이 잘못 잡지 않는가. 구현자 주의점: vitest JSON은 it.fails가 예상대로 실패하면 passed로 남겨 정적 선언으로만 잡힌다 — 동적 제목의 fails를 놓치는 것이 관문을 거짓 통과시키는지 판단.
2. 제외 판정: 범위(P1 ~ Pn) 안 exempt-pending · exempt-no-decision이 그 단계 end에서 실패 · 범위 밖 pending 무시 · 단계 없는 행 pending은 P6에서만(구현자 판단 — 시험 계획 §0-7 ‘그 단계 끝 전에’와 맞는지). 목업 장치 제외(결정 ID 없음 + 사유 ‘목업’)는 exempt 유지 + 보고서 목록 — decision이 붙으면 그 결정 상태로.
3. start 관문 판정이 바뀌지 않았는가(지금 P1 start 통과 유지).
4. T-P0-01(meta 러너 판정 · metaRunnerProblems) · T-P0-02(목업 지문 · git 실패 예외) 동작을 약화하지 않았는가. trace-lib.mjs에 더한 함수가 기존 호출 동작을 바꾸지 않는가.
5. 시험이 허용 · 거부 · 경계 사례를 실제 단언으로 확인하는가. trace-check.mjs 본문(최상위 CLI)에 시험 안 된 판정이 남았는가.
6. 구현자 보고(조정자 확인): npm test 103 통과 · trace-lib.mjs 줄 100% · 임시 태그 없는 시험으로 end 관문이 ‘태그 없는 시험 3개가 통과하지 않음’ 실패 · start 통과 · build 0.

금지: 파일 수정 · 커밋 · trace:test · trace:check --report(파일을 씀) 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
