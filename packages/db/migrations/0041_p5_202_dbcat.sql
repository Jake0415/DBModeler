CREATE SCHEMA "dbcat";
--> statement-breakpoint
-- T-P5-202 수정 2(TP5202-09, 손으로 더함): 비교 · 준수 실행 재사용 키의 sha256 hex — 키 전체는 영역이 많으면 B-tree 행 크기 제한(약 2.7KB)을 넘으므로
--   유일 색인은 이 값(match_runs.input_hash, 생성 열)에 건다. IMMUTABLE(생성 열 조건 — convert_to는 STABLE이지만 대상 인코딩을 UTF8로 고정해 같은 글은 같은 바이트) · search_path 고정.
CREATE FUNCTION "dbcat"."run_key_hash"(k text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT encode(sha256(convert_to(k, 'UTF8')), 'hex') $$;
--> statement-breakpoint
CREATE TABLE "dbcat"."conform_items" (
	"run_id" uuid NOT NULL,
	"schema_name" text NOT NULL,
	"table_name" text NOT NULL,
	"column_name" text NOT NULL,
	"status" text NOT NULL,
	"term_id" text,
	"term_abbr" text,
	"term_src" text,
	"dom_type" text,
	"miss" text[] DEFAULT '{}'::text[] NOT NULL,
	"cm_hit" text DEFAULT 'N' NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	CONSTRAINT "conform_items_pk" PRIMARY KEY("run_id","schema_name","table_name","column_name"),
	CONSTRAINT "conform_items_status_ck" CHECK ("dbcat"."conform_items"."status" in ('ok', 'dom', 'term', 'word', 'ex')),
	CONSTRAINT "conform_items_src_ck" CHECK ("dbcat"."conform_items"."term_src" is null or "dbcat"."conform_items"."term_src" in ('common', 'org')),
	CONSTRAINT "conform_items_hit_ck" CHECK ("dbcat"."conform_items"."cm_hit" in ('Y', 'N'))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."match_items" (
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"area_id" text,
	"schema_name" text DEFAULT '' NOT NULL,
	"table_name" text NOT NULL,
	"column_name" text NOT NULL,
	"kind" text NOT NULL,
	"items" text[] DEFAULT '{}'::text[] NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	CONSTRAINT "match_items_pk" PRIMARY KEY("run_id","seq"),
	CONSTRAINT "match_items_kind_ck" CHECK ("dbcat"."match_items"."kind" in ('same', 'diff', 'model', 'db', 'ex'))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."match_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"snapshot_id" text NOT NULL,
	"kind" text NOT NULL,
	"basis" text,
	"ex" jsonb NOT NULL,
	"basis_detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"input_key" text NOT NULL,
	"input_hash" text GENERATED ALWAYS AS (dbcat.run_key_hash(input_key)) STORED NOT NULL,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "match_runs_kind_ck" CHECK ("dbcat"."match_runs"."kind" in ('match', 'conform')),
	CONSTRAINT "match_runs_input_ck" CHECK (split_part("dbcat"."match_runs"."input_key", '|', 1) = "dbcat"."match_runs"."kind" and length("dbcat"."match_runs"."input_key") between 8 and 262144),
	CONSTRAINT "match_runs_basis_ck" CHECK (("dbcat"."match_runs"."kind" = 'match' and "dbcat"."match_runs"."basis" is not null and "dbcat"."match_runs"."basis" in ('conf', 'work')) or ("dbcat"."match_runs"."kind" = 'conform' and "dbcat"."match_runs"."basis" is null))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."previews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"status" text NOT NULL,
	"files" jsonb NOT NULL,
	"result" jsonb,
	"data" jsonb,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "previews_status_ck" CHECK ("dbcat"."previews"."status" in ('reading', 'ready', 'failed')),
	CONSTRAINT "previews_ready_ck" CHECK ("dbcat"."previews"."status" <> 'ready' or ("dbcat"."previews"."result" is not null and "dbcat"."previews"."data" is not null)),
	CONSTRAINT "previews_files_ck" CHECK (jsonb_typeof("dbcat"."previews"."files") = 'array' and jsonb_array_length("dbcat"."previews"."files") between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "dbcat"."snap_columns" (
	"snapshot_id" text NOT NULL,
	"schema_name" text NOT NULL,
	"table_name" text NOT NULL,
	"column_name" text NOT NULL,
	"column_id" integer,
	"data_type" text NOT NULL,
	"data_length" bigint,
	"char_used" text DEFAULT '' NOT NULL,
	"data_precision" integer,
	"data_scale" integer,
	"nullable" text DEFAULT 'Y' NOT NULL,
	"data_default" text DEFAULT '' NOT NULL,
	"comments" text DEFAULT '' NOT NULL,
	CONSTRAINT "snap_columns_pk" PRIMARY KEY("snapshot_id","schema_name","table_name","column_name"),
	CONSTRAINT "snap_columns_nullable_ck" CHECK ("dbcat"."snap_columns"."nullable" in ('Y', 'N'))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."snap_constraints" (
	"snapshot_id" text NOT NULL,
	"schema_name" text NOT NULL,
	"table_name" text NOT NULL,
	"constraint_name" text NOT NULL,
	"column_name" text NOT NULL,
	"constraint_type" text NOT NULL,
	"position" integer DEFAULT 1 NOT NULL,
	"r_schema_name" text DEFAULT '' NOT NULL,
	"r_table_name" text DEFAULT '' NOT NULL,
	"r_column_name" text DEFAULT '' NOT NULL,
	"delete_rule" text DEFAULT '' NOT NULL,
	CONSTRAINT "snap_constraints_pk" PRIMARY KEY("snapshot_id","schema_name","table_name","constraint_name","column_name"),
	CONSTRAINT "snap_constraints_type_ck" CHECK ("dbcat"."snap_constraints"."constraint_type" in ('P', 'U', 'R', 'C'))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."snap_tables" (
	"snapshot_id" text NOT NULL,
	"schema_name" text NOT NULL,
	"table_name" text NOT NULL,
	"table_type" text DEFAULT 'TABLE' NOT NULL,
	"comments" text DEFAULT '' NOT NULL,
	"num_rows" bigint,
	"last_analyzed" text DEFAULT '' NOT NULL,
	"partitioned" text DEFAULT 'N' NOT NULL,
	CONSTRAINT "snap_tables_pk" PRIMARY KEY("snapshot_id","schema_name","table_name"),
	CONSTRAINT "snap_tables_type_ck" CHECK ("dbcat"."snap_tables"."table_type" in ('TABLE', 'VIEW', 'MVIEW')),
	CONSTRAINT "snap_tables_pt_ck" CHECK ("dbcat"."snap_tables"."partitioned" in ('Y', 'N'))
);
--> statement-breakpoint
CREATE TABLE "dbcat"."snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"seq" integer NOT NULL,
	"method" text DEFAULT 'file' NOT NULL,
	"fmt" text DEFAULT 'v1' NOT NULL,
	"fingerprint" text NOT NULL,
	"files" jsonb NOT NULL,
	"counts" jsonb NOT NULL,
	"warns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"collected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"collected_by" text,
	CONSTRAINT "snapshots_seq_ck" CHECK ("dbcat"."snapshots"."seq" > 0),
	CONSTRAINT "snapshots_method_ck" CHECK ("dbcat"."snapshots"."method" in ('file', 'ddl', 'conn')),
	CONSTRAINT "snapshots_json_ck" CHECK (jsonb_typeof("dbcat"."snapshots"."files") = 'array' and jsonb_typeof("dbcat"."snapshots"."counts") = 'object' and jsonb_typeof("dbcat"."snapshots"."warns") = 'array')
);
--> statement-breakpoint
CREATE TABLE "dbcat"."sources" (
	"id" text PRIMARY KEY NOT NULL,
	"system_code" text NOT NULL,
	"env" text NOT NULL,
	"dbms" text NOT NULL,
	"schemas" text[] NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"method" text DEFAULT 'file' NOT NULL,
	"ex" jsonb,
	"rev" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "sources_code_ck" CHECK ("dbcat"."sources"."system_code" ~ '^[A-Z][A-Z0-9]{1,9}$'),
	CONSTRAINT "sources_id_ck" CHECK ("dbcat"."sources"."id" = 'SRC-' || "dbcat"."sources"."system_code" || '-' || "dbcat"."sources"."env"),
	CONSTRAINT "sources_env_ck" CHECK ("dbcat"."sources"."env" in ('OP', 'QA', 'DV')),
	CONSTRAINT "sources_dbms_ck" CHECK ("dbcat"."sources"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL')),
	CONSTRAINT "sources_status_ck" CHECK ("dbcat"."sources"."status" in ('active', 'stopped')),
	CONSTRAINT "sources_method_ck" CHECK ("dbcat"."sources"."method" in ('file', 'ddl', 'conn')),
	CONSTRAINT "sources_schemas_ck" CHECK (cardinality("dbcat"."sources"."schemas") between 1 and 50 and array_position("dbcat"."sources"."schemas", null) is null),
	CONSTRAINT "sources_ex_ck" CHECK ("dbcat"."sources"."ex" is null or jsonb_typeof("dbcat"."sources"."ex") = 'object')
);
--> statement-breakpoint
ALTER TABLE "dbcat"."conform_items" ADD CONSTRAINT "conform_items_run_fk" FOREIGN KEY ("run_id") REFERENCES "dbcat"."match_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."match_items" ADD CONSTRAINT "match_items_run_fk" FOREIGN KEY ("run_id") REFERENCES "dbcat"."match_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."match_runs" ADD CONSTRAINT "match_runs_snapshot_fk" FOREIGN KEY ("snapshot_id") REFERENCES "dbcat"."snapshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."previews" ADD CONSTRAINT "previews_source_fk" FOREIGN KEY ("source_id") REFERENCES "dbcat"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."snap_columns" ADD CONSTRAINT "snap_columns_table_fk" FOREIGN KEY ("snapshot_id","schema_name","table_name") REFERENCES "dbcat"."snap_tables"("snapshot_id","schema_name","table_name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."snap_constraints" ADD CONSTRAINT "snap_constraints_table_fk" FOREIGN KEY ("snapshot_id","schema_name","table_name") REFERENCES "dbcat"."snap_tables"("snapshot_id","schema_name","table_name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."snap_tables" ADD CONSTRAINT "snap_tables_snapshot_fk" FOREIGN KEY ("snapshot_id") REFERENCES "dbcat"."snapshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dbcat"."snapshots" ADD CONSTRAINT "snapshots_source_fk" FOREIGN KEY ("source_id") REFERENCES "dbcat"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_runs_input_uq" ON "dbcat"."match_runs" USING btree ("snapshot_id","kind","input_hash");--> statement-breakpoint
CREATE INDEX "match_runs_snapshot_ix" ON "dbcat"."match_runs" USING btree ("snapshot_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "previews_expires_ix" ON "dbcat"."previews" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "snapshots_source_seq_uq" ON "dbcat"."snapshots" USING btree ("source_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "sources_sys_env_uq" ON "dbcat"."sources" USING btree ("system_code","env");--> statement-breakpoint

-- T-P5-202(손으로 더함) ① 판 · 판 행 · 실행은 불변(03-c1-contract §2 ‘고치기 · 지우기 없음’) — 앱 계정은 GRANT로 막고, 소유 계정도 이 트리거가 막는다.
--    시스템을 영구 삭제해도 원천 · 판은 남는다(CAT-9 — catalog.systems 외래 키 없음).
CREATE FUNCTION dbcat.no_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'DB 카탈로그 판 · 실행 기록은 바꾸거나 지울 수 없습니다(%)', TG_TABLE_NAME
    USING ERRCODE = 'check_violation', CONSTRAINT = 'dbcat_immutable';
END $$;--> statement-breakpoint
CREATE TRIGGER snapshots_no_change BEFORE UPDATE OR DELETE ON dbcat.snapshots FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER snap_tables_no_change BEFORE UPDATE OR DELETE ON dbcat.snap_tables FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER snap_columns_no_change BEFORE UPDATE OR DELETE ON dbcat.snap_columns FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER snap_constraints_no_change BEFORE UPDATE OR DELETE ON dbcat.snap_constraints FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER match_runs_no_change BEFORE UPDATE OR DELETE ON dbcat.match_runs FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER match_items_no_change BEFORE UPDATE OR DELETE ON dbcat.match_items FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER conform_items_no_change BEFORE UPDATE OR DELETE ON dbcat.conform_items FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint
CREATE TRIGGER sources_no_delete BEFORE DELETE ON dbcat.sources FOR EACH ROW EXECUTE FUNCTION dbcat.no_change();--> statement-breakpoint

-- ①-2 TP5202-01: 판 행(테이블 · 컬럼 · 제약)은 그 판을 만드는 트랜잭션에서만 넣는다 — 저장된 판에 나중에 행을 더하면 조회가 판의 집계(counts)와 달라진다(03-c1 §2 판 불변).
--    실행 항목(match_items · conform_items)도 같은 규칙(실행 요약 summary와 항목이 어긋나지 않게).
--    판정 = 부모 행(판 · 실행)의 xmin이 이 트랜잭션의 것 — 바깥 xid(pg_current_xact_id) 이상이고 ‘진행 중’(pg_xact_status).
--    보이는 진행 중 행은 이 트랜잭션(저장점 · 중첩 트랜잭션 포함 — 하위 xid는 바깥 xid 뒤에 받는다)이 넣은 것뿐이다. 앱이 위조할 설정값이 없다.
--    xmin(32비트) → xid8은 바깥 xid에 가장 가까운 세대로 맞춘다.
--    부모가 보이지 않으면(없거나 · 다른 세션이 아직 커밋하지 않은 판 · 실행) 거부한다(수정 2 TP5202-01) — 통과시키면 외래 키 검사가 그 세션의 커밋을
--    기다렸다 통과해 저장된 판에 행이 끼어든다. 이 트랜잭션이 만든 부모는 늘 보이므로 정상 저장은 막히지 않는다.
CREATE FUNCTION dbcat.open_only() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  x xid;
  cur bigint;
  fx bigint;
BEGIN
  IF TG_TABLE_NAME IN ('snap_tables', 'snap_columns', 'snap_constraints') THEN
    SELECT s.xmin INTO x FROM dbcat.snapshots s WHERE s.id = NEW.snapshot_id;
  ELSE
    SELECT r.xmin INTO x FROM dbcat.match_runs r WHERE r.id = NEW.run_id;
  END IF;
  cur := pg_current_xact_id()::text::bigint;
  fx := (cur - cur % 4294967296) + x::text::bigint;
  IF fx > cur + 2147483648 THEN
    fx := fx - 4294967296;
  ELSIF fx < cur - 2147483648 THEN
    fx := fx + 4294967296;
  END IF;
  IF x IS NULL OR fx < cur OR pg_xact_status(fx::text::xid8) IS DISTINCT FROM 'in progress' THEN
    RAISE EXCEPTION '저장된 판 · 실행에는 행을 더할 수 없습니다 — 판(실행)과 그 행은 만드는 트랜잭션에서 함께 넣습니다(%)', TG_TABLE_NAME
      USING ERRCODE = 'check_violation', CONSTRAINT = 'dbcat_sealed';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER snap_tables_open_only BEFORE INSERT ON dbcat.snap_tables FOR EACH ROW EXECUTE FUNCTION dbcat.open_only();--> statement-breakpoint
CREATE TRIGGER snap_columns_open_only BEFORE INSERT ON dbcat.snap_columns FOR EACH ROW EXECUTE FUNCTION dbcat.open_only();--> statement-breakpoint
CREATE TRIGGER snap_constraints_open_only BEFORE INSERT ON dbcat.snap_constraints FOR EACH ROW EXECUTE FUNCTION dbcat.open_only();--> statement-breakpoint
CREATE TRIGGER match_items_open_only BEFORE INSERT ON dbcat.match_items FOR EACH ROW EXECUTE FUNCTION dbcat.open_only();--> statement-breakpoint
CREATE TRIGGER conform_items_open_only BEFORE INSERT ON dbcat.conform_items FOR EACH ROW EXECUTE FUNCTION dbcat.open_only();--> statement-breakpoint

-- ② 원천의 시스템 · 환경 · DBMS · 방식 · 만든 사람은 만든 뒤 바꾸지 않는다(03-c1-contract §2 — 환경 · DBMS는 처음만)
CREATE FUNCTION dbcat.sources_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.system_code, NEW.env, NEW.dbms, NEW.method, NEW.created_at, NEW.created_by) IS DISTINCT FROM (OLD.id, OLD.system_code, OLD.env, OLD.dbms, OLD.method, OLD.created_at, OLD.created_by) THEN
    RAISE EXCEPTION '원천의 시스템 · 환경 · DBMS · 수집 방식은 만든 뒤 바꿀 수 없습니다(원천 %)', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'sources_fixed';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER sources_fixed BEFORE UPDATE ON dbcat.sources FOR EACH ROW EXECUTE FUNCTION dbcat.sources_fixed();--> statement-breakpoint

-- ③ CAT-9: 영구 삭제한 시스템 코드의 원천이 남아 있으면 그 코드 예약을 풀지 못한다(옛 판이 같은 코드의 새 시스템에 붙지 않게).
--    BE는 23001 · 제약 dbcat_code_held를 409 DBCAT_CODE_HELD로 바꾼다. 호출자 권한으로 돈다(neodb_app은 dbcat.sources SELECT가 있다).
CREATE FUNCTION dbcat.code_held() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM dbcat.sources s WHERE s.system_code = OLD.code) THEN
    RAISE EXCEPTION '이 코드의 DB 카탈로그 원천 · 판이 보관되어 있어 예약을 풀 수 없습니다(코드 %)', OLD.code
      USING ERRCODE = 'restrict_violation', CONSTRAINT = 'dbcat_code_held';
  END IF;
  RETURN OLD;
END $$;--> statement-breakpoint
CREATE TRIGGER reserved_codes_dbcat_held BEFORE DELETE ON catalog.reserved_system_codes FOR EACH ROW EXECUTE FUNCTION dbcat.code_held();--> statement-breakpoint
REVOKE ALL ON FUNCTION dbcat.no_change(), dbcat.open_only(), dbcat.sources_fixed(), dbcat.code_held() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
-- 생성 열 계산 함수(input_hash): 앱 계정이 match_runs에 넣으면 PostgreSQL이 부른다 — 실행 권한은 앱 계정에만(0003 search_extra_of와 같은 규칙)
REVOKE ALL ON FUNCTION "dbcat"."run_key_hash"(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "dbcat"."run_key_hash"(text) TO neodb_app;--> statement-breakpoint

-- ④ 역할 권한(T-P1-17 규칙 — 새 업무 스키마는 같은 마이그레이션에서 USAGE · 표 권한). 앱 = 원천은 넣기 · 바꾸기(바꿀 칸만), 미리보기는 넣기 · 바꾸기 · 지우기, 판 · 실행은 넣기만. 읽기 전용 = SELECT
REVOKE ALL ON SCHEMA "dbcat" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA "dbcat" TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "dbcat" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA "dbcat" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("schemas", "status", "ex", "rev", "updated_at", "updated_by") ON "dbcat"."sources" TO neodb_app;--> statement-breakpoint
-- 미리보기는 판이 아니다 — worker · API가 상태 · 결과를 채우고, [취소] · 만료(1시간)면 지운다
GRANT UPDATE ("status", "result", "data", "error_code", "updated_at"), DELETE ON "dbcat"."previews" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "dbcat" TO neodb_ro;
