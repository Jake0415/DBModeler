CREATE TABLE "iam"."delegations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"to_id" text NOT NULL,
	"date_from" date NOT NULL,
	"date_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" text,
	"end_kind" text,
	"rev" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "delegations_not_self_ck" CHECK ("iam"."delegations"."to_id" <> "iam"."delegations"."user_id"),
	CONSTRAINT "delegations_period_ck" CHECK ("iam"."delegations"."date_until" >= "iam"."delegations"."date_from"),
	CONSTRAINT "delegations_end_ck" CHECK (("iam"."delegations"."ended_at" is null) = ("iam"."delegations"."end_kind" is null)),
	CONSTRAINT "delegations_end_kind_ck" CHECK ("iam"."delegations"."end_kind" is null or "iam"."delegations"."end_kind" in ('self', 'period', 'replaced', 'invalid'))
);
--> statement-breakpoint
ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";--> statement-breakpoint
ALTER TABLE "org"."admin_requests" DROP CONSTRAINT "admin_requests_kind_ck";--> statement-breakpoint
ALTER TABLE "appr"."org_policies" ADD COLUMN "goal_pct" smallint DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "appr"."org_policies" ADD COLUMN "sla_days" smallint DEFAULT 3 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "delegations_open_uq" ON "iam"."delegations" USING btree ("user_id") WHERE "iam"."delegations"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "delegations_to_open_idx" ON "iam"."delegations" USING btree ("to_id") WHERE "iam"."delegations"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "delegations_user_idx" ON "iam"."delegations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_requests_rolechg_open_uq" ON "org"."admin_requests" USING btree ("requester") WHERE "org"."admin_requests"."kind" = 'role_change' and "org"."admin_requests"."status" = 'wait';--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'handover', 'undo', 'submit'));--> statement-breakpoint
ALTER TABLE "appr"."org_policies" ADD CONSTRAINT "org_policies_goal_ck" CHECK ("appr"."org_policies"."goal_pct" between 50 and 100 and "appr"."org_policies"."sla_days" between 1 and 30);--> statement-breakpoint
ALTER TABLE "org"."admin_requests" ADD CONSTRAINT "admin_requests_rolechg_target_ck" CHECK ("org"."admin_requests"."kind" <> 'role_change' or "org"."admin_requests"."target" = "org"."admin_requests"."requester");--> statement-breakpoint
ALTER TABLE "org"."admin_requests" ADD CONSTRAINT "admin_requests_kind_ck" CHECK ("org"."admin_requests"."kind" in ('policy_loosen', 'role_grant', 'role_widen', 'profile', 'role_change'));;--> statement-breakpoint
-- T-P4-201: 더하기만 한다(표 1 · 칸 2 · 색인 · 제약). 제약 두 개(doc_history_act_ck · admin_requests_kind_ck)는 값을 더해 다시 만든다 — 기존 행은 모두 통과한다. 되돌리기 rollback/0038-down.sql.
-- 권한: 위임은 이력이라 앱 계정이 지우지 못한다(끝내기 = ended_at · ended_by · end_kind · rev만 고침). 읽기 전용 계정은 읽기만.
-- iam은 기본 권한(0002)으로 앱 계정에 표 전체 쓰기가 붙는다 — 새 표는 먼저 회수하고 필요한 것만 준다(0037과 같은 방식)
REVOKE ALL ON "iam"."delegations" FROM neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT, INSERT ON "iam"."delegations" TO neodb_app;--> statement-breakpoint
GRANT UPDATE ("ended_at", "ended_by", "end_kind", "rev") ON "iam"."delegations" TO neodb_app;--> statement-breakpoint
GRANT SELECT ON "iam"."delegations" TO neodb_ro;
