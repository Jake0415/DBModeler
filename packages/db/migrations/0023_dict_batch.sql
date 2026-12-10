CREATE TABLE "intake"."dict_baseline_items" (
	"baseline_id" text NOT NULL,
	"item_id" text NOT NULL,
	"ver" integer NOT NULL,
	CONSTRAINT "dict_baseline_items_pkey" PRIMARY KEY("baseline_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "intake"."dict_baselines" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"scope" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"items_n" integer DEFAULT 0 NOT NULL,
	"file_name" text NOT NULL,
	CONSTRAINT "dict_baselines_kind_ck" CHECK ("intake"."dict_baselines"."kind" in ('word', 'domain', 'term', 'code')),
	CONSTRAINT "dict_baselines_id_ck" CHECK ("intake"."dict_baselines"."id" ~ '^BL-[0-9]{8}-[0-9]{4}(-[0-9a-z]{1,8})?$')
);
--> statement-breakpoint
CREATE TABLE "intake"."dict_batch_holds" (
	"batch_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"reason" text NOT NULL,
	"wait_doc" text,
	"wait_word" text,
	"released_at" timestamp with time zone,
	"next_batch_id" uuid,
	CONSTRAINT "dict_batch_holds_pkey" PRIMARY KEY("batch_id","n"),
	CONSTRAINT "dict_batch_holds_reason_ck" CHECK ("intake"."dict_batch_holds"."reason" in ('waitDiff', 'pre')),
	CONSTRAINT "dict_batch_holds_wait_ck" CHECK (("intake"."dict_batch_holds"."reason" = 'waitDiff' and "intake"."dict_batch_holds"."wait_doc" is not null) or ("intake"."dict_batch_holds"."reason" = 'pre' and "intake"."dict_batch_holds"."wait_word" is not null))
);
--> statement-breakpoint
CREATE TABLE "intake"."dict_batch_rows" (
	"batch_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"r" integer,
	"item_id" text,
	"item_ver" integer,
	"name" text,
	"abbr" text,
	"eng" text,
	"dom" text,
	"dg" text,
	"type" text,
	"len" text,
	"scale" text,
	"descr" text,
	"grp" text,
	"v" text,
	"nm" text,
	"ord" text,
	"st" text NOT NULL,
	"rule" text,
	"bad" text,
	"why" text DEFAULT '' NOT NULL,
	"doc" text,
	"warn" text,
	"word" text,
	"choice" text,
	"pick" smallint,
	"unuse_why" text,
	"fixed" jsonb,
	"old" jsonb,
	"three" jsonb,
	"cands" jsonb,
	"probs" jsonb,
	CONSTRAINT "dict_batch_rows_pkey" PRIMARY KEY("batch_id","n"),
	CONSTRAINT "dict_batch_rows_st_ck" CHECK ("intake"."dict_batch_rows"."st" in ('new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing')),
	CONSTRAINT "dict_batch_rows_choice_ck" CHECK ("intake"."dict_batch_rows"."choice" is null or "intake"."dict_batch_rows"."choice" in ('keep', 'file', 'unuse')),
	CONSTRAINT "dict_batch_rows_n_ck" CHECK ("intake"."dict_batch_rows"."n" >= 1 and ("intake"."dict_batch_rows"."r" is null or "intake"."dict_batch_rows"."r" >= 1)),
	CONSTRAINT "dict_batch_rows_pick_ck" CHECK ("intake"."dict_batch_rows"."pick" is null or "intake"."dict_batch_rows"."pick" >= 0)
);
--> statement-breakpoint
CREATE TABLE "intake"."dict_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"no" text NOT NULL,
	"kind" text NOT NULL,
	"mode" text DEFAULT 'roundtrip' NOT NULL,
	"status" text NOT NULL,
	"rows_total" integer DEFAULT 0 NOT NULL,
	"rows_done" integer DEFAULT 0 NOT NULL,
	"counts" jsonb,
	"error_code" text,
	"error_msg" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"fix_rev" integer DEFAULT 0 NOT NULL,
	"by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"last_step" smallint DEFAULT 4 NOT NULL,
	"file_name" text NOT NULL,
	"file_key" text NOT NULL,
	"file_sha256" text NOT NULL,
	"file_bytes" bigint NOT NULL,
	"file_type" text NOT NULL,
	"encoding" text,
	"header_map" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"baseline_id" text,
	"check_ver" integer DEFAULT 0 NOT NULL,
	"dict_rev" bigint DEFAULT 0 NOT NULL,
	"token" text,
	"parent_id" uuid,
	"hold_next" uuid,
	"basket_n" integer,
	"round_trip_at" timestamp with time zone,
	CONSTRAINT "dict_batches_no_unique" UNIQUE("no"),
	CONSTRAINT "dict_batches_kind_ck" CHECK ("intake"."dict_batches"."kind" in ('word', 'domain', 'term', 'code')),
	CONSTRAINT "dict_batches_mode_ck" CHECK ("intake"."dict_batches"."mode" in ('roundtrip', 'init')),
	CONSTRAINT "dict_batches_status_ck" CHECK ("intake"."dict_batches"."status" in ('reading', 'ready', 'failed', 'submitted', 'discarded')),
	CONSTRAINT "dict_batches_no_ck" CHECK ("intake"."dict_batches"."no" ~ '^UP-[0-9]{4}-[0-9]{4,}$'),
	CONSTRAINT "dict_batches_rows_ck" CHECK ("intake"."dict_batches"."rows_total" >= 0 and "intake"."dict_batches"."rows_done" between 0 and greatest("intake"."dict_batches"."rows_total", 0)),
	CONSTRAINT "dict_batches_sha256_ck" CHECK ("intake"."dict_batches"."file_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "dict_batches_token_ck" CHECK ("intake"."dict_batches"."token" is null or "intake"."dict_batches"."token" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "dict_batches_bytes_ck" CHECK ("intake"."dict_batches"."file_bytes" >= 0),
	CONSTRAINT "dict_batches_file_type_ck" CHECK ("intake"."dict_batches"."file_type" in ('xlsx', 'xls', 'csv')),
	CONSTRAINT "dict_batches_encoding_ck" CHECK (("intake"."dict_batches"."file_type" = 'csv') = ("intake"."dict_batches"."encoding" is not null) and ("intake"."dict_batches"."encoding" is null or "intake"."dict_batches"."encoding" in ('utf8', 'utf8bom', 'cp949'))),
	CONSTRAINT "dict_batches_step_ck" CHECK ("intake"."dict_batches"."last_step" between 1 and 6)
);
--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "batch_part" smallint;--> statement-breakpoint
ALTER TABLE "intake"."dict_baseline_items" ADD CONSTRAINT "dict_baseline_items_baseline_fk" FOREIGN KEY ("baseline_id") REFERENCES "intake"."dict_baselines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_baselines" ADD CONSTRAINT "dict_baselines_by_fk" FOREIGN KEY ("by") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batch_holds" ADD CONSTRAINT "dict_batch_holds_row_fk" FOREIGN KEY ("batch_id","n") REFERENCES "intake"."dict_batch_rows"("batch_id","n") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batch_holds" ADD CONSTRAINT "dict_batch_holds_next_fk" FOREIGN KEY ("next_batch_id") REFERENCES "intake"."dict_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batch_rows" ADD CONSTRAINT "dict_batch_rows_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "intake"."dict_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batches" ADD CONSTRAINT "dict_batches_by_fk" FOREIGN KEY ("by") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batches" ADD CONSTRAINT "dict_batches_baseline_fk" FOREIGN KEY ("baseline_id") REFERENCES "intake"."dict_baselines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."dict_batches" ADD CONSTRAINT "dict_batches_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "intake"."dict_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dict_baselines_by_idx" ON "intake"."dict_baselines" USING btree ("by","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "dict_batch_holds_doc_idx" ON "intake"."dict_batch_holds" USING btree ("wait_doc") WHERE "intake"."dict_batch_holds"."released_at" is null;--> statement-breakpoint
CREATE INDEX "dict_batch_rows_st_idx" ON "intake"."dict_batch_rows" USING btree ("batch_id","st","n");--> statement-breakpoint
CREATE INDEX "dict_batches_by_idx" ON "intake"."dict_batches" USING btree ("by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "dict_batches_status_idx" ON "intake"."dict_batches" USING btree ("status","expires_at");--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "intake"."dict_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_batch_idx" ON "appr"."documents" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_batch_ck" CHECK (("appr"."documents"."batch_id" is null) = ("appr"."documents"."batch_part" is null) and ("appr"."documents"."batch_id" is null or ("appr"."documents"."type" = 'dict' and "appr"."documents"."batch_part" >= 0)));--> statement-breakpoint
-- T-P3-101 역할 권한(0008 방식 — REVOKE 뒤 좁힌 GRANT). 0008의 기본 권한(앱 DML · 읽기 전용 SELECT)을 표마다 좁힌다:
--    dict_batches = 앱 SELECT · INSERT · UPDATE(DELETE 없음 — 취소도 상태 discarded로, 입력 근거를 지우지 않는다. 30일 임시 저장 정리는 소유 계정 작업 — P6)
--    dict_batch_rows · dict_batch_holds = 앱 SELECT · INSERT · UPDATE · DELETE(다시 검증 때 갈아 끼운다)
--    dict_baselines · dict_baseline_items = 앱 SELECT · INSERT(내려받기 기록은 추가만 — 빠짐 · 버전 충돌 판정 근거)
--    읽기 전용 = SELECT. 백업 역할 = 없음. 업로드 번호(UP-yyyy-nnnn)의 순번은 시퀀스 intake.dict_batch_no_seq(0008 기본 권한 — 앱 USAGE · SELECT).
REVOKE ALL ON intake.dict_batches, intake.dict_batch_rows, intake.dict_batch_holds, intake.dict_baselines, intake.dict_baseline_items FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON intake.dict_batches TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON intake.dict_batch_rows, intake.dict_batch_holds TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT ON intake.dict_baselines, intake.dict_baseline_items TO neodb_app;--> statement-breakpoint
GRANT SELECT ON intake.dict_batches, intake.dict_batch_rows, intake.dict_batch_holds, intake.dict_baselines, intake.dict_baseline_items TO neodb_ro;--> statement-breakpoint
CREATE SEQUENCE intake.dict_batch_no_seq START WITH 1;
