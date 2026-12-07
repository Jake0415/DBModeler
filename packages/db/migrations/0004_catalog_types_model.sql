CREATE SCHEMA "catalog";
--> statement-breakpoint
CREATE SCHEMA "model";
--> statement-breakpoint
CREATE SCHEMA "types";
--> statement-breakpoint
CREATE TABLE "catalog"."areas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"system_code" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"owner" text,
	"off" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"purge_at" timestamp with time zone,
	CONSTRAINT "areas_name_ck" CHECK (length(btrim("catalog"."areas"."name")) between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "types"."default_type_maps" (
	"dbms" text PRIMARY KEY NOT NULL,
	"rules" jsonb NOT NULL,
	CONSTRAINT "default_type_maps_dbms_ck" CHECK ("types"."default_type_maps"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL'))
);
--> statement-breakpoint
CREATE TABLE "types"."logical_types" (
	"ab" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"arg" text NOT NULL,
	"kind" text NOT NULL,
	"dbms" text,
	"scope" text DEFAULT '공통' NOT NULL,
	"status" text DEFAULT '사용' NOT NULL,
	"phys" jsonb,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "logical_types_ab_ck" CHECK ("types"."logical_types"."ab" ~ '^[A-Z]{1,3}$'),
	CONSTRAINT "logical_types_arg_ck" CHECK ("types"."logical_types"."arg" in ('n', 'p,s', 'f', '')),
	CONSTRAINT "logical_types_kind_ck" CHECK ("types"."logical_types"."kind" in ('std', 'add', 'dbms')),
	CONSTRAINT "logical_types_status_ck" CHECK ("types"."logical_types"."status" in ('사용', '중지')),
	CONSTRAINT "logical_types_dbms_ck" CHECK (("types"."logical_types"."kind" = 'dbms') = ("types"."logical_types"."dbms" is not null) and ("types"."logical_types"."dbms" is null or "types"."logical_types"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL')))
);
--> statement-breakpoint
CREATE TABLE "model"."model_versions" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"state" text DEFAULT 'edit' NOT NULL,
	"base_ver" integer,
	"rev" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_versions_pkey" PRIMARY KEY("area_id","ver"),
	CONSTRAINT "model_versions_state_ck" CHECK ("model"."model_versions"."state" in ('edit', 'review', 'confirmed')),
	CONSTRAINT "model_versions_ver_ck" CHECK ("model"."model_versions"."ver" >= 1 and ("model"."model_versions"."base_ver" is null or "model"."model_versions"."base_ver" < "model"."model_versions"."ver"))
);
--> statement-breakpoint
CREATE TABLE "catalog"."naming_templates" (
	"id" text NOT NULL,
	"ver" integer NOT NULL,
	"table_pattern" text NOT NULL,
	"pk_pattern" text NOT NULL,
	"fk_pattern" text NOT NULL,
	"index_pattern" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "naming_templates_pkey" PRIMARY KEY("id","ver"),
	CONSTRAINT "naming_templates_ver_ck" CHECK ("catalog"."naming_templates"."ver" >= 1)
);
--> statement-breakpoint
CREATE TABLE "catalog"."systems" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"dbms" text NOT NULL,
	"dbms_version" text DEFAULT '' NOT NULL,
	"schema_name" text NOT NULL,
	"naming_template_id" text DEFAULT 'default' NOT NULL,
	"naming_template_ver" integer DEFAULT 1 NOT NULL,
	"final_model" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"purge_at" timestamp with time zone,
	CONSTRAINT "systems_code_ck" CHECK ("catalog"."systems"."code" ~ '^[A-Z][A-Z0-9]{1,9}$'),
	CONSTRAINT "systems_dbms_ck" CHECK ("catalog"."systems"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL'))
);
--> statement-breakpoint
CREATE TABLE "types"."type_maps" (
	"system_code" text PRIMARY KEY NOT NULL,
	"rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_system_code_systems_code_fk" FOREIGN KEY ("system_code") REFERENCES "catalog"."systems"("code") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_owner_users_id_fk" FOREIGN KEY ("owner") REFERENCES "iam"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."systems" ADD CONSTRAINT "systems_naming_fk" FOREIGN KEY ("naming_template_id","naming_template_ver") REFERENCES "catalog"."naming_templates"("id","ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "types"."type_maps" ADD CONSTRAINT "type_maps_system_code_systems_code_fk" FOREIGN KEY ("system_code") REFERENCES "catalog"."systems"("code") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "areas_live_name_uq" ON "catalog"."areas" USING btree ("system_code","name") WHERE "catalog"."areas"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "systems_live_name_uq" ON "catalog"."systems" USING btree ("name") WHERE "catalog"."systems"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "model_versions_open_uq" ON "model"."model_versions" USING btree ("area_id") WHERE "model"."model_versions"."state" <> 'confirmed';--> statement-breakpoint

-- ── 아래는 손으로 쓴 부분(T-P2-401) — drizzle 정의에 없는 트리거 · 역할 권한 ──

-- 1) DBMS는 등록 뒤 바꿀 수 없다(settings.html 165 ~ 180줄). CHECK 제약은 바꾸기 전 값을 볼 수 없어 BEFORE UPDATE 트리거로 막는다 —
--    앱 검사(400)만 믿지 않는다: 다른 경로의 UPDATE도 같은 오류(23514 check_violation)로 실패한다. 같은 값으로 쓰는 것은 통과.
CREATE FUNCTION catalog.systems_dbms_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.dbms IS DISTINCT FROM OLD.dbms THEN
    RAISE EXCEPTION 'DBMS는 등록 뒤 바꿀 수 없습니다(시스템 %)', OLD.code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'systems_dbms_immutable';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER systems_dbms_immutable BEFORE UPDATE OF dbms ON catalog.systems FOR EACH ROW EXECUTE FUNCTION catalog.systems_dbms_immutable();--> statement-breakpoint

-- 2) 영역을 만들면 같은 트랜잭션에서 모델 버전 ver 1 · edit(설계 §4.2 · RP-R01). 버전 행을 못 쓰면 영역 INSERT도 실패한다(둘 다 없음).
--    호출자 권한으로 돈다(neodb_app은 model.model_versions INSERT가 있다). 트리거 실행은 EXECUTE 권한을 보지 않는다.
CREATE FUNCTION catalog.areas_first_version() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO model.model_versions (area_id, ver, state, base_ver) VALUES (NEW.id, 1, 'edit', NULL);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER areas_first_version AFTER INSERT ON catalog.areas FOR EACH ROW EXECUTE FUNCTION catalog.areas_first_version();--> statement-breakpoint
-- 2-1) 시스템 이름 · 코드 교차 충돌(settings.html 328 · 355줄, TP2401-01): 이름이 다른 시스템의 코드와 같거나, 코드가 다른 시스템의 이름과 같으면 거부.
--      삭제 보관 중 시스템의 코드 · 이름도 본다(목업은 SYSLIST 전체와 비교). 자기 자신은 뺀다. 행을 넘는 조건이라 CHECK · 고유 색인으로 못 쓴다 —
--      트랜잭션 잠금(advisory)으로 동시 등록을 한 줄로 세운 뒤 검사하고, 고유 위반(23505, 제약 systems_name_code_uq)으로 실패시켜 BE가 409 CONFLICT_DUPLICATE로 바꾼다.
--      같은 이름의 살아 있는 시스템끼리 중복은 고유 색인 systems_live_name_uq(23505)가 막는다.
CREATE FUNCTION catalog.systems_name_code() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('catalog.systems.name_code'));
  IF EXISTS (SELECT 1 FROM catalog.systems s WHERE s.code <> NEW.code AND (s.code = NEW.name OR s.name = NEW.code)) THEN
    RAISE EXCEPTION '시스템 이름과 코드가 다른 시스템과 겹칩니다(코드 %, 이름 %)', NEW.code, NEW.name
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'systems_name_code_uq';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER systems_name_code BEFORE INSERT OR UPDATE OF code, name ON catalog.systems FOR EACH ROW EXECUTE FUNCTION catalog.systems_name_code();--> statement-breakpoint
REVOKE ALL ON FUNCTION catalog.systems_dbms_immutable(), catalog.areas_first_version(), catalog.systems_name_code() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint

-- 3) 역할 권한(T-P1-17 규칙 — 0002는 새 스키마에 기본 권한을 주지 않는다. 새 업무 스키마는 같은 마이그레이션에서 USAGE · 기본 권한).
--    소유 = 이 마이그레이션을 실행한 neodb_owner. 앱 = 업무 DML, 읽기 전용 = SELECT, 백업 역할 = 없음(0002와 같음).
REVOKE ALL ON SCHEMA catalog, types, model FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA catalog, types, model TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA catalog, types, model TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA catalog, types, model TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA catalog, types, model TO neodb_ro;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA catalog, types, model GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA catalog, types, model GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA catalog, types, model GRANT SELECT ON TABLES TO neodb_ro;
