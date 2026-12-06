역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 재리뷰 3 — 수정 3이 TP113-03 · 06 · 08을 고쳤는지(방식 변경) + 새 결함(시나리오 시험 · fixture 자체의 결함만 — 앱 구현 결함은 지적 대상 아님)
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 3
기준 문서: docs/impl/specs/T-P1-13.md · T-P1-13-fix2.md · T-P1-13-fix3.md · docs/impl/03-test-plan.md §2 · §4
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 수정 범위 d7580b7(main 병합) 뒤 `git diff d7580b7..Jake0415/t-p1-13`(7ef744d · cefa64c), 전체 `origin/main...Jake0415/t-p1-13`
명령: `git diff d7580b7..Jake0415/t-p1-13 --stat` 뒤 필요한 파일만
추적 ID: T-P1-13 · T-P1-13c · TP113-03 · 06 · 08

구현자 요약:
- 06: 파일 점유(db-claim.ts) 삭제 → e2e/fixtures/db-lock.ts — 관리 DB(postgres) 접속에서 pg_try_advisory_lock(sha256("neodb-scenario-db-reset:"+DB 이름) 앞 8바이트), 15초 재시도, beforeAll 잡고 afterAll finally에서 품(scenario-db.ts:103 · 118). 실제 Postgres 시험 3건(db-lock.spec.ts — 동시 · 접속 끊김 · 다른 DB).
- 03: 넘겨받기 기록 · 파일별 확인 시험 삭제 → afterAll이 restoreSeed 뒤 지문 비교(다르면 던짐 — 그 파일 마지막 시험 실패로 기록) + globalTeardown(e2e/fixtures/seed-teardown.ts, playwright.config.ts:43)이 실행 끝 DB를 TEMPLATE과 비교(결과 JSON errors · ci:e2e 전역 오류). s13:272 종료 정리 시험이 restoreSeed로 시작(격리 결함 수정).
- 08: NEODB_E2E_RUN 삭제, 관문 실행(CI · NEODB_CI_RUN · NEODB_ALLURE_RESULTS · npm_lifecycle_event ci:e2e|trace:test|test:record)에서 NEODB_E2E_FAIL_AT 거부(playwright.config.ts:19 · e2e-guard.ts:21).
- 실행: e2e 124 · 통과 123 · 실패 1(S-13 전화번호 — T-P1-13s 몫) · DB 충돌 0 · 전역 오류 0. RED 증거: restoreSeed 뺀 상태에서 afterAll · globalTeardown 오류.
조정자 답(지적하지 않음): 남은 실패 1건은 T-P1-13s(시험 계정 전화번호) 몫. changedDuringRun은 F-233. playwright.config.ts의 전역 workers: 1은 T-P1-13s가 따로 넣는 중(병합 때 합침 — 이 브랜치의 chromium-db workers 1과 겹쳐도 지적 아님).

중점: 잠금이 정말 서로 막는지(키 충돌 · 접속 끊김 때 풀림 · 다른 worktree DB와 간섭 없음 · 잠금 접속 누수), afterAll 확인이 실패를 숨기지 않는지(오류가 결과 JSON에서 실패로 세지는지 — 통과로 보이는 경로), globalTeardown이 관문(ci:e2e · trace:test)에서 실제 실패로 세지는지, 관문 실행 판별에서 빠지는 경로(직접 npx playwright 등 — 관문 경로가 아닌 것은 지적 아님), 걷어낸 것의 남은 참조.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(앞 지적 번호를 이어서 — 같은 결함이면 같은 ID, 새것은 TP113-09부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
