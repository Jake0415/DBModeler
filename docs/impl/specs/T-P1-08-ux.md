역할: ux
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/ux.md, docs/ux/01-design-guide.md(§6.8 접근성 · §11 문구), docs/impl/03-test-plan.md T10(UX 화면 비교 · 관문 G2)
작업: T-P1-08 UX 화면 비교 — 로그인(SC-56) · 임시 비밀번호 변경 · 오류 · 안내(SC-57) 화면을 목업과 비교
난이도: L2
모델 · effort: claude-opus-5-5 · high   회차: 처음
기준: 목업 `docs/ux/mockups/login.html` · `error.html` + `assets/app.js`(63줄 비밀번호 규칙) · 목업 기준 스크린샷(절대 경로 — worktree에는 없음) `D:\project\DBModeler\e2e\baseline\mockups\` 의 login__s1 ~ s3 · error__s1 ~ s7(목록 `D:\project\DBModeler\docs\impl\screen-manifest.json`). 지시서 docs/impl/specs/T-P1-08.md(조정자 판정 포함)
검토 대상: worktree t-p1-08(브랜치 Jake0415/t-p1-08) · 커밋 6367b73(수정 1 반영)
쓰기 범위: **없음**(비교만 — 목업 수정 안 함. 목업이 틀렸다고 보이면 지적에 적고 조정자 판단). 스크린샷은 scratchpad 또는 이 worktree의 무시되는 폴더(커밋하지 않음).
권한 영향: 있음(403 화면 이유 줄 · 임시 비밀번호 사용자 차단 R-05) — 역할별로 확인.

할 일:
1. 이 worktree에서 `npm run dev:api` · `npm run dev:web`(포트는 이 worktree `.env`의 API_PORT · WEB_PORT). 시험 계정이 없거나 바뀌었으면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`(이 worktree DB만). 비밀번호를 명령 줄 · 보고에 남기지 않는다(stdin · 페이지 입력만).
2. Orca 브라우저(계정마다 프로필 — `orca tab profile create --label <계정>`)로 1920×1080에서 열어 목업 같은 상태의 기준 스크린샷과 나란히 비교. 1600×900도 한 번(가운데 · 가로 스크롤).
3. 볼 상태: 로그인 처음 · 빈 칸 오류 · 틀린 비밀번호(tadm · 없는 ID) · 바깥 from 무시 + 만료 배너(?from=https://evil.example&expired=1) · 임시 비밀번호 변경 단계(tdatmp — 규칙 · 같음 · 불일치 문구 · 포커스 · 변경 전 다른 주소 차단) · 로그아웃 안내(/error?code=logout) · 403(권한 없는 계정으로 관리 화면 주소) · 404 · 500(/error?code=500).
4. 볼 것: 문구 글자(목업 줄과 한 글자씩) · 카드 400 · 상자 560 · 여백 · 버튼 · 배너 색 · 아이콘 · 포커스 이동 · aria-invalid · aria-describedby · 브라우저 제목.
5. 구현자가 남긴 ‘다른 점’(판 정보 꼬리 없음 · 500 오류 ID 줄 없음 · SSO 배너 오류 ID 없음 · ‘목업 안내’ 접힘 칸 없음 · 글꼴 미적재 · 오류 화면 셸 차이 · 403 need 기본값 ‘Admin’ 안 지어냄 · 실패 뒤 비밀번호 칸 비움 · 변경 폼 aria-invalid 없음 · 변경 성공 토스트 없음)를 각각 **큰 · 작은 · 뒤 작업 몫/조정자 판정(불일치로 세지 않음)** 중 하나로 판정해 적는다. 조정자 판정으로 정해진 것: 판 정보 꼬리 · 500 오류 ID · SSO · 비상 로그인 · 토스트(F-163) · 비밀번호 칸 비움 = 불일치로 세지 않음.
6. tstop · texp 문구가 74줄 문구로 같은 것은 F-138 의존 — 불일치로 세지 않고 적기만.
7. 끝나면 서버를 끄고 탭 · 프로필을 닫는다. 시험 계정 비밀번호를 바꿨으면 `worktree-env.ps1 -TestAccounts`로 되돌린다.

완료 기준: 비교한 화면 · 상태 · 계정 목록 · 지적 `[UX-n] 큰|작은 · 화면/상태 · 무엇이 다른가 · 목업 근거(파일 · 줄/요소) · 스크린샷 경로` · 큰 n · 작은 n. 큰 불일치 0이면 succeeded, 아니면 failed.
금지: 파일 수정 · 커밋(제품 코드 · 목업 · docs) · npm install · main · 다른 worktree DB · 개발 DB(`neodb`).
보고: 위 형식 + 스크린샷 경로.
Placement: this machine (local), the user named it.
