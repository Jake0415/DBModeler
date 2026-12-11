-- T-P3-601 공통표준 새 판 올리기(SC-18 · FB-6) · 용어 자동분석의 저장한 분석(SC-35). 지우는 변경 없음 — 표 넷 · 열 둘(null) · 시퀀스 · 함수 · 트리거를 더한다.
-- 쓰던 DB의 값은 바꾸지 않고, 지금 공통 사전을 지금 판으로 한 번 옮겨 적는다(dict.edition_items — 약 1.7만 행).
-- 되돌리기: ① 공통표준 신청(appr.documents.common_batch_id)이 없을 때 제약 documents_common_ck · documents_common_fk와 열 common_batch_id를 DROP ② 트리거 edition_items_fixed · 함수 dict.archive_edition ·
--   표 넷 · 시퀀스 intake.common_batch_no_seq · 열 common_editions.doc_id(외래 키 common_editions_doc_fk) · archived_n을 DROP(저장한 분석 · 올린 묶음 · 이전 판 보관을 잃는다 — 새 판을 반영하기 전에만).
CREATE TABLE "intake"."common_batch_rows" (
	"batch_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"key" text NOT NULL,
	"change" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"item_id" text,
	"item_ver" integer,
	"missing" boolean DEFAULT false NOT NULL,
	"supplement" boolean DEFAULT false NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"level" text,
	"picked" boolean NOT NULL,
	CONSTRAINT "common_batch_rows_pkey" PRIMARY KEY("batch_id","n"),
	CONSTRAINT "common_batch_rows_list_ck" CHECK ("intake"."common_batch_rows"."change" in ('add', 'change', 'retire') and "intake"."common_batch_rows"."kind" in ('word', 'domain', 'term', 'code') and "intake"."common_batch_rows"."n" >= 1 and ("intake"."common_batch_rows"."level" is null or "intake"."common_batch_rows"."level" in ('block', 'warn'))),
	CONSTRAINT "common_batch_rows_ref_ck" CHECK (("intake"."common_batch_rows"."change" = 'add') = ("intake"."common_batch_rows"."item_id" is null) and ("intake"."common_batch_rows"."item_id" is null) = ("intake"."common_batch_rows"."item_ver" is null) and (not "intake"."common_batch_rows"."missing" or "intake"."common_batch_rows"."change" = 'retire') and (not "intake"."common_batch_rows"."supplement" or "intake"."common_batch_rows"."kind" = 'code')),
	CONSTRAINT "common_batch_rows_pick_ck" CHECK (not ("intake"."common_batch_rows"."picked" and "intake"."common_batch_rows"."level" is not distinct from 'block'))
);
--> statement-breakpoint
CREATE TABLE "intake"."common_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"no" text NOT NULL,
	"status" text NOT NULL,
	"ver" text NOT NULL,
	"base_ver" text,
	"round" integer,
	"rows_total" integer DEFAULT 0 NOT NULL,
	"rows_done" integer DEFAULT 0 NOT NULL,
	"counts" jsonb,
	"error_code" text,
	"error_msg" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"file_name" text NOT NULL,
	"file_key" text NOT NULL,
	"file_sha256" text NOT NULL,
	"file_bytes" bigint NOT NULL,
	"dict_rev" bigint DEFAULT 0 NOT NULL,
	"token" text,
	"apply_state" text DEFAULT 'none' NOT NULL,
	"apply_run" integer DEFAULT 0 NOT NULL,
	"apply_done" integer DEFAULT 0 NOT NULL,
	"apply_error" text,
	"applied_at" timestamp with time zone,
	CONSTRAINT "common_batches_no_unique" UNIQUE("no"),
	CONSTRAINT "common_batches_status_ck" CHECK ("intake"."common_batches"."status" in ('reading', 'ready', 'failed', 'submitted', 'discarded')),
	CONSTRAINT "common_batches_no_ck" CHECK ("intake"."common_batches"."no" ~ '^CE-[0-9]{4}-[0-9]{4,}$'),
	CONSTRAINT "common_batches_ver_ck" CHECK ("intake"."common_batches"."ver" ~ '^[0-9]{4}[.](0[1-9]|1[0-2])$' and ("intake"."common_batches"."base_ver" is null or "intake"."common_batches"."base_ver" < "intake"."common_batches"."ver")),
	CONSTRAINT "common_batches_rows_ck" CHECK ("intake"."common_batches"."rows_done" between 0 and "intake"."common_batches"."rows_total" and "intake"."common_batches"."rev" >= 1 and "intake"."common_batches"."apply_run" >= 0 and "intake"."common_batches"."apply_done" >= 0),
	CONSTRAINT "common_batches_hash_ck" CHECK ("intake"."common_batches"."file_sha256" ~ '^[0-9a-f]{64}$' and ("intake"."common_batches"."token" is null or "intake"."common_batches"."token" ~ '^[0-9a-f]{64}$') and "intake"."common_batches"."file_bytes" >= 0),
	CONSTRAINT "common_batches_submit_ck" CHECK (("intake"."common_batches"."status" = 'submitted') = ("intake"."common_batches"."submitted_at" is not null) and ("intake"."common_batches"."status" <> 'submitted' or ("intake"."common_batches"."round" is not null and "intake"."common_batches"."round" >= 1 and "intake"."common_batches"."token" is not null))),
	CONSTRAINT "common_batches_apply_ck" CHECK ("intake"."common_batches"."apply_state" in ('none', 'queued', 'running', 'failed', 'done') and ("intake"."common_batches"."apply_state" = 'none' or "intake"."common_batches"."status" = 'submitted') and ("intake"."common_batches"."apply_state" = 'done') = ("intake"."common_batches"."applied_at" is not null) and ("intake"."common_batches"."apply_state" = 'failed') = ("intake"."common_batches"."apply_error" is not null))
);
--> statement-breakpoint
CREATE TABLE "dict"."edition_items" (
	"edition_ver" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"name" text NOT NULL,
	"abbr" text NOT NULL,
	"retired" boolean NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "edition_items_pkey" PRIMARY KEY("edition_ver","kind","item_id"),
	CONSTRAINT "edition_items_kind_ck" CHECK ("dict"."edition_items"."kind" in ('word', 'domain', 'term', 'code'))
);
--> statement-breakpoint
CREATE TABLE "model"."term_drafts" (
	"user_id" text NOT NULL,
	"area_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "term_drafts_pkey" PRIMARY KEY("user_id","area_id"),
	CONSTRAINT "term_drafts_body_ck" CHECK (jsonb_typeof("model"."term_drafts"."body") = 'object' and "model"."term_drafts"."body"->>'v' is not distinct from '2' and "model"."term_drafts"."rev" >= 1)
);
--> statement-breakpoint
ALTER TABLE "dict"."common_editions" ADD COLUMN "doc_id" text;--> statement-breakpoint
ALTER TABLE "dict"."common_editions" ADD COLUMN "archived_n" integer;--> statement-breakpoint
-- drizzle 스키마에는 없다 — schema-dict가 schema-appr를 import하면 순환이라 여기서만 건다
ALTER TABLE "dict"."common_editions" ADD CONSTRAINT "common_editions_doc_fk" FOREIGN KEY ("doc_id") REFERENCES "appr"."documents"("id");--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "common_batch_id" uuid;--> statement-breakpoint
ALTER TABLE "intake"."common_batch_rows" ADD CONSTRAINT "common_batch_rows_batch_fk" FOREIGN KEY ("batch_id") REFERENCES "intake"."common_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."common_batches" ADD CONSTRAINT "common_batches_base_ver_common_editions_ver_fk" FOREIGN KEY ("base_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake"."common_batches" ADD CONSTRAINT "common_batches_by_fk" FOREIGN KEY ("by") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."edition_items" ADD CONSTRAINT "edition_items_edition_fk" FOREIGN KEY ("edition_ver") REFERENCES "dict"."common_editions"("ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."term_drafts" ADD CONSTRAINT "term_drafts_user_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."term_drafts" ADD CONSTRAINT "term_drafts_area_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "common_batch_rows_key_uq" ON "intake"."common_batch_rows" USING btree ("batch_id","key");--> statement-breakpoint
CREATE INDEX "common_batch_rows_pick_idx" ON "intake"."common_batch_rows" USING btree ("batch_id","n") WHERE "intake"."common_batch_rows"."picked";--> statement-breakpoint
CREATE INDEX "common_batches_by_idx" ON "intake"."common_batches" USING btree ("by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "common_batches_status_idx" ON "intake"."common_batches" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "edition_items_name_idx" ON "dict"."edition_items" USING btree ("edition_ver","kind","name","item_id");--> statement-breakpoint
CREATE INDEX "term_drafts_saved_idx" ON "model"."term_drafts" USING btree ("saved_at");--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_common_fk" FOREIGN KEY ("common_batch_id") REFERENCES "intake"."common_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_common_idx" ON "appr"."documents" USING btree ("common_batch_id") WHERE "appr"."documents"."common_batch_id" is not null;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_common_ck" CHECK (("appr"."documents"."common_batch_id" is not null) = ("appr"."documents"."key" = 'common:edition') and ("appr"."documents"."common_batch_id" is null or ("appr"."documents"."type" = 'dict' and "appr"."documents"."batch_id" is null)));--> statement-breakpoint
CREATE SEQUENCE intake.common_batch_no_seq START WITH 1;--> statement-breakpoint
-- 판 보관 — 지금 공통 항목 전부를 그 판으로 옮겨 적는다(넣은 행 수). 이미 보관한 판이면 아무것도 하지 않는다. 부르는 곳: 이 마이그레이션 · 시드(dict-seed) · worker 반영(판을 넣고 항목을 바꾼 뒤 같은 트랜잭션).
-- 공통 항목은 공통표준 신청으로만 바뀌므로 업그레이드 때의 지금 값이 곧 지금 판의 내용이다.
-- 앱은 edition_items에 직접 넣지 못하고(권한 없음) 이 함수(소유 계정 권한)로만 넣는다. 다 넣은 수를 같은 트랜잭션에서 common_editions.archived_n에 적는다 —
-- archived_n이 비어 있으면 아직 보관 전이고, 적힌 수와 실제 행 수가 다르거나 비어 있는데 행이 있으면(일부만 남은 판) 멈춘다(55000). 지금 판(차수가 가장 큰 판)만 보관한다.
CREATE FUNCTION dict.archive_edition(p_ver text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, dict, pg_temp AS $$
DECLARE
  n integer;
  v_done integer;
  v_round integer;
BEGIN
  SELECT archived_n, round INTO v_done, v_round FROM dict.common_editions WHERE ver = p_ver FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '없는 판입니다: %', p_ver USING ERRCODE = '23503'; END IF;
  SELECT count(*) INTO n FROM dict.edition_items WHERE edition_ver = p_ver;
  IF n > 0 AND n = v_done THEN RETURN 0; END IF;
  IF n > 0 OR coalesce(v_done, 0) <> 0 THEN RAISE EXCEPTION '판 %의 보관이 온전하지 않습니다(적힌 수 %, 있는 수 %)', p_ver, v_done, n USING ERRCODE = '55000'; END IF;
  IF EXISTS (SELECT 1 FROM dict.common_editions WHERE round > v_round) THEN RAISE EXCEPTION '지난 판은 보관할 수 없습니다: %', p_ver USING ERRCODE = '55000'; END IF;
  INSERT INTO dict.edition_items (edition_ver, kind, item_id, name, abbr, retired, data)
    SELECT p_ver, 'word', w.id, w.name, w.abbr, w.status = 'retired',
      jsonb_build_object('eng', w.eng, 'description', w.description, 'isFormat', w.is_format, 'domainClass', k.name, 'synonyms', to_jsonb(w.synonyms), 'forbidden', to_jsonb(w.forbidden), 'enactRound', w.enact_round)
      FROM dict.words w LEFT JOIN dict.domain_classes k ON k.id = w.domain_class_id WHERE w.src = 'common'
    UNION ALL
    SELECT p_ver, 'domain', d.id, d.name, d.abbr, d.status = 'retired',
      jsonb_build_object('group', g.name, 'domainClass', k.name, 'description', d.description, 'dataType', d.data_type, 'length', d.length, 'scale', d.scale, 'storeFmt', d.store_fmt, 'showFmt', d.show_fmt, 'unit', d.unit, 'allowed', d.allowed, 'enactRound', d.enact_round)
      FROM dict.domains d LEFT JOIN dict.domain_groups g ON g.id = d.group_id LEFT JOIN dict.domain_classes k ON k.id = d.class_id WHERE d.src = 'common'
    UNION ALL
    SELECT p_ver, 'term', t.id, t.name, t.abbr, t.status = 'retired',
      jsonb_build_object('description', t.description, 'domain', d.name, 'allowed', t.allowed, 'storeFmt', t.store_fmt, 'showFmt', t.show_fmt, 'code', c.name, 'synonyms', to_jsonb(t.synonyms), 'enactRound', t.enact_round)
      FROM dict.terms t JOIN dict.domains d ON d.id = t.domain_id LEFT JOIN dict.codes c ON c.id = t.code_id WHERE t.src = 'common'
    UNION ALL
    SELECT p_ver, 'code', c.id, c.name, c.abbr, c.status = 'retired',
      jsonb_build_object('domain', d.name, 'orgName', c.org_name, 'enactRound', c.enact_round, 'allowedRaw', c.allowed_raw, 'values',
        coalesce((SELECT jsonb_agg(jsonb_build_object('value', v.value, 'meaning', v.meaning, 'sort', v.sort, 'parentValue', v.parent_value, 'status', v.status, 'validFrom', v.valid_from, 'validTo', v.valid_to) ORDER BY v.sort, v.value) FROM dict.code_values v WHERE v.code_id = c.id), '[]'::jsonb))
      FROM dict.codes c LEFT JOIN dict.domains d ON d.id = c.domain_id WHERE c.src = 'common';
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE dict.common_editions SET archived_n = n WHERE ver = p_ver;
  RETURN n;
END $$;--> statement-breakpoint
-- 쓰던 DB: 지금 판(차수가 가장 큰 판)을 보관한다. 새 설치는 판이 없어 아무것도 하지 않는다(시드가 부른다)
SELECT dict.archive_edition(e.ver) FROM (SELECT ver FROM dict.common_editions ORDER BY round DESC, ver DESC LIMIT 1) e;--> statement-breakpoint
CREATE TRIGGER edition_items_fixed BEFORE UPDATE OR DELETE ON dict.edition_items FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint
-- 역할 권한(0029 방식 — REVOKE 뒤 좁힌 GRANT): 묶음 = 지우지 않음(취소도 상태로) · 행 = 다시 읽을 때 갈아 끼움 · 판 보관 = 앱은 읽기만(넣기는 함수로) · 저장한 분석 = 본인 것을 지운다.
-- 저장한 분석은 개인 자료라 읽기 전용 역할에 주지 않는다.
REVOKE ALL ON intake.common_batches, intake.common_batch_rows, dict.edition_items, model.term_drafts FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON intake.common_batches TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON intake.common_batch_rows, model.term_drafts TO neodb_app;--> statement-breakpoint
GRANT SELECT ON dict.edition_items TO neodb_app;--> statement-breakpoint
-- 0003이 준 표 전체 UPDATE를 거두고 열마다 다시 준다 — archived_n(함수만 쓴다) · ver(판 표기)는 뺀다
REVOKE UPDATE ON dict.common_editions FROM neodb_app;--> statement-breakpoint
GRANT UPDATE (round, base_date, words, terms, entity_terms, domains, codes, source_hash, loaded_at, doc_id) ON dict.common_editions TO neodb_app;--> statement-breakpoint
GRANT SELECT ON intake.common_batches, intake.common_batch_rows, dict.edition_items TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON FUNCTION dict.archive_edition(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION dict.archive_edition(text) TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE intake.common_batch_no_seq TO neodb_app;