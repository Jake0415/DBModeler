역할: ux
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/ux.md, docs/ux/01-design-guide.md(§6.8 접근성 · §8 창 · §11 문구), docs/impl/03-test-plan.md T10(UX 화면 비교 · 관문 G2)
작업: T-P1-09 UX 화면 비교 — 홈(SC-55) · 마이페이지(SC-51) · 설정 › 사용자 · 역할(SC-42)을 목업과 비교
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음 (2026-12-04 모델 규칙)
기준: 목업 `docs/ux/mockups/home.html` · `mypage.html` · `settings.html` + `assets/app.js` · 목업 기준 스크린샷(절대 경로 — worktree에는 없음) `D:\project\DBModeler\e2e\baseline\mockups\` 의 `home__s1 ~ s3.png` · `home__as-*.png` · `mypage__s1 ~ s3.png` · `mypage__as-*.png` · `settings__s1 ~ s3.png` · `settings__as-*.png`
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 커밋 cf8ba40(수정 1 뒤). 같은 시각 재리뷰가 읽기 전용으로 돌고 있다 — 파일은 바뀌지 않는다.
쓰기 범위: **없음**(비교만 — 목업 수정은 하지 않는다. 목업이 틀렸다고 보이면 지적에 적고 조정자 판단). 스크린샷은 scratchpad 또는 이 worktree의 무시되는 폴더(커밋하지 않음).
권한 영향: 있음 — 홈 배치(admin > da > owner > modeler) · 설정 진입 가드(F-190) · 계정 관리 숨김 · 자기 계정 흐리게 + 이유.

할 일:
1. 이 worktree에서 `npm run dev:api` · `npm run dev:web`(포트는 `.env`의 API_PORT · WEB_PORT — 이 worktree 것만). 시험 계정이 없으면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`(이 worktree DB만).
2. Orca 브라우저(역할마다 프로필)로 1920×1080에서 열어 목업 같은 상태의 기준 스크린샷과 나란히 비교. 역할: tadm(Admin — 설정 사용자 · 역할 전부) · tda · town · tmod(설정 진입 막힘 → 403) · taud.
3. 볼 것: 홈 섹션 배치 · 순서 · 빈 섹션 문구('아직 연결되지 않았습니다') · 7일 안 만료 계정 / 마이페이지 프로필 · 보안(비밀번호 변경 세 칸 · 오류 줄) / 설정 › 사용자 목록 열 · 패널 머리 · 자기 계정 배너 · 양식 칸 · 계정 관리 버튼(비밀번호 초기화 · 잠금 해제 · 다시 사용 · 중지) · 임시 비밀번호 창(초점 · Esc · 복사) · 미저장 확인 창 · 발급 중 표시 · 토스트 문구 · 키보드 초점 이동.
4. 확인 방법은 텍스트 위주(`get_page_text` · javascript로 필요한 값)로 하고, 스크린샷은 지적 근거가 필요한 곳만 축소해서.
5. 조정자 판정으로 뺀 것은 지적하지 않는다: 처음 지시서 docs/impl/specs/T-P1-09.md '조정자 판정' ① ~ ⑤(Me에 없는 값 · 계약 없는 섹션 · 탭 수 · 저장 바 없음) · F-197 · F-198 · F-191(글꼴) · 브라우저 제목 안 바뀜 · 403 화면 ?req=&what= 무시 · F-209.
6. 끝나면 서버를 끄고 탭 · 프로필을 닫는다.

완료 기준: 비교한 화면 · 상태 · 역할 목록 · 지적 `[UX-n] 큰|작은 · 화면/상태 · 무엇이 다른가 · 목업 근거(파일 · 요소) · 스크린샷 경로` · 큰 n · 작은 n. 큰 불일치 0이면 succeeded, 아니면 failed.
금지: 파일 수정 · 커밋(제품 코드 · 목업 · docs) · npm install · main · 다른 worktree DB · 개발 DB(`neodb`).
보고: 위 형식 + 스크린샷 경로.
