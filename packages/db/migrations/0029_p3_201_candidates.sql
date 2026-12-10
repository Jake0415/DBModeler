-- T-P3-201 후보 큐 · 공표 차수 · 영구 삭제 로그 · 연관 재진단. 지우는 변경 없음 — 표 여섯을 더하고, 판정 세대 트리거(0013) 다섯을 나눠 다시 만든다.
-- 되돌리기: ① 표 여섯을 DROP(공표 · 영구 삭제 로그 · 후보 기록을 잃는다 — 쓰기 전에만) ② DROP TRIGGER purged_id_guard · judge_touch · judge_touch_update를 다섯 표에서 지우고
--   0013의 judge_touch(AFTER INSERT OR UPDATE OR DELETE)를 다시 만든다 ③ dict.publications_seq · publication_items_guard · publications_nonempty · fixed_row · purged_id_guard 함수를 지운다
CREATE TABLE "dict"."candidate_places" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"cand_id" uuid NOT NULL,
	"area_id" uuid,
	"ver" integer NOT NULL,
	"ent_id" text NOT NULL,
	"ent_name" text NOT NULL,
	"attr_id" text,
	"attr_name" text,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_places_attr_ck" CHECK (("dict"."candidate_places"."attr_id" is null) = ("dict"."candidate_places"."attr_name" is null)),
	CONSTRAINT "candidate_places_ver_ck" CHECK ("dict"."candidate_places"."ver" >= 1)
);
--> statement-breakpoint
CREATE TABLE "dict"."candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"abbr" text DEFAULT '' NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"doc_id" text,
	"doc_item_key" text,
	"closed" text,
	"closed_why" text,
	"closed_by" text,
	"closed_at" timestamp with time zone,
	"guide_item_id" text,
	"guide_name" text,
	"guide_abbr" text,
	"rev" bigint DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidates_kind_ck" CHECK ("dict"."candidates"."kind" in ('word', 'term')),
	CONSTRAINT "candidates_name_ck" CHECK (char_length(btrim("dict"."candidates"."name")) between 1 and 200 and "dict"."candidates"."name_key" <> ''),
	CONSTRAINT "candidates_doc_ck" CHECK (("dict"."candidates"."doc_id" is null) = ("dict"."candidates"."doc_item_key" is null)),
	CONSTRAINT "candidates_closed_ck" CHECK (("dict"."candidates"."closed" is null or "dict"."candidates"."closed" in ('rejected', 'guided'))
      and ("dict"."candidates"."closed" is null) = ("dict"."candidates"."closed_why" is null) and ("dict"."candidates"."closed" is null) = ("dict"."candidates"."closed_by" is null) and ("dict"."candidates"."closed" is null) = ("dict"."candidates"."closed_at" is null)),
	CONSTRAINT "candidates_guide_ck" CHECK (("dict"."candidates"."closed" is not distinct from 'guided') = ("dict"."candidates"."guide_item_id" is not null) and ("dict"."candidates"."guide_item_id" is null) = ("dict"."candidates"."guide_name" is null) and ("dict"."candidates"."guide_item_id" is null) = ("dict"."candidates"."guide_abbr" is null)),
	CONSTRAINT "candidates_rev_ck" CHECK ("dict"."candidates"."rev" >= 1)
);
--> statement-breakpoint
CREATE TABLE "dict"."item_diags" (
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"dict_gen" bigint NOT NULL,
	"total" integer NOT NULL,
	"bad" integer NOT NULL,
	"rows" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_diags_pkey" PRIMARY KEY("kind","item_id"),
	CONSTRAINT "item_diags_kind_ck" CHECK ("dict"."item_diags"."kind" in ('word', 'domain', 'term', 'entity-term', 'code')),
	CONSTRAINT "item_diags_counts_ck" CHECK ("dict"."item_diags"."bad" >= 0 and "dict"."item_diags"."total" >= "dict"."item_diags"."bad" and "dict"."item_diags"."dict_gen" >= 0 and jsonb_typeof("dict"."item_diags"."rows") = 'array')
);
--> statement-breakpoint
CREATE TABLE "dict"."publication_items" (
	"doc_id" text NOT NULL,
	"item_key" text NOT NULL,
	"round" integer NOT NULL,
	"kind" text NOT NULL,
	"item_id" text,
	"name" text NOT NULL,
	"act" text NOT NULL,
	CONSTRAINT "publication_items_pkey" PRIMARY KEY("doc_id","item_key"),
	CONSTRAINT "publication_items_kind_ck" CHECK ("dict"."publication_items"."kind" in ('word', 'domain', 'term', 'entity-term', 'code')),
	CONSTRAINT "publication_items_act_ck" CHECK ("dict"."publication_items"."act" in ('add', 'change', 'retire', 'delete'))
);
--> statement-breakpoint
CREATE TABLE "dict"."publications" (
	"round" integer PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"by" text NOT NULL,
	"by_name" text NOT NULL,
	"why" text NOT NULL,
	"changes" integer NOT NULL,
	"items" integer NOT NULL,
	"adds" integer NOT NULL,
	"chgs" integer NOT NULL,
	"rets" integer NOT NULL,
	"target_hash" text NOT NULL,
	"xact" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	CONSTRAINT "publications_round_ck" CHECK ("dict"."publications"."round" >= 1),
	CONSTRAINT "publications_why_ck" CHECK (char_length(btrim("dict"."publications"."why")) between 1 and 1000),
	CONSTRAINT "publications_counts_ck" CHECK ("dict"."publications"."changes" >= 1 and "dict"."publications"."items" between 1 and "dict"."publications"."changes" and "dict"."publications"."adds" >= 0 and "dict"."publications"."chgs" >= 0 and "dict"."publications"."rets" >= 0 and "dict"."publications"."adds" + "dict"."publications"."chgs" + "dict"."publications"."rets" = "dict"."publications"."items"),
	CONSTRAINT "publications_hash_ck" CHECK ("dict"."publications"."target_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "dict"."purge_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"name" text NOT NULL,
	"ver" integer NOT NULL,
	"who" text NOT NULL,
	"who_name" text NOT NULL,
	"why" text NOT NULL,
	"doc_id" text,
	CONSTRAINT "purge_log_kind_ck" CHECK ("dict"."purge_log"."kind" in ('word', 'domain', 'term', 'entity-term', 'code')),
	CONSTRAINT "purge_log_why_ck" CHECK (char_length(btrim("dict"."purge_log"."why")) between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "dict"."candidate_places" ADD CONSTRAINT "candidate_places_cand_fk" FOREIGN KEY ("cand_id") REFERENCES "dict"."candidates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."candidate_places" ADD CONSTRAINT "candidate_places_area_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."candidates" ADD CONSTRAINT "candidates_doc_item_fk" FOREIGN KEY ("doc_id","doc_item_key") REFERENCES "appr"."doc_items"("doc_id","key") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."publication_items" ADD CONSTRAINT "publication_items_round_fk" FOREIGN KEY ("round") REFERENCES "dict"."publications"("round") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dict"."publication_items" ADD CONSTRAINT "publication_items_doc_fk" FOREIGN KEY ("doc_id","item_key") REFERENCES "appr"."doc_items"("doc_id","key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_places_uq" ON "dict"."candidate_places" USING btree ("cand_id","area_id","ent_id",coalesce("attr_id", ''));--> statement-breakpoint
CREATE INDEX "candidate_places_area_idx" ON "dict"."candidate_places" USING btree ("area_id");--> statement-breakpoint
CREATE UNIQUE INDEX "candidates_name_uq" ON "dict"."candidates" USING btree ("kind","name_key");--> statement-breakpoint
CREATE INDEX "candidates_doc_idx" ON "dict"."candidates" USING btree ("doc_id") WHERE "dict"."candidates"."doc_id" is not null;--> statement-breakpoint
CREATE INDEX "candidates_created_idx" ON "dict"."candidates" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "item_diags_bad_idx" ON "dict"."item_diags" USING btree ("kind") WHERE "dict"."item_diags"."bad" > 0;--> statement-breakpoint
CREATE INDEX "publication_items_round_idx" ON "dict"."publication_items" USING btree ("round");--> statement-breakpoint
CREATE INDEX "publication_items_item_idx" ON "dict"."publication_items" USING btree ("kind","item_id");--> statement-breakpoint
CREATE INDEX "publications_at_idx" ON "dict"."publications" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "purge_log_item_uq" ON "dict"."purge_log" USING btree ("kind","item_id");--> statement-breakpoint
CREATE INDEX "purge_log_at_idx" ON "dict"."purge_log" USING btree ("at","id");--> statement-breakpoint

-- ① 공표 차수 — 빈틈없는 다음 번호. 자문 잠금으로 겹친 공표를 차례로 세우고, 늦은 쪽은 publications_round_seq(23514)로 실패한다
CREATE FUNCTION dict.publications_seq() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dict AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('dict.publish'));
  IF NEW.round <> (SELECT coalesce(max(round), 0) + 1 FROM dict.publications) THEN
    RAISE EXCEPTION '다음 제정 차수가 아닙니다: %', NEW.round USING ERRCODE = 'check_violation', CONSTRAINT = 'publications_round_seq';
  END IF;
  NEW.xact := pg_current_xact_id();
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER publications_seq BEFORE INSERT ON dict.publications FOR EACH ROW EXECUTE FUNCTION dict.publications_seq();--> statement-breakpoint

-- 실린 항목 — 그 차수를 만든 트랜잭션에서만, 끝난 사전 문서의 반영된 항목만
CREATE FUNCTION dict.publication_items_guard() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dict AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM dict.publications p WHERE p.round = NEW.round AND p.xact = pg_current_xact_id()) THEN
    RAISE EXCEPTION '이미 공표한 차수에는 항목을 더할 수 없습니다: %', NEW.round USING ERRCODE = 'check_violation', CONSTRAINT = 'publication_items_fixed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM appr.doc_items i JOIN appr.documents d ON d.id = i.doc_id
    WHERE i.doc_id = NEW.doc_id AND i.key = NEW.item_key AND i.status = 'applied' AND d.type = 'dict' AND d.step = 'done') THEN
    RAISE EXCEPTION '반영된 사전 변경이 아닙니다: % %', NEW.doc_id, NEW.item_key USING ERRCODE = 'check_violation', CONSTRAINT = 'publication_items_applied';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER publication_items_guard BEFORE INSERT ON dict.publication_items FOR EACH ROW EXECUTE FUNCTION dict.publication_items_guard();--> statement-breakpoint

-- 커밋 때 — 실린 항목 수가 변경 기록 수와 같아야 한다(빈 공표 · 일부만 실린 공표를 막는다)
CREATE FUNCTION dict.publications_nonempty() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dict AS $$
BEGIN
  IF NEW.changes <> (SELECT count(*) FROM dict.publication_items i WHERE i.round = NEW.round) THEN
    RAISE EXCEPTION '공표에 실린 항목 수가 다릅니다: %', NEW.round USING ERRCODE = 'check_violation', CONSTRAINT = 'publications_nonempty';
  END IF;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER publications_nonempty AFTER INSERT ON dict.publications DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION dict.publications_nonempty();--> statement-breakpoint

-- 공표 · 영구 삭제 로그는 바뀌지 않는다(소유 계정도)
CREATE FUNCTION dict.fixed_row() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION '%는 고치거나 지울 수 없습니다', TG_TABLE_NAME USING ERRCODE = 'check_violation', CONSTRAINT = TG_TABLE_NAME || '_fixed';
END
$$;--> statement-breakpoint
CREATE TRIGGER publications_fixed BEFORE UPDATE OR DELETE ON dict.publications FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint
CREATE TRIGGER publication_items_fixed BEFORE UPDATE OR DELETE ON dict.publication_items FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint
CREATE TRIGGER purge_log_fixed BEFORE UPDATE OR DELETE ON dict.purge_log FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint

-- ② 영구 삭제한 id는 다시 쓰지 않는다 — 새 항목이 옛 결재 기록(이력 · 연결 끊김 판정)과 섞이지 않게. TG_ARGV[0] = 종류
--    AFTER인 까닭: 같은 id를 지우는 트랜잭션과 겹치면 고유 색인에서 기다린 뒤에 넣어진다. BEFORE는 기다리기 전 스냅샷이라 그 로그를 못 본다. id를 바꾸는 UPDATE도 본다
CREATE FUNCTION dict.purged_id_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, dict AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM dict.purge_log p WHERE p.kind = TG_ARGV[0] AND p.item_id = NEW.id) THEN
    RAISE EXCEPTION '영구 삭제한 항목의 id는 다시 쓸 수 없습니다: %', NEW.id USING ERRCODE = 'check_violation', CONSTRAINT = 'dict_purged_id';
  END IF;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER purged_id_guard AFTER INSERT OR UPDATE OF id ON dict.words FOR EACH ROW EXECUTE FUNCTION dict.purged_id_guard('word');--> statement-breakpoint
CREATE TRIGGER purged_id_guard AFTER INSERT OR UPDATE OF id ON dict.domains FOR EACH ROW EXECUTE FUNCTION dict.purged_id_guard('domain');--> statement-breakpoint
CREATE TRIGGER purged_id_guard AFTER INSERT OR UPDATE OF id ON dict.terms FOR EACH ROW EXECUTE FUNCTION dict.purged_id_guard('term');--> statement-breakpoint
CREATE TRIGGER purged_id_guard AFTER INSERT OR UPDATE OF id ON dict.entity_terms FOR EACH ROW EXECUTE FUNCTION dict.purged_id_guard('entity-term');--> statement-breakpoint
CREATE TRIGGER purged_id_guard AFTER INSERT OR UPDATE OF id ON dict.codes FOR EACH ROW EXECUTE FUNCTION dict.purged_id_guard('code');--> statement-breakpoint

-- ③ 판정 세대 — 제정차수(enact_round)만 바뀐 수정은 세대를 올리지 않는다. 공표가 실린 항목의 차수를 한꺼번에 바꾸면 모든 모델이 다시 판정되고
--    엑셀 검증 · 표준 맞추기 미리보기가 무효가 되던 것을 막는다(차수는 판정에 쓰지 않는다). 그 밖의 수정(값이 그대로인 수정 포함)은 0013과 같다
DROP TRIGGER judge_touch ON dict.words;--> statement-breakpoint
DROP TRIGGER judge_touch ON dict.domains;--> statement-breakpoint
DROP TRIGGER judge_touch ON dict.terms;--> statement-breakpoint
DROP TRIGGER judge_touch ON dict.entity_terms;--> statement-breakpoint
DROP TRIGGER judge_touch ON dict.codes;--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR DELETE ON dict.words FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'word');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR DELETE ON dict.domains FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'domain');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR DELETE ON dict.terms FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'term');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR DELETE ON dict.entity_terms FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'entity_term');--> statement-breakpoint
CREATE TRIGGER judge_touch AFTER INSERT OR DELETE ON dict.codes FOR EACH ROW EXECUTE FUNCTION model.judge_touch('dict', 'code');--> statement-breakpoint
CREATE TRIGGER judge_touch_update AFTER UPDATE ON dict.words FOR EACH ROW WHEN (OLD.enact_round IS NOT DISTINCT FROM NEW.enact_round OR (to_jsonb(OLD) - 'enact_round') IS DISTINCT FROM (to_jsonb(NEW) - 'enact_round')) EXECUTE FUNCTION model.judge_touch('dict', 'word');--> statement-breakpoint
CREATE TRIGGER judge_touch_update AFTER UPDATE ON dict.domains FOR EACH ROW WHEN (OLD.enact_round IS NOT DISTINCT FROM NEW.enact_round OR (to_jsonb(OLD) - 'enact_round') IS DISTINCT FROM (to_jsonb(NEW) - 'enact_round')) EXECUTE FUNCTION model.judge_touch('dict', 'domain');--> statement-breakpoint
CREATE TRIGGER judge_touch_update AFTER UPDATE ON dict.terms FOR EACH ROW WHEN (OLD.enact_round IS NOT DISTINCT FROM NEW.enact_round OR (to_jsonb(OLD) - 'enact_round') IS DISTINCT FROM (to_jsonb(NEW) - 'enact_round')) EXECUTE FUNCTION model.judge_touch('dict', 'term');--> statement-breakpoint
CREATE TRIGGER judge_touch_update AFTER UPDATE ON dict.entity_terms FOR EACH ROW WHEN (OLD.enact_round IS NOT DISTINCT FROM NEW.enact_round OR (to_jsonb(OLD) - 'enact_round') IS DISTINCT FROM (to_jsonb(NEW) - 'enact_round')) EXECUTE FUNCTION model.judge_touch('dict', 'entity_term');--> statement-breakpoint
CREATE TRIGGER judge_touch_update AFTER UPDATE ON dict.codes FOR EACH ROW WHEN (OLD.enact_round IS NOT DISTINCT FROM NEW.enact_round OR (to_jsonb(OLD) - 'enact_round') IS DISTINCT FROM (to_jsonb(NEW) - 'enact_round')) EXECUTE FUNCTION model.judge_touch('dict', 'code');--> statement-breakpoint

-- ④ 권한 — dict 스키마의 기본 권한(앱 DML 전부)을 표마다 좁힌다. 후보 = 지우지 않음 · 공표 · 영구 삭제 로그 = 추가만 · 재진단 결과 = 다시 만들 수 있음
REVOKE ALL ON dict.candidates, dict.candidate_places, dict.publications, dict.publication_items, dict.purge_log, dict.item_diags FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON dict.candidates TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT ON dict.candidate_places, dict.publications, dict.publication_items, dict.purge_log TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON dict.item_diags TO neodb_app;--> statement-breakpoint
GRANT SELECT ON dict.candidates, dict.candidate_places, dict.publications, dict.publication_items, dict.purge_log, dict.item_diags TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON FUNCTION dict.publications_seq(), dict.publication_items_guard(), dict.publications_nonempty(), dict.fixed_row(), dict.purged_id_guard() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
