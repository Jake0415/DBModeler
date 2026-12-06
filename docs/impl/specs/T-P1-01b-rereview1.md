역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-01b 재리뷰 1 — 수정 1이 TP101B-01 ~ 06을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: 처음 지시서 docs/impl/specs/T-P1-01b.md · 수정 지시서 docs/impl/specs/T-P1-01b-fix1.md · docs/impl/03-test-plan.md §2(G3 · G6) · §4(main 관문 ① ~ ③)
검토 대상: worktree t-p1-01b(브랜치 Jake0415/t-p1-01b) · 수정 범위 `12f69dc..Jake0415/t-p1-01b`(a91a926 · 7dbcd9a), 전체 범위 `origin/main...Jake0415/t-p1-01b`
명령: `git diff 12f69dc..Jake0415/t-p1-01b --stat` 뒤 필요한 파일만 `git diff 12f69dc..Jake0415/t-p1-01b -- <파일>`
추적 ID: T-P1-01b · TP101B-01 ~ 06

구현자 요약(ci-e2e-lib.mjs): 01 processOwner(자식 PID+시작 시각과 자손) · 실행 중 3초마다 프로세스 표 · cleanupServers(webServer 종료 대기 → 남은 점유는 소유일 때만 taskkill /T, 아니면 보고 · 실패). 02 자식 E2E_REUSE_SERVER='0'. 03 judgeReport — 시험마다 trace-lib playwrightStatus, 예외는 태그가 모두 MS이고 배정 단계 > --phase(기본 P1)인 fixme만, 설정 프로젝트마다 실행 > 0. 04 dbTargetProblems(.env · 자식 환경 주소 각각 기대 DB와) + current_database() + pg_stat_activity(PGAPPNAME). 05 파일 · 프로세스 비밀 모두 · 길이 제한 없음 · 4자 미만 비밀이 결과에 있으면 실패 · 원본은 임시 폴더, 가린 결과만 게시. 06 maskJsonValue(파싱 뒤 문자열 값만). trace-lib.mjs에서 playwrightStatus · eachPlaywrightSpec 공유로 꺼냄(동작 같음 주장). ci:e2e 실제 실행 종료 0 · 시험 15. G1 통과 2020.

중점:
1. 01 ~ 06이 정말 막혔는가(소유 판정 빈틈 — PID 재사용 · 시작 시각 비교 · 자손 판정, 남의 프로세스를 끄는 경로가 남는가).
2. 03 판정이 trace-check 끝 관문 판정과 같은 규칙인가 · MS fixme 예외가 너무 넓지 않은가(태그 섞인 제목 · 단계 없는 MS · --phase 잘못된 값).
3. trace-lib.mjs 추출이 기존 trace-check · trace-test 동작을 바꾸지 않았는가.
4. 04 pg_stat_activity 확인이 실제 서버 접속을 놓치는 경우(접속 풀이 늦게 연결 · PGAPPNAME 덮임)에 거짓 통과하지 않는가.
5. 비밀이 콘솔 · 결과 · 임시 파일에 남는 경로.
6. 시험이 모의 객체로 거짓 통과하지 않는가 · 범위 밖 파일 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · ci:e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP101B-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP101B-, 07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
