역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-20 리뷰 — test:record 뒤 단계 배정 fixme 보류 칸 · 무시 경로 변경 감시(D-022 · F-233 · F-251)
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P1-20.md · docs/impl/decisions/D-022-test-record-deferred-fixme.md · docs/impl/03-test-plan.md(G1 · ‘건너뛴 시험은 통과가 아니다’)
검토 대상: worktree t-p1-20(브랜치 Jake0415/t-p1-20) · `git diff origin/main...Jake0415/t-p1-20`(4810cdc · 59f4fb9 · e5256bb)
명령: `git diff origin/main...Jake0415/t-p1-20 --stat` 뒤 필요한 파일만

구현자 요약: test-record-lib에 보류 판정 — requirements.json 배정을 isAssignedRow로 해석, 현재 단계 = --phase → progress 작업 행 → 작업 ID → P1. 목록 상위 20 + 건수. NEODB_RECORD_STRICT_SKIP=1이면 예전 판정. trace-test는 `git -c core.quotepath=false check-ignore -z --stdin`, changedTrackedFiles로 분리. 시험 [F-251][D-022] 11 · [F-233] 2, RED → GREEN. G1 통과 2482 · 실패 0 · 건너뜀 0 · 보류 75 · changedDuringRun false.

중점: 보류 조건이 D-022보다 넓지 않은지 — fixme만(skip · todo · fail은 제외)인지, ID가 없거나 하나라도 현재 단계 이하 · 미배정이면 건너뜀(실패)인지, 단계 비교(P1 < P2 …)와 배정 해석 오류 시 안전한 쪽(실패)으로 가는지, 현재 단계 추정이 틀려 더 뒤 단계로 잡히는 경로(예: --task 값 조작 · progress 행 못 찾음)가 없는지. 무시 경로 판정이 추적 대상 파일 변경을 놓치지 않는지(NUL 분리 · 빈 입력 · git 오류 시 changedDuringRun을 켜는 쪽인지). trace-check 끝 관문 판정과 어긋나지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID TP120-01부터). outcome: 막는 실패 0이면 succeeded.
