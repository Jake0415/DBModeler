역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-09 재리뷰 3 — 수정 3(재리뷰 2 높음 TP109-13 ~ 15, 구조 변경) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · **high** (읽기 전용 터미널)   회차: 수정 3 뒤 재리뷰(수정 3부터 high)
기준 문서: 수정 3 지시서 `git show origin/main:docs/impl/specs/T-P1-09-fix3.md`(지적 · 구조 요구) · 처음 지시서 T-P1-09.md(8 · 9 · 10) · 목업 docs/ux/mockups/settings.html · assets/app.js · docs/impl/trace/behaviors/settings.json · docs/ux/01-design-guide.md §8 · SECURITY.md(세션)
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 범위 93e807f..ec59a1b(75f852a 수정 · ec59a1b G1)
명령: `git diff 93e807f..ec59a1b --stat` 뒤 필요한 파일만.
추적 ID: TP109-13 ~ 15 · BH-settings-113 · 131 · 141

구현자 요약:
- 발급 보관소 issueVault.ts: SettingsPage가 하나 만들고 탭 · 패널 · 창이 useSyncExternalStore로 구독. 등록 · 초기화는 vault.issue(대상 id, kind, run, accept)로 — 응답 · 임시 비밀번호 · 목록 캐시 반영을 보관소가 받음(패널 언마운트 · 목록 오류 · 선택 바뀜과 무관). 창은 값이 있고 선택이 그 대상일 때, 값은 [닫기] · Esc · ‘창이 보인 뒤 선택 바뀜’에서만 지움. 목록 다시 읽기 실패는 목록 유지 + 오류 토스트(본문 오류는 받은 목록이 없을 때만).
- 세션 종료 표지 sessionExit.ts: 예외는 표지를 세운 PUSH · REPLACE 이동만, POP(이력)은 표지가 있어도 묻는다. 경로 판정(returnTo isSessionExit) 삭제. 표지: UserMenu 로그아웃 성공 · SessionGate 401 · 변경 전용 세션 · useUsers useSessionExit(설정 요청 401이면 그 화면이 바로 표지 이동, me는 낡음 표시).
- 자동 진행은 PATCH 성공 onSaved에서만. 임시 비밀번호 창이 보이는 동안 이동 확인 창 숨김, 닫으면 다시 보임.
- G1 수정3 통과 1812 · 실패 0, settings 71건 3회 반복 통과.

조정자 답(지적하지 않음): TP109-06(F-209) · 11 · 12(F-214 · F-215) 후속 · 목록 다시 읽기 실패 상태는 목업에 없어 디자인 가이드 오류 토스트 사용 · 창 닫은 뒤 이동 확인 본문이 기존 ‘저장하지 않은 입력’ 문구인 것 · 실제 브라우저 확인은 UX 단계.

중점:
1. 구조가 지적 종류 전체를 닫는가 — 보관소 값이 남지 말아야 할 때 남는 경로(로그아웃 · 401 · 다른 탭 · 설정 화면 떠남 · 권한 잃음 뒤에도 메모리 · DOM에 임시 비밀번호), 사라지지 말아야 할 때 사라지는 경로(대상 계정이 목록에서 빠짐 · 동시 두 발급 · 같은 계정 연속 발급의 늦은 응답 순서).
2. 세션 종료 표지: 표지가 남아 다음 일반 이동까지 예외가 새는가(표지 수명 · 한 번 쓰고 지움), 표지를 세우는 곳이 진짜 세션 종료에만인가, useSessionExit가 401 외 오류에 반응하지 않는가 — **보안(세션) 약화 여부**.
3. SessionGate · UserMenu 등 설정 밖 공용 파일 변경이 다른 화면(홈 useListFailure 공용 포함)에 회귀를 만들지 않는가.
4. 시험이 모의 객체로 거짓 통과하지 않는가 · 새 결함 · 범위 밖 파일.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적별 `해결 · 일부 · 미해결`, 새 지적 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP109-, 16부터), 보안은 `· 보안`. outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
