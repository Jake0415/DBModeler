역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 리뷰 — 역할 시나리오 S-01 · S-09 · S-13 E2E
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-13.md · docs/impl/01-task-list.md §2(S-01 · S-09 · S-13) · docs/impl/03-test-plan.md §1 · §2(G3) · §4(계정 표) · 목업 docs/ux/mockups/*(셸 · login · error · settings) + assets/app.js(buildShell) · packages/rules PERMS
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 범위 `origin/main...Jake0415/t-p1-13`(e2ddca3 · dd965a9)
명령: `git diff origin/main...Jake0415/t-p1-13 --stat` 뒤 필요한 파일만 `git diff origin/main...Jake0415/t-p1-13 -- <파일>`
추적 ID: S-01 · S-09 · S-13 · R-05 · BH-_shell-* · BH-error-* · BH-login-*

구현자 요약: e2e/scenarios/support.ts + s01-role-menus(11계정 메뉴 · /settings · /audit · API 403 54건) · s09-temp-password(tdatmp 9단계) · s13-revoke-session(tadm ‖ tmod 두 창 10단계). --workers=1 실행 88개 중 86 통과, 실패 2(BH-login-035 토스트 없음 · BH-_shell-059 앱 안 이동 — 구현 결함, 다른 작업이 고침). 병렬 DB 충돌은 설정 작업(T-P1-13c)이 고침. 배정 단계가 뒤인 칸(ops-status · R-11 조회 범위 · 결재 API · 회수된 권한의 API 거부)은 시험을 만들지 않음.

중점:
1. 기대값의 출처: S-01 표(메뉴 · 403 · API)가 목업 buildShell · PERMS에서 끌어낸 것인가, 구현을 보고 맞춘 기대(거짓 통과)가 섞였는가.
2. 시험이 실제로 실패할 수 있는가(항상 참 단언 · 너무 넓은 선택자 · 타임아웃으로 넘어감 · try/catch로 삼킴).
3. 시나리오가 시험 사이 상태를 남겨 다른 시험 결과에 영향을 주는가(계정 상태 되돌림 · DB 초기화 시점).
4. 제목 태그 형식(`[S-01]` · 함께 덮는 행)이 trace-lib 형식과 맞는가, 미룬 칸이 정말 배정 단계가 뒤인가(requirements.json phase).
5. 비밀번호 · 세션 값이 결과 · 첨부 · 로그에 남지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
