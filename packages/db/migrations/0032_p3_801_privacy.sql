-- T-P3-801 도메인 개인정보 구분 · 법정 근거(R5 · D-111). 지우는 변경 없음 — 열 둘 · 제약 둘 · 트리거 하나를 더하고, 옛 열(personal · protect_level · encrypted · encrypt_method)은 값까지 그대로 둔다.
--   옮기기(D-111 5): 개인정보 = 예 → 일반(보호등급이 ‘민감정보’면 민감, ‘고유식별정보’면 고유식별). 바뀐 도메인은 기존 트리거(judge_touch_update)로 한 번 다시 판정된다.
-- 되돌리기: 트리거 dict.domains_privacy_sync와 같은 이름의 함수 DROP → 제약 domains_privacy_ck · domains_privacy_basis_ck DROP → 열 privacy_kind · privacy_basis DROP.
--   옛 열이 남아 있어 예전 동작(개인정보 예 · 아니오)으로 돌아간다. 새로 정한 구분(고유식별 · 민감)과 근거는 잃는다.
ALTER TABLE "dict"."domains" ADD COLUMN "privacy_kind" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD COLUMN "privacy_basis" text;--> statement-breakpoint
UPDATE "dict"."domains" SET "privacy_kind" = CASE btrim("protect_level") WHEN '민감정보' THEN 'sensitive' WHEN '고유식별정보' THEN 'unique' ELSE 'general' END WHERE "personal";--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_privacy_ck" CHECK ("dict"."domains"."privacy_kind" in ('none', 'general', 'unique', 'sensitive') and "dict"."domains"."personal" = ("dict"."domains"."privacy_kind" <> 'none'));--> statement-breakpoint
ALTER TABLE "dict"."domains" ADD CONSTRAINT "domains_privacy_basis_ck" CHECK (char_length("dict"."domains"."privacy_basis") between 1 and 500);--> statement-breakpoint

-- 옛 칸(personal · protect_level)과 새 칸(privacy_kind) 맞추기 — 새 칸을 바꿨으면 새 칸이, 옛 칸만 바꿨으면(옛 화면 · 서버) 옛 칸이 기준. 구분이 없으면 근거도 비운다.
--   보호등급이 뜻하는 구분이 실제로 바뀔 때만 따라간다(같은 값을 다시 저장하면 새 구분을 지킨다). 등급을 지우는 쪽은 그 등급에서 온 구분만 일반으로 낮추고, 새로 정한 다른 구분은 낮추지 않는다
CREATE FUNCTION dict.domains_privacy_sync() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, dict AS $$
DECLARE
  old_kind text := 'none';
  lvl text := CASE btrim(NEW.protect_level) WHEN '민감정보' THEN 'sensitive' WHEN '고유식별정보' THEN 'unique' ELSE 'general' END;
  old_lvl text := lvl;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_kind := OLD.privacy_kind;
    old_lvl := CASE btrim(OLD.protect_level) WHEN '민감정보' THEN 'sensitive' WHEN '고유식별정보' THEN 'unique' ELSE 'general' END;
  END IF;
  IF NEW.privacy_kind <> old_kind THEN
    NEW.personal := NEW.privacy_kind <> 'none';
  ELSIF NEW.personal <> (NEW.privacy_kind <> 'none') THEN
    NEW.privacy_kind := CASE WHEN NEW.personal THEN lvl ELSE 'none' END;
  ELSIF NEW.personal AND lvl <> old_lvl AND (lvl <> 'general' OR NEW.privacy_kind = old_lvl) THEN
    NEW.privacy_kind := lvl;
  END IF;
  NEW.privacy_basis := CASE WHEN NEW.privacy_kind <> 'none' THEN nullif(btrim(NEW.privacy_basis), '') END;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER domains_privacy_sync BEFORE INSERT OR UPDATE ON dict.domains FOR EACH ROW EXECUTE FUNCTION dict.domains_privacy_sync();--> statement-breakpoint
REVOKE ALL ON FUNCTION dict.domains_privacy_sync() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
