-- T-P6-101 계약① 영역 · 시스템 정리 — 데이터를 지우지 않는다(값 채우기 · 제약 · 색인 · 트리거만).
-- 1) catalog.areas 정리 칸(목업 system.html · app.js archiveArea · deleteArea · copyAreaToSystem — 상태 · 전이는 @neodb/rules area-life):
--    off_at · off_by · off_why = 사용 중지 · 삭제 공통, purge_at = 삭제만(30일 보관 예정일), copied_from = 복제 원본. 기존 행은 제약에 맞게 채운다
--    (삭제 행은 off를 켜고, 사용 중지 · 삭제 행의 시각은 deleted_at 또는 created_at, 예정일이 없으면 삭제한 KST 날짜 + 30일 00:00 KST).
-- 2) F-385: intake.batches.system_code의 NO ACTION 외래 키가 보존 중 묶음 때문에 시스템 영구 삭제(§13.1)를 막는다 — 외래 키를 풀고
--    넣거나 코드를 바꿀 때만 트리거로 시스템이 있는지 본다(같은 오류 23503 · batches_system_fk). 영구 삭제 뒤 묶음은 원래 코드를 이력으로 남긴다.
-- 3) F-1599: 역할 요청 거절 사유는 선택 — 비우면 null, 넣으면 빈 글이 아니다. 4) F-1608: 시점 종류 before_move(엔터티 영역 이동 직전).
-- 되돌리기: (1) areas_off_ck · areas_deleted_ck · areas_off_why_ck · areas_copied_from_areas_id_fk · areas_purge_idx를 지우고 네 칸을 뺀다
--    (채운 off · off_at · purge_at 값은 그대로 두어도 예전 코드와 맞는다). (2) 트리거 · 함수 intake.batches_system_exists를 지우고, 시스템 없는 코드의 묶음을
--    먼저 정리한 뒤 batches_system_fk(NO ACTION)를 다시 만든다. (3) reject_why가 null인 거절 행에 라벨을 채운 뒤 0036 제약으로. (4) before_move 행이 없을 때 0007 목록으로.
ALTER TABLE "model"."ydoc_checkpoints" DROP CONSTRAINT "ydoc_checkpoints_kind_ck";--> statement-breakpoint
ALTER TABLE "org"."admin_requests" DROP CONSTRAINT "admin_requests_reject_ck";--> statement-breakpoint
ALTER TABLE "intake"."batches" DROP CONSTRAINT "batches_system_fk";--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD COLUMN "off_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD COLUMN "off_by" text;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD COLUMN "off_why" text;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD COLUMN "copied_from" uuid;--> statement-breakpoint
UPDATE "catalog"."areas" SET "off" = true WHERE "deleted_at" IS NOT NULL AND NOT "off";--> statement-breakpoint
UPDATE "catalog"."areas" SET "off_at" = coalesce("deleted_at", "created_at"), "off_by" = "deleted_by" WHERE "off" AND "off_at" IS NULL;--> statement-breakpoint
UPDATE "catalog"."areas" SET "purge_at" = ((("deleted_at" AT TIME ZONE 'Asia/Seoul')::date + 30)::timestamp AT TIME ZONE 'Asia/Seoul') WHERE "deleted_at" IS NOT NULL AND "purge_at" IS NULL;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_copied_from_areas_id_fk" FOREIGN KEY ("copied_from") REFERENCES "catalog"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "areas_purge_idx" ON "catalog"."areas" USING btree ("purge_at") WHERE "catalog"."areas"."deleted_at" is not null;--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_off_ck" CHECK ("catalog"."areas"."off" = ("catalog"."areas"."off_at" is not null));--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_deleted_ck" CHECK ("catalog"."areas"."deleted_at" is null or ("catalog"."areas"."off" and "catalog"."areas"."purge_at" is not null));--> statement-breakpoint
ALTER TABLE "catalog"."areas" ADD CONSTRAINT "areas_off_why_ck" CHECK ("catalog"."areas"."off_why" is null or char_length("catalog"."areas"."off_why") <= 1000);--> statement-breakpoint
ALTER TABLE "model"."ydoc_checkpoints" ADD CONSTRAINT "ydoc_checkpoints_kind_ck" CHECK ("model"."ydoc_checkpoints"."kind" in ('before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual', 'periodic', 'submit', 'before_move'));--> statement-breakpoint
ALTER TABLE "org"."admin_requests" ADD CONSTRAINT "admin_requests_reject_ck" CHECK ("org"."admin_requests"."reject_why" is null or char_length(btrim("org"."admin_requests"."reject_why")) > 0);--> statement-breakpoint
CREATE FUNCTION intake.batches_system_exists() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM catalog.systems s WHERE s.code = NEW.system_code) THEN
    RAISE EXCEPTION '시스템 %이(가) 없습니다', NEW.system_code
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'batches_system_fk';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER batches_system_exists BEFORE INSERT OR UPDATE OF system_code ON intake.batches FOR EACH ROW EXECUTE FUNCTION intake.batches_system_exists();
