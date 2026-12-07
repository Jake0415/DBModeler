-- T-P2-601 확정 신청 고정 · 스냅샷 · 산출물 기록(D-040 · 설계 §13.1 · §13.5 · §13.7 · §5.5). 1) drizzle 생성분 + 1-a) 0009 이전 행 채우기(제약 앞) 2) 손으로 쓴 것: 버전 → 스냅샷 외래 키 · 불변 트리거 · 이전 판 표시 보호 · 산출물 전이 트리거 · 역할 권한.
-- 데이터를 지우는 변경 없음 — 칸 · 표 · 제약 · 트리거 추가와 새 칸 채우기만. 0008까지 쓰던 review · confirmed 버전 · model 결재 문서는 1-a)가 이전 판(legacy) 스냅샷으로 채운 뒤 제약을 건다(TP2601-01).
CREATE SCHEMA "outputs";
--> statement-breakpoint
CREATE TABLE "model"."snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"hash" text NOT NULL,
	"body" jsonb NOT NULL,
	"seq" bigint NOT NULL,
	"type_rules_ver" integer DEFAULT 0 NOT NULL,
	"naming_template_id" text,
	"naming_template_ver" integer,
	"base_ver" integer,
	"base_hash" text,
	"origin" text DEFAULT 'submit' NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "snapshots_id_area_ver_uq" UNIQUE("id","area_id","ver"),
	CONSTRAINT "snapshots_id_hash_uq" UNIQUE("id","hash"),
	CONSTRAINT "snapshots_hash_ck" CHECK ("model"."snapshots"."hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "snapshots_seq_ck" CHECK ("model"."snapshots"."seq" >= 0),
	CONSTRAINT "snapshots_type_rules_ver_ck" CHECK ("model"."snapshots"."type_rules_ver" >= 0),
	CONSTRAINT "snapshots_naming_ck" CHECK (("model"."snapshots"."naming_template_id" is null) = ("model"."snapshots"."naming_template_ver" is null)),
	CONSTRAINT "snapshots_body_ck" CHECK (jsonb_typeof("model"."snapshots"."body") = 'object'),
	CONSTRAINT "snapshots_base_ck" CHECK (("model"."snapshots"."base_ver" is null and "model"."snapshots"."base_hash" is null) or ("model"."snapshots"."base_ver" is not null and "model"."snapshots"."base_hash" is not null and "model"."snapshots"."base_ver" < "model"."snapshots"."ver" and "model"."snapshots"."base_hash" ~ '^[0-9a-f]{64}$')),
	CONSTRAINT "snapshots_origin_ck" CHECK ("model"."snapshots"."origin" in ('submit', 'legacy')),
	CONSTRAINT "snapshots_by_ck" CHECK (length(btrim("model"."snapshots"."by")) > 0)
);
--> statement-breakpoint
CREATE TABLE "outputs"."exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"system_code" text NOT NULL,
	"area_id" uuid NOT NULL,
	"ver" integer NOT NULL,
	"basis_kind" text NOT NULL,
	"doc_id" text,
	"snapshot_id" uuid NOT NULL,
	"snapshot_hash" text NOT NULL,
	"dbms" text NOT NULL,
	"preset" text,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"type_rules_ver" integer NOT NULL,
	"naming_template_id" text NOT NULL,
	"naming_template_ver" integer NOT NULL,
	"renderer_ver" integer NOT NULL,
	"file_key" text,
	"file_name" text NOT NULL,
	"file_sha256" text,
	"bytes" bigint,
	"line_count" integer,
	"pii_cols" text[] DEFAULT '{}'::text[] NOT NULL,
	"reason" text,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	CONSTRAINT "exports_kind_ck" CHECK ("outputs"."exports"."kind" in ('ddl', 'table_def')),
	CONSTRAINT "exports_status_ck" CHECK ("outputs"."exports"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "exports_basis_ck" CHECK ("outputs"."exports"."basis_kind" in ('confirmed', 'review') and ("outputs"."exports"."basis_kind" <> 'review' or "outputs"."exports"."doc_id" is not null)),
	CONSTRAINT "exports_dbms_ck" CHECK ("outputs"."exports"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL')),
	CONSTRAINT "exports_preset_ck" CHECK (("outputs"."exports"."preset" is null or "outputs"."exports"."preset" in ('create', 'alter')) and (("outputs"."exports"."kind" = 'ddl') = ("outputs"."exports"."preset" is not null))),
	CONSTRAINT "exports_hash_ck" CHECK ("outputs"."exports"."snapshot_hash" ~ '^[0-9a-f]{64}$' and ("outputs"."exports"."file_sha256" is null or "outputs"."exports"."file_sha256" ~ '^[0-9a-f]{64}$')),
	CONSTRAINT "exports_ver_ck" CHECK ("outputs"."exports"."ver" >= 1 and "outputs"."exports"."type_rules_ver" >= 0 and "outputs"."exports"."naming_template_ver" >= 1 and "outputs"."exports"."renderer_ver" >= 1
        and ("outputs"."exports"."bytes" is null or "outputs"."exports"."bytes" >= 0) and ("outputs"."exports"."line_count" is null or "outputs"."exports"."line_count" >= 0)),
	CONSTRAINT "exports_pii_reason_ck" CHECK (cardinality("outputs"."exports"."pii_cols") = 0 or length(btrim(coalesce("outputs"."exports"."reason", ''))) > 0),
	CONSTRAINT "exports_done_ck" CHECK ("outputs"."exports"."status" <> 'done' or ("outputs"."exports"."file_sha256" is not null and "outputs"."exports"."bytes" is not null)),
	CONSTRAINT "exports_file_name_ck" CHECK (length(btrim("outputs"."exports"."file_name")) between 1 and 255),
	CONSTRAINT "exports_by_ck" CHECK (length(btrim("outputs"."exports"."by")) > 0)
);
--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "frozen_seq" bigint;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "frozen_hash" text;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "frozen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "frozen_by" text;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "freeze_key" text;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "freeze_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "snapshot_id" uuid;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "snapshot_id" uuid;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "snapshot_hash" text;--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD COLUMN "snapshot_legacy" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "model"."snapshots" ADD CONSTRAINT "snapshots_version_fk" FOREIGN KEY ("area_id","ver") REFERENCES "model"."model_versions"("area_id","ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."snapshots" ADD CONSTRAINT "snapshots_naming_fk" FOREIGN KEY ("naming_template_id","naming_template_ver") REFERENCES "catalog"."naming_templates"("id","ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_snapshot_fk" FOREIGN KEY ("snapshot_id","snapshot_hash") REFERENCES "model"."snapshots"("id","hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_doc_fk" FOREIGN KEY ("doc_id") REFERENCES "appr"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "snapshots_area_ver_at_idx" ON "model"."snapshots" USING btree ("area_id","ver","at");--> statement-breakpoint
CREATE INDEX "exports_area_at_idx" ON "outputs"."exports" USING btree ("area_id","at");--> statement-breakpoint
CREATE INDEX "exports_doc_idx" ON "outputs"."exports" USING btree ("doc_id");--> statement-breakpoint
CREATE INDEX "exports_by_at_idx" ON "outputs"."exports" USING btree ("by","at");--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_snapshot_fk" FOREIGN KEY ("snapshot_id","snapshot_hash") REFERENCES "model"."snapshots"("id","hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_snapshot_idx" ON "appr"."documents" USING btree ("snapshot_id");--> statement-breakpoint
-- 1-a) 0009 이전 행 채우기(TP2601-01) — 원본 사본(Y.Doc 갱신)은 SQL로 풀 수 없으므로 ‘이전 판’ 스냅샷으로 채운다: origin = legacy, seq = 0, 본문 = 빈 제출본 + legacy 표시,
--      해시 = 그 본문의 @neodb/rules snapshotHash(= 빈 제출본 '{"entities":[],"memos":[],"relations":[],"views":[]}'의 sha256 — 업그레이드 시험이 같은 값을 확인).
--      화면은 이전 판이면 보여 주는 사본으로 그 자리에서 계산한다(02-flows §5.5 368). 지우거나 바꾸는 기존 값 없음.
--      UUID가 아닌 area(목업 키 등)는 CASE WHEN 형식 검사 THEN area::uuid END로만 바꾼다 — SQL AND는 평가 순서를 보장하지 않아 변환이 먼저 돌면 멈춘다(TP2601-R1-01). 맞지 않으면 NULL → 조인 안 됨 → ④ 이전 판 표시.
-- ① review · confirmed 버전 — 버전마다 이전 판 하나를 만들고 snapshot_id로 잇는다
WITH legacy AS (
  INSERT INTO "model"."snapshots" ("area_id", "ver", "hash", "body", "seq", "by", "origin")
  SELECT v."area_id", v."ver", encode(sha256(convert_to('{"entities":[],"memos":[],"relations":[],"views":[]}', 'UTF8')), 'hex'),
         '{"schemaVer":1,"entities":[],"relations":[],"views":[],"memos":[],"legacy":{"migration":"0009","reason":"0009 이전 판 — 원본 사본 없음"}}'::jsonb, 0, 'migration-0009', 'legacy'
    FROM "model"."model_versions" v WHERE v."state" IN ('review', 'confirmed') AND v."snapshot_id" IS NULL
  RETURNING "id", "area_id", "ver"
)
UPDATE "model"."model_versions" v SET "snapshot_id" = l."id" FROM legacy l WHERE v."area_id" = l."area_id" AND v."ver" = l."ver";--> statement-breakpoint
-- ② model 문서가 가리키는 edit 버전(반려 · 회수된 문서) — 그 버전에 이전 판이 없으면 하나 만든다(버전의 snapshot_id는 edit라 그대로 비움)
INSERT INTO "model"."snapshots" ("area_id", "ver", "hash", "body", "seq", "by", "origin")
SELECT DISTINCT v."area_id", v."ver", encode(sha256(convert_to('{"entities":[],"memos":[],"relations":[],"views":[]}', 'UTF8')), 'hex'),
       '{"schemaVer":1,"entities":[],"relations":[],"views":[],"memos":[],"legacy":{"migration":"0009","reason":"0009 이전 판 — 원본 사본 없음"}}'::jsonb, 0, 'migration-0009', 'legacy'
  FROM "appr"."documents" d
  JOIN "model"."model_versions" v ON v."area_id" = CASE WHEN d."area" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN d."area"::uuid END AND v."ver" = d."model_ver"
 WHERE d."type" = 'model' AND d."snapshot_id" IS NULL AND v."snapshot_id" IS NULL
   AND NOT EXISTS (SELECT 1 FROM "model"."snapshots" s WHERE s."area_id" = v."area_id" AND s."ver" = v."ver");--> statement-breakpoint
-- ③ 찾을 수 있는 model 문서 → 그 버전의 스냅샷(버전이 가리키는 것 먼저, 없으면 그 버전의 이전 판)
UPDATE "appr"."documents" d SET "snapshot_id" = s."id", "snapshot_hash" = s."hash"
  FROM "model"."model_versions" v, LATERAL (
    SELECT x."id", x."hash" FROM "model"."snapshots" x WHERE x."area_id" = v."area_id" AND x."ver" = v."ver"
     ORDER BY (x."id" = v."snapshot_id") DESC NULLS LAST, x."at", x."id" LIMIT 1) s
 WHERE d."type" = 'model' AND d."snapshot_id" IS NULL
   AND v."area_id" = CASE WHEN d."area" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN d."area"::uuid END AND v."ver" = d."model_ver";--> statement-breakpoint
-- ④ 영역 · 버전을 찾지 못한 옛 model 문서 → 이전 판 표시 + 이전 판 해시(snapshot_id 없음)
UPDATE "appr"."documents" SET "snapshot_legacy" = true, "snapshot_hash" = encode(sha256(convert_to('{"entities":[],"memos":[],"relations":[],"views":[]}', 'UTF8')), 'hex')
 WHERE "type" = 'model' AND "snapshot_id" IS NULL;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_freeze_ck" CHECK (("model"."model_versions"."frozen_seq" is null and "model"."model_versions"."frozen_hash" is null and "model"."model_versions"."frozen_at" is null and "model"."model_versions"."frozen_by" is null and "model"."model_versions"."freeze_key" is null and "model"."model_versions"."freeze_expires_at" is null)
        or ("model"."model_versions"."frozen_seq" is not null and "model"."model_versions"."frozen_hash" is not null and "model"."model_versions"."frozen_at" is not null and "model"."model_versions"."frozen_by" is not null and "model"."model_versions"."freeze_key" is not null
          and "model"."model_versions"."freeze_expires_at" is not null and "model"."model_versions"."frozen_seq" >= 0 and "model"."model_versions"."frozen_hash" ~ '^[0-9a-f]{64}$' and length(btrim("model"."model_versions"."frozen_by")) > 0
          and length("model"."model_versions"."freeze_key") between 1 and 128 and "model"."model_versions"."freeze_expires_at" > "model"."model_versions"."frozen_at"));--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_freeze_edit_ck" CHECK ("model"."model_versions"."frozen_seq" is null or "model"."model_versions"."state" = 'edit');--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_snapshot_ck" CHECK (("model"."model_versions"."state" = 'edit') = ("model"."model_versions"."snapshot_id" is null));--> statement-breakpoint
ALTER TABLE "appr"."documents" ADD CONSTRAINT "documents_snapshot_ck" CHECK (("appr"."documents"."type" = 'model' and "appr"."documents"."snapshot_hash" is not null and (("appr"."documents"."snapshot_id" is not null and not "appr"."documents"."snapshot_legacy") or ("appr"."documents"."snapshot_id" is null and "appr"."documents"."snapshot_legacy")))
        or ("appr"."documents"."type" = 'dict' and "appr"."documents"."snapshot_id" is null and "appr"."documents"."snapshot_hash" is null and not "appr"."documents"."snapshot_legacy"));--> statement-breakpoint

-- 2-1) 버전 → 스냅샷(서로 가리키는 표라 drizzle 정의 밖) — 버전의 snapshot_id는 같은 (영역, 버전)의 스냅샷만
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_snapshot_fk" FOREIGN KEY ("snapshot_id","area_id","ver") REFERENCES "model"."snapshots"("id","area_id","ver") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- 2-2) 스냅샷 불변(D-040 ④ · §13.1 ‘model.snapshots(불변, 해시)’) — 소유 계정을 포함해 누구도 고치거나 지우지 못한다. 앱 계정은 권한부터 SELECT · INSERT만.
CREATE FUNCTION model.snapshots_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '스냅샷은 바꾸거나 지울 수 없습니다(%) — 확정 신청 제출 사본은 불변입니다', TG_OP USING ERRCODE = 'restrict_violation';
END
$$;--> statement-breakpoint
CREATE TRIGGER snapshots_immutable BEFORE UPDATE OR DELETE ON model.snapshots FOR EACH ROW EXECUTE FUNCTION model.snapshots_immutable();--> statement-breakpoint
CREATE TRIGGER snapshots_no_truncate BEFORE TRUNCATE ON model.snapshots FOR EACH STATEMENT EXECUTE FUNCTION model.snapshots_immutable();--> statement-breakpoint
REVOKE ALL ON FUNCTION model.snapshots_immutable() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint

-- 2-2b) 이전 판 표시 보호(TP2601-01) — snapshot_legacy는 0009 채우기만 켠다. 새 문서에서 켜거나, 기존 문서에서 바꾸면 막는다(소유 계정 포함).
CREATE FUNCTION appr.documents_snapshot_legacy_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.snapshot_legacy THEN
    RAISE EXCEPTION '이전 판 표시는 0009 마이그레이션만 켭니다(문서 %) — 새 model 문서는 스냅샷을 붙이세요', NEW.id USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.snapshot_legacy IS DISTINCT FROM OLD.snapshot_legacy THEN
    RAISE EXCEPTION '이전 판 표시는 바꿀 수 없습니다(문서 %)', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER documents_snapshot_legacy_guard BEFORE INSERT OR UPDATE OF snapshot_legacy ON appr.documents FOR EACH ROW EXECUTE FUNCTION appr.documents_snapshot_legacy_guard();--> statement-breakpoint
REVOKE ALL ON FUNCTION appr.documents_snapshot_legacy_guard() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
--> statement-breakpoint

-- 2-3) 산출물 기록 — 덧붙이기 전용에 가깝게: 상태 전이(queued → running → done | failed, queued → done | failed)만, 끝난 행(done · failed)은 고정,
--      UPDATE로 바꿀 수 있는 칸은 status · file_key · file_sha256 · bytes · line_count(앱 계정 칸 권한과 같음), 지우기 없음.
CREATE FUNCTION outputs.exports_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
      NEW.type_rules_ver, NEW.naming_template_id, NEW.naming_template_ver, NEW.renderer_ver, NEW.file_name, NEW.pii_cols, NEW.reason, NEW."by", NEW."at")
     IS DISTINCT FROM
     (OLD.id, OLD.kind, OLD.system_code, OLD.area_id, OLD.ver, OLD.basis_kind, OLD.doc_id, OLD.snapshot_id, OLD.snapshot_hash, OLD.dbms, OLD.preset, OLD.options,
      OLD.type_rules_ver, OLD.naming_template_id, OLD.naming_template_ver, OLD.renderer_ver, OLD.file_name, OLD.pii_cols, OLD.reason, OLD."by", OLD."at") THEN
    RAISE EXCEPTION '산출물 기록은 상태 · 파일 칸만 바꿀 수 있습니다(%)', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER exports_guard BEFORE UPDATE OR DELETE ON outputs.exports FOR EACH ROW EXECUTE FUNCTION outputs.exports_guard();--> statement-breakpoint
REVOKE ALL ON FUNCTION outputs.exports_guard() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint

-- 2-4) 역할 권한 — 소유 = 이 마이그레이션을 실행한 neodb_owner(0002 · 0005와 같은 방식). 백업 역할 = 없음.
--    model.snapshots: model 스키마 기본 권한(0004)이 앱에 DML을 붙였으므로 SELECT · INSERT로 좁힌다. model_versions(고정 칸)는 기존 기본 권한(앱 DML) 그대로.
--    outputs: 스키마 USAGE(앱 · 읽기 전용), exports = 앱 SELECT · INSERT + 칸 UPDATE, 읽기 전용 SELECT. 앞으로 만들 표의 기본 권한 = 앱 SELECT · INSERT, 읽기 전용 SELECT.
--    REVOKE UPDATE는 칸 권한도 함께 회수하므로 칸 GRANT를 뒤에 둔다(0007과 같음).
REVOKE ALL ON model.snapshots FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON model.snapshots TO neodb_app;--> statement-breakpoint
GRANT SELECT ON model.snapshots TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON SCHEMA outputs FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA outputs TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON outputs.exports FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON outputs.exports TO neodb_app;--> statement-breakpoint
GRANT UPDATE (status, file_key, file_sha256, bytes, line_count) ON outputs.exports TO neodb_app;--> statement-breakpoint
GRANT SELECT ON outputs.exports TO neodb_ro;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA outputs REVOKE ALL ON TABLES FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA outputs GRANT SELECT, INSERT ON TABLES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA outputs GRANT USAGE, SELECT ON SEQUENCES TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA outputs GRANT SELECT ON TABLES TO neodb_ro;
