-- T-P3-011 모델 · 판정 계약 보강. 지우는 변경 없음 — 표 하나 · 칸 둘 · 색인을 더하고, 검사 제약 하나는 값을 늘려 다시 만들고, 함수 하나는 같은 모양으로 고친다.
-- ① model.phys_bases — 물리 반영 기준 스냅샷(F-689 · F-454 · F-481)
-- ② model.change_batches 종류에 purge(지운 항목 완전히 지우기 — F-529)
-- ③ model.judge_refs · judge_gone에 ent_id + attr_idx (엔터티, 속성) 유일 색인 — 판정 투영 열쇠를 (엔터티, 속성)으로 바꿀 준비(F-776). 기본 키는 그대로(worker · judge-store와 함께 014 뒤)
-- ④ audit.ensure_events_partition — 겹친 호출의 두 번째가 ‘already exists’로 실패하던 것(F-1085)
-- 되돌리기: ① DROP TABLE "model"."phys_bases"(쓰는 문서가 있으면 물리 기준을 잃는다 — 쓰기 전에만) ② purge 행이 없을 때만 예전 목록으로 제약을 다시 만든다
--   ③ DROP INDEX "model"."attr_idx_ent_uq", "model"."judge_refs_ent_idx"(칸은 남겨 둔다 — 쓰지 않으면 null) ④ 0001 본문으로 CREATE OR REPLACE(아래 SECURITY DEFINER · SET 절은 그대로 둔다)
CREATE TABLE "model"."phys_bases" (
	"area_id" uuid NOT NULL,
	"hash" text NOT NULL,
	"ver" integer NOT NULL,
	"body" jsonb NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phys_bases_pkey" PRIMARY KEY("area_id","hash"),
	CONSTRAINT "phys_bases_hash_ck" CHECK ("model"."phys_bases"."hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "phys_bases_ver_ck" CHECK ("model"."phys_bases"."ver" >= 1),
	CONSTRAINT "phys_bases_body_ck" CHECK (jsonb_typeof("model"."phys_bases"."body") = 'object')
);
--> statement-breakpoint
ALTER TABLE "model"."change_batches" DROP CONSTRAINT "change_batches_kind_ck";--> statement-breakpoint
ALTER TABLE "model"."judge_gone" ADD COLUMN "ent_id" text;--> statement-breakpoint
ALTER TABLE "model"."judge_refs" ADD COLUMN "ent_id" text;--> statement-breakpoint
ALTER TABLE "model"."phys_bases" ADD CONSTRAINT "phys_bases_area_fk" FOREIGN KEY ("area_id") REFERENCES "catalog"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phys_bases_at_idx" ON "model"."phys_bases" USING btree ("area_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "attr_idx_ent_uq" ON "model"."attr_idx" USING btree ("area_id","ver","ent_id","item_id");--> statement-breakpoint
CREATE INDEX "judge_refs_ent_idx" ON "model"."judge_refs" USING btree ("area_id","ver","ent_id","item_id");--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_kind_ck" CHECK ("model"."change_batches"."kind" in ('import_excel', 'import_ddl', 'bulk', 'restore', 'purge'));--> statement-breakpoint
-- ① 권한 — 추가만 하는 표(0013 방식): 앱 SELECT · INSERT, 읽기 전용 SELECT, 백업 없음
REVOKE ALL ON model.phys_bases FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON model.phys_bases TO neodb_app;--> statement-breakpoint
GRANT SELECT ON model.phys_bases TO neodb_ro;--> statement-breakpoint
-- ③ 옛 행 채우기 — 속성 참조 = 투영 행의 엔터티, 엔터티 참조 = 자기 id. 투영 행이 없는 참조 · 묘비는 모르므로 null(다음 재구축 때 새로 쓴다)
UPDATE model.judge_refs r SET ent_id = a.ent_id FROM model.attr_idx a WHERE a.area_id = r.area_id AND a.ver = r.ver AND a.item_id = r.item_id;--> statement-breakpoint
UPDATE model.judge_refs r SET ent_id = e.item_id FROM model.entity_idx e WHERE e.area_id = r.area_id AND e.ver = r.ver AND e.item_id = r.item_id AND r.ent_id IS NULL;--> statement-breakpoint
-- ④ 첫 확인이 ‘없음’을 시스템 카탈로그 캐시에 남기면, 자문 잠금을 기다린 뒤의 두 번째 확인이 그 낡은 답을 볼 수 있다(자문 잠금은 캐시를 새로 고치지 않는다).
--    그때 CREATE TABLE이 내는 duplicate_table을 ‘이미 있음’(NULL)으로 끝낸다. CREATE OR REPLACE는 SECURITY DEFINER · SET을 지우므로 0002 값을 다시 적는다(소유 · 실행 권한은 유지된다).
CREATE OR REPLACE FUNCTION "audit"."ensure_events_partition"(p_at timestamp with time zone) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, audit, pg_temp AS $$
DECLARE
	v_month timestamp := date_trunc('month', p_at AT TIME ZONE 'UTC');
	v_name text := to_char(v_month, '"events_y"YYYY"m"MM');
	v_fmt constant text := 'YYYY-MM-DD HH24:MI:SS"+00"';
BEGIN
	IF p_at IS NULL THEN
		RAISE EXCEPTION 'audit.ensure_events_partition: 시각이 비어 있습니다';
	END IF;
	IF to_regclass(format('audit.%I', v_name)) IS NOT NULL THEN
		RETURN NULL;
	END IF;
	PERFORM pg_advisory_xact_lock(hashtext('audit.events partition'));
	IF to_regclass(format('audit.%I', v_name)) IS NOT NULL THEN
		RETURN NULL;
	END IF;
	BEGIN
		EXECUTE format('CREATE TABLE audit.%I PARTITION OF audit.events FOR VALUES FROM (%L) TO (%L)',
			v_name, to_char(v_month, v_fmt), to_char(v_month + interval '1 month', v_fmt));
	EXCEPTION WHEN duplicate_table THEN
		RETURN NULL;
	END;
	RETURN v_name;
END
$$;
