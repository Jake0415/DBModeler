역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13f 리뷰 — 비밀번호 변경 성공 토스트(BH-login-035) · 앱 안 이동 때 세션 다시 확인(BH-_shell-059)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-13f.md · 목업 docs/ux/mockups/login.html 106줄 · assets/app.js(revoked 이동 · flash) · docs/ux/01-design-guide.md(토스트 · §11.2) · docs/impl/03-test-plan.md §1
검토 대상: worktree t-p1-13f(브랜치 Jake0415/t-p1-13f) · 범위 `origin/main...Jake0415/t-p1-13f`(f9e11b7 · 83693dd)
명령: `git diff origin/main...Jake0415/t-p1-13f --stat` 뒤 필요한 파일만
추적 ID: BH-login-035 · BH-_shell-059 · S-09 · S-13 · F-163

구현자 요약: SessionGate — 경로(pathname)가 바뀌면 me 다시 읽기(cancelRefetch:false), 확인 중 셸 본문 비움, 401 SESSION_REVOKED → /login?revoked=1. 같은 경로 검색 · 해시 · 다시 그리기는 요청 0. Toast — 이동 상태(location.state) flash를 셸 그린 뒤 한 번 띄우고 상태에서 지움. LoginPage 변경 성공 이동에 flash. 시나리오 S-09 · S-13 로컬 19/19.

중점:
1. 세션 확인: 경로 변경 판정의 빈틈(같은 경로 다른 대상 · 뒤로/앞으로 · 로그인 · 오류 화면 제외), 확인 실패(네트워크 · 500) 때 동작(화면을 막아 버리거나 회수를 놓치지 않는가), 확인 중 이전 화면 데이터가 보이는가, 요청 경쟁(늦게 온 응답).
2. 토스트: 상태 flash가 새로 고침 · 뒤로 가기에서 다시 뜨지 않는가, 다른 화면으로 새지 않는가, 문구가 목업 그대로인가, 접근성(role=status 등 기존 토스트와 같은가).
3. 시험이 모의 객체로 거짓 통과하지 않는가 · 범위 밖 파일 없음.
4. 목업과 화면 동작이 다른 곳(본문이 잠깐 빈 칸이 되는 것이 목업 · 디자인 가이드와 충돌하는가) — 있으면 UX 불일치로 적는다.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113F-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
