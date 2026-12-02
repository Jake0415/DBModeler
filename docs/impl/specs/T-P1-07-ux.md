역할: ux
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/ux.md, docs/ux/01-design-guide.md(§6.8 접근성 · §11 문구), docs/impl/03-test-plan.md T10(UX 화면 비교 · 관문 G2)
작업: T-P1-07 UX 화면 비교 — apps/web 셸(상단 바 · 모델 트리 틀 · 권한별 메뉴 · 흐리게 이유)을 목업과 비교
난이도: L2
모델 · effort: claude-opus-5-5 · high   회차: 처음
기준: 목업 `docs/ux/mockups/home.html` + `assets/app.js`(buildShell 3505 ~ 3544줄 · drawTree) · 목업 기준 스크린샷(절대 경로 — worktree에는 없음) `D:\project\DBModeler\e2e\baseline\mockups\` 의 home 상태들(목록 `D:\project\DBModeler\docs\impl\screen-manifest.json`). 지시서 docs/impl/specs/T-P1-07.md
검토 대상: worktree t-p1-07(브랜치 Jake0415/t-p1-07) · 커밋 63dccf6
쓰기 범위: **없음**(비교만 — 목업 수정은 하지 않는다. 목업이 틀렸다고 보이면 지적에 적고 조정자 판단). 스크린샷은 scratchpad 또는 이 worktree의 무시되는 폴더(커밋하지 않음).
권한 영향: 있음(화면 숨김 · 흐리게 · 이유) — 역할별로 확인.

할 일:
1. 이 worktree에서 `npm run dev:api` · `npm run dev:web`(포트는 `.env`의 API_PORT · WEB_PORT — 이 worktree 것만). 시험 계정이 없으면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`(이 worktree DB만). 로그인 화면은 아직 없으므로(T-P1-08) 페이지 안 같은 출처 fetch로 `/api/auth/login`을 불러 쿠키를 만든다 — 비밀번호를 명령 줄 · 보고에 남기지 않는다.
2. Orca 브라우저(역할마다 프로필 — `orca tab profile create --label <계정>`)로 1920×1080에서 열어 목업 같은 상태의 기준 스크린샷과 나란히 비교. 역할: tadm(Admin) · tmod(모델러) · tda(DA) · taud(감리) · 조회만 계정 · 기한 만료 계정(흐리게 + 이유) — 있으면 임시 비밀번호 계정도.
3. 볼 것: 상단 바 메뉴 이름 · 순서 · 활성 표시 · 관리▾ · 표준 사전▾ 목록과 구분선 · 역할별 숨김/흐리게/이유 문구(목업 · 15-rbac R-17) · 트리 폭(1920 = 380 · 1600 = 280, app.js 현재 값) · 접기(« · » · Ctrl+B) · 키보드 포커스 · 흐리게 이유 낭독(aria-describedby) · 토큰(색 · 글꼴 이름 · 간격).
4. 구현자가 남긴 ‘다른 점’ 8개(기관 이름 · 건수 배지 · 트리 내용 · 본문 내용 · 글꼴 @import · 목업 칩 · 기준 스크린샷 트리 폭 · 사용자 메뉴 항목)는 각각 **큰 · 작은 · 뒤 작업 몫(지금은 자리만 — 불일치로 세지 않음)** 중 무엇인지 판정해 적는다.
5. 끝나면 서버를 끄고 탭 · 프로필을 닫는다.

완료 기준: 비교한 화면 · 상태 · 역할 목록 · 지적 `[UX-n] 큰|작은 · 화면/상태 · 무엇이 다른가 · 목업 근거(파일 · 요소) · 스크린샷 경로` · 큰 n · 작은 n. 큰 불일치 0이면 succeeded, 아니면 failed.
금지: 파일 수정 · 커밋(제품 코드 · 목업 · docs) · npm install · main · 다른 worktree DB · 개발 DB(`neodb`).
보고: 위 형식 + 스크린샷 경로.
Placement: this machine (local), the user named it.
