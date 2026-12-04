역할: ux
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/ux.md, docs/ux/01-design-guide.md(§6.8 접근성 · §11 문구), docs/ux/22-list-standard.md, docs/impl/03-test-plan.md T10(UX 화면 비교 · 관문 G2)
작업: T-P1-10 UX 화면 비교 — 감사 로그 화면(SC-58)을 목업과 비교
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음 (2026-12-04 모델 규칙)
기준: 목업 `docs/ux/mockups/audit.html` + `assets/app.js` · 목업 기준 스크린샷(절대 경로 — worktree에는 없음) `D:\project\DBModeler\e2e\baseline\mockups\` 의 `audit__s1.png`(DA) · `audit__as-lee.png`(DA+Admin) · `audit__as-kim.png`(모델러+DA) · `audit__as-hyun.png` · `audit__as-park.png`
검토 대상: worktree t-p1-10(브랜치 Jake0415/t-p1-10) · 커밋 935e213
쓰기 범위: **없음**(비교만 — 목업 수정은 하지 않는다. 목업이 틀렸다고 보이면 지적에 적고 조정자 판단). 스크린샷은 scratchpad 또는 이 worktree의 무시되는 폴더(커밋하지 않음).
권한 영향: 있음 — audit.view(da · admin · owner · auditor), 감리 좁은 범위 띠, 권한 없는 역할의 /audit 직접 열기 → 403 화면.

할 일:
1. 이 worktree에서 `npm run dev:api` · `npm run dev:web`(포트는 `.env`의 API_PORT · WEB_PORT — 이 worktree 것만). 시험 계정이 없으면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`(이 worktree DB만).
2. Orca 브라우저(역할마다 프로필)로 1920×1080에서 열어 목업 같은 상태의 기준 스크린샷과 나란히 비교. 역할: tda · tadm · town · taud(감리 띠) · tmod(메뉴 없음 · 주소 직접 열기 → 403).
3. 볼 것: 머리(제목 · ‘보존 5년’ 배지 · 툴팁) · 도구 막대 순서(검색 → 칩 6개 → 더보기… → 기간) · 칩 켜짐 · 건수 줄 문구 · 표 열 7개 이름 · 너비 · 줄바꿈(audit.html 11 ~ 16줄) · 배지 색 · 일시 Geist Mono · 빈 결과 · 오류 줄(L-6) · 감리 띠 문구 · 403 화면 문구 · 키보드 초점 이동.
4. 확인 방법은 텍스트 위주(`get_page_text` · javascript로 필요한 값)로 하고, 스크린샷은 지적 근거가 필요한 곳만 축소해서.
5. 조정자 판정으로 뺀 것은 지적하지 않는다: [내려받기 (N건)] 없음(F-195) · 내용 칸 = 바뀐 칸 이름(F-196).
6. 끝나면 서버를 끄고 탭 · 프로필을 닫는다.

완료 기준: 비교한 화면 · 상태 · 역할 목록 · 지적 `[UX-n] 큰|작은 · 화면/상태 · 무엇이 다른가 · 목업 근거(파일 · 요소) · 스크린샷 경로` · 큰 n · 작은 n. 큰 불일치 0이면 succeeded, 아니면 failed.
금지: 파일 수정 · 커밋(제품 코드 · 목업 · docs) · npm install · main · 다른 worktree DB · 개발 DB(`neodb`).
보고: 위 형식 + 스크린샷 경로.
