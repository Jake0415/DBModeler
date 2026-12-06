역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13s 재리뷰 1 — 수정 1이 TP113S-01을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-13s.md · T-P1-13s-fix1.md · docs/impl/03-test-plan.md §4
검토 대상: worktree t-p1-13s(브랜치 Jake0415/t-p1-13s) · 수정 범위 `git diff 1f194ba..Jake0415/t-p1-13s`(3ce7092 · fefe528), 전체 `origin/main...Jake0415/t-p1-13s`
명령: `git diff 1f194ba..Jake0415/t-p1-13s --stat` 뒤 필요한 파일만
추적 ID: T-P1-13s · S-09 · R-05 · TP113S-01

구현자 요약: e2e/auth/temp-pw-template-expired.spec.ts(새) — ① TEMPLATE 지문 · tdatmp 원래 기한 저장 → TEMPLATE tdatmp 기한 = 지금 - 1일 ② 실제 resetScenarioDb(resetCore) ③ 복제 DB 기한이 [시작 DB 시각 + 24h - 2초, 끝 + 24h + 2초], TEMPLATE은 지난 값 그대로 ④ tdatmp UI 로그인 200 · pwChangeRequired true ⑤ users(pw_temp_until 제외) · user_roles · audit.events · tdatmp 외 기한 지문 복제 = TEMPLATE. finally: TEMPLATE 복원 → 지문 원상 확인 → 다시 초기화. RED: 시험 쪽 exec 주입으로 새로 고침 UPDATE만 건너뜀 → 1 실패(하루 전 값) → GREEN. G1 2293 통과 · 실패 0.
조정자 답(지적하지 않음): 강제 종료 시 TEMPLATE에 지난 기한이 남을 수 있음(다음 초기화가 새로 고침 · --snapshot 복구) — 알려진 한계. openapi-no-db 5초 제한 불안정은 환경 · 별도 후속. 앱 쪽 TEMP_PASSWORD_HOURS 중복은 F-239.

중점: 시험이 실제로 잡는지(RED 주입이 확인 경로를 거치는지 · 허용 오차가 너무 넓지 않은지), TEMPLATE을 바꾸는 시험이 다른 시험(같은 worktree DB · 병렬)과 간섭하지 않는지(workers: 1 · 잠금), 복원 실패 시 다음 실행이 깨지지 않는지, 지문 비교 범위가 요구 5를 덮는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP113S-02부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
