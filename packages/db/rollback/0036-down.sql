-- 0036_p4_101_org 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 0036은 더하기만 했다(org 스키마 · 표 3개 · 시퀀스 · iam.users.project_id 외래 키 · 자리 사업 행). 되돌리면 org 스키마의 행(관리 변경 확인 요청 ·
-- 사업 · 기관 정보)이 사라진다 — 운영 DB면 먼저 pg_dump -n org로 남긴다. iam.users.project_id 값은 그대로 남는다(외래 키만 뗀다).
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb_owner -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0036-down.sql
-- 한 트랜잭션 — 어느 단계든 실패하면 아무것도 바뀌지 않는다. **0036이 마지막으로 적용된 마이그레이션일 때만** 쓴다(0037 뒤면 그것부터 되돌린다).
-- 0036 = journal when 1797116987250 · migrations/0036_p4_101_org.sql sha256 29a30b8b1344fe80fa988792e8f2b8cf59ddfc575f4319a59222717db544eed6
-- 사전 점검(TP4101-05): select id, hash, created_at from drizzle.__drizzle_migrations order by created_at desc limit 1; → 위 시각 · 해시여야 한다(아래 트랜잭션이 다시 검사하고 다르면 멈춘다)
BEGIN;
LOCK TABLE "drizzle"."__drizzle_migrations" IN EXCLUSIVE MODE;
DO $$
DECLARE
	last_at bigint;
	last_hash text;
BEGIN
	SELECT created_at, hash INTO last_at, last_hash FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC, id DESC LIMIT 1;
	IF last_at IS DISTINCT FROM 1797116987250 OR last_hash IS DISTINCT FROM '29a30b8b1344fe80fa988792e8f2b8cf59ddfc575f4319a59222717db544eed6' THEN
		RAISE EXCEPTION '마지막으로 적용된 마이그레이션이 0036이 아닙니다(created_at %, hash %) — 아무것도 바꾸지 않고 멈춥니다. 뒤의 마이그레이션부터 되돌리세요', last_at, last_hash;
	END IF;
END $$;
ALTER TABLE "iam"."users" DROP CONSTRAINT IF EXISTS "users_project_id_projects_id_fk";
DROP SCHEMA "org" CASCADE;
-- 적용 기록에서 0036을 뺀다(다시 적용할 수 있게) — 위에서 확인한 0036 행만
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797116987250 AND hash = '29a30b8b1344fe80fa988792e8f2b8cf59ddfc575f4319a59222717db544eed6';
COMMIT;
-- 뒤에 meta/_journal.json · meta/0036_snapshot.json · migrations/0036_p4_101_org.sql을 저장소에서 빼야 같은 상태가 된다(git revert).
