역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-01b.md, 리뷰 지시서 docs/impl/specs/T-P1-01b-review.md, docs/impl/03-test-plan.md §2(G3 · G6) · §4(main 관문 ① ~ ③)
작업: T-P1-01b 수정 1 — 리뷰 높음 TP101B-01 ~ 05 + 함께 고칠 중간 TP101B-06
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-01b(브랜치 Jake0415/t-p1-01b) · 직전 SHA 12f69dc. DB · 포트는 이 worktree 것만(개발 DB `neodb` · main 관문 DB `neodb_gate` · 다른 worktree 것 건드리지 않음).
권한 영향: 없음.
추적 ID: 01-task-list T-P1-01b 행 · TP101B-01 ~ 06

지적(리뷰어 원문 요약 — 모두 scripts/ci-e2e-lib.mjs):
1. **TP101B-01 높음** — :184. 정리 단계가 포트만으로 PID를 찾아 강제 종료 → 실행 도중 다른 개발 서버 · 사용자 프로그램이 그 포트를 열면 남의 프로세스를 죽임(PID 재사용도 못 막음).
   - 요구: 이번 실행이 띄운 프로세스(자식 · 그 자손 트리)만 정리한다. 서버 수명은 Playwright webServer에 맡기는 쪽을 우선, 추가 정리가 필요하면 시작 때 기록한 PID + 시작 시각(또는 부모 사슬)으로 소유를 확인한 것만. 소유를 확인 못 하는 포트 점유는 죽이지 말고 오류로 보고. 시험: 실행 중 남의 프로세스가 포트를 잡음 → 종료 안 됨 · 보고.
2. **TP101B-02 높음** — :238. 자식 환경에서 `E2E_REUSE_SERVER`를 지워도 Playwright 설정이 `.env`의 `E2E_REUSE_SERVER=1`을 다시 읽어 이미 떠 있는 서버를 재사용할 수 있다(할 일 1 — 재사용 금지).
   - 요구: E2E 자식 환경에 `E2E_REUSE_SERVER=0`을 명시(설정이 환경 변수를 .env보다 우선하는지 확인). 시험: `.env`에 1이 있어도 재사용 꺼짐.
3. **TP101B-03 높음** — :128. `stats.expected`를 통과 수로 써서 `test.fail`(예상된 실패)도 통과로 센다. 필수 프로젝트 · 사례가 빠져도 수가 양수면 통과, 단위 시험이 `suites: []` 결과를 통과로 기대. 반대로 G6이 허용하는 미래 단계 MS `fixme`까지 거부.
   - 요구: 개별 시험 결과를 걸어 판정 — `expectedStatus !== 'passed'`(test.fail) 있으면 실패, 건너뜀은 미래 단계 MS `fixme`만 허용하고 목록을 보고(그 외 skip · fixme는 실패), Playwright 설정의 필수 프로젝트마다 실행된 시험 > 0, `suites: []` · 시험 0건이면 실패. 판정 규칙은 trace-lib 등 기존 판정(F-078 · 시험 계획 §2)과 어긋나지 않게 — 재사용할 수 있으면 가져다 쓴다. 시험: test.fail 섞임 → 실패 / MS fixme만 → 통과 + 목록 / 다른 fixme → 실패 / 프로젝트 하나 0건 → 실패 / suites 빈 결과 → 실패.
4. **TP101B-04 높음** — :257. main의 `.env`가 `neodb`를 가리켜도 두 프로세스 환경 변수가 `neodb_gate`면 검사를 통과하고, ‘접속 DB’ 로그도 병합 설정값에서 뽑아 실제 접속을 확인하지 못한다(시험 계획 §4 main 관문 ① ~ ③).
   - 요구: `.env` 파일의 두 주소와 자식 프로세스에 실제로 넘길 두 주소를 **각각** 검사(main이면 둘 다 `neodb_gate`, worktree면 배정 DB) — 하나라도 다르면 시작 전에 거부. 러너 · 서버의 실제 접속 대상(예 API `/readyz` 또는 DB의 `current_database()`)을 확인해 로그와 대조. 시험: 파일만 다름 / 환경만 다름 → 거부.
5. **TP101B-05 높음 · 보안** — :240. 가림 목록은 병합 환경으로 만들지만 로그인 fixture는 `.env`의 `TEST_PASSWORD`를 직접 읽어, 환경 변수가 덮으면 실제 쓴 값이 목록에서 빠진다. 3자 이하 비밀은 가림 제외. Playwright 원본 JSON이 서버 정리 · 가림 전에 최종 경로에 써진다.
   - 요구: 파일 값과 프로세스 값을 모두 가림 목록에 넣는다(길이 제한으로 빼지 말 것 — 짧은 값 오탐이 걱정되면 그 값이 든 결과는 판정 실패로 보고). 원본은 임시 경로에 쓰고 가린 결과만 `playwright-report/ci-e2e.json`에 게시. 시험: 환경 덮어쓰기 값 가림 / 짧은 비밀 / 중간 실패해도 최종 경로에 원본 없음.
6. **TP101B-06 중간(함께 고침, 회차 안 셈)** — :64. JSON 문자열 전체 치환 뒤 판정 → 비밀이 `true` · 키 이름과 같으면 파싱 불가 · 판정 필드 바뀜.
   - 요구: 원본을 파싱해 판정한 뒤, 구조를 보존한 채 문자열 값만 가린다(키 · 숫자 · 불리언 그대로). 시험 포함.

할 일 순서: 시험 먼저(RED 확인) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → 이 worktree에서 `npm run ci:e2e` 실제 실행(결과 JSON 수치 보고) → trace:test → test:record(회차 `수정1`).
쓰기 범위: 루트 scripts/* · playwright.config.ts · package.json(잠금 파일은 바꾸지 않음 — 바꿔야 하면 보고).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · ci:e2e 실제 실행 결과(시험 수 · 실패 · 건너뜀 · 허용한 MS fixme 목록 · 확인한 접속 DB) · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · 커밋 SHA. 시험 계획 §2 · 런북 §3-1 문구가 처음 보고와 달라지면 새 문구.
