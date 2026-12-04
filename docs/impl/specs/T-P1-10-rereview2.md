역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-10 재리뷰 2 — 수정 2(TP110-01 치명 · TP110-03 중간) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-10-fix2.md · 재리뷰 1 지시서 T-P1-10-rereview1.md · 목업 docs/ux/mockups/audit.html · docs/ux/22-list-standard.md(L-7)
검토 대상: worktree t-p1-10(브랜치 Jake0415/t-p1-10) · 범위 aa9ac48..8e3a94b(8f24072 RED · 065376f GREEN · 8e3a94b G1)
명령: `git diff aa9ac48..8e3a94b --stat` 뒤 필요한 파일만 `git diff aa9ac48..8e3a94b -- <파일>`
추적 ID: TP110-01 · TP110-03 · R-15 · BH-audit-003 · L-7

구현자 요약:
- 01: 질의 키 끝에 화면을 열 때마다 새 번호(visit) → 재진입 첫 렌더가 이전 열림의 캐시(진행 중 질의 포함)를 쓰지 않음. 떠날 때 이 열림의 질의만 cancelQueries(키[4] === visit), queryFn이 signal을 api.call에 넘겨 네트워크도 끊음. removeQueries는 StrictMode 가짜 언마운트 때문에 쓰지 않음, gcTime 0으로 빠짐.
- 03: retry false + refetchOnReconnect · refetchOnWindowFocus false(오류가 없을 때도 — 목업 · L-7에 자동 재조회 없음).
- audit 시험 65 · 줄 100% · ci 0 · G1 통과 1396. 실제 서버: 요청 중 이탈 → 다른 계정 → 뒤로 첫 프레임 행 0, 연결 복구 · 포커스 뒤 요청 0.

조정자 답(지적하지 않음): 오류가 없을 때 연결 복구 재조회를 끈 것(목업 기준) · 개발 StrictMode 첫 요청 한 번 취소 · F-204(탭 사이 Me 동기화) · F-201 · F-191.

중점:
1. 01: visit 번호가 바뀌지 않는 재진입 길(같은 컴포넌트 유지 · 주소 질의만 바뀜 · 뒤로/앞으로 · StrictMode 이중 마운트)에서 이전 계정 행이 그려지는가. 취소 안 된 질의가 캐시에 쌓이는가(visit마다 키가 늘어남 — 메모리 · gcTime).
2. 01: signal 전달로 api.call이 취소를 오류로 처리해 authRedirect · 오류 행을 잘못 띄우지 않는가.
3. 03: 오류 · 정상 상태 모두 자동 재요청 0이 시험으로 단언되는가, [다시 시도]는 정확히 1건인가.
4. 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP110-, 07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
