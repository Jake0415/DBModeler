역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-20 재리뷰 2 — 수정 2가 TP120-02 · 03을 고쳤는지 + 새 결함 / test:record 뒤 단계 배정 fixme 보류(D-022)
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-20.md · docs/impl/decisions/D-022-test-record-deferred-fixme.md · docs/impl/03-test-plan.md(G1 · ‘건너뛴 시험은 통과가 아니다’)
검토 대상: worktree t-p1-20(브랜치 Jake0415/t-p1-20) · 수정 범위 `git diff b0d508a..Jake0415/t-p1-20 -- scripts`(363b7a2), 전체 `origin/main...Jake0415/t-p1-20`. 앞 리뷰 D:/project/r20rr1.txt · G1 기록 docs/impl/test-runs/20261206-1611_T-P1-20_수정2.md
명령: `git diff b0d508a..Jake0415/t-p1-20 --stat -- scripts` 뒤 필요한 파일만

구현자 요약: 02 — assign.json이 없거나 · 읽기 실패 · 형식(screens · rows 객체) 오류면 보류하지 않고 deferredOff에 이유. 원본 없음 1 · 형식 오류 5 시험 추가. 03 — 시험과 모든 시도의 주석이 fixme 단독일 때만 보류(fixme+fail · fails · todo · 시도 주석 섞임 시험 추가). RED 7 → GREEN 20, vitest 2123, G1 통과 2491 · 실패 0 · 건너뜀 0 · 보류 75.

중점: TP120-02 · 03이 실제로 닫혔는지(안전한 쪽 = 보류 안 함 = 실패로 셈), 고치며 보류 조건이 D-022보다 넓어지거나 다른 경로(rows 일부만 무효 · 빈 객체 · 주석 type 대소문자 · description 붙은 fixme)로 새지 않는지. 앞 지적 중 이미 followups로 간 것(TP120-05 · F-255)은 다시 막는 지적으로 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP120-07부터 — 06까지 쓴 경우 확인). outcome: 막는 실패 0이면 succeeded.
