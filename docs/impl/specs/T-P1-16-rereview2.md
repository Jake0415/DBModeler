역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-16 재리뷰 2 — 수정 2가 TP116-01 · 03 · 04를 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-16.md · T-P1-16-fix1.md · T-P1-16-fix2.md(조정자 판정 — TP116-06은 F-241) · docs/ux/mockups/login.html 55 ~ 59줄 · db-catalog.html 54 · 100 · 123 ~ 128줄 · docs/impl/specs/T-P1-08.md 5 ~ 6항
검토 대상: worktree t-p1-16(브랜치 Jake0415/t-p1-16) · 수정 범위 `git diff 9d2b269..Jake0415/t-p1-16`(dcf85e7 · 394cc1c), 전체 `origin/main...Jake0415/t-p1-16`
명령: `git diff 9d2b269..Jake0415/t-p1-16 --stat` 뒤 필요한 파일만(생성물은 표본만)
추적 ID: T-P1-16 · MS-login-2 · MS-db-catalog-* · TP116-01 · 03 · 04

구현자 요약: 01 state-check.ts:52 보이는 패널 하나 + 선택 탭 연결 확인. 03 states-gen.mjs:58 · state-check.ts:74 수집 버튼 표시 · 비활성 · 사유 필수, 원천 관리 숨김 따로. 04 state-check.ts:104 · :226 만료 안내 목적지 + tmulti 로그인 뒤 /model?area=rq 복귀. 생성기 RED 5 · GREEN 13, 반례 RED 3. 84건(활성 9 · fixme 75). P1 8 통과 · 1 실패(MS-error-7). G1 2300 통과 · 1 실패 · fixme 75.
조정자 답(지적하지 않음): MS-error-7은 T-P1-16f. TP116-06(ERP 판 준비)은 F-241(P2 활성화 때). MS-term-wizard-1 · 2 fixme는 F-238 대기. changedDuringRun은 F-233.

중점: 세 지적이 정말 막히는지(대상 0개 통과 · 다른 패널 통과 · 목적지 없는 복귀 통과 경로가 남았는지), 반례 시험이 실제 단언을 거치는지, 새 단언이 P1 다른 상태를 흔들지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP116-07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
