-- T-P2-602a 확정 신청 재검사 계약 — ① 스냅샷 검수 기준 판(model.snapshots.check_ver) ② F-379 묶음 외래 키 3곳을 (area_id, ver, id) 복합 참조로.
-- 데이터를 지우는 변경 없음 — 칸 · 제약 추가, 외래 키 3곳은 같은 이름으로 DROP · ADD(참조 범위를 같은 영역 · 버전으로 좁히기만).
-- ① check_ver: 재검사(rules.modelCheck)가 신청 때 검수 기준 판으로 고정(작업 목록 162행) — 승인 재검사(§13.3)가 그 판으로 다시 계산.
--    칸 추가만이라 불변 트리거(snapshots_immutable — UPDATE · DELETE · TRUNCATE만 막음)와 충돌하지 않는다. 기존 행은 0009가 채운 legacy(null 허용)뿐 —
--    submit 행은 602(확정 신청)가 처음 쓴다. 앱 계정 권한은 0009의 표 단위 SELECT · INSERT가 새 칸도 덮는다.
-- ② F-379: change_batches(area_id, ver, id) 고유를 먼저 두고, undone_by · item_changes.batch_id · ydoc_updates.batch_id가 같은 (영역, 버전)의 묶음만 가리키게.
--    묶음 칸이 null이면 MATCH SIMPLE이라 검사하지 않는다(기존 동작 그대로). 기존 행이 다른 영역 묶음을 가리키면 ADD가 실패한다 — 데이터가 생기기 전에 적용(followups F-379).
-- 1) drizzle 생성분(npm run db:generate) — 고유 제약을 외래 키보다 먼저 두도록 순서만 옮김
ALTER TABLE "model"."change_batches" DROP CONSTRAINT "change_batches_undone_by_fk";
--> statement-breakpoint
ALTER TABLE "model"."item_changes" DROP CONSTRAINT "item_changes_batch_fk";
--> statement-breakpoint
ALTER TABLE "model"."ydoc_updates" DROP CONSTRAINT "ydoc_updates_batch_fk";
--> statement-breakpoint
ALTER TABLE "model"."snapshots" ADD COLUMN "check_ver" integer;--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_id_area_ver_uq" UNIQUE("area_id","ver","id");--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_undone_by_fk" FOREIGN KEY ("area_id","ver","undone_by") REFERENCES "model"."change_batches"("area_id","ver","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."item_changes" ADD CONSTRAINT "item_changes_batch_fk" FOREIGN KEY ("area_id","ver","batch_id") REFERENCES "model"."change_batches"("area_id","ver","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."ydoc_updates" ADD CONSTRAINT "ydoc_updates_batch_fk" FOREIGN KEY ("area_id","ver","batch_id") REFERENCES "model"."change_batches"("area_id","ver","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model"."snapshots" ADD CONSTRAINT "snapshots_check_ver_ck" CHECK (("model"."snapshots"."check_ver" is null or "model"."snapshots"."check_ver" >= 1) and ("model"."snapshots"."origin" <> 'submit' or "model"."snapshots"."check_ver" is not null));--> statement-breakpoint
COMMENT ON COLUMN "model"."snapshots"."check_ver" IS '재검사에 쓴 검수 기준 판(CheckPolicy.ver) — submit이면 1 이상 필수, legacy는 null (T-P2-602a)';
