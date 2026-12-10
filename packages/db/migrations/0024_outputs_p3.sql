ALTER TABLE "outputs"."exports" DROP CONSTRAINT "exports_kind_ck";--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD COLUMN "format" text;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD COLUMN "entity_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD COLUMN "render_meta" jsonb;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD COLUMN "render_nonce" text;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_format_ck" CHECK (("outputs"."exports"."format" is null and "outputs"."exports"."kind" in ('ddl', 'table_def')) or ("outputs"."exports"."kind" || ':' || coalesce("outputs"."exports"."format", '')) in ('ddl:sql', 'table_def:xlsx', 'table_def:pdf', 'compliance:xlsx', 'term_usage:xlsx', 'pii_cols:xlsx', 'pii_cols:pdf', 'erd:pdf', 'erd:png', 'erd:svg', 'model_review:xlsx', 'change_log:xlsx', 'change_log:html'));--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_entity_ids_ck" CHECK (cardinality("outputs"."exports"."entity_ids") <= 2000 and array_position("outputs"."exports"."entity_ids", null) is null);--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_pii_kind_reason_ck" CHECK ("outputs"."exports"."kind" <> 'pii_cols' or length(btrim(coalesce("outputs"."exports"."reason", ''))) > 0);--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_erd_meta_ck" CHECK ("outputs"."exports"."kind" <> 'erd' or "outputs"."exports"."status" <> 'done' or "outputs"."exports"."render_meta" is not null);--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_render_nonce_ck" CHECK ("outputs"."exports"."render_nonce" is null or ("outputs"."exports"."kind" = 'erd' and "outputs"."exports"."render_nonce" ~ '^[A-Za-z0-9_-]{22,64}$'));--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_kind_ck" CHECK ("outputs"."exports"."kind" in ('ddl', 'table_def', 'compliance', 'term_usage', 'pii_cols', 'erd', 'model_review', 'change_log'));--> statement-breakpoint

-- T-P3-501 — 기존 행은 채우지 않는다(끝난 행은 exports_guard가 고정 · 감사 근거): format이 비어 있으면 그 종류의 첫 형식(ddl = sql, table_def = xlsx)으로 읽는다.
-- 고정 칸에 format · entity_ids를 더하고, render_meta는 worker가 done으로 바꿀 때 채우므로 앱 계정 UPDATE 칸에 더한다.
CREATE OR REPLACE FUNCTION outputs.exports_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION '산출물 기록은 지울 수 없습니다(%)', TG_OP USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status IN ('done', 'failed') THEN
    RAISE EXCEPTION '끝난 산출물 기록은 바꿀 수 없습니다(%, 상태 %)', OLD.id, OLD.status USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.status <> OLD.status AND NOT ((OLD.status = 'queued' AND NEW.status IN ('running', 'done', 'failed')) OR (OLD.status = 'running' AND NEW.status IN ('done', 'failed'))) THEN
    RAISE EXCEPTION '산출물 상태를 %에서 %로 바꿀 수 없습니다(%)', OLD.status, NEW.status, OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  IF (NEW.id, NEW.kind, NEW.system_code, NEW.area_id, NEW.ver, NEW.basis_kind, NEW.doc_id, NEW.snapshot_id, NEW.snapshot_hash, NEW.dbms, NEW.preset, NEW.options,
      NEW.type_rules_ver, NEW.naming_template_id, NEW.naming_template_ver, NEW.renderer_ver, NEW.file_name, NEW.pii_cols, NEW.reason, NEW."by", NEW."at",
      NEW.format, NEW.entity_ids)
     IS DISTINCT FROM
     (OLD.id, OLD.kind, OLD.system_code, OLD.area_id, OLD.ver, OLD.basis_kind, OLD.doc_id, OLD.snapshot_id, OLD.snapshot_hash, OLD.dbms, OLD.preset, OLD.options,
      OLD.type_rules_ver, OLD.naming_template_id, OLD.naming_template_ver, OLD.renderer_ver, OLD.file_name, OLD.pii_cols, OLD.reason, OLD."by", OLD."at",
      OLD.format, OLD.entity_ids) THEN
    RAISE EXCEPTION '산출물 기록은 상태 · 파일 칸만 바꿀 수 있습니다(%)', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION outputs.exports_guard() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint

-- TP3501-03 — 사유 길이 500자(EXPORT_REASON_MAX)는 새 행에만: 0009는 길이를 묶지 않았으므로 표 CHECK로 두면 긴 옛 사유가 있는 DB에서
-- 0024 적용이 실패하고(검증), NOT VALID로 걸어도 진행 중 옛 행의 상태 · 파일 칸 UPDATE마다 다시 검사돼 끝내지 못한다.
-- 사유는 고정 칸(exports_guard)이라 INSERT 때 한 번 보면 된다. 오류는 CHECK 위반과 같은 모양(23514 · 제약 이름 exports_reason_len_ck).
CREATE OR REPLACE FUNCTION outputs.exports_reason_len() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.reason IS NOT NULL AND length(NEW.reason) > 500 THEN
    RAISE EXCEPTION '내려받기 사유는 500자까지입니다(%자)', length(NEW.reason)
      USING ERRCODE = 'check_violation', CONSTRAINT = 'exports_reason_len_ck', TABLE = 'exports', SCHEMA = 'outputs';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION outputs.exports_reason_len() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
CREATE TRIGGER exports_reason_len BEFORE INSERT ON outputs.exports FOR EACH ROW EXECUTE FUNCTION outputs.exports_reason_len();--> statement-breakpoint
GRANT UPDATE (render_meta, render_nonce) ON outputs.exports TO neodb_app;
