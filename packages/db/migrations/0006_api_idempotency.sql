CREATE SCHEMA "api";
--> statement-breakpoint
CREATE TABLE "api"."idempotency_keys" (
	"user_id" text NOT NULL,
	"operation_id" text NOT NULL,
	"key" text NOT NULL,
	"fingerprint" text NOT NULL,
	"claim_token" text NOT NULL,
	"state" text DEFAULT 'processing' NOT NULL,
	"resp_status" integer,
	"resp_body" jsonb,
	"resp_headers" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY("user_id","operation_id","key"),
	CONSTRAINT "idempotency_keys_key_len" CHECK (char_length("api"."idempotency_keys"."key") between 1 and 128),
	CONSTRAINT "idempotency_keys_state" CHECK ("api"."idempotency_keys"."state" in ('processing', 'done')),
	CONSTRAINT "idempotency_keys_done_resp" CHECK ("api"."idempotency_keys"."state" <> 'done' or "api"."idempotency_keys"."resp_status" is not null)
);
--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_idx" ON "api"."idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
-- 권한(T-P2-011): 앱 계정만 — 처리 중 차지(INSERT) · 판정(SELECT) · 끝남 기록 · 다시 차지(UPDATE) · 실패 행 해제 · 만료 정리(DELETE).
--   읽기 전용(neodb_ro) · 백업 계정에는 주지 않는다 — 응답 본문(업무 값)을 담는 임시 표이고 감리 · 조회 대상이 아니다.
REVOKE ALL ON SCHEMA api FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA api TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON api.idempotency_keys TO neodb_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA api GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO neodb_app;
