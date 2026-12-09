-- T-P2-G6F12 작성 상태(FB-3): 모델 버전 행에 ‘작업 전 · 작업 중 · 작업 완료’ 기록 칸을 더한다(목업 app.js 703 ~ 719 workState · workSet · model.html 327 ~ 344).
-- 지우는 변경 없음 — 칸 다섯 개 + 제약 하나만 더한다. 기존 행은 비어 있다(work_st null · work_rev 0 = 기록 없음 → 화면이 엔터티 수로 ‘작업 중 / 작업 전’을 추정).
-- 값은 doing · done만(작업 전은 기록하지 않는다). work_rev는 버전 rev와 따로 — 작성 상태가 바뀔 때마다 + 1(PUT …/work expectRev). 권한은 표 단위 그대로(새 GRANT 없음).
-- 되돌리기(칸 · 제약만 걷어 낸다 — 버전 행은 그대로, 작성 상태 기록은 사라진다):
--   ALTER TABLE "model"."model_versions" DROP CONSTRAINT "model_versions_work_ck";
--   ALTER TABLE "model"."model_versions" DROP COLUMN "work_st", DROP COLUMN "work_rev", DROP COLUMN "work_start_at", DROP COLUMN "work_done_at", DROP COLUMN "work_done_by";
ALTER TABLE "model"."model_versions" ADD COLUMN "work_st" text;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "work_rev" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "work_start_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "work_done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD COLUMN "work_done_by" text;--> statement-breakpoint
ALTER TABLE "model"."model_versions" ADD CONSTRAINT "model_versions_work_ck" CHECK (("model"."model_versions"."work_st" is null and "model"."model_versions"."work_rev" = 0 and "model"."model_versions"."work_start_at" is null and "model"."model_versions"."work_done_at" is null and "model"."model_versions"."work_done_by" is null)
        or ("model"."model_versions"."work_st" is not null and "model"."model_versions"."work_st" in ('doing', 'done') and "model"."model_versions"."work_rev" >= 1 and "model"."model_versions"."work_start_at" is not null
          and ("model"."model_versions"."work_st" = 'done') = ("model"."model_versions"."work_done_at" is not null) and ("model"."model_versions"."work_st" = 'done') = ("model"."model_versions"."work_done_by" is not null)
          and ("model"."model_versions"."work_done_by" is null or length(btrim("model"."model_versions"."work_done_by")) > 0) and ("model"."model_versions"."work_done_at" is null or "model"."model_versions"."work_done_at" >= "model"."model_versions"."work_start_at")));