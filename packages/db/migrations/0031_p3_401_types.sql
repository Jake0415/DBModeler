-- T-P3-401 데이터 타입 · 축약명 — 타입 규칙 변경 기록(판) · 타입 추가 요청 + 논리 타입의 rev · 등록 사유 · 옮긴 축약명. 지우는 변경 없음 — 표 둘 · 열 셋 · 제약을 더한다.
--   쓰는 중인 타입의 이름 고유 색인은 기존 행(기본 타입 8개 — 이름이 모두 다르고, 지금까지 타입을 더하는 API가 없었다)이 만족한다.
-- 되돌리기: types.type_log · type_requests를 DROP(변경 기록 · 요청을 잃는다 — 쓰기 전에만) → types.type_log_seq 함수 DROP → logical_types_live_name_uq · 제약 셋 · 열 셋 DROP
CREATE TABLE "types"."type_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ver" integer NOT NULL,
	"act" text NOT NULL,
	"abs" text[] DEFAULT '{}'::text[] NOT NULL,
	"system_code" text,
	"target" text NOT NULL,
	"why" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"who" text NOT NULL,
	"who_name" text NOT NULL,
	CONSTRAINT "type_log_act_ck" CHECK ("types"."type_log"."act" in ('add', 'edit', 'move', 'promote', 'stop', 'reuse', 'map', 'rename', 'reject')),
	CONSTRAINT "type_log_text_ck" CHECK (char_length(btrim("types"."type_log"."target")) >= 1 and char_length(btrim("types"."type_log"."why")) >= 1)
);
--> statement-breakpoint
CREATE TABLE "types"."type_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"system_code" text NOT NULL,
	"phys" text NOT NULL,
	"place" text DEFAULT '' NOT NULL,
	"why" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"rev" bigint DEFAULT 1 NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"by" text NOT NULL,
	"by_name" text NOT NULL,
	"ab" text,
	"reject_why" text,
	"done_at" timestamp with time zone,
	"done_by" text,
	"done_by_name" text,
	CONSTRAINT "type_requests_id_ck" CHECK ("types"."type_requests"."id" ~ '^TR-[0-9]{4}-[0-9]{4,}$'),
	CONSTRAINT "type_requests_state_ck" CHECK ("types"."type_requests"."state" in ('open', 'registered', 'rejected', 'withdrawn')),
	CONSTRAINT "type_requests_text_ck" CHECK (char_length(btrim("types"."type_requests"."phys")) between 1 and 60 and char_length("types"."type_requests"."place") <= 200 and char_length(btrim("types"."type_requests"."why")) between 1 and 500),
	CONSTRAINT "type_requests_done_ck" CHECK (("types"."type_requests"."state" = 'open') = ("types"."type_requests"."done_at" is null) and ("types"."type_requests"."state" = 'open') = ("types"."type_requests"."done_by" is null) and ("types"."type_requests"."state" = 'open') = ("types"."type_requests"."done_by_name" is null)
        and ("types"."type_requests"."state" = 'registered') = ("types"."type_requests"."ab" is not null) and ("types"."type_requests"."state" = 'rejected') = ("types"."type_requests"."reject_why" is not null)),
	CONSTRAINT "type_requests_rev_ck" CHECK ("types"."type_requests"."rev" >= 1)
);
--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD COLUMN "rev" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD COLUMN "why" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD COLUMN "moved_to" text;--> statement-breakpoint
ALTER TABLE "types"."type_requests" ADD CONSTRAINT "type_requests_system_code_systems_code_fk" FOREIGN KEY ("system_code") REFERENCES "catalog"."systems"("code") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "types"."type_requests" ADD CONSTRAINT "type_requests_ab_logical_types_ab_fk" FOREIGN KEY ("ab") REFERENCES "types"."logical_types"("ab") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "type_log_abs_gin" ON "types"."type_log" USING gin ("abs");--> statement-breakpoint
CREATE INDEX "type_requests_state_idx" ON "types"."type_requests" USING btree ("state","at");--> statement-breakpoint
CREATE INDEX "type_requests_by_idx" ON "types"."type_requests" USING btree ("by");--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD CONSTRAINT "logical_types_moved_fk" FOREIGN KEY ("moved_to") REFERENCES "types"."logical_types"("ab") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "logical_types_live_name_uq" ON "types"."logical_types" USING btree ("name") WHERE "types"."logical_types"."status" = '사용';--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD CONSTRAINT "logical_types_rev_ck" CHECK ("types"."logical_types"."rev" >= 1);--> statement-breakpoint
ALTER TABLE "types"."logical_types" ADD CONSTRAINT "logical_types_moved_ck" CHECK ("types"."logical_types"."moved_to" is null or ("types"."logical_types"."status" = '중지' and "types"."logical_types"."moved_to" <> "types"."logical_types"."ab"));--> statement-breakpoint

-- ① 타입 규칙 판 — 판을 올리는 동작은 다음 번호(첫 변경이 판 2), 도메인 이름 변경 · 요청 거절은 지금 판. 자문 잠금으로 겹친 저장을 차례로 세우고, 늦은 쪽은 type_log_seq(23514)로 실패한다
CREATE FUNCTION types.type_log_seq() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, types AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('types.rules'));
  IF NEW.ver <> (SELECT coalesce(max(ver), 1) FROM types.type_log) + (NEW.act NOT IN ('rename', 'reject'))::int THEN
    RAISE EXCEPTION '다음 타입 규칙 판이 아닙니다: %', NEW.ver USING ERRCODE = 'check_violation', CONSTRAINT = 'type_log_seq';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER type_log_seq BEFORE INSERT ON types.type_log FOR EACH ROW EXECUTE FUNCTION types.type_log_seq();--> statement-breakpoint
-- 적은 기록은 바뀌지 않는다(소유 계정도) — 0029 dict.fixed_row
CREATE TRIGGER type_log_fixed BEFORE UPDATE OR DELETE ON types.type_log FOR EACH ROW EXECUTE FUNCTION dict.fixed_row();--> statement-breakpoint

-- ② 권한 — types 스키마의 기본 권한(0004)이 앱에 모두 · 읽기에 SELECT를 이미 붙였다. 기록 = 추가만, 요청 = 지우지 않고 처리 결과 칸만 고친다
REVOKE ALL ON types.type_log, types.type_requests FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT SELECT, INSERT ON types.type_log, types.type_requests TO neodb_app;--> statement-breakpoint
GRANT UPDATE (state, rev, ab, reject_why, done_at, done_by, done_by_name) ON types.type_requests TO neodb_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE types.type_log_id_seq TO neodb_app;--> statement-breakpoint
GRANT SELECT ON types.type_log, types.type_requests TO neodb_ro;--> statement-breakpoint
REVOKE ALL ON FUNCTION types.type_log_seq() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;
