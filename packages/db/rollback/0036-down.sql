-- 0036_p4_101_org 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 0036은 더하기만 했다(org 스키마 · 표 3개 · 시퀀스 · iam.users.project_id 외래 키 · 자리 사업 행). 되돌리면 org 스키마의 행(관리 변경 확인 요청 ·
-- 사업 · 기관 정보)이 사라진다 — 운영 DB면 먼저 pg_dump -n org로 남긴다. iam.users.project_id 값은 그대로 남는다(외래 키만 뗀다).
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb_owner -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0036-down.sql
-- 한 트랜잭션 — 어느 단계든 실패하면 아무것도 바뀌지 않는다. **0036이 마지막으로 적용된 마이그레이션일 때만** 쓴다(0037 뒤면 그것부터 되돌린다).
BEGIN;
ALTER TABLE "iam"."users" DROP CONSTRAINT IF EXISTS "users_project_id_projects_id_fk";
DROP SCHEMA "org" CASCADE;
-- 적용 기록에서 0036을 뺀다(다시 적용할 수 있게) — hash는 migrations/0036_p4_101_org.sql의 sha256
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM drizzle.__drizzle_migrations)
  AND hash = (SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1);
COMMIT;
-- 뒤에 meta/_journal.json · meta/0036_snapshot.json · migrations/0036_p4_101_org.sql을 저장소에서 빼야 같은 상태가 된다(git revert).
