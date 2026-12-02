역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-07 재리뷰 1 — 수정 1(TP107-01 = UX-3 드롭다운 키보드 · TP107-02 로그아웃 실패 · UX-1 역할별 홈 트리 기본 접힘 · UX-2 트리 [«] [»] 초점 · TP107-04 1600 모델 화면 접힘) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-07-fix1.md · 원래 리뷰 지시서 T-P1-07-review.md(중점 1 ~ 7) · 목업 docs/ux/mockups/assets/app.js(2625 ~ 2627 · 2957 ~ 2960 · 3477 ~ 3479 · 3550 ~ 3551 · 3678) · home.html 63줄 · docs/ux/01-design-guide.md §6.7 · §6.8 · §11.2
검토 대상: worktree t-p1-07(브랜치 Jake0415/t-p1-07) · 범위 63dccf6..da749cb(9fcddef RED · 37d6626 GREEN · da749cb G1)
명령: `git diff 63dccf6..da749cb --stat` · `git diff 63dccf6..da749cb -- apps/web docs/impl/test-runs`
추적 ID: 없음

구현자 요약: DropMenu — 열면 첫 .mi 초점 · 닫힌 단추에서 ↓로 열기 · ↓ ↑(돎) Home End · Esc 닫고 단추로 · focusout(relatedTarget 칸 밖) 닫기 · 흐린 단추는 ↓로도 안 열림. UserMenu — authLogout 성공 · 401일 때만 캐시 비우고 /login, 그 밖은 role=alert §11.2 실패 문구(failure.ts가 domain 문구의 원인 · 다음 행동을 쓰고 첫 문장을 ‘로그아웃하지 않았습니다’로) + [로그아웃 다시 시도] · 두 번 누름 막기. treeMin.ts defaultTreeMin — 저장 선택 우선, 없으면 홈에서 canUser(…, 'model.edit') 거짓이면 접힘 · 모델 화면은 폭 1920 미만이고 tree= 없으면 접힘, 기본값은 저장 안 함. ModelTree — [«] → [»] · [»] → [«] 초점(접힘 반영 뒤), Ctrl+B는 초점 안 옮김(목업과 같음). 단위 660 · 웹 바뀐 파일 줄 98.58%.
조정자 판단(지적하지 않아도 됨 — 후속으로 받음): 같은 DropMenu를 써서 사용자 메뉴에도 화살표 · focusout 닫기가 붙음(목업은 .tmw · .menu[data-auto]만) · domain에 로그아웃 전용 문구 키 없음.

중점:
1. 5건이 실제로 고쳐졌는가 — 시험이 실제 `document.activeElement` · `aria-expanded`를 단언하는가(act · 비동기 갱신으로 거짓 통과하지 않는가), focusout 닫기가 메뉴 안 이동(Shift+Tab 안쪽)에서 닫혀 버리지 않는가, 초점 이동이 접힘 전 요소로 가서 사라지지 않는가.
2. 로그아웃: 401 외 실패에서 세션 캐시를 지우지 않는가 · 다시 시도 경쟁(두 번 누름 · 진행 중 메뉴 닫힘) · failure.ts가 서버 문구를 조합할 때 §11.2 형식을 깨거나 서버의 HTML · 사용자 입력이 이스케이프 없이 들어가지 않는가 · 403(CSRF/출처 거부)도 실패로 남는가.
3. 기본 접힘이 `canUser`로만 판정되는가(역할 이름 비교 없음) · 저장된 사용자별 선택이 다른 사용자에게 새지 않는가(키에 사용자 id) · 폭 판정이 창 크기 변경 때 사용자 선택을 덮지 않는가.
4. 새 결함 · 범위 밖 파일 없음 · G1 요약(20261203-0849_T-P1-07_수정1.*)에 비밀 값 · 홈 경로 없음.
- 후속 F-148(from 검증 — T-P1-08) · F-152 · F-153은 다시 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP107-, 05부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
