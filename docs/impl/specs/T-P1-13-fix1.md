역할: scenario-qa (+ 이번에 한해 계약 몫 playwright.config.ts · e2e/fixtures 수정 — 조정자 배정, 지시서 docs/impl/specs/T-P1-13c.md를 함께 수행)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/scenario-qa.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-13.md, 리뷰 지시서 docs/impl/specs/T-P1-13-review.md, 설정 지시서 docs/impl/specs/T-P1-13c.md
작업: T-P1-13 수정 1 — 리뷰 높음 TP113-01 ~ 03 + 함께 고칠 중간 TP113-04 · 05 + T-P1-13c(병렬 DB 초기화 충돌)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 직전 SHA dd965a9. 서버 · DB는 이 worktree 것만.
권한 영향: 검사만(PERMS · 권한표 수정 금지).
추적 ID: S-01 · S-09 · S-13 · TP113-01 ~ 05 · T-P1-13c

지적(리뷰어 원문 요약 — e2e/scenarios/*):
1. **TP113-01 높음** — s13-revoke-session.spec.ts:55. **역할 회수** 뒤 열린 창에서 메뉴를 클릭하는 경로가 빠졌다(지금은 me 401 확인 뒤 `page.goto()`로 새 문서). 앱 안 이동 재검사가 빠져도 통과.
   - 요구: 역할 회수 직후 기존 창에서 **메뉴 클릭**(새로 고침 · goto 없이) → /login?revoked=1 이동 · 회수 안내 확인. API 거부는 따로 단언으로 유지. (이 경로는 T-P1-13f가 고치는 BH-_shell-059 — main에 병합되기 전에는 실패가 맞다. 실패로 두고 보고)
2. **TP113-02 높음** — :76. 역할 회수 · 사용 중지 · 복구의 **감사 행**을 검사하지 않음(시험 계획 §1 T8, 목업 settings.html 709 · 719 · 724줄).
   - 요구: 관리자 감사 조회(API 또는 /audit 화면)에서 대상 tmod · 변경 내용 · 중지 사유가 그 작업의 감사 행에 있는지 확인. 감사 문구 · 형식이 목업과 다르면 실패로 두고 보고.
3. **TP113-03 높음** — :162. S-13 마지막 시험이 tmod를 다시 중지한 채 끝나고, S-09도 tdatmp의 새 비밀번호를 남긴다. 종료 훅이 브라우저 컨텍스트만 닫음.
   - 요구: 성공 · 중간 실패 모두 시드 계정 상태가 되돌려지도록 종료 정리(afterAll에서 시나리오 DB 다시 초기화 또는 계정 되돌림 API) — 다음 파일이 초기 상태를 받는 것을 시험으로 보임.
4. **TP113-04 중간(함께 고침)** — s01-role-menus.spec.ts:93. 바구니 표시 · 숨김 시험에 BH-_shell-027 · 029 두 태그를 함께 붙임 → 숨김 사례가 표시 행 증거로 집계, 표시 사례는 027의 건수 점 · 툴팁 미검사.
   - 요구: 사례마다 해당 태그만, 표시 행은 나머지 기대 동작(건수 점 · 툴팁)까지.
5. **TP113-05 중간(함께 고침)** — :123. 설정 403 시험이 뒤로 간 뒤 URL이 /settings가 아닌지만 봄, 감사 로그 403은 이력 미검사(BH-error-005 이력 대체).
   - 요구: 직접 진입 전 페이지를 고정하고 뒤로 가면 그 페이지로 돌아오는지 두 경로에서.
6. **T-P1-13c** — 지시서 T-P1-13c.md 요구 1 ~ 3 그대로(DB 초기화 시험 프로젝트 workers 1 · 동시 초기화 감지 · 판정과 맞춤).

할 일 순서: 고친 시험 · 설정 → 자체 검사(tsc · lint) → **기본 작업자 수로** `npm run e2e`(미실행 0 · DB 충돌 0, 실패는 구현 결함만) → trace:test → test:record(회차 `수정1`).
쓰기 범위: e2e/scenarios/* · e2e/fixtures/* · playwright.config.ts · package.json(스크립트만, 잠금 파일 그대로).
완료 보고: 지적별 고친 곳(파일:줄) · 프로젝트 구성(이름 · 경로 규칙 · workers) · e2e 결과(통과 · 실패와 원인 작업 · 미실행 · 걸린 시간 전/후) · 감사 행 확인 결과 · G1 요약 · 커밋 SHA.
