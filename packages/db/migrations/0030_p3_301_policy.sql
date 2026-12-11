-- T-P3-301 검수 기준 판(policy 스키마) · 변경 제안 · 저장 전 영향 + 도메인 그룹 변경 기록 · 분류 신청 자리. 지우는 변경 없음 —
--   스키마 하나 · 표 넷 · 열 다섯을 더하고, 종류 제약 둘을 넓히고(class 추가 — 기존 행은 모두 새 제약을 만족), 예약 버전 검사 함수에 class를 더하고,
--   분류 이름의 고유 색인을 쓰는 중인 분류로 좁힌다(0003은 사용 중지한 것까지 막았다 — 좁히기라 기존 행은 모두 만족).
-- 검수 기준은 시드하지 않는다: 행이 없으면 판 3 = 기본값(@neodb/domain defaultPolicyBody). 지금까지 실제로 검사한 기록의 check_ver가 3이라 그대로 맞는다(null = 기록 없음 · 엑셀 묶음의 0 = 검증 전).
-- 되돌리기: ① 종류가 class인 doc_items · item_reservations가 없을 때 두 제약을 다섯 종류로 다시 만든다 ② dict.item_reservations_check_ver를 0005의 것으로, 이름이 겹치는 사용 중지 분류가 없으면 domain_classes_group_name_uq를 전체 색인으로 되돌린다
--   ③ 판을 저장하기 전이면 policy 스키마 · dict.domain_group_log · 열 다섯을 DROP(저장한 판이 있으면 그 판으로 검사한 기록을 읽을 수 없게 되므로 남긴다)
CREATE SCHEMA "policy";
--> statement-breakpoint
CREATE TABLE "dict"."domain_group_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"act" text NOT NULL,
	"target" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"why" text NOT NULL,
	"who" text NOT NULL,
	"who_name" text NOT NULL,
	CONSTRAINT "domain_group_log_act_ck" CHECK ("dict"."domain_group_log"."act" in ('add', 'edit', 'retire', 'reuse')),
	CONSTRAINT "domain_group_log_why_ck" CHECK (char_length(btrim("dict"."domain_group_log"."why")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "policy"."rule_impacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"base_ver" integer NOT NULL,
	"body" jsonb NOT NULL,
	"body_hash" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"result" jsonb,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "rule_impacts_state_ck" CHECK ("policy"."rule_impacts"."state" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "rule_impacts_hash_ck" CHECK ("policy"."rule_impacts"."body_hash" ~ '^[0-9a-f]{64}$' and "policy"."rule_impacts"."base_ver" >= 3),
	CONSTRAINT "rule_impacts_result_ck" CHECK (("policy"."rule_impacts"."state" = 'done') = ("policy"."rule_impacts"."result" is not null) and ("policy"."rule_impacts"."state" = 'failed') = ("policy"."rule_impacts"."error_code" is not null) and ("policy"."rule_impacts"."state" in ('done', 'failed')) = ("policy"."rule_impacts"."done_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "policy"."rule_policies" (
	"ver" integer PRIMARY KEY NOT NULL,
	"body" jsonb NOT NULL,
	"changes" jsonb NOT NULL,
	"what" text NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	CONSTRAINT "rule_policies_ver_ck" CHECK ("policy"."rule_policies"."ver" > 3),
	CONSTRAINT "rule_policies_body_ck" CHECK (jsonb_typeof("policy"."rule_policies"."body") = 'object' and "policy"."rule_policies"."body"->>'schemaVersion' is not distinct from '2'),
	CONSTRAINT "rule_policies_changes_ck" CHECK (jsonb_typeof("policy"."rule_policies"."changes") = 'array' and jsonb_array_length("policy"."rule_policies"."changes") >= 1),
	CONSTRAINT "rule_policies_why_ck" CHECK (char_length("policy"."rule_policies"."why") <= 1000 and char_length(btrim("policy"."rule_policies"."what")) >= 1)
);
--> statement-breakpoint
CREATE TABLE "policy"."rule_proposals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"k" text NOT NULL,
	"f" text NOT NULL,
	"base_ver" integer NOT NULL,
	"want" text NOT NULL,
	"why" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" text,
	"done_by_name" text,
	CONSTRAINT "rule_proposals_k_ck" CHECK ("policy"."rule_proposals"."k" in ('word', 'domain', 'term', 'code', 'entity', 'attr')),
	CONSTRAINT "rule_proposals_state_ck" CHECK ("policy"."rule_proposals"."state" in ('open', 'applied', 'rejected')),
	CONSTRAINT "rule_proposals_text_ck" CHECK (char_length(btrim("policy"."rule_proposals"."want")) between 1 and 500 and char_length(btrim("policy"."rule_proposals"."why")) between 1 and 1000),
	CONSTRAINT "rule_proposals_done_ck" CHECK (("policy"."rule_proposals"."state" = 'open') = ("policy"."rule_proposals"."done_at" is null) and ("policy"."rule_proposals"."state" = 'open') = ("policy"."rule_proposals"."done_by" is null) and ("policy"."rule_proposals"."state" = 'open') = ("policy"."rule_proposals"."done_by_name" is null)),
	CONSTRAINT "rule_proposals_rev_ck" CHECK ("policy"."rule_proposals"."rev" >= 1 and "policy"."rule_proposals"."base_ver" >= 3)
);
--> statement-breakpoint
ALTER TABLE "appr"."doc_items" DROP CONSTRAINT "doc_items_kind_ck";--> statement-breakpoint
ALTER TABLE "dict"."item_reservations" DROP CONSTRAINT "item_reservations_kind_ck";--> statement-breakpoint
DROP INDEX "dict"."domain_classes_group_name_uq";--> statement-breakpoint
ALTER TABLE "dict"."domain_classes" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."domain_classes" ADD COLUMN "ver" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."domain_classes" ADD COLUMN "format_word" text;--> statement-breakpoint
ALTER TABLE "dict"."domain_groups" ADD COLUMN "rev" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "dict"."domain_group_log" ADD CONSTRAINT "domain_group_log_group_fk" FOREIGN KEY ("group_id") REFERENCES "dict"."domain_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "domain_group_log_group_idx" ON "dict"."domain_group_log" USING btree ("group_id","id");--> statement-breakpoint
CREATE INDEX "rule_impacts_created_idx" ON "policy"."rule_impacts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "rule_proposals_state_idx" ON "policy"."rule_proposals" USING btree ("state","id");--> statement-breakpoint
CREATE INDEX "rule_proposals_by_idx" ON "policy"."rule_proposals" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_classes_group_name_uq" ON "dict"."domain_classes" USING btree ("group_id","name") WHERE "dict"."domain_classes"."status" = 'active';--> statement-breakpoint
ALTER TABLE "dict"."domain_classes" ADD CONSTRAINT "domain_classes_ver_ck" CHECK ("dict"."domain_classes"."ver" >= 1);--> statement-breakpoint
ALTER TABLE "dict"."domain_groups" ADD CONSTRAINT "domain_groups_rev_ck" CHECK ("dict"."domain_groups"."rev" >= 1);--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD CONSTRAINT "doc_items_why_ck" CHECK (("appr"."doc_items"."why" is null or char_length(btrim("appr"."doc_items"."why")) between 1 and 1000) and ("appr"."doc_items"."kind" <> 'class' or ("appr"."doc_items"."op" <> 'delete' and ("appr"."doc_items"."op" = 'retire') = ("appr"."doc_items"."why" is not null))));--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD CONSTRAINT "doc_items_kind_ck" CHECK ("appr"."doc_items"."kind" in ('word', 'domain', 'term', 'entity-term', 'code', 'class'));--> statement-breakpoint
ALTER TABLE "dict"."item_reservations" ADD CONSTRAINT "item_reservations_kind_ck" CHECK ("dict"."item_reservations"."kind" in ('word', 'domain', 'term', 'entity-term', 'code', 'class'));--> statement-breakpoint

-- ① 검수 기준 판 — 빈틈없는 다음 번호(첫 판 4). 자문 잠금으로 겹친 저장을 차례로 세우고, 늦은 쪽은 rule_policies_seq(23514)로 실패한다
CREATE FUNCTION policy.rule_policies_seq() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, policy AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('policy.rules'));
  IF NEW.ver <> (SELECT coalesce(max(ver), 3) + 1 FROM policy.rule_policies) THEN
    RAISE EXCEPTION '다음 검수 기준 판이 아닙니다: %', NEW.ver USING ERRCODE = 'check_violation', CONSTRAINT = 'rule_policies_seq';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER rule_policies_seq BEFORE INSERT ON policy.rule_policies FOR EACH ROW EXECUTE FUNCTION policy.rule_policies_seq();--> statement-breakpoint
-- 판 · 그룹 변경 기록은 바뀌지 않는다(소유 계정도) — 0029 dict.fixed_row
CREATE TRIGGER rule_policies_fixed BEFORE UPDATE OR DELETE ON policy.rule_policies FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint
CREATE TRIGGER domain_group_log_fixed BEFORE UPDATE OR DELETE ON dict.domain_group_log FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint
-- 새 판 → 판정 세대 policy가 오르고 전체(*)를 다시 판정한다(0013 judge_touch — 결재 정책 org_policies와 같은 길)
CREATE TRIGGER judge_touch AFTER INSERT ON policy.rule_policies FOR EACH ROW EXECUTE FUNCTION model.judge_touch('policy', 'policy');--> statement-breakpoint

-- ② 수정 예약의 기대 버전 — 0005 함수에 class(dict.domain_classes) 한 줄을 더한 것
CREATE OR REPLACE FUNCTION dict.item_reservations_check_ver() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cur integer;
BEGIN
  IF NEW.res <> 'edit' THEN RETURN NEW; END IF;
  CASE NEW.kind
    WHEN 'word' THEN SELECT ver INTO cur FROM dict.words WHERE id = NEW.item_id FOR SHARE;
    WHEN 'domain' THEN SELECT ver INTO cur FROM dict.domains WHERE id = NEW.item_id FOR SHARE;
    WHEN 'term' THEN SELECT ver INTO cur FROM dict.terms WHERE id = NEW.item_id FOR SHARE;
    WHEN 'entity-term' THEN SELECT ver INTO cur FROM dict.entity_terms WHERE id = NEW.item_id FOR SHARE;
    WHEN 'code' THEN SELECT ver INTO cur FROM dict.codes WHERE id = NEW.item_id FOR SHARE;
    WHEN 'class' THEN SELECT ver INTO cur FROM dict.domain_classes WHERE id = NEW.item_id FOR SHARE;
  END CASE;
  IF cur IS NULL OR cur IS DISTINCT FROM NEW.expected_ver THEN
    RAISE EXCEPTION '수정 예약의 기대 버전이 항목의 지금 버전과 다릅니다(항목 %, 기대 %, 지금 %)', NEW.item_id, NEW.expected_ver, COALESCE(cur::text, '없음')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'item_reservations_expected_ver';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint

-- ③ 권한 — 판 · 그룹 기록 = 추가만 · 제안 = 지우지 않음 · 영향 = 다시 만들 수 있어 모두. 제안에서 앱이 고칠 수 있는 칸은 처리 결과뿐
REVOKE ALL ON SCHEMA policy FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA policy TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA policy FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON dict.domain_group_log FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON policy.rule_policies, policy.rule_proposals, dict.domain_group_log TO neodb_app;--> statement-breakpoint
GRANT UPDATE (state, rev, done_at, done_by, done_by_name) ON policy.rule_proposals TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON policy.rule_impacts TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA policy TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA policy TO neodb_ro;--> statement-breakpoint
GRANT SELECT ON dict.domain_group_log TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON FUNCTION policy.rule_policies_seq() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
