-- T-P6-101 계약① 영역 · 시스템 정리 — 데이터를 지우지 않는다(값 채우기 · 제약 · 색인 · 트리거만).
-- 1) catalog.areas 정리 칸(목업 system.html · app.js archiveArea · deleteArea · copyAreaToSystem — 상태 · 전이는 @neodb/rules area-life):
--    off_at · off_by · off_why = 사용 중지 · 삭제 공통, purge_at = 삭제만(30일 보관 예정일), copied_from = 복제 원본. 기존 행은 제약에 맞게 채운다
--    (삭제 행은 off를 켜고, 사용 중지 · 삭제 행의 시각은 deleted_at 또는 created_at, 예정일이 없으면 삭제한 KST 날짜 + 30일 00:00 KST).
-- 2) F-385: intake.batches.system_code의 NO ACTION 외래 키가 보존 중 묶음 때문에 시스템 영구 삭제(§13.1)를 막는다 — 외래 키를 풀고
--    넣거나 코드를 바꿀 때만 트리거로 시스템이 있는지 본다(같은 오류 23503 · batches_system_fk). 영구 삭제 뒤 묶음은 원래 코드를 이력으로 남긴다.
--    TP6101-01: 묶음의 조회 범위는 system_code라 같은 코드를 새 시스템에 다시 쓰면 옛 묶음이 새 시스템 범위로 보인다 — 트리거 catalog.systems_code_batch_kept가
--    묶음이 남은 코드로 시스템을 넣거나 코드를 바꾸는 것을 거절한다(23505 · systems_code_batch_kept — 앱의 코드 중복 409와 같은 길). 묶음이 있는 시스템의 코드
--    바꾸기는 예전 외래 키처럼 23503 batches_system_fk. 시스템 영구 삭제(DELETE)와 묶음 보존은 그대로 된다. 묶음이 모두 정리되면 코드를 다시 쓸 수 있다.
--    TP6101-RR1-01: 동시 쓰기 — 묶음 넣기 · 코드 바꾸기와 시스템 등록 · 코드 바꾸기 · 영구 삭제가 intake.system_code_lock(코드별 pg_advisory_xact_lock)을 함께 잡아
--    검사와 코드 확정이 직렬화된다(나중 쪽은 먼저 쪽 커밋 뒤 커밋된 상태로 검사).
-- 3) F-1599: 역할 변경(role_change) 요청의 거절만 사유 선택(null) — 다른 종류의 거절은 사유 필수, 넣은 사유는 어느 상태든 빈 글 · 공백만이 아니다.
--    0036이 받아 주던 옛 값(공백만 있는 사유 · 거절 아닌 상태의 빈 글)은 먼저 정리한다: 역할 변경 거절 · 거절 아닌 상태는 null, 다른 종류 거절은 라벨 ‘(사유 없음)’.
-- 4) F-1608: 시점 종류 before_move(엔터티 영역 이동 직전).
-- 5) TP6101-02: 삭제는 사용 중지를 겸한다 — 트리거 catalog.areas_delete_is_off가 deleted_at을 채우고 off를 켜지 않은 쓰기(기존 새 영역 가져오기 취소 —
--    deleted_at · deleted_by · purge_at만)에 off · off_at(= deleted_at) · off_by(= deleted_by)를 채워 새 제약을 통과시킨다. 예정일(purge_at)은 채우지 않는다.
-- 되돌리기: (1) 트리거 · 함수 catalog.areas_delete_is_off, areas_off_ck · areas_deleted_ck · areas_off_why_ck · areas_copied_from_areas_id_fk · areas_purge_idx를
--    지우고 네 칸을 뺀다(채운 off · off_at · purge_at 값은 그대로 두어도 예전 코드와 맞는다). (2) 트리거 · 함수 catalog.systems_code_batch_kept ·
--    intake.batches_system_exists · intake.system_code_lock을 지우고, 시스템 없는 코드의 묶음을 먼저 정리한 뒤 batches_system_fk(NO ACTION)를 다시 만든다.
--    (3) reject_why가 null인 거절 행에 라벨을 채운 뒤 0036 제약으로(정리한 옛 공백 값은 되돌리지 않는다). (4) before_move 행이 없을 때 0007 목록으로.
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
UPDATE "org"."admin_requests" SET "reject_why" = CASE WHEN "status" = 'no' AND "kind" <> 'role_change' THEN '(사유 없음)' ELSE NULL END WHERE "reject_why" IS NOT NULL AND char_length(btrim("reject_why")) = 0;--> statement-breakpoint
ALTER TABLE "org"."admin_requests" ADD CONSTRAINT "admin_requests_reject_ck" CHECK (("org"."admin_requests"."reject_why" is null or char_length(btrim("org"."admin_requests"."reject_why")) > 0) and ("org"."admin_requests"."status" <> 'no' or "org"."admin_requests"."kind" = 'role_change' or "org"."admin_requests"."reject_why" is not null));--> statement-breakpoint
CREATE FUNCTION intake.system_code_lock(VARIADIC codes text[]) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE c text;
BEGIN
  -- TP6101-RR1-01: 묶음 쓰기와 시스템 코드 등록 · 변경 · 영구 삭제가 코드마다 같은 트랜잭션 잠금을 잡는다(코드 순서대로 — 교착 없음).
  -- 잠금을 얻은 뒤의 검사 문장은 READ COMMITTED에서 새 스냅숏이라 먼저 커밋된 쪽을 본다. REPEATABLE READ는 스냅숏이 잠금 전이라 거절한다(앱 쓰기는 READ COMMITTED).
  IF current_setting('transaction_isolation') = 'repeatable read' THEN
    RAISE EXCEPTION '시스템 코드 · 가져오기 묶음 쓰기는 READ COMMITTED(또는 SERIALIZABLE)에서만 합니다'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  FOR c IN SELECT DISTINCT x FROM unnest(codes) x WHERE x IS NOT NULL ORDER BY x LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('neodb.system_code:' || c, 0));
  END LOOP;
END $$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION intake.system_code_lock(text[]) TO neodb_app;--> statement-breakpoint
CREATE FUNCTION intake.batches_system_exists() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM intake.system_code_lock(NEW.system_code);
  IF NOT EXISTS (SELECT 1 FROM catalog.systems s WHERE s.code = NEW.system_code) THEN
    RAISE EXCEPTION '시스템 %이(가) 없습니다', NEW.system_code
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'batches_system_fk';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER batches_system_exists BEFORE INSERT OR UPDATE OF system_code ON intake.batches FOR EACH ROW EXECUTE FUNCTION intake.batches_system_exists();--> statement-breakpoint
CREATE FUNCTION catalog.systems_code_batch_kept() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM intake.system_code_lock(OLD.code);
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.code = OLD.code THEN RETURN NEW; END IF;
    PERFORM intake.system_code_lock(OLD.code, NEW.code);
    IF EXISTS (SELECT 1 FROM intake.batches b WHERE b.system_code = OLD.code) THEN
      RAISE EXCEPTION '가져오기 묶음이 있는 시스템 %의 코드는 바꿀 수 없습니다', OLD.code
        USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'batches_system_fk';
    END IF;
  ELSE
    PERFORM intake.system_code_lock(NEW.code);
  END IF;
  IF EXISTS (SELECT 1 FROM intake.batches b WHERE b.system_code = NEW.code) THEN
    RAISE EXCEPTION '영구 삭제한 시스템의 가져오기 묶음이 코드 %을(를) 쓰고 있습니다', NEW.code
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'systems_code_batch_kept';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER systems_code_batch_kept BEFORE INSERT OR UPDATE OF code OR DELETE ON catalog.systems FOR EACH ROW EXECUTE FUNCTION catalog.systems_code_batch_kept();--> statement-breakpoint
CREATE FUNCTION catalog.areas_delete_is_off() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND NOT NEW.off THEN
    NEW.off := true;
    NEW.off_at := coalesce(NEW.off_at, NEW.deleted_at);
    NEW.off_by := coalesce(NEW.off_by, NEW.deleted_by);
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER areas_delete_is_off BEFORE INSERT OR UPDATE ON catalog.areas FOR EACH ROW EXECUTE FUNCTION catalog.areas_delete_is_off();
