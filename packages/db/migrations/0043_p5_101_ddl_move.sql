-- T-P5-101 DDL 가져오기 · 엔터티 영역 이동 — 값 목록을 넓히고 칸 하나를 더한다(데이터를 지우는 변경 없음, 기존 행은 그대로 검사를 통과한다).
-- intake.batches: kind에 'ddl' · 방언 칸 dbms(엑셀 묶음은 null, ddl 묶음은 필수 — 4종). model.change_batches: kind에 'move'(원본 · 대상 영역에 한 행씩).
-- 앱 계정 권한은 0008 · 0007의 표 단위 권한을 그대로 쓴다(새 칸에도 적용).
-- 되돌리기: ddl · move 행이 없을 때만 — batches_dbms_ck · dbms 칸을 지우고 두 kind 검사를 0028 · 0008 목록으로 되돌린다.
ALTER TABLE "model"."change_batches" DROP CONSTRAINT "change_batches_kind_ck";--> statement-breakpoint
ALTER TABLE "intake"."batches" DROP CONSTRAINT "batches_kind_ck";--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD COLUMN "dbms" text;--> statement-breakpoint
ALTER TABLE "model"."change_batches" ADD CONSTRAINT "change_batches_kind_ck" CHECK ("model"."change_batches"."kind" in ('import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move'));--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_dbms_ck" CHECK (("intake"."batches"."dbms" is null or "intake"."batches"."dbms" in ('Oracle', 'Tibero', 'PostgreSQL', 'MySQL')) and ("intake"."batches"."kind" <> 'ddl' or "intake"."batches"."dbms" is not null));--> statement-breakpoint
ALTER TABLE "intake"."batches" ADD CONSTRAINT "batches_kind_ck" CHECK ("intake"."batches"."kind" in ('model_def', 'ddl'));