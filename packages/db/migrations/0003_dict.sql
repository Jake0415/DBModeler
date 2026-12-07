CREATE SCHEMA "dict";
--> statement-breakpoint
-- 검색용 생성 열(search_extra)의 계산 함수(D-030) — 영문명 · 설명 · 이음동의어 · 금칙어를 공백을 지워 줄바꿈으로 잇는다(빈 값은 건너뜀).
--   IMMUTABLE(생성 열 조건 — array_to_string은 STABLE이라 식에 바로 쓸 수 없다, text[]의 출력은 바뀌지 않는다) · search_path 고정.
--   줄바꿈은 검색어에 올 수 없어(제어 문자 거부 — normalizeSearchQuery) 값 경계를 넘는 일치가 생기지 않는다.
CREATE FUNCTION "dict"."search_extra_of"(eng text, description text, synonyms text[], forbidden text[]) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT replace(concat_ws(chr(10), nullif(eng, ''), nullif(description, ''), nullif(array_to_string(synonyms, chr(10)), ''), nullif(array_to_string(forbidden, chr(10)), '')), ' ', '') $$;
--> statement-breakpoint
CREATE TABLE "dict"."code_values" (
	"code_id" text NOT NULL,
	"value" text NOT NULL,
	"meaning" text NOT NULL,
	"parent_value" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "code_values_code_id_value_pk" PRIMARY KEY("code_id","value"),
	CONSTRAINT "code_values_status_ck" CHECK ("dict"."code_values"."status" in ('active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "dict"."codes" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"edition_ver" text,
	"status" text DEFAULT 'active' NOT NULL,
	"ver" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"chosung" text NOT NULL,
	"eng" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"forbidden" text[] DEFAULT '{}'::text[] NOT NULL,
	"enact_round" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scope" text DEFAULT 'common' NOT NULL,
	"target_system" text,
	"structure" text DEFAULT 'flat' NOT NULL,
	"code_type" text DEFAULT '' NOT NULL,
	"org_name" text DEFAULT '' NOT NULL,
	"domain_id" text,
	"partial" boolean DEFAULT false NOT NULL,
	"allowed_raw" text DEFAULT '' NOT NULL,
	CONSTRAINT "codes_src_edition_ck" CHECK (("dict"."codes"."src" = 'common') = ("dict"."codes"."edition_ver" is not null)),
	CONSTRAINT "codes_ver_ck" CHECK ("dict"."codes"."ver" >= 1),
	CONSTRAINT "codes_src_ck" CHECK ("dict"."codes"."src" in ('common', 'org')),
	CONSTRAINT "codes_status_ck" CHECK ("dict"."codes"."status" in ('active', 'retired')),
	CONSTRAINT "codes_scope_ck" CHECK ("dict"."codes"."scope" in ('common', 'system') and ("dict"."codes"."scope" = 'system') = ("dict"."codes"."target_system" is not null)),
	CONSTRAINT "codes_structure_ck" CHECK ("dict"."codes"."structure" in ('flat', 'tree'))
);
--> statement-breakpoint
CREATE TABLE "dict"."common_editions" (
	"ver" text PRIMARY KEY NOT NULL,
	"round" integer NOT NULL,
	"base_date" date NOT NULL,
	"words" integer NOT NULL,
	"terms" integer NOT NULL,
	"entity_terms" integer NOT NULL,
	"domains" integer NOT NULL,
	"codes" integer NOT NULL,
	"source_hash" text NOT NULL,
	"loaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "common_editions_counts_ck" CHECK ("dict"."common_editions"."words" >= 0 and "dict"."common_editions"."terms" >= 0 and "dict"."common_editions"."entity_terms" >= 0 and "dict"."common_editions"."domains" >= 0 and "dict"."common_editions"."codes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dict"."domain_classes" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"group_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "domain_classes_src_ck" CHECK ("dict"."domain_classes"."src" in ('common', 'org')),
	CONSTRAINT "domain_classes_status_ck" CHECK ("dict"."domain_classes"."status" in ('active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "dict"."domain_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "domain_groups_src_ck" CHECK ("dict"."domain_groups"."src" in ('common', 'org')),
	CONSTRAINT "domain_groups_status_ck" CHECK ("dict"."domain_groups"."status" in ('active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "dict"."domains" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"edition_ver" text,
	"status" text DEFAULT 'active' NOT NULL,
	"ver" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"chosung" text NOT NULL,
	"eng" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"forbidden" text[] DEFAULT '{}'::text[] NOT NULL,
	"enact_round" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"group_id" text,
	"class_id" text,
	"data_type" text NOT NULL,
	"length" integer,
	"scale" integer,
	"unit" text DEFAULT '' NOT NULL,
	"allowed" text DEFAULT '' NOT NULL,
	"store_fmt" text DEFAULT '' NOT NULL,
	"show_fmt" text DEFAULT '' NOT NULL,
	"personal" boolean DEFAULT false NOT NULL,
	"protect_level" text,
	"encrypted" boolean DEFAULT false NOT NULL,
	"encrypt_method" text,
	CONSTRAINT "domains_src_edition_ck" CHECK (("dict"."domains"."src" = 'common') = ("dict"."domains"."edition_ver" is not null)),
	CONSTRAINT "domains_ver_ck" CHECK ("dict"."domains"."ver" >= 1),
	CONSTRAINT "domains_src_ck" CHECK ("dict"."domains"."src" in ('common', 'org')),
	CONSTRAINT "domains_status_ck" CHECK ("dict"."domains"."status" in ('active', 'retired')),
	CONSTRAINT "domains_len_ck" CHECK (("dict"."domains"."length" is null or "dict"."domains"."length" > 0) and ("dict"."domains"."scale" is null or "dict"."domains"."scale" >= 0)),
	CONSTRAINT "domains_encrypt_ck" CHECK ("dict"."domains"."encrypted" or "dict"."domains"."encrypt_method" is null)
);
--> statement-breakpoint
CREATE TABLE "dict"."entity_terms" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"edition_ver" text,
	"status" text DEFAULT 'active' NOT NULL,
	"ver" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"chosung" text NOT NULL,
	"eng" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"forbidden" text[] DEFAULT '{}'::text[] NOT NULL,
	"enact_round" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"word_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "entity_terms_src_edition_ck" CHECK (("dict"."entity_terms"."src" = 'common') = ("dict"."entity_terms"."edition_ver" is not null)),
	CONSTRAINT "entity_terms_ver_ck" CHECK ("dict"."entity_terms"."ver" >= 1),
	CONSTRAINT "entity_terms_src_ck" CHECK ("dict"."entity_terms"."src" in ('common', 'org')),
	CONSTRAINT "entity_terms_status_ck" CHECK ("dict"."entity_terms"."status" in ('active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "dict"."terms" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"edition_ver" text,
	"status" text DEFAULT 'active' NOT NULL,
	"ver" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"chosung" text NOT NULL,
	"eng" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"forbidden" text[] DEFAULT '{}'::text[] NOT NULL,
	"enact_round" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"domain_id" text NOT NULL,
	"word_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"allowed" text DEFAULT '' NOT NULL,
	"store_fmt" text DEFAULT '' NOT NULL,
	"show_fmt" text DEFAULT '' NOT NULL,
	"code_id" text,
	CONSTRAINT "terms_src_edition_ck" CHECK (("dict"."terms"."src" = 'common') = ("dict"."terms"."edition_ver" is not null)),
	CONSTRAINT "terms_ver_ck" CHECK ("dict"."terms"."ver" >= 1),
	CONSTRAINT "terms_src_ck" CHECK ("dict"."terms"."src" in ('common', 'org')),
	CONSTRAINT "terms_status_ck" CHECK ("dict"."terms"."status" in ('active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "dict"."words" (
	"id" text PRIMARY KEY NOT NULL,
	"src" text NOT NULL,
	"edition_ver" text,
	"status" text DEFAULT 'active' NOT NULL,
	"ver" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"chosung" text NOT NULL,
	"eng" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"synonyms" text[] DEFAULT '{}'::text[] NOT NULL,
	"forbidden" text[] DEFAULT '{}'::text[] NOT NULL,
	"enact_round" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_format" boolean DEFAULT false NOT NULL,
	"domain_class_id" text,
	"entity_word" boolean DEFAULT false NOT NULL,
	"entity_suffix" text,
	"dup_reason" text,
	CONSTRAINT "words_src_edition_ck" CHECK (("dict"."words"."src" = 'common') = ("dict"."words"."edition_ver" is not null)),
	CONSTRAINT "words_ver_ck" CHECK ("dict"."words"."ver" >= 1),
	CONSTRAINT "words_src_ck" CHECK ("dict"."words"."src" in ('common', 'org')),
	CONSTRAINT "words_status_ck" CHECK ("dict"."words"."status" in ('active', 'retired'))
);
--> statement-breakpoint
ALTER TABLE "dict"."code_values" ADD CONSTRAINT "code_values_code_id_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "dict"."codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."codes" ADD CONSTRAINT "codes_edition_ver_common_editions_ver_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."codes" ADD CONSTRAINT "codes_domain_id_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "dict"."domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."domain_classes" ADD CONSTRAINT "domain_classes_group_id_domain_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "dict"."domain_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_edition_ver_common_editions_ver_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_group_id_domain_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "dict"."domain_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_class_id_domain_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "dict"."domain_classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."entity_terms" ADD CONSTRAINT "entity_terms_edition_ver_common_editions_ver_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD CONSTRAINT "terms_edition_ver_common_editions_ver_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD CONSTRAINT "terms_domain_id_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "dict"."domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD CONSTRAINT "terms_code_id_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "dict"."codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."words" ADD CONSTRAINT "words_edition_ver_common_editions_ver_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."words" ADD CONSTRAINT "words_domain_class_id_domain_classes_id_fk" FOREIGN KEY ("domain_class_id") REFERENCES "dict"."domain_classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "codes_name_trgm" ON "dict"."codes" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "codes_abbr_trgm" ON "dict"."codes" USING gin ("abbr" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "codes_chosung_trgm" ON "dict"."codes" USING gin ("chosung" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "codes_name_prefix" ON "dict"."codes" USING btree ("name" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "codes_abbr_prefix" ON "dict"."codes" USING btree ("abbr" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "codes_chosung_prefix" ON "dict"."codes" USING btree ("chosung" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "codes_sort" ON "dict"."codes" USING btree ("name","id");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_classes_group_name_uq" ON "dict"."domain_classes" USING btree ("group_id","name");--> statement-breakpoint
CREATE INDEX "domain_classes_name_idx" ON "dict"."domain_classes" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_groups_name_uq" ON "dict"."domain_groups" USING btree ("name");--> statement-breakpoint
CREATE INDEX "domains_name_trgm" ON "dict"."domains" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "domains_abbr_trgm" ON "dict"."domains" USING gin ("abbr" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "domains_chosung_trgm" ON "dict"."domains" USING gin ("chosung" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "domains_name_prefix" ON "dict"."domains" USING btree ("name" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "domains_abbr_prefix" ON "dict"."domains" USING btree ("abbr" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "domains_chosung_prefix" ON "dict"."domains" USING btree ("chosung" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "domains_sort" ON "dict"."domains" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "entity_terms_name_trgm" ON "dict"."entity_terms" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_abbr_trgm" ON "dict"."entity_terms" USING gin ("abbr" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_chosung_trgm" ON "dict"."entity_terms" USING gin ("chosung" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_name_prefix" ON "dict"."entity_terms" USING btree ("name" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_abbr_prefix" ON "dict"."entity_terms" USING btree ("abbr" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_chosung_prefix" ON "dict"."entity_terms" USING btree ("chosung" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_sort" ON "dict"."entity_terms" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "entity_terms_word_ids_gin" ON "dict"."entity_terms" USING gin ("word_ids");--> statement-breakpoint
CREATE INDEX "terms_name_trgm" ON "dict"."terms" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "terms_abbr_trgm" ON "dict"."terms" USING gin ("abbr" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "terms_chosung_trgm" ON "dict"."terms" USING gin ("chosung" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "terms_name_prefix" ON "dict"."terms" USING btree ("name" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "terms_abbr_prefix" ON "dict"."terms" USING btree ("abbr" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "terms_chosung_prefix" ON "dict"."terms" USING btree ("chosung" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "terms_sort" ON "dict"."terms" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "terms_domain_idx" ON "dict"."terms" USING btree ("domain_id");--> statement-breakpoint
CREATE INDEX "terms_code_idx" ON "dict"."terms" USING btree ("code_id");--> statement-breakpoint
CREATE INDEX "terms_word_ids_gin" ON "dict"."terms" USING gin ("word_ids");--> statement-breakpoint
CREATE INDEX "words_name_trgm" ON "dict"."words" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "words_abbr_trgm" ON "dict"."words" USING gin ("abbr" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "words_chosung_trgm" ON "dict"."words" USING gin ("chosung" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "words_name_prefix" ON "dict"."words" USING btree ("name" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "words_abbr_prefix" ON "dict"."words" USING btree ("abbr" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "words_chosung_prefix" ON "dict"."words" USING btree ("chosung" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "words_sort" ON "dict"."words" USING btree ("name","id");--> statement-breakpoint
ALTER TABLE "dict"."codes" ADD COLUMN "search_extra" text GENERATED ALWAYS AS (dict.search_extra_of(eng, description, synonyms, forbidden)) STORED;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD COLUMN "search_extra" text GENERATED ALWAYS AS (dict.search_extra_of(eng, description, synonyms, forbidden)) STORED;--> statement-breakpoint
ALTER TABLE "dict"."entity_terms" ADD COLUMN "search_extra" text GENERATED ALWAYS AS (dict.search_extra_of(eng, description, synonyms, forbidden)) STORED;--> statement-breakpoint
ALTER TABLE "dict"."terms" ADD COLUMN "search_extra" text GENERATED ALWAYS AS (dict.search_extra_of(eng, description, synonyms, forbidden)) STORED;--> statement-breakpoint
ALTER TABLE "dict"."words" ADD COLUMN "search_extra" text GENERATED ALWAYS AS (dict.search_extra_of(eng, description, synonyms, forbidden)) STORED;--> statement-breakpoint
CREATE INDEX "codes_extra_trgm" ON "dict"."codes" USING gin ("search_extra" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "domains_extra_trgm" ON "dict"."domains" USING gin ("search_extra" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "entity_terms_extra_trgm" ON "dict"."entity_terms" USING gin ("search_extra" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "terms_extra_trgm" ON "dict"."terms" USING gin ("search_extra" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "words_extra_trgm" ON "dict"."words" USING gin ("search_extra" gin_trgm_ops);--> statement-breakpoint
-- dict 스키마 권한(T-P1-17 규칙 — 0002는 새 스키마에 기본 권한을 주지 않는다. 새 업무 스키마의 USAGE · 기본 권한은 그 스키마를 만드는 마이그레이션에서 준다).
--   소유 = neodb_owner(이 마이그레이션을 실행하는 계정). 앱(neodb_app) = USAGE + 표 SELECT · INSERT · UPDATE · DELETE + 시퀀스 USAGE · SELECT(iam과 같은 수준),
--   읽기 전용(neodb_ro) = USAGE + SELECT, 백업(neodb_backup) · PUBLIC = 없음. 먼저 회수하고 허용분만 재부여 옵션 없이 준다(0002와 같은 순서).
--   공통표준 행(src = common)을 앱 계정이 고칠 수 있는 것은 지금 iam과 같은 수준 — 더 좁힐지는 T-P2-201(반영 트랜잭션) 때 정한다(보고 의견).
REVOKE ALL ON SCHEMA dict FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA dict FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA dict FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA dict TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA dict TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA dict TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA dict TO neodb_ro;--> statement-breakpoint
-- 앞으로 neodb_owner가 dict에 만들 표 · 시퀀스(T-P2-201 changes · item_reservations 등)도 같은 권한 — 함수는 0002의 전역 회수 그대로(필요한 함수만 따로 준다)
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict REVOKE ALL ON TABLES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict REVOKE ALL ON SEQUENCES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict REVOKE ALL ON FUNCTIONS FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA dict GRANT SELECT ON TABLES TO neodb_ro;--> statement-breakpoint
-- 생성 열 계산 함수: 앱 계정이 dict 표에 쓰면 PostgreSQL이 이 함수를 부른다 — 실행 권한은 앱 계정에만(0002 전역 회수 뒤 필요한 함수만 따로)
REVOKE ALL ON FUNCTION "dict"."search_extra_of"(text, text, text[], text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "dict"."search_extra_of"(text, text, text[], text[]) TO neodb_app;
