CREATE TABLE "catalog"."reserved_system_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"purged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"purged_by" text,
	CONSTRAINT "reserved_system_codes_code_ck" CHECK ("catalog"."reserved_system_codes"."code" ~ '^[A-Z][A-Z0-9]{1,9}$')
);
--> statement-breakpoint
CREATE TABLE "catalog"."system_columns" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"cols" jsonb NOT NULL,
	"hide_in_logical" boolean DEFAULT true NOT NULL,
	"code_table_reg_only" boolean DEFAULT true NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "system_columns_one_ck" CHECK ("catalog"."system_columns"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "catalog"."systems" ADD COLUMN "off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- T-P4-105b(손으로 더함): 이미 삭제 보관 중인 행은 사용 중지로(지우는 데이터 없음). 시스템 컬럼 기본 한 행(목업 settings.html 114 ~ 117줄 네 줄 · 두 체크 켬).
-- 새 표 권한은 0004의 기본 권한(neodb_owner → catalog 표: neodb_app DML · neodb_ro SELECT)이 준다.
UPDATE "catalog"."systems" SET "off" = true WHERE "deleted_at" IS NOT NULL;--> statement-breakpoint
INSERT INTO "catalog"."system_columns" ("id", "cols") VALUES (1, '[{"term":"등록일시","name":"REG_DT","type":"DATE","req":true},{"term":"등록자ID","name":"REGR_ID","type":"VARCHAR2(20)","req":true},{"term":"수정일시","name":"MDFCN_DT","type":"DATE","req":false},{"term":"수정자ID","name":"MDFR_ID","type":"VARCHAR2(20)","req":false}]'::jsonb) ON CONFLICT ("id") DO NOTHING;
