CREATE SCHEMA "ops";
--> statement-breakpoint
CREATE TABLE "ops"."alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"level" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"what" text NOT NULL,
	"to_roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ok_streak" integer DEFAULT 0 NOT NULL,
	"acked_by" text,
	"acked_by_name" text,
	"acked_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"rev" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "alerts_key_ck" CHECK ("ops"."alerts"."key" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."alerts"."key") <= 100),
	CONSTRAINT "alerts_level_ck" CHECK ("ops"."alerts"."level" in ('warn', 'fail')),
	CONSTRAINT "alerts_state_ck" CHECK ("ops"."alerts"."state" in ('open', 'resolved')),
	CONSTRAINT "alerts_resolved_ck" CHECK (("ops"."alerts"."state" = 'resolved') = ("ops"."alerts"."resolved_at" is not null)),
	CONSTRAINT "alerts_ack_ck" CHECK (("ops"."alerts"."acked_at" is null and "ops"."alerts"."acked_by" is null and "ops"."alerts"."acked_by_name" is null) or ("ops"."alerts"."acked_at" is not null and "ops"."alerts"."acked_by_name" is not null)),
	CONSTRAINT "alerts_what_ck" CHECK (char_length(btrim("ops"."alerts"."what")) between 1 and 500),
	CONSTRAINT "alerts_count_ck" CHECK ("ops"."alerts"."count" >= 1 and "ops"."alerts"."ok_streak" >= 0 and "ops"."alerts"."rev" >= 1 and "ops"."alerts"."last_at" >= "ops"."alerts"."opened_at"),
	CONSTRAINT "alerts_to_ck" CHECK ("ops"."alerts"."to_roles" <@ array['admin','owner']::text[])
);
--> statement-breakpoint
CREATE TABLE "ops"."backup_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"result" text NOT NULL,
	"size_bytes" bigint,
	"recover_point" timestamp with time zone,
	"error" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backup_runs_id_ck" CHECK (char_length("ops"."backup_runs"."id") between 1 and 128),
	CONSTRAINT "backup_runs_kind_ck" CHECK ("ops"."backup_runs"."kind" in ('full', 'diff', 'wal-check', 'file-replicate', 'file-snapshot', 'restore-test')),
	CONSTRAINT "backup_runs_result_ck" CHECK ("ops"."backup_runs"."result" in ('running', 'ok', 'fail')),
	CONSTRAINT "backup_runs_end_ck" CHECK (("ops"."backup_runs"."result" = 'running') = ("ops"."backup_runs"."ended_at" is null) and ("ops"."backup_runs"."ended_at" is null or "ops"."backup_runs"."ended_at" >= "ops"."backup_runs"."started_at")),
	CONSTRAINT "backup_runs_point_ck" CHECK ("ops"."backup_runs"."recover_point" is null or ("ops"."backup_runs"."kind" = 'restore-test' and "ops"."backup_runs"."result" = 'ok')),
	CONSTRAINT "backup_runs_error_ck" CHECK ("ops"."backup_runs"."error" is null or char_length("ops"."backup_runs"."error") <= 500),
	CONSTRAINT "backup_runs_size_ck" CHECK ("ops"."backup_runs"."size_bytes" is null or "ops"."backup_runs"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ops"."checks" (
	"key" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"value" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"fail_streak" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checks_key_ck" CHECK ("ops"."checks"."key" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."checks"."key") <= 100),
	CONSTRAINT "checks_level_ck" CHECK ("ops"."checks"."level" in ('ok', 'warn', 'fail', 'unk')),
	CONSTRAINT "checks_streak_ck" CHECK ("ops"."checks"."fail_streak" >= 0),
	CONSTRAINT "checks_message_ck" CHECK (char_length("ops"."checks"."message") <= 500)
);
--> statement-breakpoint
CREATE TABLE "ops"."job_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"result" text NOT NULL,
	"processed" integer,
	"error" text,
	CONSTRAINT "job_runs_job_ck" CHECK ("ops"."job_runs"."job" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."job_runs"."job") <= 100),
	CONSTRAINT "job_runs_result_ck" CHECK ("ops"."job_runs"."result" in ('running', 'ok', 'retry', 'fail', 'killed', 'missed')),
	CONSTRAINT "job_runs_end_ck" CHECK (("ops"."job_runs"."result" = 'running') = ("ops"."job_runs"."ended_at" is null) and ("ops"."job_runs"."ended_at" is null or "ops"."job_runs"."ended_at" >= "ops"."job_runs"."started_at")),
	CONSTRAINT "job_runs_attempt_ck" CHECK ("ops"."job_runs"."attempt" between 1 and 10),
	CONSTRAINT "job_runs_processed_ck" CHECK ("ops"."job_runs"."processed" is null or "ops"."job_runs"."processed" >= 0),
	CONSTRAINT "job_runs_error_ck" CHECK ("ops"."job_runs"."error" is null or char_length("ops"."job_runs"."error") <= 500)
);
--> statement-breakpoint
CREATE TABLE "ops"."service_starts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"service" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"prev_exit_code" integer,
	"oom" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_starts_service_ck" CHECK ("ops"."service_starts"."service" ~ '^[a-z][a-z0-9-]{1,62}$'),
	CONSTRAINT "service_starts_source_ck" CHECK ("ops"."service_starts"."source" in ('host', 'app'))
);
--> statement-breakpoint
ALTER TABLE "ops"."alerts" ADD CONSTRAINT "alerts_acked_by_users_id_fk" FOREIGN KEY ("acked_by") REFERENCES "iam"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alerts_open_uq" ON "ops"."alerts" USING btree ("key") WHERE "ops"."alerts"."state" = 'open';--> statement-breakpoint
CREATE INDEX "alerts_opened_idx" ON "ops"."alerts" USING btree ("opened_at");--> statement-breakpoint
CREATE INDEX "backup_runs_kind_idx" ON "ops"."backup_runs" USING btree ("kind","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "job_runs_once_uq" ON "ops"."job_runs" USING btree ("job","scheduled_for","attempt");--> statement-breakpoint
CREATE INDEX "job_runs_job_idx" ON "ops"."job_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "service_starts_uq" ON "ops"."service_starts" USING btree ("service","started_at");--> statement-breakpoint
-- T-P6-102(손으로 더함) 권한 — 앱 계정(api · collab · worker 공용)은 ops 읽기 · 쓰기 · 1년 지난 기록 정리, 읽기 전용은 읽기만, 백업 계정 · PUBLIC은 없음.
-- 설계 04 §8.7의 역할 분리(neodb_ops_writer · neodb_ops_worker)는 역할 묶음(infra/postgres/initdb)을 바꾸는 운영 compose 작업과 함께 한다(followups).
REVOKE ALL ON SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA "ops" TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "ops" TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA "ops" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "ops" TO neodb_ro;