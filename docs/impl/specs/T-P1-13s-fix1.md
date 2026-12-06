역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-13s.md, 리뷰 지시서 docs/impl/specs/T-P1-13s-review.md
작업: T-P1-13s 수정 1 — 리뷰 높음 TP113S-01(만료 TEMPLATE 복제 뒤 실제 동작 회귀 시험)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
이어받기: worktree t-p1-13s(브랜치 Jake0415/t-p1-13s) · 직전 SHA 1f194ba. DB · 포트는 이 worktree 것만(`npm run db:up` 금지).
권한 영향: 없음.
추적 ID: T-P1-13s · S-09 · R-05 · TP113S-01

지적(리뷰어 원문 요약): 초기화 단위 시험은 생성된 SQL과 모의 Docker 응답만, 시드 통합 시험은 최초 발급 기한만 확인. **만료된 TEMPLATE에서 복제한 뒤** tdatmp가 변경 전용 세션으로 로그인되고, 다른 계정 · 표 지문이 보존되는지는 자동 시험이 없음(처음 보고의 확인은 손으로 한 것).
요구: 자동 회귀 시험 하나(통합 또는 e2e — 이미 있는 도구 재사용, 시험이 끝나면 TEMPLATE · DB를 원래대로):
  1) 이 worktree 시험 DB의 TEMPLATE에서 tdatmp 기한을 지난 값으로 만든 상태를 시험 안에서 준비(시험용 TEMPLATE을 따로 만들거나, 끝에 되돌림 — 다른 시험에 영향 없게).
  2) 실제 `e2e:db:reset` 경로(lib 함수 또는 명령)를 실행.
  3) 복제 DB에서 tdatmp `pw_temp_until`이 지금 + 24시간 근처(허용 오차 명시) · TEMPLATE의 값은 그대로(지난 값).
  4) tdatmp 로그인 → 200 · `pwChangeRequired: true`(또는 계약상 같은 의미의 필드 — 실제 이름 확인) — API를 띄우는 기존 시험 방식(e2e R-05 또는 통합 시험 앱 생성)을 따른다.
  5) 대상 외 보존: iam.users(pw_temp_until 열 제외) · user_roles · 감사 행 지문이 복제 DB와 TEMPLATE에서 같고, tdatmp 외 계정의 pw_temp_until도 그대로.
  - RED 증거: 새로 고침 단계를 잠시 끈 상태(시험 안의 주입 · 환경 변수 아님 — 시험용 인자)에서 이 시험이 실패하는 출력을 남긴다. 운영 · 명령 경로에 ‘새로 고침 끄기’ 옵션을 새로 만들지 않는다(필요하면 lib 함수 인자로만).

할 일 순서: 시험 먼저(RED) → 필요한 만큼만 고침(GREEN) → 자체 검사(tsc · lint · vitest) → trace:test → test:record(회차 `수정1`).
쓰기 범위: scripts/* · scripts/test/* · packages/db/test/* · e2e/auth/*(시험 추가가 필요할 때만) · docs/impl/test-runs/(기록만).
완료 보고: 추가한 시험(파일:줄) · RED/GREEN 증거 · 지문 수치 · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · 커밋 SHA.
