역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13f 재리뷰 1 — 수정 1이 TP113F-01 ~ 04를 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-13f.md · T-P1-13f-fix1.md · docs/ux/01-design-guide.md §6.8 · §7 · docs/ux/mockups/assets/app.js 3925 ~ 3928줄(스켈레톤)
검토 대상: worktree t-p1-13f(브랜치 Jake0415/t-p1-13f) · 수정 범위 `83693dd..Jake0415/t-p1-13f`(4924e90 · b8ac886), 전체 `origin/main...Jake0415/t-p1-13f`
명령: `git diff 83693dd..Jake0415/t-p1-13f --stat` 뒤 필요한 파일만
추적 ID: T-P1-13f · BH-_shell-059 · BH-login-035 · TP113F-01 ~ 04

구현자 요약: 01 SessionGate.tsx:86-110 — 경로가 바뀔 때마다 ‘들어옴’ 번호 증가, 그 들어옴에 시작한 요청 답으로만 본문을 엶, 새 들어옴이면 refetch({cancelRefetch:true}), StrictMode 재실행은 started ref. 02 :112-122 — 확인 중엔 캐시 오류 · 성공으로 판정 안 함. 03 :53-79 CheckingBody — 목업과 같은 skel-ov(6 × 6), 표시 지연 150ms(가이드 §7 값). 04 Toast.tsx:76-91 — flash 토스트 번호 · 도착 경로 기억, 경로 바뀌면 dismiss. test/render.tsx renderApp이 위치 객체도 받도록 넓힘.

중점: 01 · 02가 정말 막혔는가(이전 응답 · 늦은 응답 · 다시 시도 · 같은 경로 검색 · 해시에서 요청 0건), 이동마다 요청 1건으로 서버 부하가 늘지 않는가, 스켈레톤이 목업 · 가이드와 맞는가, 시험이 실제 상황(RED 근거)을 덮는가.
조정자 답(지적하지 않음): TP113F-05(로그아웃 실패 안내 토스트, F-163) 후속.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP113F-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113F-, 06부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
