역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 재리뷰 2 — 수정 2가 TP113-01 · 03 · 06을 고쳤는지 + 새 결함(시나리오 시험 · fixture 자체의 결함만 — 앱 구현 결함은 지적 대상 아님)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-13.md · T-P1-13-fix1.md · T-P1-13-fix2.md · T-P1-13c.md · docs/impl/03-test-plan.md §2 · §4
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 수정 범위 `494e799..Jake0415/t-p1-13`(a21691e main 병합 · 6044444 · d49383b — 병합 커밋은 `git diff a21691e..Jake0415/t-p1-13`로 이 브랜치 몫만), 전체 `origin/main...Jake0415/t-p1-13`
명령: `git diff a21691e..Jake0415/t-p1-13 --stat` 뒤 필요한 파일만
추적 ID: T-P1-13 · T-P1-13c · TP113-01 · 03 · 06

구현자 요약: 01 s13:236~250 expectMenuClickEndsSession — 클릭 뒤 주 프레임 문서 요청 0건 + 창 표식 유지 단언(RED: goto로 바꾸면 2/2 실패). 03 scenario-db.ts:120~170 — beforeAll이 자기 초기화 전에 DB 상태를 읽고 초기화 뒤 시드와 비교, 파일마다 붙는 확인 시험(:135), 앞 파일은 넘겨받기 기록(tmpdir, DB 이름 키) · 같은 실행 표시 NEODB_E2E_RUN(playwright.config.ts:20)일 때만 비교, 강제 실패 NEODB_E2E_FAIL_AT(관문 실행엔 안 씀). RED: afterAll 정리를 빼면 성공 · 중간 실패 두 경우 모두 다음 파일 확인 실패. 06 e2e/fixtures/db-claim.ts — 임시 파일에 다 쓴 뒤 linkSync 게시, reclaim은 rename으로 떼어 내 내용 · inode · mtimeNs · 크기 같을 때만 지움, 빈 · 못 읽는 점유는 살아 있음(60초 넘으면 버려짐), 단위 시험 6개(RED 3 실패).
실행 결과(구현자): e2e 126개 · 통과 116 · 실패 10(기존 구현 · 데이터 결함 그대로) · 미실행 0 · DB 충돌 0.
조정자 답(지적하지 않음): 실패 10건은 13f 수정 2 · T-P1-13s 몫. changedDuringRun은 F-233.

중점: 01 단언이 SPA 이동만 통과시키는가(리디렉션 · 서비스 워커 · 프리페치 오탐), 03 넘겨받기 기록이 다른 실행 · 다른 worktree · 재실행(--repeat-each · 재시도 retries)에서 섞이지 않는가 · 첫 파일 · 단독 실행에서 건너뛰지 않고 맞게 판정하는가 · NEODB_E2E_FAIL_AT가 관문 실행에 새어 들 위험, 06 60초 버려짐 판정이 긴 초기화 중인 살아 있는 작업자를 빼앗지 않는가, 확인 시험이 ci:e2e(main scripts/ci-e2e-lib.mjs) · trace-check 판정(시험 ID · 수)과 맞는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP113-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113-, 07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
