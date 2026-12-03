역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-08 리뷰 — 로그인(SC-56) · 임시 비밀번호 변경 · 오류 · 안내(SC-57) 화면 · SessionGate 임시 비밀번호 차단(R-05) · 돌아갈 주소 검사(F-148) · 트리 접힘 사용자 전환(F-159)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-08.md(조정자 판정 포함) · docs/impl/roles/fe.md · 목업 docs/ux/mockups/login.html · error.html · assets/app.js(63줄 비밀번호 규칙) · docs/ux/01-design-guide.md §6.8 · §11 · docs/arch/05-api-contract.md §2
검토 대상: worktree t-p1-08(브랜치 Jake0415/t-p1-08) · 범위 b58c570..3461762(020e35d RED · 2aafe50 GREEN · 8c41c59 제목 수정 · 3461762 G1)
명령: `git diff b58c570..3461762 --stat` 뒤 필요한 파일만 `git diff b58c570..3461762 -- <파일>`
추적 ID: SC-56 · SC-57 · R-05 · BH-login-007 · BH-login-031

조정자 답(지적하지 않음):
- 서버가 아직 소문자 code를 보냄(F-138 진행 전) — 화면이 domain code와 소문자 code(SERVER_INTERNAL + detail.received)를 둘 다 받는 A안은 조정자 판정. 잠김 · 중지 · 기한 만료 문구를 지금 구분하지 못하는 것은 F-138 의존(실패 아님).
- 화면 비밀번호 규칙은 목업 63줄, 서버 400은 서버 갈래(F-175 · F-178에서 합침).
- 500 오류 ID · 판 정보 꼬리 · 변경 성공 토스트(F-163) · SSO · 비상 로그인 · 90일 주기는 그리지 않음(판정).
- 실패 뒤 비밀번호 칸을 비우는 것은 지시서 보안 지시(목업과 다름 — 받아들임).

중점:
1. **current 비밀번호 보관(판정 ①)** — 로그인 비밀번호가 컴포넌트 ref(TransientSecret)에만 있고 상태 · React Query 캐시 · 저장소(localStorage · sessionStorage) · 주소 · 로그 · 오류 객체 · devtools 직렬화에 남지 않는가. 변경 성공 · 로그인 폼 복귀 · unmount에서 지워지는가(모든 갈래 — 401 · 만료 · 네트워크 오류 · 빠른 연속 제출 포함).
2. **돌아갈 주소(F-148)** — safeReturnTo가 바깥 주소 · `//evil` · `/\evil` · 스킴(javascript: · data:) · 인코딩 우회(%2F%2F · 백슬래시 · 제어 문자) · 로그인/오류 화면 자신을 모두 거부하는가. referrer 사용이 같은 출처로만 제한되는가.
3. **SessionGate R-05** — 임시 비밀번호 사용자가 변경 전에 셸 · 다른 화면 · API 데이터를 볼 수 없는가(직접 주소 · 뒤로 가기 · 캐시된 데이터), 403 SESSION_PASSWORD_CHANGE_REQUIRED · 401 갈래가 맞는가.
4. **오류 해석기(authError.ts)** — domain code · 소문자 code 표(구현자 보고)와 실제 코드가 맞는가, 서버 message를 화면에 넣는 곳에서 HTML 주입(dangerouslySetInnerHTML 등)이 없는가, 모르는 code가 안전한 기본 문구로 가는가.
5. **F-159** — 사용자 전환 때 이전 사용자의 me 캐시 · 트리 접힘 저장값이 새 사용자에게 보이지 않는가(qc.clear 시점 · 로그아웃 경로 포함).
6. 접근성 — 오류 문구 aria-describedby · aria-invalid · 포커스 이동, 문구가 목업 글자와 같은가(기준 문서 줄). 범위 밖 파일 없음(apps/web · docs/impl/test-runs만) · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음.
금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP108-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
