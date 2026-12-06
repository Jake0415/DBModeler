역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-20 재리뷰 1 — 수정 1이 TP120-01 ~ 04를 고쳤는지 + 새 결함 / test:record 뒤 단계 배정 fixme 보류 칸 · 무시 경로 변경 감시(D-022 · F-233 · F-251)
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-20.md · docs/impl/decisions/D-022-test-record-deferred-fixme.md · docs/impl/03-test-plan.md(G1 · ‘건너뛴 시험은 통과가 아니다’)
검토 대상: worktree t-p1-20(브랜치 Jake0415/t-p1-20) · 수정 범위 `git diff e5256bb..Jake0415/t-p1-20 -- scripts`(ac58d2e · b0d508a, origin/main 병합 6d64a5f 포함), 전체 `origin/main...Jake0415/t-p1-20`. 앞 리뷰 D:/project/r20.txt · 지시서 docs/impl/specs/T-P1-20-fix1.md
명령: `git diff e5256bb..Jake0415/t-p1-20 --stat -- scripts` 뒤 필요한 파일만

구현자 요약: 01 — 현재 단계는 progress 작업 표 단계 열(ID 정확히), 못 읽으면 P1. 02 — requirements.json 지문 = 지금 입력 지문(trace-lib inputsHash) = 실행 meta 지문, 작업 ID는 trace:check와 같은 taskIds(01-task-list), 묶음 Pk:는 뒤 단계일 때만, 하나라도 확인 못 하면 보류 안 함(이유 deferredOff). 03 — 예상 · 결과 상태 skipped, 모든 결과 skipped, fixme 주석만(skip 주석 없음)일 때만. 04 — MS 행만. RED 7 → GREEN, G1 통과 2485 · 보류 75 · deferredOff 없음. 지시서와 다른 점: 작업 ID 근거를 progress 대신 01-task-list(조정자 수락 — progress에 뒤 단계 작업 행이 없음).

중점: 보류 조건이 D-022보다 넓지 않은지 — fixme만(skip · todo · fail은 제외)인지, ID가 없거나 하나라도 현재 단계 이하 · 미배정이면 건너뜀(실패)인지, 단계 비교(P1 < P2 …)와 배정 해석 오류 시 안전한 쪽(실패)으로 가는지, 현재 단계 추정이 틀려 더 뒤 단계로 잡히는 경로(예: --task 값 조작 · progress 행 못 찾음)가 없는지. 무시 경로 판정이 추적 대상 파일 변경을 놓치지 않는지(NUL 분리 · 빈 입력 · git 오류 시 changedDuringRun을 켜는 쪽인지). trace-check 끝 관문 판정과 어긋나지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP120-06부터). outcome: 막는 실패 0이면 succeeded.
