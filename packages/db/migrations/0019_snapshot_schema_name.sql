-- T-P2-G6F18 제출 사본의 스키마 이름(BH-ddl-027 — 목업 model.html 1524줄 sysAt.schema): 사본 기준 DDL은 제출 당시 스키마를 쓴다. null(이 마이그레이션 이전 사본 · legacy)이면 지금 시스템 스키마.
-- 지우는 변경 없음 — 칸 하나(null 허용) + 빈 이름 막는 제약만 더한다. 기존 행은 null로 남는다(채우지 않음). 권한은 표 단위 그대로(새 GRANT 없음).
-- 되돌리기(칸 · 제약만 걷어 낸다 — 사본 행은 그대로):
--   ALTER TABLE "model"."snapshots" DROP CONSTRAINT "snapshots_schema_name_ck";
--   ALTER TABLE "model"."snapshots" DROP COLUMN "schema_name";
ALTER TABLE "model"."snapshots" ADD COLUMN "schema_name" text;--> statement-breakpoint
ALTER TABLE "model"."snapshots" ADD CONSTRAINT "snapshots_schema_name_ck" CHECK ("model"."snapshots"."schema_name" is null or length(btrim("model"."snapshots"."schema_name")) > 0);
