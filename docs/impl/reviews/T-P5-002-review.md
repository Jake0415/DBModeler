# T-P5-002 리뷰

## 리뷰 1 — Jake0415/t-p5-002 7efada25 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 1 · 높음 8 · 중간 2 · 낮음 0
  [TP5002-01] 치명 · apps/api/src/home/home.service.ts:195 · 홈 계약 §homeGetSummary의 열람 범위를 위반해 볼 수 없는 연결
  신청도 linkPending.n에 셉니다. 영역의 linkWait 상태는 유지하고, 건수와 첫 문서 번호는 열람 가능한 문서로 계산하세요.
  [TP5002-02] 높음 · apps/api/src/iam/users.service.ts:477 · SSO 전용 모드에서 다른 SSO Admin이 남아 있으면 마지막 비상
  로그인 Admin을 삭제할 수 있습니다. 설계 §6의 비상 로그인 유지 조건을 삭제 확인과 실제 삭제에 적용하세요.
  [TP5002-03] 높음 · apps/api/src/iam/users.service.ts:506 · 계정 인증 변경은 정책 행부터, 정책 저장은 실행자 행부터 잠급
  니다. 정책 저장 실행자가 변경 대상이면 교착할 수 있습니다. 두 경로에서 같은 인증 정책 advisory 잠금을 먼저 잡으세요.
  [TP5002-04] 높음 · apps/api/src/org/admin-requests.service.ts:179 · 접근 권한을 확인하기 전에 요청 종류별로 본문을 검사
  해, 접근할 수 없는 역할 요청의 존재와 종류가 400/404 차이로 드러납니다. canReachAdminRequest 확인 뒤 본문을 검사하세요.
  [TP5002-05] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:644 · 재판정 뒤 예약 잠금을 기다리는 사이 다른 신청이
  먼저 커밋하면 F-1575의 DICT_BATCH_CHANGED 대신 CONFLICT_DUPLICATE가 반환됩니다. 예약 잠금을 획득한 뒤 겹친 행을 재판정
  해 detail.overlap을 반환하세요.
  [TP5002-06] 높음 · apps/api/openapi/openapi.json:6939 · 신청 409 응답 스키마에 DictBatchOverlap이 연결되지 않아 생성된
  타입으로 detail.overlap을 읽을 수 없습니다. 409 응답에 필드를 연결하고 계약 시험에 추가하세요.
  [TP5002-07] 높음 · apps/api/src/org/admin-requests.service.ts:256 · 빈 거절 사유의 저장용 문자열 (사유 없음)이 응답의
  rejectWhy에 노출됩니다. 감사에는 들어가지 않습니다. RoleChangeRejectBody 계약대로 빈 문자열을 저장하고 응답하도록 DB 제
  약과 시험을 맞추세요.
  [TP5002-08] 높음 · apps/api/src/home/home.service.ts:145 · blocks에 반려·재검사 이력만 들어가 BH-home-040의 진행 중 사
  전 신청 검사 문제가 빠집니다. 열람 가능한 진행 문서의 검사 문제를 집계에 포함하세요.
  [TP5002-09] 높음 · e2e/behaviors/p5-002-excel-overlap.spec.ts:71 · BH-excel-import-124 시험은 API 응답과 문구 함수까지
  만 확인합니다. 실제 화면에서 신청한 뒤 토스트 표시와 결과 검토에서 해당 행이 열리는 동작을 단언하세요.
  [TP5002-10] 중간 · apps/worker/test/integration/expiry-mail.test.ts:210 · F-1518 시험은 시계 오차를 재현하지만 발송 함
  수를 직접 호출합니다. 깨우기 누락 뒤 cron이 1분 안에 큐를 비우는지, 두 경로가 겹쳐도 한 번만 보내는지 검증하세요.
  [TP5002-11] 중간 · apps/api/test/integration/auth-sso.test.ts:537 · F-1502가 요구한 F-1498 권한·감

- 판정: 치명 1 · 높음 8 → 수정 1(opus-5-5 medium, t-p3-104). TP5002-07은 마이그레이션 없이 BE에서 처리 — 저장용 라벨은 그대로 두되 응답 · 감사에서 빈 값으로 돌려줌(제약 완화는 F-1599). TP5002-09는 화면 토스트가 아직 없으므로(FE 이어받을 것) E2E 태그를 API 단언 범위로 바로잡고 화면 단언은 F-1600. TP5002-10 → F-1598, TP5002-11 → F-1601.
- 보고의 단위 실패 10건(idempotency-heartbeat 9 · auth.login 1): main에서 22/22 통과, worktree에서 재현 — 두 시험은 이번 변경과 무관한 패키지만 가져옴. 리뷰어도 귀속 근거 없음. worktree 환경으로 보고 병합 뒤 G4에서 확인.

## 수정 1 — e3b34f00 (opus-5-5 medium) — 치명 1 · 높음 8 고침 보고. 통합 227 · E2E 1 통과, api 단위 10 실패(1회차와 같은 환경 문제).

## 재리뷰 1 — e3b34f00 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 2 · 중간 0 · 낮음 0
  [TP5002-07] 높음 · apps/api/src/org/org-store.ts:95 · RoleChangeRejectBody가 허용하는 {"why":"(사유 없음)"}을 보내면 거
  절 응답·목록·상세에서 실제 입력이 빈 문자열로 바뀝니다. 사유 생략과 같은 문구를 직접 입력한 경우를 저장 단계에서 구분하
  세요.
  [TP5002-08] 높음 · apps/api/src/home/home.service.ts:167 · 열람 가능한 진행 중 공통표준 신청도 일괄 제외해 중복·참조 문
  제가 blocks에 빠집니다. BH-home-040의 목업 docs/ux/mockups/home.html:191에 맞춰 공통표준 검사 모드로 집계하세요.
  TP5002-01~06·09는 diff에서 수정 확인했습니다. 계약 시험 8건 통과. Docker 연결 권한 제한으로 통합·E2E 시험은 재실행하지
  못했습니다.

- 판정: 08 = 이전 지적 미해결 → 수정 2(opus-5-5 medium, t-p3-104). 07 = 이번 수정이 만든 새 경계 사례지만 글자 그대로 ‘(사유 없음)’ 입력은 가능성이 매우 낮고 F-1599로 근본 해결 → 조정자 판단으로 막는 실패에서 제외, F-1606.

## 수정 2 — 9e27a480 (opus-5-5 medium) — TP5002-08 고침 보고.

## 재리뷰 2 — 9e27a480 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
  [TP5002-08] 해결 · apps/api/src/home/home.service.ts:165 · 열람 가능한 진행 중 공통표준 신청의 중복·참조 문제를 공통표
  준 검사 모드로 홈 blocks에 집계합니다. 열람 범위 밖 신청은 집계 전에 제외됩니다.
  검증 환경 · apps/api/test/integration/p5-002-misc.test.ts:207 · 시험은 중복 집계, 형식 규칙 제외, 열람 범위 밖 신청 제
  외를 단언합니다. 컨테이너 런타임을 찾지 못해 지정 시험은 실행되지 않았습니다.

- 판정: 통과 → 병합.

## G4 실패(병합 60d1b3ae · 2026-12-15) — build · typecheck 2(apps/web/test candidates/server.ts · fixtures.ts — 생성 타입의 새 필수 칸) · vitest 4(api-client p5-001-contract 2 · real-contract 1 · dict-fragment 1 — 구현 뒤 동기화 안 됨) → 병합 되돌림(main reset, push 전 — 백업 backup/main-002merge-g4fail). 수정 3(Codex gpt-6.2-astra high, D-153) — specs/T-P5-002-fix3.md(main 합치기 + web 시험 데이터 · api-client 시험 조정자 예외).

## 수정 3 — 92868e6c (Codex gpt-6.2-astra high) — main 합침(2bf6131f, 라우트 242) · web 시험 데이터 2 · api-client 계약 시험 4 동기화. 조정자 diff 확인: p5-001-contract는 '앱 문서에 없음' → '앱 문서 정의가 조각과 같음'(경로 · 권한 · 오류 · 요청 · 응답 · 필수)으로 강화 — 약해진 단언 없음. 재리뷰 대신 병합 G4로 확인(조정자 판정).
- 병합(f900085c와 같은 내용 — 204와 함께 병합했다가 204 openapi 시험 실패로 둘 다 되돌린 뒤 002만 다시 병합) → G4 통과(vitest 647/11515) · push.
