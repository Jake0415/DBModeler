역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-26 리뷰 — P1 화면 불일치 고침(판 정보 꼬리 · 상단 바 기관명 · 성공 토스트 아이콘 색)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-26.md · D-027 · 목업 docs/ux/mockups/*.html + assets/app.js · docs/impl/trace/behaviors/*.json · docs/ux/01-design-guide.md
검토 대상: worktree t-p1-26(브랜치 Jake0415/t-p1-26) · 범위 8b4d194..6d27c58
명령: `git diff 8b4d194..6d27c58`
추적 ID: BH-login-002 · BH-error-001 · SC-00 · UIR-09

중점:
1. 판 정보 꼬리 글자 · 구분자 · 위치 · 스타일이 목업(login.html #lg-foot · error #err .foot + app.js)과 같은가. 빌드 값(Vite define) — 빌드 기계 경로 · 비밀이 번들에 들어가지 않는가, git 없는 환경(오프라인 묶음 빌드)에서 깨지지 않는가, 테스트 · 개발 서버에서도 값이 있는가.
2. ORG_NAME — 로그인 · 셸이 같은 값, 목업 상단 바 위치 · 스타일(span.org) 일치, 좁은 화면에서 깨짐 없음.
3. 토스트 색 — 성공만 바뀌고 경고 · 오류 · 정보 토스트 색은 그대로인가(선택자 범위), 디자인 토큰(var(--success)) 사용.
4. 단위 · 통합 시험이 RED였던 동작을 실제로 증명하는가 · 범위 밖 파일 없음 · 비밀 값 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP126-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
