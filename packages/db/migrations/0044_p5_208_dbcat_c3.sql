-- T-P5-208 DB 카탈로그 C3(12-c3-contract §3-4 · §4 · C3-5 · C3-6) — 값 목록을 넓히고 칸 둘을 더한다(데이터를 지우는 변경 없음, 기존 행은 그대로 검사를 통과한다).
-- intake.batches: kind에 'dbcat'(DB 카탈로그에서 모델로 가져오기 — 방언 칸은 비움). model.change_batches: kind에 'import_dbcat'.
-- dbcat.sources: 보관 사본 sys_name_snapshot · archived_at — 시스템을 영구 삭제하면(catalog.reserved_system_codes에 행이 생김) 트리거가 이름 · 영구 삭제일을 적는다.
-- 되돌리기: dbcat · import_dbcat 행이 없을 때만 — 트리거 reserved_codes_dbcat_archive · 함수 dbcat.source_archive를 지우고 sources_fixed를 0041 본문으로,
--   sources_arch_ck · 두 칸을 지우고 두 kind 검사를 0043 목록으로 되돌린다. snapshots_fmt_ck(판 형식 v1 · ddl, DDL 판만 fmt ddl — C3 §2-3)는 지우기만 하면 된다.
ALTER TABLE "model"."change_batches" DROP CONSTRAINT "change_batches_kind_ck";--> statement-breakpoint
ALTER TABLE "intake"."batches" DROP CONSTRAINT "batches_kind_ck";--> statement-breakpoint
ALTER TABLE "dbcat"."sources" ADD COLUMN "sys_name_snapshot" text;--> statement-breakpoint
ALTER TABLE "dbcat"."sources" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_kind_ck" CHECK ("model"."change_batches"."kind" in ('import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move', 'import_dbcat'));--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_kind_ck" CHECK ("intake"."batches"."kind" in ('model_def', 'ddl', 'dbcat'));--> statement-breakpoint
ALTER TABLE "dbcat"."sources" ADD CONSTRAINT "sources_arch_ck" CHECK (("dbcat"."sources"."sys_name_snapshot" is null) = ("dbcat"."sources"."archived_at" is null) and ("dbcat"."sources"."sys_name_snapshot" is null or btrim("dbcat"."sources"."sys_name_snapshot") <> ''));--> statement-breakpoint
ALTER TABLE "dbcat"."snapshots" ADD CONSTRAINT "snapshots_fmt_ck" CHECK ("dbcat"."snapshots"."fmt" in ('v1', 'ddl') and ("dbcat"."snapshots"."method" = 'ddl') = ("dbcat"."snapshots"."fmt" = 'ddl'));--> statement-breakpoint

-- (손으로 더함) ① 이미 영구 삭제된 시스템의 원천에 사본을 채운다(빈 칸만 — 지우는 데이터 없음)
UPDATE "dbcat"."sources" s SET "sys_name_snapshot" = r."name", "archived_at" = r."purged_at"
  FROM "catalog"."reserved_system_codes" r WHERE r."code" = s."system_code" AND s."archived_at" IS NULL;--> statement-breakpoint

-- ② 영구 삭제(예약 행 넣기)와 같은 트랜잭션에서 그 코드의 원천에 시스템 이름 · 영구 삭제일 사본을 적는다(CAT-9 — 시스템 행이 사라져도 보관 화면에 이름).
--    호출자 권한으로 돈다 — 앱 계정은 아래 ④의 두 칸 UPDATE 권한으로 적는다. 이미 적힌 원천은 건드리지 않는다.
CREATE FUNCTION dbcat.source_archive() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE dbcat.sources s SET sys_name_snapshot = NEW.name, archived_at = NEW.purged_at
   WHERE s.system_code = NEW.code AND s.archived_at IS NULL;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER reserved_codes_dbcat_archive AFTER INSERT ON catalog.reserved_system_codes FOR EACH ROW EXECUTE FUNCTION dbcat.source_archive();--> statement-breakpoint

-- ③ 보관 사본은 한 번 적으면 바꾸지 않는다(0041 sources_fixed에 더함 — 시스템 · 환경 · DBMS · 방식 · 만든 사람 고정은 그대로)
CREATE OR REPLACE FUNCTION dbcat.sources_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.system_code, NEW.env, NEW.dbms, NEW.method, NEW.created_at, NEW.created_by) IS DISTINCT FROM (OLD.id, OLD.system_code, OLD.env, OLD.dbms, OLD.method, OLD.created_at, OLD.created_by) THEN
    RAISE EXCEPTION '원천의 시스템 · 환경 · DBMS · 수집 방식은 만든 뒤 바꿀 수 없습니다(원천 %)', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'sources_fixed';
  END IF;
  IF OLD.archived_at IS NOT NULL AND (NEW.sys_name_snapshot, NEW.archived_at) IS DISTINCT FROM (OLD.sys_name_snapshot, OLD.archived_at) THEN
    RAISE EXCEPTION '보관 사본(시스템 이름 · 영구 삭제일)은 한 번 적으면 바꿀 수 없습니다(원천 %)', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'sources_fixed';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION dbcat.source_archive(), dbcat.sources_fixed() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint

-- ④ 앱 계정 — 새 두 칸 UPDATE(트리거가 앱 계정 권한으로 적는다). 읽기 전용 계정은 0041의 SELECT ON ALL TABLES가 새 칸에도 적용된다
GRANT UPDATE ("sys_name_snapshot", "archived_at") ON "dbcat"."sources" TO neodb_app;
