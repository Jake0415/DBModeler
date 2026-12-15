-- T-P5-402 W2 계약(33-w2-mockup §3-1 · §3-4 · §3-5 · D-159 ⑧ · ⑪) — 칸 둘 · 값 목록 하나를 넓히고 반영 순번 트리거를 더한다(데이터를 지우는 변경 없음, 기존 행은 그대로 검사를 통과한다).
-- catalog.system_columns.excl_types: 시스템 컬럼 ‘제외할 테이블 유형’(external · virtual · retired 부분집합, 빈 배열 = 제외 없음 — 기존 한 행은 기본값 '{}').
-- appr.doc_items.applied_seq: 사전 항목 반영 순번(같은 반영 시각이면 작은 것이 먼저 — 시점 비교 dictCompare). 항목이 applied가 되는 순간 트리거가 시퀀스에서 매긴다(앱은 쓰지 않는다).
-- outbox.events.topic: 'model.lib_changed'(공통 엔터티 원본 새 확정본 알림 — RP-R03).
-- 되돌리기: model.lib_changed 행이 없을 때만 — 트리거 doc_items_apply_seq · 함수 appr.doc_items_apply_seq · 시퀀스 appr.dict_apply_seq를 지우고,
--   doc_items_applied_seq_ck · doc_items_applied_seq_uq · applied_seq 칸 · system_columns_excl_ck · excl_types 칸을 지우고, events_topic_ck를 0044까지의 목록으로 되돌린다.
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "catalog"."system_columns" ADD COLUMN "excl_types" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD COLUMN "applied_seq" bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "doc_items_applied_seq_uq" ON "appr"."doc_items" USING btree ("applied_seq") WHERE "appr"."doc_items"."applied_seq" is not null;--> statement-breakpoint
ALTER TABLE "catalog"."system_columns" ADD CONSTRAINT "system_columns_excl_ck" CHECK ("catalog"."system_columns"."excl_types" <@ array['external', 'virtual', 'retired']::text[] and array_position("catalog"."system_columns"."excl_types", null) is null);--> statement-breakpoint
ALTER TABLE "appr"."doc_items" ADD CONSTRAINT "doc_items_applied_seq_ck" CHECK (("appr"."doc_items"."applied_seq" is null) or "appr"."doc_items"."status" = 'applied');--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed'));--> statement-breakpoint

-- (손으로 더함) ① 반영 순번 시퀀스 — 앱 계정은 0015의 appr 기본 권한(USAGE, SELECT ON SEQUENCES)으로 트리거 안에서 nextval을 부른다
CREATE SEQUENCE "appr"."dict_apply_seq" AS bigint START WITH 1;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "appr"."dict_apply_seq" TO neodb_app;--> statement-breakpoint

-- ② 이미 반영된 항목에 순번을 채운다(빈 칸만 — 반영 시각 · 문서 · 문서 안 순서 순, 지우는 데이터 없음)
UPDATE "appr"."doc_items" di SET "applied_seq" = o.n
  FROM (SELECT x.doc_id, x.key, nextval('appr.dict_apply_seq') AS n
          FROM (SELECT i.doc_id, i.key FROM "appr"."doc_items" i JOIN "appr"."documents" d ON d.id = i.doc_id
                 WHERE i.status = 'applied' AND i.applied_seq IS NULL
                 ORDER BY d.done_at NULLS LAST, i.doc_id, i.seq, i.key) x) o
 WHERE di.doc_id = o.doc_id AND di.key = o.key;--> statement-breakpoint

-- ③ 항목이 applied가 되는 순간(넣을 때 바로 applied 포함) 순번을 매긴다. 이미 매긴 순번은 바꾸지 않는다(다시 저장해도 그대로)
CREATE FUNCTION appr.doc_items_apply_seq() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.status = 'applied' THEN
    IF TG_OP = 'UPDATE' AND OLD.applied_seq IS NOT NULL THEN
      NEW.applied_seq := OLD.applied_seq;
    ELSIF NEW.applied_seq IS NULL OR TG_OP = 'INSERT' THEN
      NEW.applied_seq := nextval('appr.dict_apply_seq');
    END IF;
  ELSE
    NEW.applied_seq := NULL;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER doc_items_apply_seq BEFORE INSERT OR UPDATE ON appr.doc_items FOR EACH ROW EXECUTE FUNCTION appr.doc_items_apply_seq();--> statement-breakpoint
REVOKE ALL ON FUNCTION appr.doc_items_apply_seq() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
