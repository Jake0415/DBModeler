-- T-P2-402b 모델 저장 표(설계 §13.1 — §4.2 model.ydocs 대체): 갱신 · 체크포인트 · 항목 변경 · 변경 묶음. 1) drizzle 생성분 2) 역할 권한(손으로 씀).
-- 네 표 모두 그 버전 확정까지 지우지 않는다(인프라 03 ‘체크포인트 뒤 정리’는 §13.1이 대체 — 정리 · 압축은 P6). 버전 행 cascade = model_versions → areas와 같음(영역 영구 삭제 때만).
CREATE TABLE "model"."change_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"kind" text NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"seq_from" bigint NOT NULL,
	"seq_to" bigint,
	"created_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"linked_rel_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"file_hash" text,
	"undone_by" uuid,
	CONSTRAINT "change_batches_kind_ck" CHECK ("model"."change_batches"."kind" in ('import_excel', 'import_ddl', 'bulk', 'restore')),
	CONSTRAINT "change_batches_seq_ck" CHECK ("model"."change_batches"."seq_from" > 0 and ("model"."change_batches"."seq_to" is null or "model"."change_batches"."seq_from" <= "model"."change_batches"."seq_to"))
);
--> statement-breakpoint
CREATE TABLE "model"."item_changes" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"item_key" text NOT NULL,
	"seq" bigint NOT NULL,
	"user_id" text,
	"batch_id" uuid,
	CONSTRAINT "item_changes_pkey" PRIMARY KEY("area_id","ver","item_key","seq"),
	CONSTRAINT "item_changes_seq_ck" CHECK ("model"."item_changes"."seq" > 0)
);
--> statement-breakpoint
CREATE TABLE "model"."ydoc_checkpoints" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"seq" bigint NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	"by" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" "bytea" NOT NULL,
	"schema_ver" integer NOT NULL,
	CONSTRAINT "ydoc_checkpoints_pkey" PRIMARY KEY("area_id","ver","seq","kind"),
	CONSTRAINT "ydoc_checkpoints_kind_ck" CHECK ("model"."ydoc_checkpoints"."kind" in ('before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual', 'periodic', 'submit')),
	CONSTRAINT "ydoc_checkpoints_seq_ck" CHECK ("model"."ydoc_checkpoints"."seq" >= 0),
	CONSTRAINT "ydoc_checkpoints_schema_ver_ck" CHECK ("model"."ydoc_checkpoints"."schema_ver" >= 1)
);
--> statement-breakpoint
CREATE TABLE "model"."ydoc_updates" (
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"seq" bigint NOT NULL,
	"user_id" text,
	"batch_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"update" "bytea" NOT NULL,
	CONSTRAINT "ydoc_updates_pkey" PRIMARY KEY("area_id","ver","seq"),
	CONSTRAINT "ydoc_updates_seq_ck" CHECK ("model"."ydoc_updates"."seq" > 0)
);
--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_undone_by_fk" FOREIGN KEY ("undone_by") REFERENCES "model"."change_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."item_changes" ADD CONSTRAINT "item_changes_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."item_changes" ADD CONSTRAINT "item_changes_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "model"."change_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."ydoc_checkpoints" ADD CONSTRAINT "ydoc_checkpoints_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."ydoc_updates" ADD CONSTRAINT "ydoc_updates_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."ydoc_updates" ADD CONSTRAINT "ydoc_updates_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "model"."change_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_batches_at_idx" ON "model"."change_batches" USING btree ("area_id","ver","at");--> statement-breakpoint
CREATE INDEX "item_changes_seq_idx" ON "model"."item_changes" USING btree ("area_id","ver","seq");--> statement-breakpoint
CREATE INDEX "ydoc_checkpoints_latest_idx" ON "model"."ydoc_checkpoints" USING btree ("area_id","ver","seq" DESC NULLS LAST);--> statement-breakpoint

-- 2) 역할 권한 — model 스키마 기본 권한(0004 ALTER DEFAULT PRIVILEGES)이 neodb_app에 SELECT · INSERT · UPDATE · DELETE, neodb_ro에 SELECT를 이미 붙였다.
--    덧붙이기 전용으로 좁힌다: 갱신 · 항목 변경 · 체크포인트 = 앱 SELECT · INSERT만(압축 · 정리 권한은 P6에서 넓힌다).
--    변경 묶음 = 앱 SELECT · INSERT + 닫기 · 취소에 쓰는 칸만 UPDATE(seq_to · undone_by · created_ids · linked_rel_ids), DELETE 없음.
--    읽기 전용 = SELECT. 백업 역할 = 없음(0002와 같음). REVOKE UPDATE는 칸 권한도 함께 회수하므로 칸 GRANT를 뒤에 둔다.
REVOKE ALL ON model.ydoc_updates, model.item_changes, model.ydoc_checkpoints, model.change_batches FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON model.ydoc_updates, model.item_changes, model.ydoc_checkpoints, model.change_batches TO neodb_app;--> statement-breakpoint
GRANT UPDATE (seq_to, undone_by, created_ids, linked_rel_ids) ON model.change_batches TO neodb_app;--> statement-breakpoint
GRANT SELECT ON model.ydoc_updates, model.item_changes, model.ydoc_checkpoints, model.change_batches TO neodb_ro;
