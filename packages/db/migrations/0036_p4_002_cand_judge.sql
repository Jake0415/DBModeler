-- T-P4-002 MD-42(모델링 중 후보 등록 — 등록 뒤 그 속성 판정 W-UNREG → W-CAND · 판정 투영 cand). 판정(worker judge)은 후보 단어를 입력으로 쓰지만
-- 후보 표가 바뀌어도 판정 세대가 오르지 않아 다시 판정하지 않았다. 지우거나 바꾸는 것 없음 — 함수 하나 · 트리거 둘을 더한다(D-126 조정자 허락).
-- 후보(dict.candidates — word · term)가 생기거나 · 닫히거나 · 이름이 바뀌면 사전 세대(dict)를 올리고 그 이름 키를 바뀐 참조로 남긴다
-- (미등록 단어 · 용어는 판정 역참조가 이름 키로만 걸린다 — 0013 judge_touch와 같은 키).
-- 되돌리기: DROP TRIGGER judge_touch_cand ON dict.candidates; DROP TRIGGER judge_touch_cand_truncate ON dict.candidates; DROP FUNCTION model.judge_touch_cand();
CREATE FUNCTION model.judge_touch_cand() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, model AS $$
DECLARE
  g bigint := model.judge_bump('dict');
BEGIN
  IF TG_LEVEL = 'STATEMENT' THEN
    INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES ('dict', g, 'word', '*'), ('dict', g, 'term', '*') ON CONFLICT DO NOTHING;
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES ('dict', g, OLD.kind, model.judge_name_key(OLD.name)) ON CONFLICT DO NOTHING;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO model.judge_dirty (kind, gen, ref_kind, ref_key) VALUES ('dict', g, NEW.kind, model.judge_name_key(NEW.name)) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER judge_touch_cand AFTER INSERT OR DELETE OR UPDATE OF name, kind, closed, doc_id ON dict.candidates FOR EACH ROW EXECUTE FUNCTION model.judge_touch_cand();--> statement-breakpoint
CREATE TRIGGER judge_touch_cand_truncate AFTER TRUNCATE ON dict.candidates FOR EACH STATEMENT EXECUTE FUNCTION model.judge_touch_cand();--> statement-breakpoint
REVOKE ALL ON FUNCTION model.judge_touch_cand() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
