역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-17.md · 수정 1 지시서 docs/impl/specs/T-P1-17-fix1.md
작업: T-P1-17 수정 2 — db:roles 대상 대조가 주소의 host · port 쿼리 매개변수를 놓치는 길 막기 · 0002 끝 상태 점검에 재부여 권한(WITH GRANT OPTION) 포함
난이도: L2
모델 · effort: claude-fable-5-2 · high (L2 수정 2 = Fable high)   회차: 수정 2
기준 문서: 인프라 설계 §6.1 · §14 I-03 · docs/arch/02-dev-setup.md(33 · 40줄 근처 — 첫 변경 전 대상 대조 · 허용 표 밖 권한이면 전체 되돌림)
범위(쓰기 허용 경로): 원래 지시서와 같음(.gitattributes · infra/postgres/** · infra/docker-compose.dev.yml · .env.example · package.json 스크립트 줄 · scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md · packages/db/** · apps/api/test/integration/** · docs/impl/test-runs/)
의존 · 이어받기: 같은 worktree t-p1-17 · 브랜치 Jake0415/t-p1-17 · 직전 검토 SHA 39b8675. 이 worktree DB만 쓴다. **0002는 아직 병합 전** — 0002를 직접 고친다(0003 만들지 않음). 고친 뒤 `worktree-env.ps1 -Reset`으로 다시 만들어 확인. 병합 절차 보고의 0002 LF 해시를 새 값으로.
권한 영향: 없음(PERMS 무변경 — DB 역할 권한만)
추적 ID: 없음

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP117-07] 높음 · packages/db/src/roles.ts:80 — `checkRolesTarget`이 주소 본문의 호스트 · 포트만 본다. 실제 연결(node-postgres · pg-connection-string)은 `?host=` · `?port=` 쿼리 매개변수(그리고 소켓 경로 host)를 우선하므로, 대조를 통과한 주소가 다른 서버 · 다른 DB에 역할 · 소유 변경을 적용할 수 있다. 고칠 것: 대조를 **실제 연결과 같은 해석**(pg-connection-string `parse` 결과의 host · port · database — 새 의존성이 필요하면 이미 설치된 pg의 의존성인지 확인, 아니면 ask)으로 하거나, 접속 대상을 바꾸는 쿼리 매개변수(host · port · dbname · options의 -c 등 대상 · 세션 변경)가 있으면 **첫 SQL 전에 거부**. 시험: `?host=다른곳` · `?port=다른포트` · 소켓 경로 · `?options=` 각각 종료 코드 1 + 아무것도 안 바뀜.
- [TP117-09] 높음 · packages/db/migrations/0002_db_roles.sql:106 — 끝 상태 점검이 `is_grantable`을 버려, 다른 부여자가 준 허용 권한의 재부여 옵션(예 audit 표 SELECT WITH GRANT OPTION)이 남아도 성공한다(앱 역할이 다른 역할에 권한을 다시 줄 수 있음). 고칠 것: 허용 표의 모든 권한은 **재부여 옵션 없음**이 기준 — 점검에서 is_grantable(표 · 열 · 시퀀스 · 루틴 · 스키마 · 기본 권한 ACL의 `*` 표시)도 비교해 남으면 같은 트랜잭션에서 이유와 함께 멈춤(회수할 수 있는 것은 REVOKE GRANT OPTION FOR로 먼저 회수). 시험: 슈퍼유저로 WITH GRANT OPTION을 준 상태에서 0002 → 멈춤 + 아무것도 안 바뀜.
- 하향 · 고치지 않음(후속): [TP117-08] worktree-env.ps1이 .env 주소를 개발 비밀번호로 덮어씀 → **중간으로 하향**(조정자: 크게 실패하고 `-ResetRolePasswords` 우회가 있으며 개발 환경에서 비밀번호를 바꿔 쓰는 운영은 없음) → F-145. [TP117-10] 중간(대형 객체 ACL) → F-146. [TP117-11] 중간(비밀번호 리터럴이 pg_stat_activity에 보임) → F-147. 같은 곳을 건드리게 되면 함께 고쳐도 된다(보고에 적기).

완료 기준:
- 회귀 시험 RED → GREEN(위 시험) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 통과 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0
- `worktree-env.ps1 -Reset -Seed -TestAccounts` 종료 코드 0 · I-03 직접 확인(neodb_app의 audit DELETE · UPDATE 거부) 다시
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-17 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run ci · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · apps/api/src · 목업 · main 병합/push · main `neodb` 변경 · 다른 worktree DB · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md · 행을 지우는 SQL
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 병합 절차의 바뀐 단계(0002 새 LF 해시).
Placement: this machine (local), the user named it.
