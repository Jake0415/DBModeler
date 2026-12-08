-- T-P2-406k(D-053) 작업본 시점 목록 · 되돌리기 계약: ① ydoc_checkpoints.stats(엔터티 · 속성 · 관계 수 — 목록에서 시점마다 상태를 풀지 않도록 collab이 체크포인트를 쓸 때 채움)
-- ② change_batches.request_key + 부분 고유 색인(작업본 되돌리기 멱등 재응답 근거 — @neodb/rules checkpointRestoreRequestKey). 둘 다 null 허용 추가 — 기존 행은 null 그대로, 데이터를 지우거나 고치지 않는다.
-- 권한: 0007 표 단위 GRANT(neodb_app SELECT · INSERT, neodb_ro SELECT)가 새 열에 그대로 적용된다. 칸 UPDATE GRANT는 더하지 않는다(넣을 때만 쓴다).
ALTER TABLE "model"."change_batches" ADD COLUMN "request_key" text;--> statement-breakpoint
ALTER TABLE "model"."ydoc_checkpoints" ADD COLUMN "stats" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "change_batches_request_key_uq" ON "model"."change_batches" USING btree ("request_key") WHERE "model"."change_batches"."request_key" is not null;--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_request_key_ck" CHECK ("model"."change_batches"."request_key" is null or char_length("model"."change_batches"."request_key") between 1 and 300);--> statement-breakpoint
ALTER TABLE "model"."ydoc_checkpoints" ADD CONSTRAINT "ydoc_checkpoints_stats_ck" CHECK ("model"."ydoc_checkpoints"."stats" is null or jsonb_typeof("model"."ydoc_checkpoints"."stats") = 'object');