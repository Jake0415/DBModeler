역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-17 재리뷰 1 — 수정 1(TP117-01 ~ 06)이 실제로 고쳐졌는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-17-fix1.md · 원래 리뷰 지시서 docs/impl/specs/T-P1-17-review.md(중점 1 ~ 7) · docs/arch/02-dev-setup.md
검토 대상: worktree t-p1-17(브랜치 Jake0415/t-p1-17) · 범위 f7acd66..39b8675(d1dfaad 수정 · 39b8675 G1 기록)
명령: `git diff f7acd66..39b8675 --stat` · `git diff f7acd66..39b8675 -- <파일>`
추적 ID: 없음

구현자 보고 요약(검증할 것):
- TP117-01: createDb 슈퍼유저 기본값 제거 — DATABASE_URL 없으면 풀을 만들지 않고 한국어 이유로 멈춤(describeDbTarget도 기본값 없음).
- TP117-02: 10-roles.sql — 비밀번호는 새 역할에만, 있는 역할은 NEODB_RESET_ROLE_PASSWORDS=1일 때만(`db:roles -- --reset-passwords` · `worktree-env.ps1 -ResetRolePasswords`). 루트 `db:roles` 줄 끝에 `--`를 붙여 인자 전달 결함을 고쳤다고 함.
- TP117-03: checkRolesTarget — 첫 SQL 전에 시스템 DB 거부 · 호스트(localhost 계열) · 포트(컨테이너 공개 포트) · DB 있음 대조. `--db`는 주소 대조 없음.
- TP117-04: 0002 — iam · audit · drizzle 스키마 · 표 · 시퀀스 · 루틴 · 기본 권한을 PUBLIC · app · ro · backup에서 REVOKE ALL 뒤 허용분만 GRANT, 사전 점검(다른 역할 소속) · 끝 상태 점검(허용 표 밖 권한)으로 멈춤.
- TP117-05: 10-roles.sql 첫머리에서 세션 로그 설정을 끄고(log_statement 등) psql VERBOSITY terse — 비밀번호가 서버 로그 · 오류에 남지 않게, 역할 비밀번호 변수 4개 가림.
- TP117-06: seed-test 성공 경로 시험(test-accounts.ts 분리) · 커버리지 80% 이상 · 개발 DB 보호 조건 유지.

중점:
1. 지적 6건이 각각 **실제로** 고쳐졌는가(우회 경로: 다른 진입점이 여전히 기본 주소로 넘어감 · 비밀번호가 다른 경로(psql -v 명령 줄 · 환경 변수 출력 · 오류 문구 · ps 목록)로 새는가 · REVOKE 범위가 빠진 개체 종류(열 권한 · 파티션 · 함수 오버로드 · 큰 객체) · 끝 상태 점검이 무엇이든 통과하는가).
2. 보안 약화 없음 — neodb_app의 audit UPDATE · DELETE · TRUNCATE · DDL 금지 유지, SECURITY DEFINER 함수 search_path. 로그 설정을 끄는 SET이 그 세션 밖(ALTER SYSTEM · ALTER ROLE · ALTER DATABASE)에 남지 않는가 — 남으면 감사 · 보안 약화.
3. 0002가 행을 지우거나 바꾸지 않는가(데이터 삭제 = 자체 결정 금지) · 실패하면 아무것도 바꾸지 않는가(트랜잭션).
4. 새로 생긴 결함: worktree-env.ps1 변경이 다른 worktree DB · main `neodb`를 의도 없이 바꾸지 않는가 · `--` 추가로 다른 npm 스크립트 인자가 깨지지 않는가 · 10-roles.sql 소속 회수가 필요한 소속(backup의 pg_read_all_settings · pg_checkpoint)을 지우지 않는가.
5. 시험이 허용 · 거부를 실제로 단언하는가 · G1 요약(20261203-0806_T-P1-17_수정1.*)에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음(apps/api/src 무변경).
- 원래 리뷰의 중간 지적(F-136 · F-137)은 다시 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · db:roles · migrate · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP117-, 07부터). 원래 지적별 `TP117-0n 해결됨 | 안 됨 — 근거 한 줄`. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
