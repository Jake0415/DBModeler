-- T-P3-004 결재 · 산출물 계약 보강. 지우는 변경 없음(행 · 칸 그대로 — 제약 하나를 같은 이름으로 DROP · ADD, 제약 하나를 트리거로 바꿈, 색인 하나 · NULL 허용 열 하나 추가).
-- ① doc_history_act_ck에 undo(처리 [실행 취소] 이력 — BH-approvals-132 · F-690). 허용 값을 넓히기만 — 기존 행은 모두 새 제약을 만족.
-- ② doc_items_item_idx (kind, item_id) WHERE item_id is not null — 항목별 변경 내역 · 그 항목의 진행 중 신청 찾기(F-366).
-- ③ exports_erd_meta_ck 조임(F-1014 · TP3501-05 · TP3004-03): 표 CHECK를 지우고 트리거 outputs.exports_erd_meta로 검사한다.
--    표 CHECK는 OLD를 볼 수 없어, 0024 기간에 메타가 들어간 진행 중 ERD 행의 nonce 갱신 · 실패 전환까지 막는다(NOT VALID여도 갱신 행은 검사됨).
--    트리거 규칙(@neodb/db ERD_RENDER_META_TYPES_DB와 같은 칸 · 형식):
--      · 완료(done) ERD로 넣거나 바꾸는 행 = 필수 칸이 모두 맞는 JSON 객체 · 쪽 수 1 이상(기존 메타를 그대로 두고 완료로 바꿔도 검사)
--      · 그 밖 행 = 새 메타를 쓸 수 없다(INSERT는 비어 있어야, UPDATE는 비우거나 기존 값 그대로 — 기존 메타를 그대로 둔 nonce 갱신 · 실패 전환은 통과)
--      · 이미 끝난 행(done · failed)의 갱신은 판단하지 않는다(exports_guard가 막는다 — 오류 코드도 guard 것 그대로)
--    오류 모양은 CHECK 위반과 같다(23514 · 제약 이름 exports_erd_meta_ck — 0024 exports_reason_len과 같은 방식).
-- ④ appr.doc_history.op_id uuid(NULL 허용 · 기본값 없음 — 기존 행은 NULL) — 처리 id(TP3004-R1-02): 반려 표시 + 승인을 한 처리로 남긴 행이 같은 값.
--    실행 취소는 되돌릴 승인과 같은 op_id · 같은 사람 · 같은 단계의 reject_items만 복원한다(따로 끝낸 반려 · NULL은 유지).
-- 되돌리기(제약 · 트리거 · 색인만 — 행은 지우지 않는다. NOT VALID라 이미 쌓인 undo 행은 남고 새로 넣는 것만 막힌다.
--   op_id 열은 남겨 둔다 — 열을 지우면 처리 묶음이 사라진다):
--   ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";
--   ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'submit')) NOT VALID;
--   DROP INDEX "appr"."doc_items_item_idx";
--   DROP TRIGGER exports_erd_meta ON outputs.exports; DROP FUNCTION outputs.exports_erd_meta();
--   ALTER TABLE "outputs"."exports" ADD CONSTRAINT "exports_erd_meta_ck" CHECK ("outputs"."exports"."kind" <> 'erd' or "outputs"."exports"."status" <> 'done' or "outputs"."exports"."render_meta" is not null) NOT VALID;
ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";--> statement-breakpoint
ALTER TABLE "outputs"."exports" DROP CONSTRAINT "exports_erd_meta_ck";--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD COLUMN "op_id" uuid;--> statement-breakpoint
CREATE INDEX "doc_items_item_idx" ON "appr"."doc_items" USING btree ("kind","item_id") WHERE "appr"."doc_items"."item_id" is not null;--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'undo', 'submit'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION outputs.exports_erd_meta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  m jsonb := NEW.render_meta;
  ok boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- 끝난 행은 exports_guard 몫
    IF OLD.status IN ('done', 'failed') THEN
      RETURN NEW;
    END IF;
    -- 완료 전환이 아니고 메타를 그대로 두면 통과(0024 기간 진행 중 행의 nonce 갱신 · 실패 전환)
    IF NOT (NEW.kind = 'erd' AND NEW.status = 'done') AND NEW.render_meta IS NOT DISTINCT FROM OLD.render_meta THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.kind = 'erd' AND NEW.status = 'done' THEN
    ok := coalesce(
      jsonb_typeof(m) = 'object'
      AND m ?& array['pages', 'paper', 'orient', 'widthMm', 'heightMm', 'widthPx', 'heightPx', 'rendererVer']
      AND jsonb_typeof(m->'pages') in ('number')
      AND jsonb_typeof(m->'paper') in ('string')
      AND jsonb_typeof(m->'orient') in ('string')
      AND jsonb_typeof(m->'widthMm') in ('number')
      AND jsonb_typeof(m->'heightMm') in ('number')
      AND jsonb_typeof(m->'widthPx') in ('number', 'null')
      AND jsonb_typeof(m->'heightPx') in ('number', 'null')
      AND jsonb_typeof(m->'rendererVer') in ('number')
      AND CASE WHEN jsonb_typeof(m->'pages') = 'number' THEN (m->>'pages')::numeric >= 1 ELSE false END,
      false);
  ELSE
    ok := m IS NULL;
  END IF;
  IF NOT ok THEN
    RAISE EXCEPTION 'ERD 렌더 메타가 맞지 않습니다(%, 종류 %, 상태 %)', NEW.id, NEW.kind, NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'exports_erd_meta_ck', TABLE = 'exports', SCHEMA = 'outputs';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION outputs.exports_erd_meta() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
CREATE TRIGGER exports_erd_meta BEFORE INSERT OR UPDATE ON outputs.exports FOR EACH ROW EXECUTE FUNCTION outputs.exports_erd_meta();
