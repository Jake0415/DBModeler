역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-16f 재리뷰 1 — 수정 1이 TP116F-01 · 02를 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-16f.md · T-P1-16f-fix1.md
검토 대상: worktree t-p1-16f(브랜치 Jake0415/t-p1-16f) · 수정 범위 `git diff 4debec2..Jake0415/t-p1-16f`(5a7b84f · 5de7db2 — 4debec2는 main 병합 커밋), 전체 `main...Jake0415/t-p1-16f`
명령: `git diff 4debec2..Jake0415/t-p1-16f --stat` 뒤 필요한 파일만
추적 ID: T-P1-16f · MS-error-7 · TP116F-01 · TP116F-02

구현자 요약: error.filter.ts:55-63 · 73-77 — 5xx AppError(감사 실패 500 · 준비 점검 503)도 본문 requestId(= 머리 X-Request-Id, 원본 응답 복사) + 오류 로그 한 줄(상태 · code · reqId · 경로). 코드 · 문구 · 4xx 본문 그대로. 단위 request-id.test.ts에 5xx · 4xx AppError 2건, 통합 iam.users.test.ts:352 · 361 · sess-rev.propagation.test.ts:325 기대를 머리 = 본문 requestId로. RED 단위 1 · 통합 3 실패 → GREEN(기록 docs/impl/test-runs/20261206-1336_T-P1-16f_수정1_RED-GREEN.md).
조정자 답(지적하지 않음): G1 실패 2(session-gate rid · states/error-id rid)는 F-219(worktree 웹이 main api-client dist를 읽음) — 병합 뒤 main에서 조정자가 확인.

중점: 5xx 판정이 AppError · 일반 예외 모두 같은 경로인지, 로그 한 줄에 비밀 · 본문 · SQL이 들어가지 않는지, 원본 응답 복사가 다른 필드를 바꾸지 않는지, RED 증거가 의도한 이유의 실패인지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP116F-03부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
