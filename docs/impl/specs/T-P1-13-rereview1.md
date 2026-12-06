역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 재리뷰 1 — 수정 1이 TP113-01 ~ 05 · T-P1-13c를 고쳤는지 + 새 결함(시나리오 시험 자체의 결함만 — 앱 구현 결함은 지적 대상 아님)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-13.md · T-P1-13-review.md · T-P1-13-fix1.md · T-P1-13c.md · docs/impl/03-test-plan.md §2 · §4 · docs/ux/02-flows.md(S-01 · S-09 · S-13)
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 수정 범위 `dd965a9..Jake0415/t-p1-13`(4ff5594 · 494e799), 전체 `origin/main...Jake0415/t-p1-13`
명령: `git diff dd965a9..Jake0415/t-p1-13 --stat` 뒤 필요한 파일만
추적 ID: T-P1-13 · T-P1-13c · TP113-01 ~ 05 · S-01 · S-09 · S-13

구현자 요약: 01 s13 '앱 안 이동' describe(:223~257) — 회수 · 중지 직후 열린 창에서 메뉴 클릭(새로 고침 없음), BH-_shell-059 태그는 이 둘만. 02 s13 :207 — 단계마다 감사 조회로 행 수집, 끝 시험에서 expect.soft. 03 scenario-db.ts:124~138 — afterAll이 성공 · 실패 모두 시드로 되돌리고 iam 표 지문 대조, 정리 시험 s09 :126 · s13 :259. 04 s01 :109 숨김 · :162 표시(아이콘 · href · aria-label · title · 점 없음). 05 s01 :41 expect403ReplacesHistory. 13c playwright.config.ts:25 · :46~47 — chromium-db 프로젝트(e2e/{auth,scenarios,rbac}) workers 1 · fullyParallel false, scenario-db.ts:41 claimScenarioDb(os.tmpdir 점유 파일, 15초 대기 뒤 '병렬 초기화' 오류).
실행 결과(구현자): e2e 92개 · 통과 82 · 실패 10(모두 구현 결함 — BH-_shell-059 ×2 · BH-_shell-027 ×6 · BH-login-035 ×1 · 감사 내용 '· 전화번호 수정' ×1) · 미실행 0 · DB 충돌 0.
조정자 답(지적하지 않음): 실패 10건은 구현 · 시험 데이터 몫으로 배정함(13f 수정 2 · T-P1-13s). BH-_shell-027 N>0 점은 P2②. changedDuringRun은 F-233.

중점: 시험이 실제로 기대(목업 · 흐름)를 확인하는가(약한 단언 · 항상 통과 · 잘못된 태그), afterAll 정리가 실패 경로에서도 확실한가 · 다른 시험 파일과 경합하지 않는가, claimScenarioDb 점유 파일이 남거나 다른 worktree와 섞이지 않는가(DB 이름 키), playwright.config 변경이 trace:test · test:record · ci:e2e(main scripts/ci-e2e-lib.mjs — 이제 main에 있음) 판정과 맞는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP113-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113-, 06부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
