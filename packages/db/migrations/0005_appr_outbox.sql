CREATE SCHEMA "appr";
--> statement-breakpoint
CREATE SCHEMA "outbox";
--> statement-breakpoint
CREATE TABLE "appr"."doc_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"doc_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"step" text NOT NULL,
	"act" text NOT NULL,
	"who" text NOT NULL,
	"for_id" text,
	"self" boolean DEFAULT false NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"items" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "doc_history_step_ck" CHECK ("appr"."doc_history"."step" in ('da', 'biz', 'final', 'done', 'rejected', 'withdrawn')),
	CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'submit'))
);
--> statement-breakpoint
CREATE TABLE "appr"."doc_items" (
	"doc_id" text NOT NULL,
	"key" text NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"op" text NOT NULL,
	"item_id" text,
	"item_ver" integer,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"after" jsonb,
	"before" jsonb,
	"dep" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reject_why" text,
	"rejected_by" text,
	"rejected_at" timestamp with time zone,
	CONSTRAINT "doc_items_pkey" PRIMARY KEY("doc_id","key"),
	CONSTRAINT "doc_items_kind_ck" CHECK ("appr"."doc_items"."kind" in ('word', 'domain', 'term', 'entity-term', 'code')),
	CONSTRAINT "doc_items_op_ck" CHECK ("appr"."doc_items"."op" in ('add', 'change', 'retire', 'delete')),
	CONSTRAINT "doc_items_status_ck" CHECK ("appr"."doc_items"."status" in ('pending', 'rejected', 'applied')),
	CONSTRAINT "doc_items_ref_ck" CHECK (("appr"."doc_items"."op" = 'add') = ("appr"."doc_items"."item_id" is null) and ("appr"."doc_items"."op" = 'add') = ("appr"."doc_items"."item_ver" is null)),
	CONSTRAINT "doc_items_reject_ck" CHECK (("appr"."doc_items"."status" = 'rejected') = ("appr"."doc_items"."reject_why" is not null))
);
--> statement-breakpoint
CREATE TABLE "appr"."documents" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"step" text DEFAULT 'da' NOT NULL,
	"line" text[] NOT NULL,
	"system_code" text,
	"policy_ver" integer DEFAULT 0 NOT NULL,
	"req" text NOT NULL,
	"cc" text[] DEFAULT '{}'::text[] NOT NULL,
	"key" text NOT NULL,
	"area" text,
	"model_ver" integer,
	"title" text DEFAULT '' NOT NULL,
	"why" text NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "documents_type_ck" CHECK ("appr"."documents"."type" in ('dict', 'model')),
	CONSTRAINT "documents_step_ck" CHECK ("appr"."documents"."step" in ('da', 'biz', 'final', 'done', 'rejected', 'withdrawn')),
	CONSTRAINT "documents_line_ck" CHECK (cardinality("appr"."documents"."line") between 1 and 3 and "appr"."documents"."line"[1] = 'da' and "appr"."documents"."line" <@ array['da','biz','final']::text[]),
	CONSTRAINT "documents_target_ck" CHECK (("appr"."documents"."type" = 'model' and "appr"."documents"."system_code" is not null and "appr"."documents"."area" is not null) or ("appr"."documents"."type" = 'dict' and "appr"."documents"."system_code" is null and "appr"."documents"."area" is null)),
	CONSTRAINT "documents_why_ck" CHECK (char_length(btrim("appr"."documents"."why")) between 1 and 1000),
	CONSTRAINT "documents_rev_ck" CHECK ("appr"."documents"."rev" >= 1),
	CONSTRAINT "documents_done_ck" CHECK (("appr"."documents"."step" in ('da', 'biz', 'final')) = ("appr"."documents"."done_at" is null))
);
--> statement-breakpoint
CREATE TABLE "dict"."item_reservations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"doc_id" text NOT NULL,
	"item_key" text NOT NULL,
	"res" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" text,
	"expected_ver" integer,
	"name_key" text,
	"abbr_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_reservations_kind_ck" CHECK ("dict"."item_reservations"."kind" in ('word', 'domain', 'term', 'entity-term', 'code')),
	CONSTRAINT "item_reservations_shape_ck" CHECK (("dict"."item_reservations"."res" = 'edit' and "dict"."item_reservations"."item_id" is not null and "dict"."item_reservations"."expected_ver" is not null and "dict"."item_reservations"."expected_ver" >= 1 and "dict"."item_reservations"."name_key" is null and "dict"."item_reservations"."abbr_key" is null)
        or ("dict"."item_reservations"."res" = 'new' and "dict"."item_reservations"."item_id" is null and "dict"."item_reservations"."expected_ver" is null and "dict"."item_reservations"."name_key" is not null and "dict"."item_reservations"."name_key" <> '' and "dict"."item_reservations"."abbr_key" is not null))
);
--> statement-breakpoint
CREATE TABLE "appr"."org_policies" (
	"ver" integer PRIMARY KEY NOT NULL,
	"final_dict" boolean NOT NULL,
	"self_appr" boolean NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "org_policies_ver_ck" CHECK ("appr"."org_policies"."ver" >= 1)
);
--> statement-breakpoint
CREATE TABLE "outbox"."events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"biz_key" text NOT NULL,
	"topic" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"failed_at" timestamp with time zone,
	CONSTRAINT "events_attempts_ck" CHECK ("outbox"."events"."attempts" >= 0),
	CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied')),
	CONSTRAINT "events_biz_key_ck" CHECK (char_length("outbox"."events"."biz_key") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "appr"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD CONSTRAINT "doc_items_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "appr"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."item_reservations" ADD CONSTRAINT "item_reservations_doc_item_fk" FOREIGN KEY ("doc_id","item_key") REFERENCES "appr"."doc_items"("doc_id","key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "doc_history_doc_idx" ON "appr"."doc_history" USING btree ("doc_id","at");--> statement-breakpoint
CREATE INDEX "doc_history_who_idx" ON "appr"."doc_history" USING btree ("who");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_key_open_uq" ON "appr"."documents" USING btree ("key") WHERE "appr"."documents"."step" in ('da', 'biz', 'final');--> statement-breakpoint
CREATE INDEX "documents_req_idx" ON "appr"."documents" USING btree ("req");--> statement-breakpoint
CREATE INDEX "documents_step_idx" ON "appr"."documents" USING btree ("step","created_at");--> statement-breakpoint
CREATE INDEX "documents_system_idx" ON "appr"."documents" USING btree ("system_code");--> statement-breakpoint
CREATE UNIQUE INDEX "item_reservations_doc_item_uq" ON "dict"."item_reservations" USING btree ("doc_id","item_key");--> statement-breakpoint
CREATE UNIQUE INDEX "item_reservations_edit_uq" ON "dict"."item_reservations" USING btree ("kind","item_id") WHERE "dict"."item_reservations"."res" = 'edit';--> statement-breakpoint
CREATE UNIQUE INDEX "item_reservations_new_uq" ON "dict"."item_reservations" USING btree ("kind","name_key","abbr_key") WHERE "dict"."item_reservations"."res" = 'new';--> statement-breakpoint
CREATE UNIQUE INDEX "events_biz_key_uq" ON "outbox"."events" USING btree ("biz_key");--> statement-breakpoint
CREATE INDEX "events_pending_idx" ON "outbox"."events" USING btree ("available_at","id") WHERE "outbox"."events"."delivered_at" is null and "outbox"."events"."failed_at" is null;--> statement-breakpoint
CREATE INDEX "events_failed_idx" ON "outbox"."events" USING btree ("failed_at") WHERE "outbox"."events"."failed_at" is not null;--> statement-breakpoint
-- T-P2-201 SQL로만 만드는 것 ① 수정 예약 기대 버전 검사(설계 §13.4) — 항목의 지금 버전과 기대 버전이 다르거나(기대 버전 NULL 포함 — IS DISTINCT FROM) 항목이 없으면
--    23514(check_violation) · 제약 이름 item_reservations_expected_ver → BE가 409 CONFLICT_STALE_REVISION(@neodb/db reservationConflict).
--    항목 행을 FOR SHARE로 잠가 예약과 동시에 일어나는 항목 수정(버전 +1)이 이 트랜잭션 끝까지 기다리게 한다.
CREATE FUNCTION dict.item_reservations_check_ver() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cur integer;
BEGIN
  IF NEW.res <> 'edit' THEN RETURN NEW; END IF;
  CASE NEW.kind
    WHEN 'word' THEN SELECT ver INTO cur FROM dict.words WHERE id = NEW.item_id FOR SHARE;
    WHEN 'domain' THEN SELECT ver INTO cur FROM dict.domains WHERE id = NEW.item_id FOR SHARE;
    WHEN 'term' THEN SELECT ver INTO cur FROM dict.terms WHERE id = NEW.item_id FOR SHARE;
    WHEN 'entity-term' THEN SELECT ver INTO cur FROM dict.entity_terms WHERE id = NEW.item_id FOR SHARE;
    WHEN 'code' THEN SELECT ver INTO cur FROM dict.codes WHERE id = NEW.item_id FOR SHARE;
  END CASE;
  IF cur IS NULL OR cur IS DISTINCT FROM NEW.expected_ver THEN
    RAISE EXCEPTION '수정 예약의 기대 버전이 항목의 지금 버전과 다릅니다(항목 %, 기대 %, 지금 %)', NEW.item_id, NEW.expected_ver, COALESCE(cur::text, '없음')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'item_reservations_expected_ver';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER item_reservations_check_ver BEFORE INSERT OR UPDATE ON dict.item_reservations FOR EACH ROW EXECUTE FUNCTION dict.item_reservations_check_ver();--> statement-breakpoint
REVOKE ALL ON FUNCTION dict.item_reservations_check_ver() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
-- ② 스키마 권한(T-P1-17 · 0004와 같은 방식) — 소유 = 이 마이그레이션을 실행한 neodb_owner. 앱 = 업무 DML, 읽기 전용 = SELECT, 백업 역할 = 없음.
--    dict.item_reservations는 dict 스키마의 기존 기본 권한(0003)으로 앱 DML · 읽기 전용 SELECT를 받는다 — 아래 GRANT로 한 번 더 확실히.
REVOKE ALL ON SCHEMA appr, outbox FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA appr, outbox TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA appr, outbox TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA appr, outbox TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA appr, outbox TO neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON dict.item_reservations TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE dict.item_reservations_id_seq TO neodb_app;--> statement-breakpoint
GRANT SELECT ON dict.item_reservations TO neodb_ro;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA appr, outbox GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA appr, outbox GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA appr, outbox GRANT SELECT ON TABLES TO neodb_ro;
