역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-17 리뷰 — DB 역할 4개 · 권한 분리 · 0002 마이그레이션 · F-099 SECURITY DEFINER · 소유 계정 주소 · db:roles · F-127 LF 고정
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-17.md · 인프라 설계(§6.1 DB 역할 표 · §14 I-03 인수 기준 — 지시서가 가리킨 문서) · docs/arch/01-backend-architecture-v1.md §13(감사 · 보안) · docs/impl/followups.md F-099 · F-127 · docs/arch/02-dev-setup.md
검토 대상: worktree t-p1-17(브랜치 Jake0415/t-p1-17) · 범위 454618c..f7acd66
바뀐 파일(30): .gitattributes · infra/postgres/{postgresql.conf, postgresql.dev.conf, initdb/10-roles.sql, initdb/20-database.sql} · infra/docker-compose.dev.yml · .env.example · package.json · scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md · packages/db/** (0002_db_roles.sql · meta · src/roles.ts · src/scripts/{roles,migrate,seed,seed-test}.ts · src/index.ts · drizzle.config.ts · test/**) · apps/api/test/integration/{pg.ts, migrate.smoke.test.ts} · docs/impl/test-runs/20261202-2019_T-P1-17_처음.*
명령: `git diff 454618c..f7acd66 --stat` · `git diff 454618c..f7acd66 -- <파일>`
추적 ID: 없음

구현자 요약: neodb_owner(소유 · DDL — migrate · seed만) / neodb_app(iam CRUD · audit INSERT · SELECT · 파티션 함수 EXECUTE) / neodb_ro(SELECT · default_transaction_read_only) / neodb_backup(REPLICATION · pg_read_all_settings · pg_checkpoint 등, 업무 표 읽기 없음). DATABASE_URL = 앱 계정, DATABASE_OWNER_URL = 소유 계정(없으면 앱 계정으로 넘어가지 않고 실패). 0002: 사전 점검(역할 · current_user · 소유) → pg_trgm → GRANT · 스키마 단위 ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner → 함수 EXECUTE PUBLIC 회수 → ensure_events_partition(s) 소유 neodb_owner · SECURITY DEFINER · `SET search_path = pg_catalog, audit` · EXECUTE to neodb_app. db:roles = 개발 컨테이너 안 슈퍼유저로 initdb SQL 두 개(다시 실행 안전, 비밀번호는 docker exec -e 이름만). 통합 시험 46건(역할 컨테이너 + 소유 계정 마이그레이션).

중점:
1. **보안 약화 없음**: neodb_app이 audit UPDATE · DELETE · TRUNCATE(부모 · 파티션 직접) · DDL · drizzle 기록 쓰기 · 함수 정의 변경을 할 수 없는가. SECURITY DEFINER 함수가 인자 · 식별자 주입(동적 SQL — format %I/%L 사용 여부) · search_path 가로채기(pg_temp 포함 여부)로 소유 권한을 넘겨주지 않는가. 함수 EXECUTE가 PUBLIC에서 실제로 회수되는가(기본 권한 포함).
2. 기본 권한(ALTER DEFAULT PRIVILEGES)이 이후 마이그레이션에서 audit에 UPDATE · DELETE를 열지 않는가 — 새 업무 스키마는 USAGE 누락 시 통합 시험이 잡는가.
3. 0002가 **행을 지우거나 바꾸지 않는가**(데이터 삭제 마이그레이션 = 자체 결정 금지), 사전 점검이 실패하면 아무것도 바꾸지 않고 멈추는가(트랜잭션). 슈퍼유저로 마이그레이션된 기존 DB에서의 이전 경로(20-database.sql 소유 이전)가 행을 건드리지 않는가.
4. 비밀 값: 명령 줄 · 로그 · 오류 문구 · 커밋된 파일(.env.example 개발 기본값만인지) · G1 요약에 비밀번호 · 사용자 홈 경로가 없는가. formatDbError가 두 주소의 비밀번호를 모두 가리는가.
5. 개발 DB 보호: db:roles · worktree-env가 다른 worktree DB나 main `neodb`를 의도 없이 바꾸지 않는가(대상 판정), 다시 실행 안전(속성 · 비밀번호 · 소속 회수).
6. F-127: `.gitattributes`가 마이그레이션 · 되돌리기 파일을 LF로 고정하는가 — 해시 계산(구현자 보고 0000 · 0001 LF/CRLF 값)과 병합 절차 2의 UPDATE가 행 삭제 없이 정확히 대상만 바꾸는가.
7. 시험이 허용 · 거부를 실제로 단언하는가(변이 확인 보고: GRANT ALL · SECURITY DEFINER 제거 → 3건 실패) · 커버리지 예외(seed-test.ts 52.5% — 개발 DB 보호로 성공 경로가 시험 컨테이너에서 막힘) 판단 · 범위 밖 파일 없음.
- 구현자의 main 병합 절차(사전 점검 · LF 다시 체크아웃 · 해시 정정 · .env · db:up · db:roles · migrate · 확인 · 다른 worktree 재실행)는 조정자가 따로 본다 — 절차에 행을 지우거나 되돌릴 수 없는 단계가 있으면 지적.

금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · db:roles · migrate · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP117-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
