-- NeoDB 업무 DB 하나의 소유 · 접속 권한 — 인프라 03 §6.1 · §14 I-03 (T-P1-17). 지금 접속한 DB(current_database())에 적용한다.
-- 순서: 10-roles.sql(역할) 다음. 실행(슈퍼유저): 새 컨테이너 = docker-entrypoint-initdb.d(POSTGRES_DB) / 기존 개발 DB = npm run db:roles /
--       worktree DB = scripts/worktree-env.ps1. 다시 실행해도 안전하다.
-- 하는 일: DB 소유 = neodb_owner · PUBLIC 접속 · 임시 표 · public 스키마 CREATE 회수 · 업무 역할에 CONNECT만 ·
--          이미 있는 개체(스키마 · 표 · 시퀀스 · 함수 · 형식)의 소유를 neodb_owner로 옮긴다 — 행은 건드리지 않는다.
--          (기존 개발 DB는 슈퍼유저 neodb가 마이그레이션해 개체 주인이 neodb다. 0002 마이그레이션은 소유 계정으로 돌므로 먼저 옮겨야 한다.)
-- 표 · 시퀀스 · 함수 권한(GRANT · 기본 권한 · SECURITY DEFINER)은 마이그레이션 0002가 맞춘다 — 이 파일 다음에 npm run db:migrate.
\set ON_ERROR_STOP on

DO $db$
DECLARE
	v_db text := current_database();
	v_missing text;
	r record;
	n_moved int := 0;
BEGIN
	IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
		RAISE EXCEPTION 'DB 권한 초기화는 슈퍼유저로 실행합니다(지금 %)', current_user;
	END IF;
	IF v_db IN ('postgres', 'template0', 'template1') THEN
		RAISE EXCEPTION '업무 DB에서 실행합니다(지금 %) — psql -d <업무 DB>', v_db;
	END IF;
	SELECT string_agg(x, ', ' ORDER BY i) INTO v_missing
	FROM unnest(ARRAY['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup']) WITH ORDINALITY AS t(x, i)
	WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = x);
	IF v_missing IS NOT NULL THEN
		RAISE EXCEPTION 'DB 역할이 없습니다(%) — infra/postgres/initdb/10-roles.sql을 먼저 실행하세요', v_missing;
	END IF;

	-- DB 소유 · 접속: 소유 계정만 DB 안에 스키마를 만들 수 있다(DB 소유자 = CREATE). 업무 역할은 CONNECT만.
	EXECUTE format('ALTER DATABASE %I OWNER TO neodb_owner', v_db);
	EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', v_db);
	EXECUTE format('REVOKE ALL ON DATABASE %I FROM neodb_app, neodb_ro, neodb_backup', v_db);
	EXECUTE format('GRANT CONNECT ON DATABASE %I TO neodb_app, neodb_ro, neodb_backup', v_db);
	REVOKE CREATE ON SCHEMA public FROM PUBLIC;

	-- 이미 있는 개체의 소유를 neodb_owner로(시스템 스키마 · public · 확장에 딸린 개체는 그대로)
	FOR r IN
		SELECT n.nspname FROM pg_namespace n
		WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN ('information_schema', 'public')
		  AND n.nspowner <> 'neodb_owner'::regrole
		  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_namespace'::regclass AND d.objid = n.oid AND d.deptype = 'e')
	LOOP
		EXECUTE format('ALTER SCHEMA %I OWNER TO neodb_owner', r.nspname);
		n_moved := n_moved + 1;
	END LOOP;
	-- 표 · 파티션 · 뷰(색인 · 열에 딸린 시퀀스는 표를 따라간다)
	FOR r IN
		SELECT c.oid::regclass AS obj, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN ('information_schema', 'public')
		  AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND c.relowner <> 'neodb_owner'::regrole
		  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
	LOOP
		EXECUTE format('ALTER %s %s OWNER TO neodb_owner',
			CASE r.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'f' THEN 'FOREIGN TABLE' ELSE 'TABLE' END, r.obj);
		n_moved := n_moved + 1;
	END LOOP;
	-- 열에 딸리지 않은 시퀀스
	FOR r IN
		SELECT c.oid::regclass AS obj FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN ('information_schema', 'public')
		  AND c.relkind = 'S' AND c.relowner <> 'neodb_owner'::regrole
		  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype IN ('a', 'i', 'e'))
	LOOP
		EXECUTE format('ALTER SEQUENCE %s OWNER TO neodb_owner', r.obj);
		n_moved := n_moved + 1;
	END LOOP;
	-- 함수 · 프로시저
	FOR r IN
		SELECT p.oid::regprocedure AS obj FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN ('information_schema', 'public')
		  AND p.prokind IN ('f', 'p') AND p.proowner <> 'neodb_owner'::regrole
		  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
	LOOP
		EXECUTE format('ALTER ROUTINE %s OWNER TO neodb_owner', r.obj);
		n_moved := n_moved + 1;
	END LOOP;
	-- 형식(열거 · 도메인 · 범위 · 독립 복합 형식 — 표의 행 형식 · 배열은 따라간다)
	FOR r IN
		SELECT t.oid::regtype AS obj FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
		WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN ('information_schema', 'public')
		  AND (t.typtype IN ('e', 'd', 'r') OR (t.typtype = 'c' AND (SELECT relkind FROM pg_class WHERE oid = t.typrelid) = 'c'))
		  AND t.typowner <> 'neodb_owner'::regrole
		  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e')
	LOOP
		EXECUTE format('ALTER TYPE %s OWNER TO neodb_owner', r.obj);
		n_moved := n_moved + 1;
	END LOOP;
	RAISE NOTICE 'DB %: 소유 neodb_owner · 업무 역할 CONNECT만 · 소유를 옮긴 개체 %개(행은 그대로)', v_db, n_moved;
END
$db$;

-- 백업 역할: 이 DB에 붙어 온라인 백업 시작 · 끝 · WAL 전환 · 복구 지점을 만들 수 있게(데이터 읽기 권한은 없다 — 파일을 복사하는 물리 백업, I-06)
GRANT EXECUTE ON FUNCTION pg_catalog.pg_backup_start(text, boolean), pg_catalog.pg_backup_stop(boolean),
	pg_catalog.pg_switch_wal(), pg_catalog.pg_create_restore_point(text) TO neodb_backup;
