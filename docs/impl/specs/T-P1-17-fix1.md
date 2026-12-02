역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-17.md
작업: T-P1-17 수정 1 — 앱 주소 없을 때 슈퍼유저 기본값으로 넘어가지 않기 · 공용 역할 비밀번호 보존 · db:roles 대상 대조 · 0002 초과 권한 회수 · 역할 비밀번호가 서버 로그에 남지 않게 · seed-test 성공 경로 시험
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (L2 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 인프라 설계 §6.1 · §14 I-03(원래 지시서가 가리킨 문서) · docs/impl/03-test-plan.md §2 G1(커버리지) · docs/arch/02-dev-setup.md
범위(쓰기 허용 경로): 원래 지시서와 같음(.gitattributes · infra/postgres/** · infra/docker-compose.dev.yml · .env.example · package.json 스크립트 줄 · scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md · packages/db/** · apps/api/test/integration/** · docs/impl/test-runs/)
의존 · 이어받기: 같은 worktree t-p1-17 · 브랜치 Jake0415/t-p1-17 · 직전 검토 SHA f7acd66. 이 worktree DB만 쓴다(main `neodb`는 조정자가 병합 때 바꾼다).
- **0002는 아직 어디에도 병합되지 않았다** — 0002 파일을 고쳐도 된다(새 0003을 만들지 않는다). 이 worktree DB에는 이미 적용됐으니 `worktree-env.ps1 -Reset`으로 다시 만든 뒤 확인.
권한 영향: 없음(PERMS 무변경 — DB 역할 권한만)
추적 ID: 없음

앞 회차(리뷰 — Sol medium, 막는 지적, 채택):
- [TP117-01] 치명 · packages/db/src/index.ts:148 — `createDb()`가 `DATABASE_URL`이 없으면 `DEFAULT_DATABASE_URL`(neodb 슈퍼유저)로 붙는다 → 앱이 감사 행 수정 · 삭제 방지(I-03) 밖에서 돈다. 고칠 것: 앱 · worker · collab가 쓰는 연결은 주소가 없으면 **한국어 이유와 함께 멈춘다**(슈퍼유저 기본값 제거 — `DEFAULT_DATABASE_URL`을 쓰는 다른 곳도 같은 원칙: 앱 계정 자리에 슈퍼유저 주소로 넘어가는 길 0). 실제 API 시작 경로(apps/api가 부르는 함수)로 시험 — apps/api/src를 고쳐야 한다면 고치지 말고 ask.
- [TP117-02] 높음 · scripts/worktree-env.ps1:418 — worktree 준비가 클러스터 공용 역할 4개의 비밀번호를 개발 기본값으로 **다시 설정**한다. 고칠 것: 역할이 이미 있으면 비밀번호를 건드리지 않음(새로 만들 때만 설정) · 비밀번호 교체는 명시적 선택(예 `-ResetRolePasswords` · `db:roles --reset-passwords`)에서만. 시험: 다른 비밀번호로 만든 역할이 worktree 준비 뒤에도 그 비밀번호로 접속됨.
- [TP117-03] 높음 · packages/db/src/roles.ts:66 — `db:roles`가 소유 주소에서 DB 이름만 읽어, 주소가 다른 서버를 가리켜도 로컬 컨테이너의 같은 이름 DB를 바꾼다. 시스템 DB는 두 번째 SQL에서만 거부해 첫 SQL(역할 변경)은 이미 반영된다. 고칠 것: **첫 SQL 전에** 주소의 host · port가 개발 컨테이너(localhost:55432 등 compose 값)와 같은지, DB 이름이 금지 목록(postgres · template0 · template1)이 아니고 실제로 있는지 확인 — 어긋나면 아무것도 바꾸지 않고 멈춤.
- [TP117-04] 높음 · packages/db/migrations/0002_db_roles.sql:47 — 감사 표 · 파티션에 `GRANT`만 하고 기존 초과 권한(직접 권한 · PUBLIC · 다른 역할)을 회수하지 않는다. 고칠 것: 업무 스키마 개체마다 neodb_app · neodb_ro · PUBLIC 권한을 먼저 `REVOKE ALL` 한 뒤 허용분만 `GRANT`(행은 건드리지 않음), 또는 초과 권한이 있으면 바꾸기 전에 이유와 함께 중단 — 방법을 보고에. 시험: 미리 UPDATE · DELETE를 준 DB에 0002 적용 → app UPDATE · DELETE 거부.
- [TP117-05] 높음 · infra/postgres/initdb/10-roles.sql:22 — 역할 비밀번호가 `set_config` SQL 평문 리터럴로 들어가 `log_min_duration_statement = 500ms` 등으로 서버 로그 · 오류 문맥에 남을 수 있다. 고칠 것: 비밀번호를 다루는 문장이 서버 로그에 평문으로 남지 않게(예: 그 세션에서 `SET log_min_duration_statement = -1` · `log_statement = none` 등 로그 끄기 후 실행, 또는 SCRAM 해시 값으로 설정 — 방법을 보고에), CLI 오류 출력의 가리기를 역할 비밀번호 변수 4개까지 넓힘. 시험: 비밀번호 설정 경로를 돈 뒤 서버 로그(컨테이너 로그)에 비밀번호 글자 0.
- [TP117-06] 높음 · packages/db/src/scripts/seed-test.ts:47 — 줄 커버리지 52.5%(80% 미달) · 소유 계정으로 시험 계정을 만드는 성공 경로 미확인. 고칠 것: 개발 DB 보호(localhost:55432의 neodb_*만)는 **유지**하고, 판정을 순수 함수로 뽑거나 대상 판정 주입으로 시험 컨테이너에서 성공 경로(트랜잭션 본문)를 실행해 80% 이상. 보호를 약하게 하지 않는다.
- 고치지 않음(후속): [TP117-07] 중간(USAGE 집계가 권한 있는 스키마만 · 파티션 직접 TRUNCATE · 새 함수 PUBLIC EXECUTE 단언 없음) → F-136(단 04 시험을 쓰며 같은 곳을 고치면 함께 — 보고에) · [TP117-08] 중간(파티션 함수 시각 · 개월 수 상한 없음) → F-137.

완료 기준:
- 회귀 시험 RED → GREEN(01 ~ 06 각각) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 통과 · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%(seed-test.ts 포함)
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0 · I-03 직접 확인(app으로 audit DELETE 거부) 다시
- 병합 절차(조정자용)가 바뀌면 바뀐 단계만 다시 보고(해시 UPDATE 원문 포함 — 0002 내용이 바뀌면 0002 LF 해시도 새 값)
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-17 --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run ci · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · apps/api/src · main 병합/push · main `neodb`나 다른 worktree DB 변경 · 행을 지우는 SQL · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
