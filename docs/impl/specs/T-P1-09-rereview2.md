역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-09 재리뷰 2 — 수정 2(재리뷰 1 높음 TP109-07 ~ 10 · UX-1) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰
기준 문서: 수정 2 지시서 `git show origin/main:docs/impl/specs/T-P1-09-fix2.md`(지적 원문 요약) · 재리뷰 1 지시서 `git show origin/main:docs/impl/specs/T-P1-09-rereview1.md` · 처음 지시서 T-P1-09.md(8 · 9 · 10) · 목업 docs/ux/mockups/settings.html · assets/app.js · docs/impl/trace/behaviors/settings.json · docs/ux/01-design-guide.md §8
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 범위 cf8ba40..93e807f(e4c9357 수정 · 93e807f G1)
명령: `git diff cf8ba40..93e807f --stat` 뒤 필요한 파일만.
추적 ID: TP109-07 ~ 10 · UX-1 · BH-settings-113 · 131 · 141 · SC-42

구현자 요약:
- 07: userRules.ts:252 칸 묶음 GROUPS(소속 kind · 조회 범위 · 예외 · 사유를 한 묶음) — 한 칸만 바뀌어도 그사이 서버가 묶음 다른 칸을 바꿨으면 PATCH 없이 충돌 문구.
- 08: SettingsPage.tsx:92 ~ 100 선택 ID 고정(목록에서 빠졌을 때만 다시 고름, 발급 대기 중에는 빠져도 대상 유지). TempPasswordDialog.tsx:40 창 값은 발급 대상(forId)에 묶이고 실제 선택(owner, SettingsPage.tsx:259)이 바뀌면 지움(한 경로). UserPanel.tsx:170 등록 응답의 새 계정을 목록 캐시에 바로 넣음.
- 09: returnTo.ts:52 isSessionExit(로그인 · 오류 안내 경로, SELF_ROUTES 재사용) → useBlocker 조건에서 제외. 로그아웃 → /error?code=logout, 401 → /login.
- 10: SettingsPage.tsx:88 ~ 90 확인 창이 열린 뒤 저장 성공으로 dirty가 풀리면 blocker.proceed(). 저장 실패면 창 유지.
- UX-1: UserPanel.tsx:276 빈 회사 · 부서 ‘—’.
- G1 수정2 통과 1801 · 실패 0, web vitest 1611.

조정자 답(지적하지 않음): TP109-06(F-209) · TP109-11 · 12(F-214 · F-215) 후속 · 브라우저 화면 비교는 UX 단계 · 발급 대기 중 선택 계정이 목록에서 빠졌다가 응답 뒤에도 없으면 다른 계정으로 바뀌고 창 값이 지워지는 동작(계정이 없어진 경우라 받아들임).

중점: 수정이 지적을 정말 해결했는가(끝단 — 묶음 경계 밖 칸 · 동시에 여러 묶음, 발급 대기 중 목록 갱신 · 행 클릭 · 키보드 선택이 겹칠 때 값이 남거나 사라지는가, 세션 종료 경로 판정이 너무 넓어 미저장 확인을 건너뛰는 일반 경로가 생기지 않는가, proceed 뒤 이중 이동), 시험이 모의 객체로 거짓 통과하지 않는가, 새 결함 · 범위 밖 파일.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적별 `해결 · 일부 · 미해결`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP109-, 13부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
