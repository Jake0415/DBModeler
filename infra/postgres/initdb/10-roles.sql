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
--   값이 있으면 그 값으로 다시 맞추고, 없으면 있는 역할의 비밀번호는 그대로, 새 역할은 비밀번호 없이(암호 로그인 불가) 만든다.
\set ON_ERROR_STOP on
\set pw_owner ''
\set pw_app ''
\set pw_ro ''
\set pw_backup ''
\getenv pw_owner NEODB_OWNER_PASSWORD
\getenv pw_app NEODB_APP_PASSWORD
\getenv pw_ro NEODB_RO_PASSWORD
\getenv pw_backup NEODB_BACKUP_PASSWORD
-- 비밀번호는 이 세션 설정으로만 DO 블록에 넘긴다(DO 본문에는 psql 변수가 들어가지 않는다). 결과 행은 \gset으로 찍지 않는다.
SELECT set_config('neodb.pw_neodb_owner', :'pw_owner', false) AS _1,
       set_config('neodb.pw_neodb_app', :'pw_app', false) AS _2,
       set_config('neodb.pw_neodb_ro', :'pw_ro', false) AS _3,
       set_config('neodb.pw_neodb_backup', :'pw_backup', false) AS _4 \gset

DO $roles$
DECLARE
	r record;
	v_pw text;
	v_new boolean;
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
		v_pw := current_setting('neodb.pw_' || r.name, true);
		IF coalesce(v_pw, '') <> '' THEN
			EXECUTE format('ALTER ROLE %I PASSWORD %L', r.name, v_pw);
			RAISE NOTICE '역할 %: % · 비밀번호 맞춤', r.name, CASE WHEN v_new THEN '새로 만듦' ELSE '이미 있음 — 속성 다시 맞춤' END;
		ELSIF v_new THEN
			RAISE NOTICE '역할 %: 새로 만듦 · 비밀번호 없음(암호 로그인 불가 — % 환경 변수로 다시 실행)', r.name, upper(r.name) || '_PASSWORD';
		ELSE
			RAISE NOTICE '역할 %: 이미 있음 — 속성 다시 맞춤 · 비밀번호 그대로', r.name;
		END IF;
	END LOOP;
	-- 읽기 전용 역할은 트랜잭션 기본값도 읽기 전용(권한이 잘못 붙어도 쓰기가 한 번 더 막힌다)
	ALTER ROLE neodb_ro SET default_transaction_read_only = on;
	-- 네 역할 사이 소속은 없어야 한다(예: neodb_app이 neodb_owner를 물려받으면 DDL이 열린다) — 있으면 회수
	FOR r IN
		SELECT g.rolname AS grp, m.rolname AS mem
		FROM pg_auth_members am JOIN pg_roles g ON g.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
		WHERE g.rolname IN ('neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup')
		  AND m.rolname IN ('neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup')
	LOOP
		EXECUTE format('REVOKE %I FROM %I', r.grp, r.mem);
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

-- 세션에 남은 비밀번호 설정을 지운다
SELECT set_config('neodb.pw_neodb_owner', '', false) AS _1, set_config('neodb.pw_neodb_app', '', false) AS _2,
       set_config('neodb.pw_neodb_ro', '', false) AS _3, set_config('neodb.pw_neodb_backup', '', false) AS _4 \gset
