CREATE TABLE "notify"."mails" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"biz_key" text NOT NULL,
	"topic" text NOT NULL,
	"to_user" text NOT NULL,
	"to_addr" text NOT NULL,
	"subject" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	CONSTRAINT "mails_topic_ck" CHECK ("notify"."mails"."topic" in ('appr.line', 'admin.confirm', 'test')),
	CONSTRAINT "mails_status_ck" CHECK ("notify"."mails"."status" in ('queued', 'sent', 'failed') and ("notify"."mails"."status" = 'sent') = ("notify"."mails"."sent_at" is not null) and ("notify"."mails"."status" = 'failed') = ("notify"."mails"."failed_at" is not null)),
	CONSTRAINT "mails_attempts_ck" CHECK ("notify"."mails"."attempts" >= 0),
	CONSTRAINT "mails_len_ck" CHECK (char_length("notify"."mails"."biz_key") between 1 and 200 and char_length("notify"."mails"."subject") between 1 and 200 and char_length("notify"."mails"."to_addr") between 3 and 254 and char_length(coalesce("notify"."mails"."last_error", '')) <= 500)
);
--> statement-breakpoint
CREATE TABLE "org"."mail" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"host" text,
	"port" integer,
	"security" text,
	"from_addr" text,
	"username" text,
	"password_ref" text,
	"rev" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "mail_one_row_ck" CHECK ("org"."mail"."id" = 1),
	CONSTRAINT "mail_on_ck" CHECK (("org"."mail"."host" is null) = ("org"."mail"."port" is null) and ("org"."mail"."host" is null) = ("org"."mail"."security" is null) and ("org"."mail"."host" is null) = ("org"."mail"."from_addr" is null)),
	CONSTRAINT "mail_port_ck" CHECK ("org"."mail"."port" is null or "org"."mail"."port" between 1 and 65535),
	CONSTRAINT "mail_security_ck" CHECK ("org"."mail"."security" is null or "org"."mail"."security" in ('none', 'starttls', 'tls')),
	CONSTRAINT "mail_len_ck" CHECK (char_length(coalesce("org"."mail"."host", '')) <= 253 and char_length(coalesce("org"."mail"."from_addr", '')) <= 254 and char_length(coalesce("org"."mail"."username", '')) <= 128),
	CONSTRAINT "mail_password_ref_ck" CHECK ("org"."mail"."password_ref" is null or (("org"."mail"."password_ref" ~ '^file:/[A-Za-z0-9._/-]+$' or "org"."mail"."password_ref" ~ '^env:[A-Z][A-Z0-9_]{0,63}$') and position('/..' in "org"."mail"."password_ref") = 0 and char_length("org"."mail"."password_ref") <= 300))
);
--> statement-breakpoint
CREATE TABLE "iam"."auth_policy" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"mode" text DEFAULT 'local' NOT NULL,
	"sso_protocol" text,
	"sso_entry_url" text,
	"sso_issuer" text,
	"sso_client_id" text,
	"sso_sp_entity_id" text,
	"sso_cert_ref" text,
	"sso_client_secret_ref" text,
	"sso_id_claim" text,
	"pw_days" integer DEFAULT 90 NOT NULL,
	"idle_min" integer DEFAULT 30 NOT NULL,
	"warn_min" integer DEFAULT 5 NOT NULL,
	"break_glass_nets" text[] DEFAULT '{}'::text[] NOT NULL,
	"rev" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "auth_policy_one_row_ck" CHECK ("iam"."auth_policy"."id" = 1),
	CONSTRAINT "auth_policy_mode_ck" CHECK ("iam"."auth_policy"."mode" in ('local', 'both', 'sso')),
	CONSTRAINT "auth_policy_protocol_ck" CHECK ("iam"."auth_policy"."sso_protocol" is null or "iam"."auth_policy"."sso_protocol" in ('saml', 'oidc')),
	CONSTRAINT "auth_policy_sso_ck" CHECK ("iam"."auth_policy"."mode" = 'local' or ("iam"."auth_policy"."sso_protocol" is not null and "iam"."auth_policy"."sso_entry_url" is not null)),
	CONSTRAINT "auth_policy_url_ck" CHECK ("iam"."auth_policy"."sso_entry_url" is null or ("iam"."auth_policy"."sso_entry_url" ~ '^https://[^[:space:]/?#]+[^[:space:]]*$' and char_length("iam"."auth_policy"."sso_entry_url") <= 500)),
	CONSTRAINT "auth_policy_cert_ref_ck" CHECK (("iam"."auth_policy"."sso_cert_ref" is null or (("iam"."auth_policy"."sso_cert_ref" ~ '^file:/[A-Za-z0-9._/-]+$' or "iam"."auth_policy"."sso_cert_ref" ~ '^env:[A-Z][A-Z0-9_]{0,63}$') and position('/..' in "iam"."auth_policy"."sso_cert_ref") = 0 and char_length("iam"."auth_policy"."sso_cert_ref") <= 300))),
	CONSTRAINT "auth_policy_secret_ref_ck" CHECK (("iam"."auth_policy"."sso_client_secret_ref" is null or (("iam"."auth_policy"."sso_client_secret_ref" ~ '^file:/[A-Za-z0-9._/-]+$' or "iam"."auth_policy"."sso_client_secret_ref" ~ '^env:[A-Z][A-Z0-9_]{0,63}$') and position('/..' in "iam"."auth_policy"."sso_client_secret_ref") = 0 and char_length("iam"."auth_policy"."sso_client_secret_ref") <= 300))),
	CONSTRAINT "auth_policy_id_claim_ck" CHECK ("iam"."auth_policy"."sso_id_claim" is null or lower("iam"."auth_policy"."sso_id_claim") not in ('email', 'mail', 'upn', 'emailaddress')),
	CONSTRAINT "auth_policy_days_ck" CHECK ("iam"."auth_policy"."pw_days" between 1 and 365 and "iam"."auth_policy"."idle_min" between 5 and 480 and "iam"."auth_policy"."warn_min" between 1 and "iam"."auth_policy"."idle_min" - 1),
	CONSTRAINT "auth_policy_nets_ck" CHECK (cardinality("iam"."auth_policy"."break_glass_nets") <= 20)
);
--> statement-breakpoint
CREATE TABLE "iam"."sso_flows" (
	"state_hash" text PRIMARY KEY NOT NULL,
	"protocol" text NOT NULL,
	"bind_hash" text NOT NULL,
	"nonce_hash" text,
	"request_id" text,
	"pkce_verifier" text,
	"return_to" text DEFAULT '/' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "sso_flows_protocol_ck" CHECK ("iam"."sso_flows"."protocol" in ('saml', 'oidc')),
	CONSTRAINT "sso_flows_expires_ck" CHECK ("iam"."sso_flows"."expires_at" > "iam"."sso_flows"."created_at" and "iam"."sso_flows"."expires_at" <= "iam"."sso_flows"."created_at" + interval '600 seconds'),
	CONSTRAINT "sso_flows_return_ck" CHECK (char_length("iam"."sso_flows"."return_to") <= 300 and left("iam"."sso_flows"."return_to", 1) = '/' and substr("iam"."sso_flows"."return_to", 2, 1) <> '/' and position(chr(92) in "iam"."sso_flows"."return_to") = 0),
	CONSTRAINT "sso_flows_oidc_ck" CHECK ("iam"."sso_flows"."protocol" <> 'oidc' or ("iam"."sso_flows"."nonce_hash" is not null and ("iam"."sso_flows"."pkce_verifier" is not null or "iam"."sso_flows"."consumed_at" is not null))),
	CONSTRAINT "sso_flows_saml_ck" CHECK ("iam"."sso_flows"."protocol" <> 'saml' or "iam"."sso_flows"."request_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "iam"."sso_links" (
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"user_id" text NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "sso_links_issuer_subject_pk" PRIMARY KEY("issuer","subject"),
	CONSTRAINT "sso_links_len_ck" CHECK (char_length("iam"."sso_links"."issuer") between 1 and 500 and char_length("iam"."sso_links"."subject") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "iam"."sso_seen" (
	"issuer" text NOT NULL,
	"assertion_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sso_seen_issuer_assertion_id_pk" PRIMARY KEY("issuer","assertion_id"),
	CONSTRAINT "sso_seen_len_ck" CHECK (char_length("iam"."sso_seen"."assertion_id") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "iam"."users" ADD COLUMN "expired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "iam"."sso_links" ADD CONSTRAINT "sso_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mails_biz_key_uq" ON "notify"."mails" USING btree ("biz_key");--> statement-breakpoint
CREATE INDEX "mails_queued_idx" ON "notify"."mails" USING btree ("next_at","id") WHERE "notify"."mails"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "mails_failed_idx" ON "notify"."mails" USING btree ("failed_at") WHERE "notify"."mails"."status" = 'failed';--> statement-breakpoint
CREATE INDEX "sso_flows_expires_idx" ON "iam"."sso_flows" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sso_links_user_issuer_uq" ON "iam"."sso_links" USING btree ("user_id","issuer");--> statement-breakpoint
CREATE INDEX "sso_seen_expires_idx" ON "iam"."sso_seen" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request'));--> statement-breakpoint
-- T-P4-301: 더하기만 한다(표 6 · 칸 1 · outbox 토픽 제약 넓힘). 기존 행은 바꾸지 않는다. 되돌리기 rollback/0037-down.sql.
-- 권한: 앱 계정 — 인증 방식 · 메일 설정은 지우지 못한다(한 행 설정), 계정 연결은 지울 수 있다(연결 풀기 · 계정 삭제 cascade), 흐름 · 재생 막기 행은 정리 작업이 지운다.
-- 흐름 행(pkce_verifier)은 읽기 전용 계정(neodb_ro)에 주지 않는다 — 한 흐름 10분 동안만 쓰는 값.
-- iam · notify는 기본 권한(0002 · 0027)으로 앱 계정에 표 전체 쓰기가 붙는다 — 새 표는 먼저 회수하고 필요한 것만 준다
REVOKE ALL ON "iam"."auth_policy", "iam"."sso_links", "iam"."sso_flows", "iam"."sso_seen", "notify"."mails" FROM neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "iam"."auth_policy" TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "iam"."sso_links", "iam"."sso_seen", "iam"."sso_flows" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("last_login_at") ON "iam"."sso_links" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("consumed_at", "pkce_verifier") ON "iam"."sso_flows" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON "iam"."auth_policy", "iam"."sso_links", "iam"."sso_seen" TO neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT ON "org"."mail" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("host", "port", "security", "from_addr", "username", "password_ref", "rev", "updated_at", "updated_by") ON "org"."mail" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON "org"."mail" TO neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "notify"."mails" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("status", "attempts", "next_at", "last_error", "sent_at", "failed_at") ON "notify"."mails" TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "notify"."mails_id_seq" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON "notify"."mails" TO neodb_ro;
