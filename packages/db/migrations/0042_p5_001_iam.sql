-- T-P5-001 계정 중지 사유(F-1507) — iam.users에 stop_why · stopped_at · stopped_by 칸과 사유 길이 제약만 더한다.
-- 데이터를 지우는 변경 없음: 기존 행은 그대로(예전에 중지된 행은 사유가 비어 있다 — 화면은 ‘사용 중지’만). 앱 계정 권한은 0002의 iam 표 전체 권한을 그대로 쓴다.
ALTER TABLE "iam"."users" ADD COLUMN "stop_why" text;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD COLUMN "stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD COLUMN "stopped_by" text;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD CONSTRAINT "users_stop_why_ck" CHECK ("iam"."users"."stop_why" is null or char_length(btrim("iam"."users"."stop_why")) between 1 and 200);