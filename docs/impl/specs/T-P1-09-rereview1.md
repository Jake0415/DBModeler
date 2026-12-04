역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-09 재리뷰 1 — 수정 1(TP109-01 ~ 05 높음) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-09-fix1.md · 원래 리뷰 지시서 T-P1-09-review.md · 처음 지시서 T-P1-09.md(8 · 9 · 10) · 목업 docs/ux/mockups/settings.html · assets/app.js · docs/impl/trace/behaviors/settings.json · docs/ux/01-design-guide.md §8
검토 대상: worktree t-p1-09(브랜치 Jake0415/t-p1-09) · 범위 e785329..cf8ba40(25670f5 수정 · cf8ba40 G1)
명령: `git diff e785329..cf8ba40 --stat` 뒤 필요한 파일만 `git diff e785329..cf8ba40 -- <파일>`
추적 ID: TP109-01 ~ 05 · BH-settings-113 · 125 · 131 · 134 · 141 · SC-42

구현자 요약:
- 01: userRules.ts editPatch — 편집 시작 양식(base) ↔ 지금 양식, 바뀐 칸만. 같은 칸을 서버도 다르게 바꿨으면 conflict → PATCH 없이 기존 409 문구 토스트.
- 02: shell/modal.ts inertOutside(창 · #toasts 빼고 배경 inert) · trapTab(처음↔끝 순환). TempPasswordDialog 열린 동안 inert + Tab 가둠, 닫힘 · 계정 선택 · [사용자 등록] 때 discard()로 값 지움.
- 03: 등록 · 비밀번호 초기화 요청 중(issuing) 목록 선택 · [사용자 등록] · [취소] 막음, aria-busy. 응답 도착 시 창 · 목록 갱신.
- 04: **조정자 답(A)** — main.tsx createBrowserRouter([{path:'*', element:<AppRoutes/>}]) + RouterProvider, test/render.tsx createMemoryRouter. SettingsPage useBlocker(dirty && 경로 바뀜) → 기존 미저장 확인 창. 문서 클릭 가로채기 제거, beforeunload 유지. 기존 web 시험 고침 없이 389/389 → 392.
- 05: 상태로 판정하는 가짜 서버(사용 중 Admin 0명이면 409 last_admin). 125 · 134에 (a) 서버 409 (b) 화면이 먼저 막음. 기존 매핑 시험은 ID 떼고 유지. 서버 판정 BE 시험 iam.users.race.test.ts.
- G1: 통과 1789 · 실패 0 · 건너뜀 0 · 미실행 0.

조정자 답(지적하지 않음): 처음 리뷰 '조정자 답' 그대로 · TP109-06(F-209) · 라우터 전환 자체((A)로 결정 — 단, 전환으로 생긴 결함은 지적한다) · 발급 대기 중 미저장 없이 다른 화면으로 떠나는 것을 막지 않음.

중점:
1. 각 지적이 정말 고쳐졌는가(해결 · 일부 · 안 됨) — 특히 01 conflict 판정 경계(빈 값 · 공백 · 역할 배열 순서), 02 inert 해제 누락(창이 예외로 닫힐 때 · 화면 이탈 때 배경이 inert로 남지 않는가), 03 응답 실패(4xx · 5xx · 네트워크) 때 막힘 해제, 04 useBlocker가 저장 성공 직후 · 같은 경로 다른 쿼리 · 로그아웃 · 세션 만료로 인한 이동을 잘못 막지 않는가.
2. 라우터 전환이 경로 가드(RequirePerm) · authRedirect · 403 · 로그인 되돌아가기 · 다른 화면(감사 · 홈 · 마이페이지)을 깨뜨리지 않는가(시험 도구 render.tsx 변경이 시험을 약하게 만들지 않았는가).
3. 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 원래 지적마다 `해결 | 일부 | 안 됨` 한 줄, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP109-, 07부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
