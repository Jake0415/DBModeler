역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, docs/impl/specs/T-P1-16-fix1.md, 재리뷰 1 지시서 docs/impl/specs/T-P1-16-rereview1.md
작업: T-P1-16 수정 2 — 재리뷰 1 높음 TP116-04(P1 활성 MS-login-2) + 함께 고칠 TP116-01 · 03(생성기 단언)
난이도: L2
모델 · effort: Codex gpt-6.2-sol · medium(쓰기 가능 터미널)   회차: 수정 2
이어받기: worktree t-p1-16(브랜치 Jake0415/t-p1-16) · 직전 SHA 9d2b269. DB · 포트는 이 worktree 것만(`npm run db:up` 금지).
권한 영향: 검사만(PERMS · 권한표 · 목업 · 앱 코드 수정 금지).
추적 ID: MS-login-2 · MS-db-catalog-* · T-P1-16 · TP116-01 · 03 · 04

조정자 판정: TP116-06(ERP MS-db-catalog-2 · 3 · 9의 수집 판 준비)은 P2 fixme 상태라 지금 실행으로 확인할 수 없다 → followups F-241(그 단계를 여는 작업이 활성화할 때 준비 · 단언을 실행으로 맞춘다). 이번에 하지 않는다.

지적(리뷰어 원문 요약):
1. **TP116-04 높음(P1 활성)** — scripts/states-gen.mjs:49. MS-login-2(세션 만료)는 만료 문구와 로그인 폼만 확인한다 → 복귀 안내가 홈을 가리키거나 로그인 뒤 목적지를 잃어도 통과.
   - 요구: 목업 login.html 55 ~ 59줄 · docs/impl/specs/T-P1-08.md 5 ~ 6항대로 확인한다.
     - (가) 만료 안내에 복귀할 화면이 표시된다(시험이 정한 원래 주소 — 예: 깊은 경로).
     - (나) 그 계정으로 로그인하면 **그 주소로** 돌아간다(홈 아님).
   - 앱이 이렇게 동작하지 않으면 실패로 두고 원인 · 구현 작업 ID를 보고한다(고치지 않음).
   - RED 증거: 시험 안에서 목적지를 지운 진입(쿼리 없음 등)으로 실패를 한 번 보여 준다.
2. **TP116-01 높음** — e2e/states/state-check.ts:55. 선택 탭 핵심 요소와 다른 탭의 빈 패널이 함께 보여도 통과한다(다른 탭 검사가 데이터가 있을 때만 나오는 요소를 찾기 때문).
   - 요구: **보이는 tabpanel이 정확히 하나**이고 그것이 선택 탭(aria-controls · aria-labelledby 등 목업 구조)에 연결된 패널인지 확인한 뒤, 그 안에서 핵심 요소를 찾는다. 목업 구조에 tabpanel 역할이 없으면 목업의 패널 구분자(목업 db-catalog.html 54 · 100 · 147 · 165 · 206 · 227줄)를 근거로 같은 뜻의 검사를 한다.
3. **TP116-03 높음** — state-check.ts:79. town 화면에서 ‘파일 고르기’가 사라지면 검사할 요소가 0개라 통과한다.
   - 요구: 목업 db-catalog.html 123 ~ 128줄대로 보기 전용 상태에서는 수집 버튼이 **표시 · 비활성 · 사유**여야 한다. 셋을 필수로 확인한다(0개면 실패). 원천 관리 버튼의 숨김은 따로 확인한다.
   - 일반 규칙: 권한별 ‘흐리게’ 대상은 **있어야** 하고 ‘숨김’ 대상은 **없어야** 한다. 대상 0개를 통과로 보지 않는다(표에 숨김 · 흐리게를 구분해 둔다).

함께 확인: 변경 단언 RED 한 번씩(01 다른 패널 강제 표시 · 03 버튼 제거 흉내 · 04 목적지 없음). 생성 시험 수 변화가 없는지(84 · 활성 9 · fixme 75).
하지 않을 것: 목업 · 권한표 · 앱 코드 수정, TP116-06, MS-error-7(T-P1-16f).

할 일 순서: 생성기 단위 시험 먼저(RED) → 생성기 · 단언(GREEN) → 재생성(결정성) → 자체 검사(tsc · lint · vitest) → `npm run e2e -- e2e/states`(P1 MS) → trace:test → test:record(회차 `수정2`).
쓰기 범위: e2e/states/* · scripts/states-gen*.mjs · scripts/test/*(생성기 시험) · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · P1 MS 결과(MS-login-2 포함 — 실패면 원인 · 구현 작업 ID) · G1 요약(통과 · 실패 · 건너뜀 · 미실행 — fixme 따로) · 커밋 SHA. 보고 전송(worker_done)이 막히면 같은 보고를 마지막 출력으로.
