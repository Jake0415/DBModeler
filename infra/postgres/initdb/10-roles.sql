-- NeoDB DB 역할 4개 — 인프라 03 §6.1 역할 분리 표 · §14 I-03 (T-P1-17). 클러스터 단위(역할은 모든 DB가 같이 본다).
--   neodb_owner  스키마 소유 · DDL — 마이그레이션 · 시드만
--   neodb_app    업무 스키마 SELECT/INSERT/UPDATE/DELETE, audit 스키마 INSERT · SELECT만 (표 권한은 마이그레이션 0002)
--   neodb_ro     읽기 전용(기본 트랜잭션도 읽기 전용)
--   neodb_backup 복제 · 백업(REPLICATION — 백업 함수 실행 권한은 20-database.sql, 도구 설정은 I-06)
-- 실행(슈퍼유저): 새 컨테이너 = docker-entrypoint-initdb.d가 자동으로 / 기존 개발 볼륨 = npm run db:roles / worktree = scripts/worktree-env.ps1
-- 다시 실행해도 안전하다: 없는 역할만 만들고, 있는 역할은 속성 · 역할 사이 소속을 다시 맞춘다.
-- 비밀번호는 이 파일에 쓰지 않는다 — 환경 변수(psql \getenv)로 받는다:
--   NEODB_OWNER_PASSWORD · NEODB_APP_PASSWORD · NEODB_RO_PASSWORD · NEODB_BACKUP_PASSWORD
--   개발 = infra/docker-compose.dev.yml 환경 변수(개발 전용 값) / 운영 = 비밀 파일을 읽어 이 이름으로 psql 한 번에만 넘긴다(I-05).
--   비밀번호는 새로 만드는 역할에만 쓴다. 있는 역할(클러스터 공용 — main · 모든 worktree가 같이 쓴다)의 비밀번호는 건드리지 않고,
--   NEODB_RESET_ROLE_PASSWORDS=1일 때만 넘긴 값으로 다시 맞춘다(npm run db:roles -- --reset-passwords · worktree-env.ps1 -ResetRolePasswords, 리뷰 TP117-02).
--   값이 없으면 새 역할은 비밀번호 없이(암호 로그인 불가) 만든다.
\set ON_ERROR_STOP on
-- 오류는 한 줄로만 보인다(문맥 · 내부 질의 없이) — ALTER ROLE … PASSWORD 문장이 화면 · 부른 도구의 출력에 섞이지 않게(리뷰 TP117-05)
\set VERBOSITY terse
\set SHOW_CONTEXT never
-- 이 세션의 서버 로그를 끈다 — 비밀번호가 문장 · 매개변수 · 오류 문맥으로 서버 로그(log_statement · log_min_duration_statement 등)에
-- 평문으로 남지 않게(리뷰 TP117-05). 모두 슈퍼유저만 바꿀 수 있는 설정이라 슈퍼유저가 아니면 여기서 멈춘다. 이 세션에만 걸리고 세션이 끝나면 사라진다.
SET log_statement = 'none';
SET log_min_duration_statement = -1;
SET log_min_duration_sample = -1;
SET log_transaction_sample_rate = 0;
SET log_duration = off;
SET log_min_error_statement = panic;
SET log_min_messages = panic;
SET log_error_verbosity = terse;
SET log_parameter_max_length = 0;
SET log_parameter_max_length_on_error = 0;
SET debug_print_parse = off;
SET debug_print_rewritten = off;
SET debug_print_plan = off;
\set pw_owner ''
\set pw_app ''
\set pw_ro ''
\set pw_backup ''
\set reset_pw ''
-- F-1834 운영 쓰기 역할(neodb_ops_worker) — 운영만 넘긴다(00이 검증값). 개발 · worktree는 넘기지 않아 NOLOGIN 그대로(SET ROLE로 시험)
\set pw_ops_worker ''
\getenv pw_ops_worker NEODB_OPS_WORKER_PASSWORD
\getenv pw_owner NEODB_OWNER_PASSWORD
\getenv pw_app NEODB_APP_PASSWORD
\getenv pw_ro NEODB_RO_PASSWORD
\getenv pw_backup NEODB_BACKUP_PASSWORD
\getenv reset_pw NEODB_RESET_ROLE_PASSWORDS
-- 비밀번호는 이 세션 설정으로만 DO 블록에 넘긴다(DO 본문에는 psql 변수가 들어가지 않는다). 결과 행은 \gset으로 찍지 않는다.
SELECT set_config('neodb.pw_neodb_owner', :'pw_owner', false) AS _1,
       set_config('neodb.pw_neodb_app', :'pw_app', false) AS _2,
       set_config('neodb.pw_neodb_ro', :'pw_ro', false) AS _3,
       set_config('neodb.pw_neodb_backup', :'pw_backup', false) AS _4,
       set_config('neodb.reset_pw', :'reset_pw', false) AS _5,
       set_config('neodb.pw_neodb_ops_worker', :'pw_ops_worker', false) AS _6 \gset

DO $roles$
DECLARE
	r record;
	v_pw text;
	v_new boolean;
	v_reset boolean := coalesce(current_setting('neodb.reset_pw', true), '') = '1';
BEGIN
	IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
		RAISE EXCEPTION 'DB 역할 초기화는 슈퍼유저로 실행합니다(지금 %)', current_user;
	END IF;
	FOR r IN
		SELECT * FROM (VALUES
			('neodb_owner',  'NOREPLICATION'),
			('neodb_app',    'NOREPLICATION'),
			('neodb_ro',     'NOREPLICATION'),
			('neodb_backup', 'REPLICATION')
		) AS t(name, repl)
	LOOP
		v_new := NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r.name);
		IF v_new THEN
			EXECUTE format('CREATE ROLE %I', r.name);
		END IF;
		-- 속성은 매번 다시 맞춘다(누가 바꿨어도 표대로): 로그인만, 슈퍼유저 · DB 만들기 · 역할 만들기 · RLS 우회 없음
		EXECUTE format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT %s', r.name, r.repl);
		-- 비밀번호: 새 역할에만 넘긴 값으로. 있는 역할은 그대로 — 다시 맞춤(NEODB_RESET_ROLE_PASSWORDS=1)일 때만 바꾼다(리뷰 TP117-02)
		v_pw := coalesce(current_setting('neodb.pw_' || r.name, true), '');
		IF v_new AND v_pw <> '' THEN
			EXECUTE format('ALTER ROLE %I PASSWORD %L', r.name, v_pw);
			RAISE NOTICE '역할 %: 새로 만듦 · 비밀번호 맞춤', r.name;
		ELSIF v_new THEN
			RAISE NOTICE '역할 %: 새로 만듦 · 비밀번호 없음(암호 로그인 불가 — % 환경 변수를 넣고 비밀번호 다시 맞춤으로 실행: npm run db:roles -- --reset-passwords · worktree-env.ps1 -ResetRolePasswords)',
				r.name, upper(r.name) || '_PASSWORD';
		ELSIF v_reset AND v_pw <> '' THEN
			EXECUTE format('ALTER ROLE %I PASSWORD %L', r.name, v_pw);
			RAISE NOTICE '역할 %: 이미 있음 — 속성 다시 맞춤 · 비밀번호 다시 맞춤', r.name;
		ELSIF v_reset THEN
			RAISE NOTICE '역할 %: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로(다시 맞출 값 % 없음)', r.name, upper(r.name) || '_PASSWORD';
		ELSE
			RAISE NOTICE '역할 %: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로', r.name;
		END IF;
	END LOOP;
	-- 읽기 전용 역할은 트랜잭션 기본값도 읽기 전용(권한이 잘못 붙어도 쓰기가 한 번 더 막힌다)
	ALTER ROLE neodb_ro SET default_transaction_read_only = on;
	-- 소속은 표대로만 — 있으면 누가 준 것이든(GRANTED BY) 회수한다:
	--   네 역할 사이 소속 없음(예: neodb_app이 neodb_owner를 물려받으면 DDL이 열린다),
	--   neodb_app · neodb_ro · neodb_backup은 다른 어떤 역할도 물려받지 않는다(예: pg_write_all_data를 물려받으면 감사 표 권한을 회수해도
	--   수정 · 삭제가 열린다 — 리뷰 TP117-04). 백업 역할의 pg_read_all_settings · pg_checkpoint는 아래에서 준다.
	FOR r IN
		SELECT g.rolname AS grp, m.rolname AS mem, pg_get_userbyid(am.grantor) AS granted_by
		FROM pg_auth_members am JOIN pg_roles g ON g.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
		WHERE (g.rolname IN ('neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup')
		       AND m.rolname IN ('neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup'))
		   OR (m.rolname IN ('neodb_app', 'neodb_ro', 'neodb_backup')
		       AND NOT (m.rolname = 'neodb_backup' AND g.rolname IN ('pg_read_all_settings', 'pg_checkpoint')))
	LOOP
		EXECUTE format('REVOKE %I FROM %I GRANTED BY %I', r.grp, r.mem, r.granted_by);
		RAISE NOTICE '역할 소속 회수: % ← %', r.grp, r.mem;
	END LOOP;
	-- 백업 역할: 설정 읽기 · 체크포인트(백업 도구가 쓴다 — 데이터 읽기 권한은 주지 않는다)
	FOR r IN
		SELECT g FROM unnest(ARRAY['pg_read_all_settings', 'pg_checkpoint']) g
		WHERE NOT EXISTS (SELECT 1 FROM pg_auth_members am WHERE am.roleid = g::regrole AND am.member = 'neodb_backup'::regrole)
	LOOP
		EXECUTE format('GRANT %I TO neodb_backup', r.g);
	END LOOP;
END
$roles$;

-- 운영 확인 역할 2개(T-P6-102 · 설계 04 §8.7 역할 분리) — 로그인 없는(NOLOGIN) 권한 묶음. 비밀번호 · 로그인 · 서비스 연결은 운영 설치(compose · 비밀 파일) 몫.
--   neodb_ops_writer  호스트 예약 실행기 결과 기록(ops.backup_runs · ops.service_starts INSERT만)
--   neodb_ops_worker  점검 · 알림 전이 · 보존(ops 표 — 백업 결과는 읽기 · 정리만)
-- 없으면 만들고, 있으면 위험한 속성만 다시 맞춘다(LOGIN 여부는 건드리지 않는다 — 운영 설치가 붙인 접속을 끊지 않게). 다른 역할을 물려받지도, 물려주지도 않는다.
DO $ops_roles$
DECLARE
	r record;
	v_pw text := coalesce(current_setting('neodb.pw_neodb_ops_worker', true), '');
	v_reset boolean := coalesce(current_setting('neodb.reset_pw', true), '') = '1';
BEGIN
	FOR r IN SELECT x AS name FROM unnest(ARRAY['neodb_ops_writer', 'neodb_ops_worker']) x LOOP
		IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r.name) THEN
			EXECUTE format('CREATE ROLE %I NOLOGIN', r.name);
			RAISE NOTICE '역할 %: 새로 만듦(NOLOGIN)', r.name;
		ELSE
			RAISE NOTICE '역할 %: 이미 있음 — 속성 다시 맞춤', r.name;
		END IF;
		EXECUTE format('ALTER ROLE %I WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION INHERIT', r.name);
	END LOOP;
	-- F-1834 운영 쓰기 역할 로그인(job-worker OPS_DATABASE_URL) — 비밀번호(운영 = SCRAM 검증값)를 넘겼을 때만. 권한 · 소속은 위 · 아래 그대로(넓히지 않는다).
	--   비밀번호가 아직 없는 역할(새로 만듦 · 지금까지 NOLOGIN)이면 LOGIN + 그 값, 이미 있으면 값은 그대로 두고 LOGIN만 —
	--   NEODB_RESET_ROLE_PASSWORDS=1(복원 ⑦-2 · db:roles --reset-passwords)일 때만 다시 맞춘다. 넘기지 않으면 로그인 여부를 건드리지 않는다.
	--   neodb_ops_writer(호스트 예약 실행기)는 로그인을 붙이지 않는다(그 실행기 작업 몫).
	IF v_pw <> '' THEN
		IF v_reset OR (SELECT rolpassword IS NULL FROM pg_authid WHERE rolname = 'neodb_ops_worker') THEN
			EXECUTE format('ALTER ROLE neodb_ops_worker WITH LOGIN PASSWORD %L', v_pw);
			RAISE NOTICE '역할 neodb_ops_worker: 로그인 · 비밀번호 맞춤';
		ELSE
			ALTER ROLE neodb_ops_worker WITH LOGIN;
			RAISE NOTICE '역할 neodb_ops_worker: 로그인 · 비밀번호 그대로';
		END IF;
	END IF;
	FOR r IN
		SELECT g.rolname AS grp, m.rolname AS mem, pg_get_userbyid(am.grantor) AS granted_by
		FROM pg_auth_members am JOIN pg_roles g ON g.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
		WHERE g.rolname IN ('neodb_ops_writer', 'neodb_ops_worker') OR m.rolname IN ('neodb_ops_writer', 'neodb_ops_worker')
	LOOP
		EXECUTE format('REVOKE %I FROM %I GRANTED BY %I', r.grp, r.mem, r.granted_by);
		RAISE NOTICE '역할 소속 회수: % ← %', r.grp, r.mem;
	END LOOP;
END
$ops_roles$;

-- 운영 확인 역할의 ops 권한 — 지금 DB에 ops 스키마(마이그레이션 0048)가 있을 때만. 역할이 0048보다 늦게 생겨도 이것으로 권한이 채워진다(npm run db:roles).
-- 아래 표시 사이 문장은 packages/db/migrations/0048_p6_102_ops.sql과 같아야 한다(packages/db/test/p6-102-schema.test.ts가 본다).
-- worktree 준비(worktree-env.ps1)는 이 파일을 postgres DB에서 돌리므로 여기는 건너뛰고, 그 뒤 마이그레이션 0048이 권한을 준다.
DO $ops_grants$
BEGIN
	IF to_regnamespace('ops') IS NULL THEN
		RAISE NOTICE 'ops 스키마 없음(DB %) — 운영 역할 권한은 마이그레이션 0048이 준다', current_database();
		RETURN;
	END IF;
	-- ops-grants:writer:begin
	REVOKE ALL ON SCHEMA ops FROM neodb_ops_writer;
	REVOKE ALL ON ALL TABLES IN SCHEMA ops FROM neodb_ops_writer;
	REVOKE ALL ON ALL SEQUENCES IN SCHEMA ops FROM neodb_ops_writer;
	GRANT USAGE ON SCHEMA ops TO neodb_ops_writer;
	GRANT INSERT ON ops.backup_runs, ops.service_starts TO neodb_ops_writer;
	GRANT USAGE ON SEQUENCE ops.service_starts_id_seq TO neodb_ops_writer;
	EXECUTE format('GRANT CONNECT ON DATABASE %I TO neodb_ops_writer', current_database());
	-- ops-grants:writer:end
	-- ops-grants:worker:begin
	REVOKE ALL ON SCHEMA ops FROM neodb_ops_worker;
	REVOKE ALL ON ALL TABLES IN SCHEMA ops FROM neodb_ops_worker;
	REVOKE ALL ON ALL SEQUENCES IN SCHEMA ops FROM neodb_ops_worker;
	GRANT USAGE ON SCHEMA ops TO neodb_ops_worker;
	GRANT SELECT, INSERT, UPDATE, DELETE ON ops.checks, ops.job_runs, ops.alerts TO neodb_ops_worker;
	GRANT SELECT, INSERT, DELETE ON ops.service_starts TO neodb_ops_worker;
	GRANT SELECT, DELETE ON ops.backup_runs TO neodb_ops_worker;
	GRANT USAGE ON SEQUENCE ops.job_runs_id_seq, ops.service_starts_id_seq TO neodb_ops_worker;
	EXECUTE format('GRANT CONNECT ON DATABASE %I TO neodb_ops_worker', current_database());
	-- ops-grants:worker:end
	-- 운영 알림 outbox 넣기(마이그레이션 0049와 같은 문장 — packages/db/test/p6-103-schema.test.ts). ops 스키마(0048)가 있으면 outbox(0005)도 있다
	-- ops-grants:worker-outbox:begin
	REVOKE ALL ON outbox.events FROM neodb_ops_worker;
	REVOKE ALL ON SEQUENCE outbox.events_id_seq FROM neodb_ops_worker;
	GRANT USAGE ON SCHEMA outbox TO neodb_ops_worker;
	GRANT INSERT ON outbox.events TO neodb_ops_worker;
	GRANT SELECT (id, biz_key) ON outbox.events TO neodb_ops_worker;
	GRANT USAGE ON SEQUENCE outbox.events_id_seq TO neodb_ops_worker;
	-- ops-grants:worker-outbox:end
	RAISE NOTICE 'DB %: ops 역할 권한 맞춤', current_database();
END
$ops_grants$;

-- TP6G7E-02 운영 점검의 DB 스키마 수준(적용된 마이그레이션 수 — 버전 점검이 설치 매니페스트의 호환 범위와 대조) — neodb_ops_worker에 마이그레이션 기록의
--   id 열 읽기만 준다(행 수를 센다). hash · created_at 등 다른 열 · 쓰기 · 다른 drizzle 개체는 주지 않고, 마이그레이션 기록의 기존 권한(0002 — 소유 계정만,
--   앱 · 읽기 전용 · 백업 · PUBLIC 거부)은 그대로 둔다. drizzle 스키마는 마이그레이션이 만든다 — 기록이 없으면 건너뛴다(새 설치 초기화 · worktree 준비).
--   운영 설치(neodb.sh install · sync-roles)는 기동(마이그레이션) 뒤 이 파일을 다시 돌려 이 권한을 준다. 복원(⑦-2)도 이 파일을 돌린다
DO $ops_schema_level$
BEGIN
	IF to_regclass('drizzle.__drizzle_migrations') IS NULL THEN
		RAISE NOTICE '마이그레이션 기록 없음(DB %) — 운영 점검의 스키마 수준 읽기는 마이그레이션 뒤 다시 실행할 때 준다', current_database();
		RETURN;
	END IF;
	REVOKE ALL ON drizzle.__drizzle_migrations FROM neodb_ops_worker;
	GRANT USAGE ON SCHEMA drizzle TO neodb_ops_worker;
	GRANT SELECT (id) ON drizzle.__drizzle_migrations TO neodb_ops_worker;
	RAISE NOTICE 'DB %: 운영 점검 역할에 마이그레이션 기록 적용 수준 읽기', current_database();
END
$ops_schema_level$;

-- 세션에 남은 비밀번호 설정을 지운다
SELECT set_config('neodb.pw_neodb_owner', '', false) AS _1, set_config('neodb.pw_neodb_app', '', false) AS _2,
       set_config('neodb.pw_neodb_ro', '', false) AS _3, set_config('neodb.pw_neodb_backup', '', false) AS _4,
       set_config('neodb.reset_pw', '', false) AS _5, set_config('neodb.pw_neodb_ops_worker', '', false) AS _6 \gset
