역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-09 재리뷰 4 — 수정 4(TP109-16 보안 · 17 · 18 · 19 보안) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 4 뒤 재리뷰
기준 문서: 수정 4 지시서 `git show origin/main:docs/impl/specs/T-P1-09-fix4.md` · 수정 3 지시서(구조 요구) · 처음 지시서 T-P1-09.md(8 · 9 · 10) · SECURITY.md §3.2 · docs/impl/trace/behaviors/settings.json
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 범위 ec59a1b..aa7d20b(bd63807 수정 · aa7d20b G1)
명령: `git diff ec59a1b..aa7d20b --stat` 뒤 필요한 파일만.
추적 ID: TP109-16 ~ 19 · BH-settings-131 · SC-42

구현자 요약:
- 보관소 수명: 설정 페이지 마운트(attach ~ dispose) + attach 때 세션 종료 세대가 같은 동안만. 언마운트 · 세션 종료 표지 · 설정 요청 세션 오류에서 폐기(값 · 창 · 대기 지움 + AbortController + 세대 증가), 뒤에 온 응답은 accept(목록 캐시 · 알림) 없이 버림. 목록 세션 오류 렌더부터 탭 내용 · 창을 그리지 않음.
- 선택 우선순위(userRules.ts:347 decideSelection, 렌더마다): 보이지 않은 발급 결과 대상 > 발급 대기 대상 > 목록에 있는 선택 > 창이 보이는 중 같은 목록 > 최신 목록의 나 아닌 첫 계정. ‘보이지 않음’은 창이 실제 그려진 seq(seenSeq, 레이아웃 효과).
- 이탈: holding = 미저장 · 발급 대기 · 보이지 않은 결과 → 같은 useBlocker · beforeunload(기존 문구). 표지 이동은 즉시.
- 세션 판정: 상태 401 또는 403 + 정확한 변경 전용 코드만(iamError · authError · useUsers).
- G1 수정4 통과 1833 · 실패 0.

조정자 답(지적하지 않음): 앞 회차 조정자 답 전부 유효 · 세션 종료 세대가 SessionGate 렌더 중 여러 번 증가(의미 같음) · 실제 브라우저 확인은 UX 단계.

중점: 16 ~ 19가 해결됐는가, 수명 · 우선순위 규칙이 앞 회차 해결 사항(07 ~ 15)을 되돌리지 않는가, holding이 너무 넓어 정상 이탈을 막는 경로(발급 실패 뒤 · 창 닫은 뒤 holding이 풀리는가), 세션 판정 강화가 다른 화면(홈 · 마이페이지 비밀번호)에 회귀를 만들지 않는가, 시험 거짓 통과 · 새 결함 · 범위 밖 파일. **이번 회차는 앞 지적과 같은 종류의 새 끝단을 찾는 것보다 규칙 자체의 결함을 우선한다** — 끝단 사례는 실제 사용자가 만날 수 있는 순서인지 근거를 적는다.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적별 `해결 · 일부 · 미해결`, 새 지적 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP109-, 20부터), 보안은 `· 보안`. outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
