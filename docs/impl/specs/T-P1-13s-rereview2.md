역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13s 재리뷰 2 — 수정 2가 TP113S-02 · 03을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-13s.md · T-P1-13s-fix2.md · docs/impl/03-test-plan.md §4
검토 대상: worktree t-p1-13s(브랜치 Jake0415/t-p1-13s) · 수정 범위 `git diff fefe528..Jake0415/t-p1-13s`(7ebc4c9 · 8b50ca9), 전체 `origin/main...Jake0415/t-p1-13s`
명령: `git diff fefe528..Jake0415/t-p1-13s --stat` 뒤 필요한 파일만
추적 ID: T-P1-13s · S-09 · R-05 · TP113S-02 · TP113S-03

구현자 요약: TP113S-02 — e2e/auth/temp-pw-template-expired.spec.ts:115 시험 제목을 [S-09][R-05][T-P1-13s][TP113S-01][TP113S-02][TP113S-03]으로, 이 작업 처음 시험 16개 제목에 [T-P1-13s]를 붙임(packages/domain/test/test-accounts.test.ts 4 · packages/db/test/integration/seed-test.integration.ts:68 1 · scripts/test/e2e-db-prepare.test.ts 4 · scripts/test/e2e-db-reset.test.ts 7 — 지시서 항목 1에 따라 제목 문자열만). TP113S-03 — TEMPLATE 변경 전 지문 네 항목 저장(:69 fpBefore) → (가) 복제 DB(:100) · (나) 정리 뒤 TEMPLATE(:113)을 각각 이것과 대조. G1 2293 통과 · 실패 0.
조정자 답(지적하지 않음): TP113S-04(복원 실패 정리)는 F-245 후속. 강제 종료 시 TEMPLATE 잔여는 알려진 한계. openapi-no-db 불안정은 F-244.

중점: 공용 패키지 · scripts 시험 파일 변경이 **제목 문자열뿐**인지(시험 동작 · 단언 변화 없음), trace 수집이 새 제목을 S-09 · R-05 · T-P1-13s 행으로 잡는지, fpBefore 대조가 TEMPLATE 변경 · 복원 경로를 실제로 잡는지(변경 전 값 기준 · 비교 항목 누락 없음).

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP113S-05부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
