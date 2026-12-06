역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-20 재리뷰 3 — 수정 3이 TP120-02 잔여를 고쳤는지 + 새 결함 / test:record 뒤 단계 배정 fixme 보류(D-022)
난이도: L1
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 3
기준 문서: docs/impl/specs/T-P1-20.md · docs/impl/decisions/D-022-test-record-deferred-fixme.md · docs/impl/03-test-plan.md(G1 · ‘건너뛴 시험은 통과가 아니다’)
검토 대상: worktree t-p1-20(브랜치 Jake0415/t-p1-20) · 수정 범위 `git diff 0465d8c..Jake0415/t-p1-20 -- scripts`(a7b7ea9 · d69e935), 전체 `origin/main...Jake0415/t-p1-20`. 앞 리뷰 D:/project/r20rr2.txt · G1 기록 docs/impl/test-runs/20261206-1626_T-P1-20_수정3.md · 지시서 docs/impl/specs/T-P1-20-fix3.md
명령: `git diff 0465d8c..Jake0415/t-p1-20 --stat -- scripts` 뒤 필요한 파일만

구현자 요약: trace-lib에 resolveAssign · isPhase(P1~P6, isAssignedRow도 같은 해석)를 두어 trace-extract(결과 그대로, 무효 항목은 경고만)와 test-record deferralBasis가 공유. 보류 후보(MS 행)마다 원본 배정 항목(행 값, 화면 값이 쓰이면 화면 값도)이 무효면 보류 안 함 · 건너뜀 · deferredOff에 id(이유). 추적표를 실제로 다시 만든 RED 17 → GREEN(무효 행 10종 · 화면 6종), 유효 행 > 무효 화면 3종 보류 허용. scripts 1052 · G1 통과 2513 · 보류 75.

중점: TP120-02가 실제로 닫혔는지(무효 배정이 어느 경로로도 보류로 세어지지 않는지), trace-extract를 바꿔 **추적표 결과(requirements.json · 판정)가 달라지지 않았는지**(main과 같은 입력이면 같은 출력), isAssignedRow 해석 변경이 trace-check 판정을 바꾸지 않는지, 보류 조건이 D-022보다 넓어지지 않았는지. TP120-03 · 05 · F-255는 다시 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP120-06부터). outcome: 막는 실패 0이면 succeeded.
