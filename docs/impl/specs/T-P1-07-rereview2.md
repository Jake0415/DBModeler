역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-07 재리뷰 2 — 수정 2(TP107-05 로그아웃이 어떤 예외로 끝나도 진행 상태를 풀고 실패 안내 + 다시 시도 · TP107-08 메뉴 안 초점 이동 시험 act 보강) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-07-fix2.md · 재리뷰 1 지시서 T-P1-07-rereview1.md · docs/ux/01-design-guide.md §11.2
검토 대상: worktree t-p1-07(브랜치 Jake0415/t-p1-07) · 수정 범위 049e875..4947411(30161fa RED · a74fa5a GREEN · 4947411 G1). 049e875는 origin/main을 합친 커밋(충돌 없음)이라 그 안의 main 변경은 보지 않는다.
명령: `git diff 049e875..4947411 --stat` · `git diff 049e875..4947411 -- apps/web docs/impl/test-runs`
추적 ID: 없음

구현자 요약: UserMenu — authLogout 호출을 try/catch/finally로 감싸 어떤 예외(본문 읽기 실패 · text/json 거부 · 부르는 자리의 throw · 약속 거부)로 끝나도 finally에서 busy를 풀고, 성공 · 401이 아니면 role=alert §11.2 안내 + [로그아웃 다시 시도]. 결과를 모르는 실패는 캐시를 지우지 않고 이동하지 않음. 성공 뒤 처리(qc.clear · 이동)는 try 밖. failureText(action, err?)는 오류 정보가 없으면 일시적 오류 문구. 시험: RED 실패 4 → GREEN 21 통과, 부르는 자리에서 바로 던지는 사례의 aria-busy 기대를 '처음부터 없음'으로 바로잡음(고친 시험을 옛 코드로 돌려 실패 확인). ci 0 · G1 869.
구현자가 남긴 것(다시 올리지 않아도 됨): 헤더 200 + 본문 읽기 실패 때 서버는 로그아웃했는데 '로그아웃하지 않았습니다'로 안내(다시 시도 → 401 → /login, F-161과 함께) · 두 번 누름 방지가 state 기준. 후속 F-148 · F-152 · F-153 · F-157 ~ F-161 · F-163은 다시 올리지 않는다.

중점:
1. TP107-05가 실제로 고쳐졌는가 — 모든 예외 경로에서 busy가 풀리는가 · 성공 뒤 처리 오류가 실패 안내로 잘못 나오지 않는가 · 401 외 실패에서 캐시를 지우지 않는가 · 컴포넌트가 사라진 뒤(이동 · 메뉴 닫힘) finally의 상태 갱신이 경고나 잘못된 화면을 만들지 않는가.
2. 시험 기대를 바꾼 한 건이 시험을 약화하지 않았는가 · TP107-08 시험이 act 뒤 실제 activeElement · aria-expanded를 단언하는가.
3. 새 결함 · apps/web 밖 파일 없음(packages/* 무변경) · G1 요약(20261203-1307_T-P1-07_수정2.*)에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP107-, 09부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
