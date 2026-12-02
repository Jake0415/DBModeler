-- T-P1-17 DB 역할 권한 — 인프라 03 §6.1 역할 분리 표 · §14 I-03 · 백엔드 01 §4.1(감사는 추가만) · F-099
-- 소유 계정 neodb_owner로만 실행한다(DATABASE_OWNER_URL). 역할은 infra/postgres/initdb/10-roles.sql이, 기존 개체 소유 이전은 20-database.sql이 먼저 한다.
-- 행을 지우거나 바꾸지 않는다 — 권한 · 함수 속성 · 확장만. drizzle 마이그레이터가 모든 문을 한 트랜잭션으로 돌린다(실패하면 전부 되돌아간다).

-- 1) 사전 점검 — 이유가 보이게 멈춘다(역할 없는 DB · 다른 계정 · 소유가 안 옮겨진 기존 DB)
DO $check$
DECLARE
	v_missing text;
	v_foreign text;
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
END
$check$;--> statement-breakpoint

-- 2) pg_trgm(사전 검색 3글자 색인 — 23 §6-1). 초기화 SQL이 아니라 여기서 만드는 이유: 마이그레이션은 모든 DB(worktree · 시험 컨테이너 · 운영)에
--    같은 경로로 적용되고, pg_trgm은 신뢰 확장(PG13+)이라 DB 소유자(neodb_owner)가 슈퍼유저 없이 만들 수 있다.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint

-- 3) 스키마 · 지금 있는 표 · 시퀀스 권한
--    iam(업무): 앱 = SELECT · INSERT · UPDATE · DELETE / audit(감사 — 추가만): 앱 = SELECT · INSERT만(UPDATE · DELETE · TRUNCATE 없음)
--    읽기 전용 = 두 스키마 SELECT. 마이그레이션 기록(drizzle 스키마)은 소유 계정만.
REVOKE ALL ON SCHEMA iam, audit FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA iam, audit TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA iam TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA iam TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA audit TO neodb_app;--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA audit TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA iam, audit TO neodb_ro;--> statement-breakpoint

-- 4) 앞으로 neodb_owner가 만들 개체에도 같은 권한(새 표 · 새 감사 파티션). 새 업무 스키마를 만드는 마이그레이션은
--    그 스키마의 USAGE와 기본 권한을 같은 마이그레이션에서 준다(스키마 단위로만 준다 — 전역 기본 권한은 audit에도 UPDATE · DELETE를 열어 버린다).
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA audit GRANT SELECT, INSERT ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA audit GRANT USAGE ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA iam, audit GRANT SELECT ON TABLES TO neodb_ro;--> statement-breakpoint
-- 함수 실행 권한은 기본으로 모두(PUBLIC)에게 열린다 — 닫고, 필요한 함수만 따로 준다
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA iam, audit FROM PUBLIC;--> statement-breakpoint

-- 5) F-099 — 파티션 만들기 함수는 소유 계정 권한으로 돈다(SECURITY DEFINER). 앱 역할은 audit에 INSERT · SELECT만이라
--    호출자 권한이면 다음 달 파티션을 못 만들어, 준비된 달을 넘기면 감사 · 업무 쓰기가 실패한다(T-P1-03b 리뷰 TP103b-06).
--    search_path 고정(pg_catalog, audit, 마지막에 pg_temp — 임시 스키마가 앞에서 이름을 가로채지 못하게),
--    실행 권한은 PUBLIC 회수 · neodb_app에만. 소유를 명시한다(슈퍼유저 소유의 SECURITY DEFINER가 되지 않게).
ALTER FUNCTION audit.ensure_events_partition(timestamp with time zone) OWNER TO neodb_owner;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partitions(timestamp with time zone, integer) OWNER TO neodb_owner;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partition(timestamp with time zone) SECURITY DEFINER SET search_path = pg_catalog, audit, pg_temp;--> statement-breakpoint
ALTER FUNCTION audit.ensure_events_partitions(timestamp with time zone, integer) SECURITY DEFINER SET search_path = pg_catalog, audit, pg_temp;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION audit.ensure_events_partition(timestamp with time zone), audit.ensure_events_partitions(timestamp with time zone, integer) TO neodb_app;
