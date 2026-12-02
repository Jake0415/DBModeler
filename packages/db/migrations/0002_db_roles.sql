-- T-P1-17 DB 역할 권한 — 인프라 03 §6.1 역할 분리 표 · §14 I-03 · 백엔드 01 §4.1(감사는 추가만) · F-099
-- 소유 계정 neodb_owner로만 실행한다(DATABASE_OWNER_URL). 역할은 infra/postgres/initdb/10-roles.sql이, 기존 개체 소유 이전은 20-database.sql이 먼저 한다.
-- 행을 지우거나 바꾸지 않는다 — 권한 · 함수 속성 · 확장만. drizzle 마이그레이터가 모든 문을 한 트랜잭션으로 돌린다(실패하면 전부 되돌아간다).

-- 1) 사전 점검 — 이유가 보이게 멈춘다(역할 없는 DB · 다른 계정 · 소유가 안 옮겨진 기존 DB · 다른 역할을 물려받은 업무 역할)
DO $check$
DECLARE
	v_missing text;
	v_foreign text;
	v_member text;
BEGIN
	SELECT string_agg(x, ', ' ORDER BY i) INTO v_missing
	FROM unnest(ARRAY['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup']) WITH ORDINALITY AS t(x, i)
	WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = x);
	IF v_missing IS NOT NULL THEN
		RAISE EXCEPTION 'DB 역할이 없습니다(%) — 먼저 역할 초기화를 하세요: 개발 DB = npm run db:roles, 새 컨테이너 = infra/postgres/initdb(자동), worktree = scripts/worktree-env.ps1', v_missing;
	END IF;
	IF current_user <> 'neodb_owner' THEN
		RAISE EXCEPTION '마이그레이션은 소유 계정 neodb_owner로 실행합니다(지금 %) — DATABASE_OWNER_URL을 확인하세요', current_user;
	END IF;
	SELECT string_agg(o, ', ') INTO v_foreign FROM (
		SELECT 'schema ' || nspname AS o FROM pg_namespace WHERE nspname IN ('iam', 'audit') AND nspowner <> 'neodb_owner'::regrole
		UNION ALL
		SELECT c.oid::regclass::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname IN ('iam', 'audit') AND c.relkind IN ('r', 'p', 'S', 'v', 'm') AND c.relowner <> 'neodb_owner'::regrole
		UNION ALL
		SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname IN ('iam', 'audit') AND p.proowner <> 'neodb_owner'::regrole
		ORDER BY 1 LIMIT 5
	) s;
	IF v_foreign IS NOT NULL THEN
		RAISE EXCEPTION '소유가 neodb_owner가 아닌 개체가 있습니다(%, …) — 슈퍼유저로 마이그레이션된 기존 DB입니다. npm run db:roles로 소유를 옮긴 뒤 다시 실행하세요', v_foreign;
	END IF;
	-- 업무 역할이 다른 역할을 물려받으면(예: pg_write_all_data) 아래에서 표 권한을 회수해도 감사 표 수정 · 삭제가 열린다(리뷰 TP117-04).
	-- 소속은 소유 계정이 회수할 수 없으므로 바꾸기 전에 멈춘다 — 역할 초기화 SQL(10-roles.sql)이 회수한다.
	SELECT string_agg(m.rolname || '(' || g.rolname || ' 소속)', ', ' ORDER BY m.rolname, g.rolname) INTO v_member
	FROM pg_auth_members am JOIN pg_roles g ON g.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
	WHERE m.rolname IN ('neodb_app', 'neodb_ro', 'neodb_backup')
	  AND NOT (m.rolname = 'neodb_backup' AND g.rolname IN ('pg_read_all_settings', 'pg_checkpoint'));
	IF v_member IS NOT NULL THEN
		RAISE EXCEPTION '업무 역할이 다른 역할에 속해 있습니다(%) — 물려받은 권한으로 감사 표 수정 · 삭제가 열릴 수 있어 아무것도 바꾸지 않고 멈춥니다. 역할 초기화로 소속을 회수한 뒤 다시 실행하세요: 개발 DB = npm run db:roles, worktree = scripts/worktree-env.ps1', v_member;
	END IF;
END
$check$;--> statement-breakpoint

-- 2) pg_trgm(사전 검색 3글자 색인 — 23 §6-1). 초기화 SQL이 아니라 여기서 만드는 이유: 마이그레이션은 모든 DB(worktree · 시험 컨테이너 · 운영)에
--    같은 경로로 적용되고, pg_trgm은 신뢰 확장(PG13+)이라 DB 소유자(neodb_owner)가 슈퍼유저 없이 만들 수 있다.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint

-- 3) 스키마 · 지금 있는 표 · 시퀀스 권한
--    iam(업무): 앱 = SELECT · INSERT · UPDATE · DELETE / audit(감사 — 추가만): 앱 = SELECT · INSERT만(UPDATE · DELETE · TRUNCATE 없음)
--    읽기 전용 = 두 스키마 SELECT. 마이그레이션 기록(drizzle 스키마)은 소유 계정만.
--    먼저 지금 있는 권한을 모두 회수하고(리뷰 TP117-04) 허용분만 다시 준다 — 행은 건드리지 않는다.
--    대상: iam · audit · drizzle의 스키마 · 표(파티션 · 뷰 · 열 권한 포함 — 표 권한을 회수하면 열 권한도 회수된다) · 시퀀스 · 함수 · 프로시저.
--    받는 쪽: PUBLIC · neodb_app · neodb_ro · neodb_backup. 소유 계정이 준 권한(슈퍼유저가 준 것도 소유 계정 이름으로 기록된다)만 회수되므로,
--    다른 역할이 준 권한이 남으면 6) 끝 상태 점검이 이유를 보이며 멈춘다(마이그레이션 전체가 되돌아간다).
--    REVOKE ALL은 권한과 함께 재부여 옵션(WITH GRANT OPTION)도 회수한다 — 아래 GRANT는 모두 재부여 옵션 없이 준다(리뷰 TP117-09).
REVOKE ALL ON SCHEMA iam, audit, drizzle FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA iam, audit, drizzle FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA iam, audit, drizzle FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL ROUTINES IN SCHEMA iam, audit, drizzle FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA iam, audit TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA iam TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA iam TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA audit TO neodb_app;--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA audit TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA iam, audit TO neodb_ro;--> statement-breakpoint

-- 4) 앞으로 neodb_owner가 만들 개체에도 같은 권한(새 표 · 새 감사 파티션). 새 업무 스키마를 만드는 마이그레이션은
--    그 스키마의 USAGE와 기본 권한을 같은 마이그레이션에서 준다(스키마 단위로만 준다 — 전역 기본 권한은 audit에도 UPDATE · DELETE를 열어 버린다).
--    여기서도 먼저 회수한다(리뷰 TP117-04): 전역 기본 권한은 스키마별 기본 권한에 더해지므로 전역 · 스키마별 둘 다.
--    함수 실행 권한은 기본으로 모두(PUBLIC)에게 열린다 — 전역 회수로 닫고, 필요한 함수만 5)에서 따로 준다.
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner REVOKE ALL ON TABLES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner REVOKE ALL ON SEQUENCES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner REVOKE ALL ON FUNCTIONS FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner REVOKE ALL ON SCHEMAS FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam, audit, drizzle REVOKE ALL ON TABLES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam, audit, drizzle REVOKE ALL ON SEQUENCES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam, audit, drizzle REVOKE ALL ON FUNCTIONS FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA audit GRANT SELECT, INSERT ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA audit GRANT USAGE ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam, audit GRANT SELECT ON TABLES TO neodb_ro;--> statement-breakpoint

-- 5) F-099 — 파티션 만들기 함수는 소유 계정 권한으로 돈다(SECURITY DEFINER). 앱 역할은 audit에 INSERT · SELECT만이라
--    호출자 권한이면 다음 달 파티션을 못 만들어, 준비된 달을 넘기면 감사 · 업무 쓰기가 실패한다(T-P1-03b 리뷰 TP103b-06).
--    search_path 고정(pg_catalog, audit, 마지막에 pg_temp — 임시 스키마가 앞에서 이름을 가로채지 못하게),
--    실행 권한은 PUBLIC 회수 · neodb_app에만. 소유를 명시한다(슈퍼유저 소유의 SECURITY DEFINER가 되지 않게).
ALTER FUNCTION audit.ensure_events_partition(timestamp with time zone) OWNER TO neodb_owner;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partitions(timestamp with time zone, integer) OWNER TO neodb_owner;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partition(timestamp with time zone) SECURITY DEFINER SET search_path = pg_catalog, audit, pg_temp;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partitions(timestamp with time zone, integer) SECURITY DEFINER SET search_path = pg_catalog, audit, pg_temp;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit.ensure_events_partition(timestamp with time zone), audit.ensure_events_partitions(timestamp with time zone, integer) TO neodb_app;--> statement-breakpoint

-- 6) 끝 상태 점검(리뷰 TP117-04 · TP117-09) — PUBLIC · neodb_app · neodb_ro · neodb_backup이 iam · audit · drizzle에 가진 권한이 허용 표와 같은지.
--    허용 밖 권한(다른 역할이 준 것 · 열 권한 등)이 남아 있으면 이유를 보이며 멈춘다 — 이 마이그레이션 전체가 되돌아간다(아무것도 바꾸지 않는다).
--    허용 표의 권한은 모두 재부여 옵션(WITH GRANT OPTION) 없음이 기준이다 — 허용된 권한이라도 재부여 옵션이 남으면(받은 역할이 다른 역할에
--    그 권한을 다시 줄 수 있다) 같이 멈춘다. 소유 계정이 준 재부여 옵션은 3) · 4)의 REVOKE ALL이 이미 회수했으므로, 남는 것은 다른 역할이 준 것뿐이다.
--    앞으로 만들 개체의 기본 권한(ALTER DEFAULT PRIVILEGES — 표 · 시퀀스 · 함수 · 스키마)도 같은 허용 표로 본다: 소유 계정의 전역 · 세 스키마 것과,
--    세 스키마에 다른 역할이 걸어 둔 것(소유 계정은 다른 역할의 기본 권한을 바꿀 수 없다).
--    ACL이 비어 있으면(NULL) 기본 권한(acldefault)으로 본다 — 함수는 기본으로 PUBLIC 실행이 열려 있다.
DO $verify$
DECLARE
	v_extra text;
BEGIN
	WITH grantee(oid, name) AS (
		SELECT 0::oid, 'PUBLIC'
		UNION ALL SELECT oid, rolname::text FROM pg_roles WHERE rolname IN ('neodb_app', 'neodb_ro', 'neodb_backup')
	), got AS (
		SELECT n.nspname::text AS sch, 'schema ' || n.nspname AS obj, 'n' AS kind, NULL::oid AS fn, a.grantee, a.grantor, a.privilege_type AS priv, a.is_grantable AS regrant
		FROM pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
		WHERE n.nspname IN ('iam', 'audit', 'drizzle')
		UNION ALL
		SELECT n.nspname::text, c.oid::regclass::text, CASE WHEN c.relkind = 'S' THEN 'S' ELSE 'r' END, NULL::oid, a.grantee, a.grantor, a.privilege_type, a.is_grantable
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
		     aclexplode(coalesce(c.relacl, acldefault((CASE WHEN c.relkind = 'S' THEN 's' ELSE 'r' END)::"char", c.relowner))) a
		WHERE n.nspname IN ('iam', 'audit', 'drizzle') AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
		UNION ALL
		SELECT n.nspname::text, c.oid::regclass::text || '(' || att.attname || ')', 'c', NULL::oid, a.grantee, a.grantor, a.privilege_type, a.is_grantable
		FROM pg_attribute att JOIN pg_class c ON c.oid = att.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
		     aclexplode(att.attacl) a
		WHERE n.nspname IN ('iam', 'audit', 'drizzle') AND att.attacl IS NOT NULL
		UNION ALL
		SELECT n.nspname::text, p.oid::regprocedure::text, 'f', p.oid, a.grantee, a.grantor, a.privilege_type, a.is_grantable
		FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
		     aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
		WHERE n.nspname IN ('iam', 'audit', 'drizzle')
		UNION ALL
		-- 기본 권한: 전역(스키마 없음)은 허용 표에 없는 '(전역)'으로 — 업무 역할에는 전역 기본 권한을 주지 않는다
		SELECT coalesce(n.nspname::text, '(전역)'),
		       format('기본 권한(만드는 역할 %s · %s · %s)', pg_get_userbyid(d.defaclrole), coalesce('스키마 ' || n.nspname, '전역'),
		              CASE d.defaclobjtype WHEN 'r' THEN '표' WHEN 'S' THEN '시퀀스' WHEN 'f' THEN '함수' ELSE '스키마' END),
		       d.defaclobjtype::text, NULL::oid, a.grantee, a.grantor, a.privilege_type, a.is_grantable
		FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace,
		     aclexplode(d.defaclacl) a
		WHERE d.defaclobjtype IN ('r', 'S', 'f', 'n')
		  AND (n.nspname IN ('iam', 'audit', 'drizzle') OR (d.defaclnamespace = 0 AND d.defaclrole = 'neodb_owner'::regrole))
	), allowed(sch, kind, name, priv) AS (VALUES
		('iam', 'n', 'neodb_app', 'USAGE'), ('iam', 'n', 'neodb_ro', 'USAGE'),
		('audit', 'n', 'neodb_app', 'USAGE'), ('audit', 'n', 'neodb_ro', 'USAGE'),
		('iam', 'r', 'neodb_app', 'SELECT'), ('iam', 'r', 'neodb_app', 'INSERT'), ('iam', 'r', 'neodb_app', 'UPDATE'), ('iam', 'r', 'neodb_app', 'DELETE'),
		('iam', 'r', 'neodb_ro', 'SELECT'),
		('iam', 'S', 'neodb_app', 'USAGE'), ('iam', 'S', 'neodb_app', 'SELECT'),
		('audit', 'r', 'neodb_app', 'SELECT'), ('audit', 'r', 'neodb_app', 'INSERT'),
		('audit', 'r', 'neodb_ro', 'SELECT'),
		('audit', 'S', 'neodb_app', 'USAGE')
	)
	SELECT string_agg(format('%s: %s %s%s(준 역할 %s)', g.obj, e.name, g.priv, CASE WHEN g.regrant THEN ' WITH GRANT OPTION' ELSE '' END, pg_get_userbyid(g.grantor)),
	                  ', ' ORDER BY g.obj, e.name, g.priv)
	INTO v_extra
	FROM got g JOIN grantee e ON e.oid = g.grantee
	WHERE g.regrant -- 허용된 권한이라도 재부여 옵션은 없어야 한다(리뷰 TP117-09)
	   OR (NOT EXISTS (SELECT 1 FROM allowed al WHERE al.sch = g.sch AND al.kind = g.kind AND al.name = e.name AND al.priv = g.priv)
	       -- 함수 실행은 파티션 함수 둘만(기본 권한 줄은 fn이 NULL — 허용되지 않는다)
	       AND NOT (g.kind = 'f' AND e.name = 'neodb_app' AND g.priv = 'EXECUTE' AND coalesce(g.fn IN (
		'audit.ensure_events_partition(timestamp with time zone)'::regprocedure,
		'audit.ensure_events_partitions(timestamp with time zone, integer)'::regprocedure), false)));
	IF v_extra IS NOT NULL THEN
		RAISE EXCEPTION '허용 표 밖 권한이 남아 있습니다(%) — 소유 계정이 회수할 수 없는 권한(다른 역할이 준 것 · 재부여 옵션 WITH GRANT OPTION 포함)입니다. 준 역할로 회수한 뒤 다시 실행하세요(아무것도 바꾸지 않았습니다)', left(v_extra, 600);
	END IF;
END
$verify$;
