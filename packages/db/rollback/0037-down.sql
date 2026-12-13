-- 0037_p4_301_auth 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 0037은 더하기만 했다(iam.auth_policy · iam.sso_links · iam.sso_flows · iam.sso_seen · org.mail · notify.mails 표, iam.users.expired_at 칸,
-- outbox.events 토픽 제약에 auth.break_glass · org.admin_request 더함). 되돌리면 인증 방식 설정 · SSO 계정 연결 · 메일 설정 · 메일 발송 기록이 사라진다 —
-- 운영 DB면 먼저 pg_dump -t 'iam.auth_policy' -t 'iam.sso_links' -t 'org.mail' -t 'notify.mails'로 남긴다. 인증 방식은 ID · 비밀번호(기본)로 돌아간다.
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb_owner -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0037-down.sql
-- 한 트랜잭션 — 어느 단계든 실패하면 아무것도 바뀌지 않는다. **0037이 마지막으로 적용된 마이그레이션일 때만** 쓴다(0038 뒤면 그것부터 되돌린다).
-- 새 토픽(auth.break_glass · org.admin_request) outbox 행이 남아 있으면 멈춘다 — 전달이 끝났으면 지운 뒤, 아니면 처리를 기다린 뒤 다시 실행한다.
-- 0037 = journal when 1797127597759 · migrations/0037_p4_301_auth.sql sha256 1c3ee23d96ecefe17bcdaeb2b2634b470fa9b4dafd78964b0c8ef36fa9a82b17
BEGIN;
LOCK TABLE "drizzle"."__drizzle_migrations" IN EXCLUSIVE MODE;
DO $$
DECLARE
	last_at bigint;
	last_hash text;
	n bigint;
BEGIN
	SELECT created_at, hash INTO last_at, last_hash FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC, id DESC LIMIT 1;
	IF last_at IS DISTINCT FROM 1797127597759 OR last_hash IS DISTINCT FROM '1c3ee23d96ecefe17bcdaeb2b2634b470fa9b4dafd78964b0c8ef36fa9a82b17' THEN
		RAISE EXCEPTION '마지막으로 적용된 마이그레이션이 0037이 아닙니다(created_at %, hash %) — 아무것도 바꾸지 않고 멈춥니다. 뒤의 마이그레이션부터 되돌리세요', last_at, last_hash;
	END IF;
	SELECT count(*) INTO n FROM "outbox"."events" WHERE "topic" IN ('auth.break_glass', 'org.admin_request');
	IF n > 0 THEN
		RAISE EXCEPTION '새 토픽 outbox 행 %건이 남아 있습니다 — 아무것도 바꾸지 않고 멈춥니다. 처리를 끝낸 뒤 다시 실행하세요', n;
	END IF;
END $$;
DROP TABLE "notify"."mails";
DROP TABLE "org"."mail";
DROP TABLE "iam"."sso_seen";
DROP TABLE "iam"."sso_flows";
DROP TABLE "iam"."sso_links";
DROP TABLE "iam"."auth_policy";
ALTER TABLE "iam"."users" DROP COLUMN "expired_at";
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done'));
-- 적용 기록에서 0037을 뺀다(다시 적용할 수 있게) — 위에서 확인한 0037 행만
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797127597759 AND hash = '1c3ee23d96ecefe17bcdaeb2b2634b470fa9b4dafd78964b0c8ef36fa9a82b17';
COMMIT;
-- 뒤에 meta/_journal.json · meta/0037_snapshot.json · migrations/0037_p4_301_auth.sql을 저장소에서 빼야 같은 상태가 된다(git revert).
