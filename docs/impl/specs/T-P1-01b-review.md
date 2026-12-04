역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-01b 리뷰 — `npm run ci:e2e`(scripts/ci-e2e.mjs · ci-e2e-lib.mjs)
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 `git show origin/main:docs/impl/specs/T-P1-01b.md` · docs/impl/03-test-plan.md §2(G3 · G6) · §4(main 관문 ① ~ ③ · 초기화) · §6-1
검토 대상: worktree t-p1-01b(브랜치 Jake0415/t-p1-01b) · 범위 `origin/main...Jake0415/t-p1-01b`(354133d · 12f69dc)
명령: `git diff origin/main...Jake0415/t-p1-01b --stat` 뒤 필요한 파일만.
추적 ID: 01-task-list T-P1-01b

구현자 요약: ① 체크아웃 판정(isWorktree 재사용) ② worktree → e2e:db:reset(TEMPLATE 없으면 --snapshot 안내 후 1) / 기본 체크아웃 → e2e:db:prepare 뒤 .env 두 주소 DB가 neodb_gate인지 확인 ③ API_PORT · WEB_PORT 127.0.0.1 · ::1 접속 시험 — 떠 있으면 실패 ④ npm run e2e(PLAYWRIGHT_JSON_OUTPUT_NAME=playwright-report/ci-e2e.json, 지난 파일 삭제, E2E_REUSE_SERVER 지움, webServer는 기존 설정) ⑤ finally 정리 — 10초 대기 후 남은 포트 LISTENING 프로세스 taskkill /T /F(또는 lsof → kill) ⑥ 판정 — 종료 코드 0 · JSON 있음 · 수 > 0 · 실패 · 불안정 · 건너뜀 · 전역 오류 0. 비밀 값 가림(값 그대로 + redactSecrets 재사용, 결과 JSON도 다시 씀). 단위 24 · 실제 실행 15 통과 · 일부러 실패 → 1 · 포트 점유 → 1.

중점:
1. ⑤ 정리가 이 실행이 띄우지 않은 프로세스를 죽일 수 있는가(③과 ⑤ 사이 다른 프로그램이 같은 포트를 잡는 경우, PID 재사용, 포트 번호만으로 고르는 것) — 다른 worktree · 개발 서버 · 사용자 프로그램 종료 위험.
2. ⑥ 판정이 ‘실행 안 됨’ · 일부 프로젝트만 실행 · test.fail(예상 실패) · fixme를 통과로 세지 않는가(G6: expectedStatus failed 0, 예외는 MS fixme만).
3. main 관문 경로: neodb_gate 확인이 §4 ① ~ ③을 지키는가, 다른 DB를 건드릴 여지.
4. 비밀 값이 콘솔 · 결과 JSON · 오류 메시지에 남는 경로.
5. 시험 거짓 통과 · 새 결함 · 범위 밖 파일.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record · ci:e2e 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP101B-, 01부터), 보안은 `· 보안`. outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
