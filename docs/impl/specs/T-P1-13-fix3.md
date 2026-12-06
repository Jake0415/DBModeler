역할: scenario-qa (+ 이번에 한해 계약 몫 playwright.config.ts · e2e/fixtures — T-P1-13c 합침)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/scenario-qa.md, 지시서 docs/impl/specs/T-P1-13.md · T-P1-13-fix1.md · T-P1-13-fix2.md · T-P1-13c.md, 재리뷰 지시서 docs/impl/specs/T-P1-13-rereview2.md
작업: T-P1-13 수정 3 — 재리뷰 2 높음 TP113-03 · 06(남음) + 함께 고칠 중간 TP113-07 · 08
난이도: L2
모델 · effort: claude-opus-5-5 · **high**   회차: 수정 3 (2026-12-04 모델 규칙 — 수정 3부터 high)
이어받기: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 직전 SHA d49383b. 서버 · DB는 이 worktree 것만.
권한 영향: 검사만(PERMS · 권한표 · 목업 · 앱 코드 수정 금지).
추적 ID: T-P1-13 · T-P1-13c · TP113-03 · 06 · 07 · 08

조정자 방침(같은 지적이 두 번 남아 **방식을 바꾼다** — 파일 점유 · 넘겨받기 기록을 더 다듬지 말고 걷어낸다):
1. **TP113-06 → DB가 직렬화한다.** 파일 점유(e2e/fixtures/db-claim.ts · tmpdir 점유 파일 · 60초 버려짐 판정 · reclaim)를 없애고, 초기화하는 동안 **그 DB(관리용 접속 대상 DB)에 Postgres 세션 advisory lock**(`pg_try_advisory_lock(<DB 이름에서 만든 고정 키>)`)을 잡는다. 못 잡으면 정한 시간만큼 재시도한 뒤 ‘병렬 초기화 — 설정 확인: chromium-db 프로젝트 workers 1’ 오류로 실패. 접속이 끊기면 잠금이 자동으로 풀리므로 버려진 점유 처리가 필요 없다. 잠금 키는 DB 이름별 — 다른 worktree DB와 섞이지 않음. 초기화가 DB를 다시 만드는 방식(TEMPLATE 복제)이면 잠금은 대상 DB가 아니라 **늘 있는 관리 DB(postgres)** 접속에서 잡는다. 단위(또는 통합) 시험: 두 접속 동시 → 하나만 · 다른 쪽 오류 문구 / 잠금 쥔 접속 강제 종료 → 바로 다시 잡힘.
2. **TP113-03 → 정리 결과는 실행 끝에서 한 번에 확인한다.** 파일 사이 넘겨받기 기록(tmpdir) · 파일마다 붙인 확인 시험을 없앤다. 대신:
   - afterAll이 restoreSeed 뒤 **스스로 지문을 시드와 비교**하고 다르면 던진다(Playwright가 afterAll 오류를 실패로 보고 — 결과 JSON에 잡히는지 확인).
   - Playwright **globalTeardown**(또는 마지막에 도는 전용 확인 프로젝트 — 기존 판정 ci:e2e의 ‘프로젝트마다 실행 > 0’과 맞는 쪽)에서 실행 끝 DB가 시드와 같은지 확인 → 단독 실행 · 마지막 파일도 덮음.
   - RED 증거: afterAll의 restoreSeed를 임시로 빼고 **시험 본문 복원도 우회한 중간 실패**(확인용 환경 변수)로 한 번 실행 → 실패가 보고됨. 확인용 강제 실패 변수는 3번 규칙으로 관문에서 막힘.
3. **TP113-07 · 08(함께)** — 넘겨받기 기록을 없애면 07은 사라진다(보고에 적음). 08: 실행 ID 변수는 없애거나 실행기가 매번 새로 발급(부모 환경 · .env 재사용 금지). 확인용 강제 실패 변수(NEODB_E2E_FAIL_AT 등)는 `CI` · `ci:e2e` · `trace:test` · `test:record` 실행에서 설정돼 있으면 **시작 전에 오류로 거부**.

유지: TP113-01(문서 요청 0 · 창 표식) · 02 · 04 · 05, chromium-db 프로젝트(workers 1 · fullyParallel false). 구현 · 시험 데이터 결함 10건은 시험을 고쳐 통과시키지 않는다.
할 일 순서: 시험 먼저(RED — 출력 남김) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → `npm run e2e`(기본 작업자 수 — 전체) → trace:test → test:record(회차 `수정3`).
쓰기 범위: e2e/scenarios/* · e2e/fixtures/* · playwright.config.ts · scripts/test/* · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · 걷어낸 것 목록 · RED/GREEN 증거 · e2e 결과(통과 · 실패와 원인 · 미실행 · DB 충돌) · G1 요약 · 커밋 SHA.
