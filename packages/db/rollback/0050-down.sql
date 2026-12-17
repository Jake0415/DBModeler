-- 0050_p6_201_job_queue_id 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 0050은 더하기만 했다(ops.job_runs.queue_job_id 칸 · job_runs_queue_job_idx 색인 — D-187). 되돌리면 시도마다 남긴 큐 작업 id만 사라진다
-- (실행 기록 행은 그대로). 되돌린 뒤 worker는 칸이 없어 시작 기록이 실패하고(작업은 그대로 돈다 — 경고 로그), 강제 종료 시도의 소진은 시도 번호로만 판정한다.
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb_owner -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0050-down.sql
-- 한 트랜잭션 — 어느 단계든 실패하면 아무것도 바뀌지 않는다. **0050이 마지막으로 적용된 마이그레이션일 때만** 쓴다(0051 뒤면 그것부터 되돌린다).
-- 0050 = journal when 1797541669480 · migrations/0050_p6_201_job_queue_id.sql sha256 136ec65dd7d186b86b837a37f7a0df715454603473b6bd4896c1ad60b263fa56
BEGIN;
LOCK TABLE "drizzle"."__drizzle_migrations" IN EXCLUSIVE MODE;
DO $$
DECLARE
	last_at bigint;
	last_hash text;
BEGIN
	SELECT created_at, hash INTO last_at, last_hash FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC, id DESC LIMIT 1;
	IF last_at IS DISTINCT FROM 1797541669480 OR last_hash IS DISTINCT FROM '136ec65dd7d186b86b837a37f7a0df715454603473b6bd4896c1ad60b263fa56' THEN
		RAISE EXCEPTION '마지막으로 적용된 마이그레이션이 0050이 아닙니다(created_at %, hash %) — 아무것도 바꾸지 않고 멈춥니다. 뒤의 마이그레이션부터 되돌리세요', last_at, last_hash;
	END IF;
END $$;
DROP INDEX "ops"."job_runs_queue_job_idx";
ALTER TABLE "ops"."job_runs" DROP COLUMN "queue_job_id";
-- 적용 기록에서 0050을 뺀다(다시 적용할 수 있게) — 위에서 확인한 0050 행만
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797541669480 AND hash = '136ec65dd7d186b86b837a37f7a0df715454603473b6bd4896c1ad60b263fa56';
COMMIT;
-- 뒤에 meta/_journal.json · meta/0050_snapshot.json · migrations/0050_p6_201_job_queue_id.sql을 저장소에서 빼야 같은 상태가 된다(git revert).
