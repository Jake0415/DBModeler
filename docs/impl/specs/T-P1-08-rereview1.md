역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-08 재리뷰 1 — 수정 1(TP108-01 ~ 03)이 막는 지적을 해소했는지
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 리뷰 지시서 docs/impl/specs/T-P1-08-review.md · 수정 지시서 docs/impl/specs/T-P1-08-fix1.md · 원래 지시서 docs/impl/specs/T-P1-08.md
검토 대상: worktree t-p1-08(브랜치 Jake0415/t-p1-08) · 범위 3461762..6367b73(4c86d5d RED · b643092 GREEN · 6367b73 G1)
명령: `git diff 3461762..6367b73 --stat` 뒤 `git diff 3461762..6367b73 -- apps/web`
추적 ID: R-05 · BH-login-007

조정자 답(지적하지 않음): 리뷰 지시서의 조정자 답 그대로 + TP108-04는 F-182(중간 — 다시 올리지 않음). 같은 worktree에서 UX 비교가 동시에 서버를 띄울 수 있다 — 파일은 바뀌지 않는다.

볼 것(수정 지시서 1 ~ 3 기준):
1. TP108-01 — 캐시 비우기가 셸이 그려지기 전에 확실히 일어나는가(로그인 화면 진입 · 로그인 성공 갈래 전부 · 변경 성공 · 로그아웃). 로그인 화면 진입 때 비우는 것이 다른 화면(진행 중 쿼리 · 새로 고침)에 부작용을 내지 않는가. SessionGate가 캐시만으로 셸을 그리는 다른 길(다른 탭 · staleTime 안의 다른 보호 주소)이 남지 않았는가.
2. TP108-02 — isFinalAppPath · isSelf가 이동 · 링크에 쓰는 최종 문자열과 정말 같은 값을 보는가(검사 뒤 다시 가공하는 곳이 없는가), 이중 인코딩(%252F) · 유니코드 정규화 · 탭/개행 문자 · 해시 · 검색 쪽 우회, matchRoutes 판별이 실제 라우트 표와 같은 원본을 쓰는가.
3. TP108-03 — 살아 있음 확인이 모든 await 뒤에 있는가(로그인 · 변경 · 세션 다시 읽기), AbortController 취소가 오류 문구 · 상태 변경을 일으키지 않는가, StrictMode 두 번 마운트에서 살아 있음 표시가 잘못 꺼지지 않는가.
4. 수정이 새로 만든 문제(회귀 · 범위 밖 파일 · G1 요약의 비밀 값 · 홈 경로).
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID는 TP108-05부터 이어서). TP108-01 ~ 03 각각 `해소 · 미해소(이유)` 한 줄. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
