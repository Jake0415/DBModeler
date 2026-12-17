CREATE SCHEMA "ops";
--> statement-breakpoint
CREATE TABLE "ops"."alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"level" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"what" text NOT NULL,
	"to_roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ok_streak" integer DEFAULT 0 NOT NULL,
	"acked_by" text,
	"acked_by_name" text,
	"acked_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"rev" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "alerts_key_ck" CHECK ("ops"."alerts"."key" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."alerts"."key") <= 100),
	CONSTRAINT "alerts_level_ck" CHECK ("ops"."alerts"."level" in ('warn', 'fail')),
	CONSTRAINT "alerts_state_ck" CHECK ("ops"."alerts"."state" in ('open', 'resolved')),
	CONSTRAINT "alerts_resolved_ck" CHECK (("ops"."alerts"."state" = 'resolved') = ("ops"."alerts"."resolved_at" is not null)),
	CONSTRAINT "alerts_ack_ck" CHECK (("ops"."alerts"."acked_at" is null and "ops"."alerts"."acked_by" is null and "ops"."alerts"."acked_by_name" is null) or ("ops"."alerts"."acked_at" is not null and "ops"."alerts"."acked_by_name" is not null)),
	CONSTRAINT "alerts_what_ck" CHECK (char_length(btrim("ops"."alerts"."what")) between 1 and 500),
	CONSTRAINT "alerts_count_ck" CHECK ("ops"."alerts"."count" >= 1 and "ops"."alerts"."ok_streak" >= 0 and "ops"."alerts"."rev" >= 1 and "ops"."alerts"."last_at" >= "ops"."alerts"."opened_at"),
	CONSTRAINT "alerts_to_ck" CHECK ("ops"."alerts"."to_roles" <@ array['admin','owner']::text[])
);
--> statement-breakpoint
CREATE TABLE "ops"."backup_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"result" text NOT NULL,
	"size_bytes" bigint,
	"recover_point" timestamp with time zone,
	"error" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "backup_runs_id_ck" CHECK (char_length("ops"."backup_runs"."id") between 1 and 128),
	CONSTRAINT "backup_runs_kind_ck" CHECK ("ops"."backup_runs"."kind" in ('full', 'diff', 'wal-check', 'file-replicate', 'file-snapshot', 'restore-test')),
	CONSTRAINT "backup_runs_result_ck" CHECK ("ops"."backup_runs"."result" in ('running', 'ok', 'fail')),
	CONSTRAINT "backup_runs_end_ck" CHECK (("ops"."backup_runs"."result" = 'running') = ("ops"."backup_runs"."ended_at" is null) and ("ops"."backup_runs"."ended_at" is null or "ops"."backup_runs"."ended_at" >= "ops"."backup_runs"."started_at")),
	CONSTRAINT "backup_runs_point_ck" CHECK ("ops"."backup_runs"."recover_point" is null or ("ops"."backup_runs"."kind" = 'restore-test' and "ops"."backup_runs"."result" = 'ok')),
	CONSTRAINT "backup_runs_error_ck" CHECK ("ops"."backup_runs"."error" is null or char_length("ops"."backup_runs"."error") <= 500),
	CONSTRAINT "backup_runs_size_ck" CHECK ("ops"."backup_runs"."size_bytes" is null or "ops"."backup_runs"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ops"."checks" (
	"key" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"value" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"fail_streak" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checks_key_ck" CHECK ("ops"."checks"."key" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."checks"."key") <= 100),
	CONSTRAINT "checks_level_ck" CHECK ("ops"."checks"."level" in ('ok', 'warn', 'fail', 'unk')),
	CONSTRAINT "checks_streak_ck" CHECK ("ops"."checks"."fail_streak" >= 0),
	CONSTRAINT "checks_message_ck" CHECK (char_length("ops"."checks"."message") <= 500)
);
--> statement-breakpoint
CREATE TABLE "ops"."job_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"result" text NOT NULL,
	"processed" integer,
	"error" text,
	CONSTRAINT "job_runs_job_ck" CHECK ("ops"."job_runs"."job" ~ '^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$' and char_length("ops"."job_runs"."job") <= 100),
	CONSTRAINT "job_runs_result_ck" CHECK ("ops"."job_runs"."result" in ('running', 'ok', 'retry', 'fail', 'killed', 'missed')),
	CONSTRAINT "job_runs_end_ck" CHECK (("ops"."job_runs"."result" = 'running') = ("ops"."job_runs"."ended_at" is null) and ("ops"."job_runs"."ended_at" is null or "ops"."job_runs"."ended_at" >= "ops"."job_runs"."started_at")),
	CONSTRAINT "job_runs_attempt_ck" CHECK ("ops"."job_runs"."attempt" between 1 and 10),
	CONSTRAINT "job_runs_processed_ck" CHECK ("ops"."job_runs"."processed" is null or "ops"."job_runs"."processed" >= 0),
	CONSTRAINT "job_runs_error_ck" CHECK ("ops"."job_runs"."error" is null or char_length("ops"."job_runs"."error") <= 500)
);
--> statement-breakpoint
CREATE TABLE "ops"."service_starts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"service" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"prev_exit_code" integer,
	"oom" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_starts_service_ck" CHECK ("ops"."service_starts"."service" ~ '^[a-z][a-z0-9-]{1,62}$'),
	CONSTRAINT "service_starts_source_ck" CHECK ("ops"."service_starts"."source" in ('host', 'app'))
);
--> statement-breakpoint
ALTER TABLE "ops"."alerts" ADD CONSTRAINT "alerts_acked_by_users_id_fk" FOREIGN KEY ("acked_by") REFERENCES "iam"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alerts_open_uq" ON "ops"."alerts" USING btree ("key") WHERE "ops"."alerts"."state" = 'open';--> statement-breakpoint
CREATE INDEX "alerts_opened_idx" ON "ops"."alerts" USING btree ("opened_at");--> statement-breakpoint
CREATE INDEX "backup_runs_kind_idx" ON "ops"."backup_runs" USING btree ("kind","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "job_runs_once_uq" ON "ops"."job_runs" USING btree ("job","scheduled_for","attempt");--> statement-breakpoint
CREATE INDEX "job_runs_job_idx" ON "ops"."job_runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "service_starts_uq" ON "ops"."service_starts" USING btree ("service","started_at");--> statement-breakpoint
-- T-P6-102(손으로 더함) 권한 — 설계 04 §8.7 역할 분리(수정 1, 리뷰 TP6102-01):
--   neodb_app(api · collab · worker 공용 접속) = ops 읽기 + 알림 확인(ACK) 열만 갱신 + ‘점검 멈춤’ 알림을 여는 함수(§8.6 — worker가 죽어도 api가 연다) 실행.
--   neodb_ro = 읽기. neodb_backup · PUBLIC = 없음.
--   neodb_ops_writer(호스트 예약 실행기 결과 기록) = backup_runs · service_starts INSERT만(SELECT · UPDATE · DELETE · DDL 없음).
--   neodb_ops_worker(점검 · 알림 전이 · 보존) = checks · job_runs · alerts 읽기 · 쓰기 · 정리, service_starts 읽기 · 대조 기록 · 정리, backup_runs 읽기 · 정리.
--   두 운영 역할은 NOLOGIN으로 역할 초기화 SQL(infra/postgres/initdb/10-roles.sql)이 만든다 — 마이그레이션 계정은 역할을 만들 수 없다.
--   역할이 없는 클러스터(역할 초기화 전 개발 DB)에서는 멈추지 않고 NOTICE만 — 역할 초기화를 다시 돌리면(npm run db:roles) 같은 문장으로 권한을 준다.
--   접속(LOGIN · 비밀번호 · 서비스 연결)은 운영 설치(compose · 비밀 파일) 몫.
REVOKE ALL ON SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "ops" FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT USAGE ON SCHEMA "ops" TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA "ops" TO neodb_app, neodb_ro;--> statement-breakpoint
GRANT UPDATE ("acked_by", "acked_by_name", "acked_at", "rev") ON "ops"."alerts" TO neodb_app;--> statement-breakpoint
-- ‘점검 멈춤’(checks.stale) 알림 열기 — api가 요청 때 판단해 연다(§8.6). 키는 고정, 같은 키 열린 행이 있으면 열지 않고 그 행을 돌려준다(알림 outbox는 opened일 때 api가 같은 트랜잭션으로).
-- 소유자(neodb_owner) 권한으로 돈다: search_path 고정 · 입력 검사(수준 warn · fail, 글 1 ~ 500자, 받는 사람 admin · owner) — 잘못되면 22023.
CREATE FUNCTION "ops"."open_checks_stale"(p_level text, p_what text, p_to text[])
RETURNS TABLE (alert_id uuid, opened boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
	v_id uuid;
BEGIN
	IF p_level IS NULL OR p_level NOT IN ('warn', 'fail') THEN
		RAISE EXCEPTION '점검 멈춤 알림 수준이 틀렸습니다(warn · fail)' USING ERRCODE = '22023';
	END IF;
	IF p_what IS NULL OR char_length(btrim(p_what)) NOT BETWEEN 1 AND 500 THEN
		RAISE EXCEPTION '점검 멈춤 알림 글은 1 ~ 500자입니다' USING ERRCODE = '22023';
	END IF;
	IF p_to IS NULL OR array_position(p_to, NULL) IS NOT NULL OR NOT (p_to <@ ARRAY['admin', 'owner']::text[]) THEN
		RAISE EXCEPTION '점검 멈춤 알림 받는 사람은 admin · owner만입니다' USING ERRCODE = '22023';
	END IF;
	INSERT INTO ops.alerts AS a (key, level, what, to_roles) VALUES ('checks.stale', p_level, p_what, p_to)
		ON CONFLICT (key) WHERE state = 'open' DO NOTHING
		RETURNING a.id INTO v_id;
	IF v_id IS NOT NULL THEN
		RETURN QUERY SELECT v_id, true;
		RETURN;
	END IF;
	RETURN QUERY SELECT a.id, false FROM ops.alerts a WHERE a.key = 'checks.stale' AND a.state = 'open';
END
$fn$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "ops"."open_checks_stale"(text, text, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "ops"."open_checks_stale"(text, text, text[]) TO neodb_app;--> statement-breakpoint
-- 운영 역할 권한 — 역할이 있을 때만(없으면 NOTICE). 아래 표시 사이 문장은 10-roles.sql과 같아야 한다(test/p6-102-schema.test.ts가 본다).
DO $ops_roles$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neodb_ops_writer') THEN
		-- ops-grants:writer:begin
		REVOKE ALL ON SCHEMA ops FROM neodb_ops_writer;
		REVOKE ALL ON ALL TABLES IN SCHEMA ops FROM neodb_ops_writer;
		REVOKE ALL ON ALL SEQUENCES IN SCHEMA ops FROM neodb_ops_writer;
		GRANT USAGE ON SCHEMA ops TO neodb_ops_writer;
		GRANT INSERT ON ops.backup_runs, ops.service_starts TO neodb_ops_writer;
		GRANT USAGE ON SEQUENCE ops.service_starts_id_seq TO neodb_ops_writer;
		EXECUTE format('GRANT CONNECT ON DATABASE %I TO neodb_ops_writer', current_database());
		-- ops-grants:writer:end
	ELSE
		RAISE NOTICE '역할 neodb_ops_writer 없음 — ops 권한을 건너뜁니다. 역할 초기화(npm run db:roles · worktree-env.ps1 · 새 컨테이너 initdb)가 역할을 만들고 권한을 줍니다';
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neodb_ops_worker') THEN
		-- ops-grants:worker:begin
		REVOKE ALL ON SCHEMA ops FROM neodb_ops_worker;
		REVOKE ALL ON ALL TABLES IN SCHEMA ops FROM neodb_ops_worker;
		REVOKE ALL ON ALL SEQUENCES IN SCHEMA ops FROM neodb_ops_worker;
		GRANT USAGE ON SCHEMA ops TO neodb_ops_worker;
		GRANT SELECT, INSERT, UPDATE, DELETE ON ops.checks, ops.job_runs, ops.alerts TO neodb_ops_worker;
		GRANT SELECT, INSERT, DELETE ON ops.service_starts TO neodb_ops_worker;
		GRANT SELECT, DELETE ON ops.backup_runs TO neodb_ops_worker;
		GRANT USAGE ON SEQUENCE ops.job_runs_id_seq, ops.service_starts_id_seq TO neodb_ops_worker;
		EXECUTE format('GRANT CONNECT ON DATABASE %I TO neodb_ops_worker', current_database());
		-- ops-grants:worker:end
	ELSE
		RAISE NOTICE '역할 neodb_ops_worker 없음 — ops 권한을 건너뜁니다. 역할 초기화(npm run db:roles · worktree-env.ps1 · 새 컨테이너 initdb)가 역할을 만들고 권한을 줍니다';
	END IF;
END
$ops_roles$;