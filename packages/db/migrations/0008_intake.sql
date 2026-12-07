-- T-P2-301 가져오기(intake) 스키마(설계 §4.2 131줄 · §5.4 · §13.7): 엑셀 정의서 가져오기 묶음 · 문제 · 모델 초안. 1) drizzle 생성분 2) 역할 권한(손으로 씀).
-- W1은 표 3개만 + outbox.events 주제에 intake.read(엑셀 읽기 작업 넘기기 — events_topic_ck 바꿈, T-P2-301 수정 2) — 사전 엑셀 일괄 · 후보 큐(batch_rows · baselines · candidates · candidate_locations)는 P3. 데이터를 지우는 변경 없음(새 스키마).
CREATE SCHEMA "intake";
--> statement-breakpoint
CREATE TABLE "intake"."batch_issues" (
	"batch_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"lv" text NOT NULL,
	"whole" boolean DEFAULT false NOT NULL,
	"sheet" text DEFAULT '' NOT NULL,
	"row" integer DEFAULT 0 NOT NULL,
	"col" text DEFAULT '' NOT NULL,
	"code" text NOT NULL,
	"msg" text NOT NULL,
	"params" jsonb,
	"table_phys" text,
	CONSTRAINT "batch_issues_pkey" PRIMARY KEY("batch_id","n"),
	CONSTRAINT "batch_issues_lv_ck" CHECK ("intake"."batch_issues"."lv" in ('err', 'excluded', 'skip', 'warn')),
	CONSTRAINT "batch_issues_n_ck" CHECK ("intake"."batch_issues"."n" >= 1)
);
--> statement-breakpoint
CREATE TABLE "intake"."batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"system_code" text NOT NULL,
	"target" text DEFAULT 'new_area' NOT NULL,
	"area_id" uuid,
	"area_name" text,
	"status" text NOT NULL,
	"progress" smallint DEFAULT 0 NOT NULL,
	"error_code" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_at" timestamp with time zone,
	"change_batch_id" uuid,
	"file_name" text NOT NULL,
	"file_key" text NOT NULL,
	"file_sha256" text NOT NULL,
	"file_bytes" bigint NOT NULL,
	"base_ver" integer,
	"base_seq" bigint,
	"basis" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"choices" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "batches_change_batch_id_unique" UNIQUE("change_batch_id"),
	CONSTRAINT "batches_kind_ck" CHECK ("intake"."batches"."kind" in ('model_def')),
	CONSTRAINT "batches_target_ck" CHECK ("intake"."batches"."target" in ('new_area', 'existing_area')),
	CONSTRAINT "batches_status_ck" CHECK ("intake"."batches"."status" in ('reading', 'ready', 'failed', 'applying', 'applied', 'discarded', 'undone')),
	CONSTRAINT "batches_progress_ck" CHECK ("intake"."batches"."progress" between 0 and 100),
	CONSTRAINT "batches_area_name_ck" CHECK (("intake"."batches"."target" <> 'new_area' or "intake"."batches"."area_name" is not null) and ("intake"."batches"."area_name" is null or length(btrim("intake"."batches"."area_name")) between 1 and 100)),
	CONSTRAINT "batches_sha256_ck" CHECK ("intake"."batches"."file_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "batches_bytes_ck" CHECK ("intake"."batches"."file_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "intake"."model_drafts" (
	"batch_id" uuid PRIMARY KEY NOT NULL,
	"draft_ver" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"plan" jsonb NOT NULL,
	"plan_seq" bigint NOT NULL,
	"planned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_drafts_ver_ck" CHECK ("intake"."model_drafts"."draft_ver" >= 1),
	CONSTRAINT "model_drafts_plan_seq_ck" CHECK ("intake"."model_drafts"."plan_seq" >= 0)
);
--> statement-breakpoint
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "intake"."batch_issues" ADD CONSTRAINT "batch_issues_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "intake"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_system_fk" FOREIGN KEY ("system_code") REFERENCES "catalog"."systems"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_area_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_by_fk" FOREIGN KEY ("by") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_change_batch_fk" FOREIGN KEY ("change_batch_id") REFERENCES "model"."change_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."model_drafts" ADD CONSTRAINT "model_drafts_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "intake"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_issues_lv_idx" ON "intake"."batch_issues" USING btree ("batch_id","lv","n");--> statement-breakpoint
CREATE INDEX "batches_system_idx" ON "intake"."batches" USING btree ("system_code","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "batches_area_idx" ON "intake"."batches" USING btree ("area_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read'));--> statement-breakpoint

-- 2) 역할 권한(0004 규칙 — 새 업무 스키마는 같은 마이그레이션에서 USAGE · 기본 권한. 0002는 새 스키마에 기본 권한을 주지 않는다).
--    소유 = 이 마이그레이션을 실행한 neodb_owner. 앞으로 이 스키마에 생길 표의 기본 권한은 0004와 같은 줄(앱 DML · 읽기 전용 SELECT)로 두고,
--    지금 표 셋은 아래에서 좁힌다(0007 방식 — REVOKE 뒤 좁힌 GRANT):
--    batches = 앱 SELECT · INSERT · UPDATE(DELETE 없음 — 버리기도 상태 discarded로, 입력 근거를 지우지 않는다. 정리는 소유 계정 작업 — P6)
--    batch_issues · model_drafts = 앱 SELECT · INSERT · UPDATE · DELETE(다시 판정 때 갈아 끼운다)
--    읽기 전용 = SELECT. 백업 역할 = 없음(0002와 같음).
REVOKE ALL ON SCHEMA intake FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA intake TO neodb_app, neodb_ro;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA intake GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA intake GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA intake GRANT SELECT ON TABLES TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON intake.batches, intake.batch_issues, intake.model_drafts FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON intake.batches TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON intake.batch_issues, intake.model_drafts TO neodb_app;--> statement-breakpoint
GRANT SELECT ON intake.batches, intake.batch_issues, intake.model_drafts TO neodb_ro;
