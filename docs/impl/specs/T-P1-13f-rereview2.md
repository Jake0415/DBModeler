역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13f 재리뷰 2 — 수정 2가 TP113F-01 · 06과 추가 항목 BH-_shell-027을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-13f.md · T-P1-13f-fix1.md · T-P1-13f-fix2.md(+ 조정자 추가 지시: BH-_shell-027 바구니 aria-label · title 건수, 목업 docs/ux/mockups/assets/app.js 3539줄 부근) · docs/ux/01-design-guide.md
검토 대상: worktree t-p1-13f(브랜치 Jake0415/t-p1-13f) · 수정 범위 `b8ac886..Jake0415/t-p1-13f`(ea40918 · add2c90), 전체 `origin/main...Jake0415/t-p1-13f`
명령: `git diff b8ac886..Jake0415/t-p1-13f --stat` 뒤 필요한 파일만
추적 ID: T-P1-13f · BH-_shell-059 · BH-login-035 · BH-_shell-027 · TP113F-01 · 06

구현자 요약: 01 SessionGate.tsx:94 조회 함수 시작 때 들어옴 번호를 began에 기록, :108-125 이 들어옴에 시작한 요청이 없으면 cancelQueries → refetch, 이 들어옴 요청이 끝났을 때만 setChecked(원인: cancelRefetch는 캐시 데이터가 있을 때만 취소). 06 :49-51 queryFn에 signal 전달, :57 세션 확인용 useMe는 refetchOnMount · retryOnMount false(시작점은 확인 효과 하나), ErrorPage의 useMe는 그대로. 027 TopBar.tsx:69 useBasketCount(P2② 전까지 0) · :74-81 BasketLink.
실행 결과(구현자): RED 4 + 2 실패 → GREEN, apps/web 451/451, SessionGate · TopBar 줄 커버리지 100%, 요청 수 — 빈 캐시 A→B: A 1(취소) + B 1, 다시 시도 1건. G1 2195 통과 · 실패 0.
조정자 답(지적하지 않음): S-13 감사 행 · DB 지문 실패 2건은 시험 계정 전화번호(T-P1-13s 몫). TP113F-05는 F-163 후속.

중점: 01이 모든 경로에서 막혔는가(첫 진입 · 빠른 연속 이동 · StrictMode 이중 효과 · 언마운트 중 취소 · cancelQueries가 다른 화면의 같은 쿼리 사용자(ErrorPage · 셸의 나 정보)를 깨지 않는가), refetchOnMount false가 로그인 직후 · 로그아웃 뒤 다시 로그인에서 오래된 나 정보를 쓰지 않는가, signal 전달이 api.call 오류 처리(취소를 오류 화면으로 보이지 않음)와 맞는가, 027 문구 · 점이 목업과 같은가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP113F-0n] 고쳐짐 | 남음(이유)`(027은 `[BH-_shell-027]`), 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113F-, 07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
