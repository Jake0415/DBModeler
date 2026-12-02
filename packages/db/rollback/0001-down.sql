-- 0001_audit_partition 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 쓰임: 리뷰 수정으로 0001 SQL이 바뀌었는데 이미 옛 0001이 적용된 DB(개발 DB neodb — 2026-12-02 T-P1-03b 사고로 적용,
--       그때 0001 sha256 = 19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922)를 0001 전으로 돌린 뒤 새 0001을 적용할 때.
--       받는 0001(LF 줄 끝 sha256) 두 가지 — 같은 개체(표 · 함수 이름 · 인자)를 만들어 되돌리는 방법이 같다:
--         19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922  T-P1-03b 처음(neodb에 기록된 것)
--         7daf666f0f6bc2088e165a263ae13c9469ec95d3e025f797856c6bf6a5383027  T-P1-03b 수정 1(UTC 다음 달 · 경계 글자)
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0001-down.sql
-- 모든 단계가 한 트랜잭션 — 어느 점검이든 실패하면 아무것도 바뀌지 않는다. 행은 지우지 않는다(0001 뒤에 쓰인 행은 옛 표로 옮긴다).
--
-- 사전 점검(실행 전에 눈으로 — 아래 트랜잭션도 같은 것을 다시 검사한다)
--   1) 적용 기록:   select id, hash, created_at from drizzle.__drizzle_migrations order by id;
--                   → created_at 1796198280770 행이 있고 그 hash가 위 sha256 둘 중 하나와 같아야 한다(다르면 이 파일이 맞지 않는 0001 — 멈춘다)
--   2) 복사 대조:   select audit.events_legacy_check();            → 예외 없이 옛 표 행 수
--   3) 새로 쓰인 행: select count(*) from audit.events e where not exists (select 1 from audit.events_legacy l where l.id = e.id);
--                   → 이 행들은 옛 표로 옮긴다
--   4) 전후 값:     select count(*) from audit.events where before is not null or after is not null;
--                   → 0이어야 한다(옛 표에 before · after 열이 없어 값을 잃는다 — 0이 아니면 먼저 내보내고 사람 판단)
--   5) 쓰는 프로세스(API · worker)를 멈춘다 — 아래에서 audit.events를 배타 잠금한다.

BEGIN;

LOCK TABLE "audit"."events" IN ACCESS EXCLUSIVE MODE;
LOCK TABLE "audit"."events_legacy" IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
	n_hash int;
	n_before_after bigint;
BEGIN
	SELECT count(*) INTO n_hash FROM "drizzle"."__drizzle_migrations"
	 WHERE "created_at" = 1796198280770
	   AND "hash" IN ('19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922', '7daf666f0f6bc2088e165a263ae13c9469ec95d3e025f797856c6bf6a5383027');
	IF n_hash <> 1 THEN
		RAISE EXCEPTION '0001 되돌리기 중단: 적용 기록(created_at 1796198280770, sha256 19e0064a… 또는 7daf666f…)이 없거나 다릅니다';
	END IF;
	SELECT count(*) INTO n_before_after FROM "audit"."events" WHERE "before" IS NOT NULL OR "after" IS NOT NULL;
	IF n_before_after <> 0 THEN
		RAISE EXCEPTION '0001 되돌리기 중단: 전후 값이 담긴 행 %개 — 옛 표로 옮기면 값을 잃습니다(먼저 내보내고 사람 판단)', n_before_after;
	END IF;
END
$$;

-- 1) 옛 행이 모두 새 표에 같은 값으로 있는지(복사 뒤 바뀐 것이 없는지)
SELECT "audit"."events_legacy_check"();

-- 2) 0001 뒤에 새로 쓰인 행을 옛 표로 옮긴다(순번 · 시각 그대로)
INSERT INTO "audit"."events_legacy" ("id", "at", "actor_id", "actor_name", "for_id", "act", "target", "why", "sys_code", "kind", "result", "ip")
SELECT e."id", e."at", e."actor_id", e."actor_name", e."for_id", e."act", e."target", e."why", e."sys_code", e."kind", e."result", e."ip"
  FROM "audit"."events" e
 WHERE NOT EXISTS (SELECT 1 FROM "audit"."events_legacy" l WHERE l."id" = e."id");

-- 3) 행 수 대조 — 옛 표 = 새 표(다르면 중단)
DO $$
DECLARE
	n_old bigint;
	n_new bigint;
BEGIN
	SELECT count(*) INTO n_old FROM "audit"."events_legacy";
	SELECT count(*) INTO n_new FROM "audit"."events";
	IF n_old <> n_new THEN
		RAISE EXCEPTION '0001 되돌리기 중단: 행 수가 다릅니다(옛 표 % · 새 표 %)', n_old, n_new;
	END IF;
END
$$;

-- 4) 새 파티션 표(파티션 포함) · 함수를 걷어 낸다 — 행은 2)에서 옛 표에 모두 있다. 시퀀스는 소유를 먼저 풀어 함께 지워지지 않게 한다
ALTER SEQUENCE "audit"."events_id_seq" OWNED BY NONE;
DROP TABLE "audit"."events";
DROP FUNCTION "audit"."events_legacy_check"();
DROP FUNCTION "audit"."ensure_events_partitions"(timestamp with time zone, integer);
DROP FUNCTION "audit"."ensure_events_partition"(timestamp with time zone);

-- 5) 옛 표 이름 · 제약 · 인덱스 이름 복구, 시퀀스 소유 되돌리기
ALTER TABLE "audit"."events_legacy" RENAME TO "events";
ALTER TABLE "audit"."events" RENAME CONSTRAINT "events_legacy_pkey" TO "events_pkey";
ALTER INDEX "audit"."events_legacy_at_idx" RENAME TO "events_at_idx";
ALTER INDEX "audit"."events_legacy_actor_idx" RENAME TO "events_actor_idx";
COMMENT ON TABLE "audit"."events" IS NULL;
ALTER SEQUENCE "audit"."events_id_seq" OWNED BY "audit"."events"."id";

-- 6) 0001 적용 기록 지우기 — 다음 npm run db:migrate가 (새) 0001을 다시 적용한다
DELETE FROM "drizzle"."__drizzle_migrations"
 WHERE "created_at" = 1796198280770
   AND "hash" IN ('19e0064a195e4b75558f27a72858621e7a1f3406bfc5196160e61d4288c2f922', '7daf666f0f6bc2088e165a263ae13c9469ec95d3e025f797856c6bf6a5383027');

COMMIT;
