-- T-P3-701 알림(설계 §4.2 notify · §13.5 · MD-27) — notify 스키마(앱 알림 · 알림 설정) + outbox 토픽 셋(model.work · model.restore_all · job.done).
-- 지우는 변경 없음 — 새 스키마 · 표 둘을 더하고, outbox.events의 토픽 검사 제약만 값을 늘려 다시 만든다(기존 행 · 값 그대로).
-- 사용자: 사용 중지 · 기한 만료는 행을 그대로 두고 새 알림 · 열람을 막는다(rules canSeeNotifyTarget). 계정 삭제는 그 사람의 알림 · 설정만 함께 지운다(ON DELETE CASCADE).
-- 되돌리기(새 토픽 outbox 행이 남아 있으면 첫 제약을 다시 만들 수 없다 — 먼저 전달을 끝내고 그 행을 처리한다):
--   ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";
--   ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read'));
--   notify 스키마는 남겨 둔다(받은 알림 · 설정이 사라지지 않게 — 쓰는 코드가 없으면 아무 일도 하지 않는다).
CREATE SCHEMA "notify";
--> statement-breakpoint
CREATE TABLE "notify"."notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"event_key" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"href" text NOT NULL,
	"target_kind" text NOT NULL,
	"doc_id" text,
	"area_id" text,
	"system_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_kind_ck" CHECK ("notify"."notifications"."kind" in ('appr', 'res', 'cc', 'cand', 'job', 'rev', 'dict', 'sys')),
	CONSTRAINT "notifications_event_key_ck" CHECK (char_length("notify"."notifications"."event_key") between 1 and 220),
	CONSTRAINT "notifications_title_ck" CHECK (char_length(btrim("notify"."notifications"."title")) between 1 and 300),
	CONSTRAINT "notifications_body_ck" CHECK (char_length("notify"."notifications"."body") <= 1000),
	CONSTRAINT "notifications_href_ck" CHECK (char_length("notify"."notifications"."href") <= 300 and left("notify"."notifications"."href", 1) = '/' and substr("notify"."notifications"."href", 2, 1) <> '/' and position(chr(92) in "notify"."notifications"."href") = 0),
	CONSTRAINT "notifications_target_ck" CHECK ("notify"."notifications"."target_kind" in ('doc', 'area', 'own', 'org') and ("notify"."notifications"."target_kind" = 'doc') = ("notify"."notifications"."doc_id" is not null) and ("notify"."notifications"."target_kind" = 'area') = ("notify"."notifications"."area_id" is not null) and ("notify"."notifications"."target_kind" <> 'area' or "notify"."notifications"."system_code" is not null))
);
--> statement-breakpoint
CREATE TABLE "notify"."notify_prefs" (
	"user_id" text PRIMARY KEY NOT NULL,
	"app_off" text[] DEFAULT '{}'::text[] NOT NULL,
	"mail_off" text[] DEFAULT '{}'::text[] NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notify_prefs_app_off_ck" CHECK ("notify"."notify_prefs"."app_off" <@ array['res','cc','cand','job','rev']::text[]),
	CONSTRAINT "notify_prefs_mail_off_ck" CHECK ("notify"."notify_prefs"."mail_off" <@ array['res']::text[]),
	CONSTRAINT "notify_prefs_rev_ck" CHECK ("notify"."notify_prefs"."rev" >= 1)
);
--> statement-breakpoint
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "notify"."notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notify"."notify_prefs" ADD CONSTRAINT "notify_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_event_uq" ON "notify"."notifications" USING btree ("user_id","event_key");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notify"."notifications" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "notifications_unread_idx" ON "notify"."notifications" USING btree ("user_id","id") WHERE "notify"."notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_created_idx" ON "notify"."notifications" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done'));--> statement-breakpoint
-- 스키마 권한(0005와 같은 방식) — 앱: 알림은 넣기 · 조회 · 읽음 시각만 고치기 · 보관 기간(30일) 정리 삭제, 설정은 조회 · 넣기 · 고치기(삭제 없음). 읽기 전용: 조회. 백업 역할: 없음.
REVOKE ALL ON SCHEMA notify FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA notify TO neodb_app, neodb_ro;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA notify FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON notify.notifications TO neodb_app;--> statement-breakpoint
GRANT UPDATE (read_at) ON notify.notifications TO neodb_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON notify.notify_prefs TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA notify TO neodb_app;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA notify TO neodb_ro;
