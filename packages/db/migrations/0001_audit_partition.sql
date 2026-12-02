-- T-P1-03b 감사 표 — 전후 값(before · after jsonb) · 월 단위 범위 파티션(PARTITION BY RANGE (at)) · 기본 키 (id, at)
-- 데이터를 지우지 않는다: 옛 표는 audit.events_legacy로 이름만 바꿔 남긴다(지우기는 사람 승인 뒤 별도 작업).
-- drizzle 마이그레이터가 모든 문을 한 트랜잭션으로 돌린다 — 어느 단계든 실패하면 전부 되돌아간다.
-- 파티션 경계는 UTC 월 1일 00:00(끝은 열린 범위). 이름 events_yYYYYmMM — packages/db/src/audit.ts auditPartitionFor와 같다.
-- 기본 파티션은 두지 않는다: 파티션 없는 달의 행 쓰기는 실패한다(이유는 packages/db/src/audit.ts 머리 주석).

-- 1) 옛 표 이름 변경 — 제약 · 인덱스 이름도 비켜 준다(새 표가 같은 이름을 쓴다). 순번 시퀀스 events_id_seq는 그대로 이어 쓴다.
ALTER TABLE "audit"."events" RENAME TO "events_legacy";--> statement-breakpoint
ALTER TABLE "audit"."events_legacy" RENAME CONSTRAINT "events_pkey" TO "events_legacy_pkey";--> statement-breakpoint
ALTER INDEX "audit"."events_at_idx" RENAME TO "events_legacy_at_idx";--> statement-breakpoint
ALTER INDEX "audit"."events_actor_idx" RENAME TO "events_legacy_actor_idx";--> statement-breakpoint
COMMENT ON TABLE "audit"."events_legacy" IS 'T-P1-03b 이전 감사 표(파티션 전). 행은 audit.events로 복사됨 — 지우기는 사람 승인 뒤 별도 작업(audit.events_legacy_check()로 대조 후)';--> statement-breakpoint

-- 2) 새 파티션 표 — 순번은 옛 시퀀스를 이어 쓰고, 시퀀스 소유를 새 열로 옮긴다(옛 표를 지워도 시퀀스는 남는다)
CREATE TABLE "audit"."events" (
	"id" bigint DEFAULT nextval('"audit"."events_id_seq"'::regclass) NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"actor_name" text,
	"for_id" text,
	"act" text NOT NULL,
	"target" text DEFAULT '' NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"sys_code" text,
	"kind" text DEFAULT 'work' NOT NULL,
	"result" text DEFAULT 'ok' NOT NULL,
	"ip" text,
	"before" jsonb,
	"after" jsonb,
	CONSTRAINT "events_pkey" PRIMARY KEY("id","at")
) PARTITION BY RANGE ("at");--> statement-breakpoint
ALTER SEQUENCE "audit"."events_id_seq" OWNED BY "audit"."events"."id";--> statement-breakpoint
CREATE INDEX "events_at_idx" ON "audit"."events" USING btree ("at");--> statement-breakpoint
CREATE INDEX "events_actor_idx" ON "audit"."events" USING btree ("actor_id");--> statement-breakpoint
COMMENT ON TABLE "audit"."events" IS '추가만 하는 감사 로그 — 월 단위 범위 파티션(UTC), 5년 보관. 파티션 미리 만들기: audit.ensure_events_partitions()';--> statement-breakpoint

-- 3) 파티션 미리 만들기 함수 — 이미 있으면 아무것도 하지 않는다(여러 번 · 동시에 불러도 안전: 자문 잠금 후 다시 확인)
--    반환: 새로 만든 파티션 이름, 이미 있었으면 NULL
--    시간대: 모든 달 계산은 UTC 벽시계(timestamp without time zone)로 한다 — 세션 시간대(SET TIME ZONE) · DateStyle과 상관없다.
--    경계 값도 'YYYY-MM-DD HH24:MI:SS+00' 글자로 넘긴다(세션 형식 · 시간대 약어로 바뀌지 않게).
CREATE FUNCTION "audit"."ensure_events_partition"(p_at timestamp with time zone) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
	v_month timestamp := date_trunc('month', p_at AT TIME ZONE 'UTC');
	v_name text := to_char(v_month, '"events_y"YYYY"m"MM');
	v_fmt constant text := 'YYYY-MM-DD HH24:MI:SS"+00"';
BEGIN
	IF p_at IS NULL THEN
		RAISE EXCEPTION 'audit.ensure_events_partition: 시각이 비어 있습니다';
	END IF;
	IF to_regclass(format('audit.%I', v_name)) IS NOT NULL THEN
		RETURN NULL;
	END IF;
	PERFORM pg_advisory_xact_lock(hashtext('audit.events partition'));
	IF to_regclass(format('audit.%I', v_name)) IS NOT NULL THEN
		RETURN NULL;
	END IF;
	EXECUTE format('CREATE TABLE audit.%I PARTITION OF audit.events FOR VALUES FROM (%L) TO (%L)',
		v_name, to_char(v_month, v_fmt), to_char(v_month + interval '1 month', v_fmt));
	RETURN v_name;
END
$$;--> statement-breakpoint
-- 이번 달 + 앞으로 p_ahead달(기본 1 = 다음 달). 반환: 새로 만든 파티션 이름들(이미 다 있으면 빈 결과)
-- UTC 월초를 먼저 구한 뒤 달을 더한다 — timestamptz에 바로 달을 더하면 세션 시간대 달력으로 계산돼
-- 비UTC 세션(예 America/New_York)에서 UTC 월초 직후 시각의 다음 UTC 달이 빠진다(리뷰 TP103b-01).
CREATE FUNCTION "audit"."ensure_events_partitions"(p_now timestamp with time zone DEFAULT now(), p_ahead integer DEFAULT 1) RETURNS SETOF text
LANGUAGE plpgsql AS $$
DECLARE
	v_base timestamp := date_trunc('month', p_now AT TIME ZONE 'UTC');
	v_name text;
BEGIN
	IF p_ahead IS NULL OR p_ahead < 0 THEN
		RAISE EXCEPTION 'audit.ensure_events_partitions: 앞선 개월 수는 0 이상이어야 합니다(%)', p_ahead;
	END IF;
	FOR i IN 0..p_ahead LOOP
		v_name := "audit"."ensure_events_partition"((v_base + make_interval(months => i)) AT TIME ZONE 'UTC');
		IF v_name IS NOT NULL THEN
			RETURN NEXT v_name;
		END IF;
	END LOOP;
END
$$;--> statement-breakpoint

-- 4) 옛 행의 달마다 파티션을 먼저 만들고 + 이번 달 · 다음 달
SELECT "audit"."ensure_events_partition"(m) FROM (SELECT DISTINCT date_trunc('month', "at" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM "audit"."events_legacy") s;--> statement-breakpoint
SELECT "audit"."ensure_events_partitions"(now(), 1);--> statement-breakpoint

-- 5) 행 복사 — 순번 · 시각을 그대로(전후 값은 옛 행에 없으므로 NULL)
INSERT INTO "audit"."events" ("id", "at", "actor_id", "actor_name", "for_id", "act", "target", "why", "sys_code", "kind", "result", "ip")
SELECT "id", "at", "actor_id", "actor_name", "for_id", "act", "target", "why", "sys_code", "kind", "result", "ip" FROM "audit"."events_legacy";--> statement-breakpoint

-- 6) 대조 함수 — 옛 표의 모든 행이 새 표에 같은 값으로 있는지(행 수 · 값). 다르면 예외 → 마이그레이션 전체가 되돌아간다.
--    옛 표 지우기 작업(사람 승인 뒤)도 지우기 직전에 이것을 부른다.
CREATE FUNCTION "audit"."events_legacy_check"() RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
	n_old bigint;
	n_new bigint;
	n_diff bigint;
BEGIN
	SELECT count(*) INTO n_old FROM "audit"."events_legacy";
	SELECT count(*) INTO n_new FROM "audit"."events" e WHERE EXISTS (SELECT 1 FROM "audit"."events_legacy" l WHERE l."id" = e."id");
	SELECT count(*) INTO n_diff FROM (
		SELECT "id", "at", "actor_id", "actor_name", "for_id", "act", "target", "why", "sys_code", "kind", "result", "ip" FROM "audit"."events_legacy"
		EXCEPT
		SELECT "id", "at", "actor_id", "actor_name", "for_id", "act", "target", "why", "sys_code", "kind", "result", "ip" FROM "audit"."events"
	) d;
	IF n_old <> n_new OR n_diff <> 0 THEN
		RAISE EXCEPTION 'audit.events 복사 대조 실패: 옛 표 %행 · 새 표의 같은 순번 %행 · 값이 다른 행 %', n_old, n_new, n_diff;
	END IF;
	RETURN n_old;
END
$$;--> statement-breakpoint
SELECT "audit"."events_legacy_check"();--> statement-breakpoint

-- 7) 순번 이어 가기 — 복사한 행의 가장 큰 순번보다 시퀀스가 뒤에 있으면 앞으로 당긴다(겹치지 않게)
SELECT setval('"audit"."events_id_seq"'::regclass, s.m)
FROM (SELECT max("id") AS m FROM "audit"."events") s, "audit"."events_id_seq" q
WHERE s.m IS NOT NULL AND s.m > (CASE WHEN q.is_called THEN q.last_value ELSE q.last_value - 1 END);
