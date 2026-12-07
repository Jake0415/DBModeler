역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-27 리뷰 — 로그인 잠김 감사 기록 문구(BH-login-011)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-27.md · D-027 · 목업 docs/ux/mockups/*.html + assets/app.js · docs/impl/trace/behaviors/*.json · docs/ux/01-design-guide.md
검토 대상: worktree t-p1-27(브랜치 Jake0415/t-p1-27) · 범위 8b4d194..6e30bde
명령: `git diff 8b4d194..6e30bde`
추적 ID: BH-login-011

중점:
1. 잠길 때 감사 act · why · target이 목업 login.html pushAudit와 같은가, 같은 트랜잭션 · 기존 필드(행위자 · IP · 시각 · result) 유지, 동시 실패(race) 때 중복 · 누락 없음.
2. audit/kinds.ts — 새 act 분류가 감사 로그 화면 칩 · 필터와 맞는가, 옛 ‘로그인 잠김’ 기록 표시 유지.
3. 보안: 감사를 줄이거나 빼지 않았는가, 사유 문자열에 비밀 값이 없는가. (조정자 답: 잠금 연장 때 재기록은 유지 — F-271)
4. 단위 · 통합 시험이 RED였던 동작을 실제로 증명하는가 · 범위 밖 파일 없음 · 비밀 값 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP127-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
