CREATE SCHEMA "org";
--> statement-breakpoint
CREATE TABLE "org"."admin_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"no" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'wait' NOT NULL,
	"requester" text NOT NULL,
	"target" text,
	"title" text NOT NULL,
	"why" text NOT NULL,
	"impact" text DEFAULT '' NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"reject_why" text,
	"rev" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "admin_requests_kind_ck" CHECK ("org"."admin_requests"."kind" in ('policy_loosen', 'role_grant', 'role_widen', 'profile')),
	CONSTRAINT "admin_requests_status_ck" CHECK ("org"."admin_requests"."status" in ('wait', 'ok', 'no', 'withdrawn', 'expired', 'stale')),
	CONSTRAINT "admin_requests_target_ck" CHECK (("org"."admin_requests"."kind" = 'policy_loosen') = ("org"."admin_requests"."target" is null)),
	CONSTRAINT "admin_requests_decided_ck" CHECK (("org"."admin_requests"."status" = 'wait') = ("org"."admin_requests"."decided_at" is null)),
	CONSTRAINT "admin_requests_reject_ck" CHECK ("org"."admin_requests"."status" <> 'no' or char_length(coalesce("org"."admin_requests"."reject_why", '')) > 0),
	CONSTRAINT "admin_requests_until_ck" CHECK ("org"."admin_requests"."until" > "org"."admin_requests"."created_at"),
	CONSTRAINT "admin_requests_why_ck" CHECK (char_length("org"."admin_requests"."why") between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "org"."info" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"dict_name" text NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "info_one_row_ck" CHECK ("org"."info"."id" = 1),
	CONSTRAINT "info_len_ck" CHECK (char_length("org"."info"."name") between 1 and 100 and char_length("org"."info"."dict_name") between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE "org"."projects" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"vendor" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"date_from" date NOT NULL,
	"date_to" date NOT NULL,
	"systems" text[] DEFAULT '{}'::text[] NOT NULL,
	"ended_at" date,
	"end_why" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"rev" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "projects_id_ck" CHECK (char_length("org"."projects"."id") between 1 and 32),
	CONSTRAINT "projects_kind_ck" CHECK ("org"."projects"."kind" in ('out', 'aud')),
	CONSTRAINT "projects_dates_ck" CHECK ("org"."projects"."date_to" >= "org"."projects"."date_from"),
	CONSTRAINT "projects_end_ck" CHECK (("org"."projects"."ended_at" is null) = ("org"."projects"."end_why" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "admin_requests_no_uq" ON "org"."admin_requests" USING btree ("no");--> statement-breakpoint
CREATE INDEX "admin_requests_wait_idx" ON "org"."admin_requests" USING btree ("until") WHERE "org"."admin_requests"."status" = 'wait';--> statement-breakpoint
CREATE INDEX "admin_requests_target_idx" ON "org"."admin_requests" USING btree ("target");--> statement-breakpoint
CREATE INDEX "admin_requests_requester_idx" ON "org"."admin_requests" USING btree ("requester");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_requests_profile_open_uq" ON "org"."admin_requests" USING btree ("requester") WHERE "org"."admin_requests"."kind" = 'profile' and "org"."admin_requests"."status" = 'wait';--> statement-breakpoint
CREATE UNIQUE INDEX "admin_requests_role_open_uq" ON "org"."admin_requests" USING btree ("target") WHERE "org"."admin_requests"."kind" in ('role_grant', 'role_widen') and "org"."admin_requests"."status" = 'wait';--> statement-breakpoint
-- T-P4-101: 이미 있는 iam.users.project_id 값(시드 PJ-01 · PJ-02 등)은 외래 키를 걸기 전에 자리 행으로 만든다(데이터를 지우거나 바꾸지 않는다).
-- 자리 행 = 이름이 ID와 같음 · 대상 시스템 없음 · 기간 = 연결 계정의 등록일 ~ 가장 늦은 사용 기한(없으면 오늘). 감리 계정만 이어져 있으면 감리, 아니면 외주.
-- 시험 계정 시드(packages/db test-accounts)는 이름이 ID와 같은 자리 행만 목업 사업 값으로 채운다.
INSERT INTO "org"."projects" ("id", "name", "kind", "date_from", "date_to", "created_by")
SELECT u."project_id", u."project_id", CASE WHEN bool_and(u."kind" = 'aud') THEN 'aud' ELSE 'out' END,
       min(u."created_at")::date, greatest(min(u."created_at")::date, coalesce(max(u."until"), current_date)), 'migration-0036'
FROM "iam"."users" u
WHERE u."project_id" IS NOT NULL
GROUP BY u."project_id";--> statement-breakpoint
ALTER TABLE "iam"."users" ADD CONSTRAINT "users_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "org"."projects"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
-- 화면 번호 AR-001(domain adminRequestNo)
CREATE SEQUENCE "org"."admin_request_seq" AS bigint START 1;--> statement-breakpoint
-- 권한: 앱 계정은 요청 · 사업을 지우지 못한다(기록). 요청은 상태 칸만 바꾼다 — before · after · 신청자 · 받는 사람 · 기한은 만든 뒤 바뀌지 않는다
REVOKE ALL ON SCHEMA "org" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA "org" TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "org" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON "org"."admin_requests", "org"."projects", "org"."info" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("status", "decided_at", "decided_by", "reject_why", "rev") ON "org"."admin_requests" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("name", "vendor", "date_to", "systems", "ended_at", "end_why", "rev") ON "org"."projects" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("name", "dict_name", "rev", "updated_at", "updated_by") ON "org"."info" TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "org"."admin_request_seq" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "org" TO neodb_ro;