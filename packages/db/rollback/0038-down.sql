-- 0038_p4_201_deleg 되돌리기 — 마이그레이터가 읽지 않는 파일(packages/db/migrations 밖). 사람(조정자)이 직접 실행한다.
-- 0038은 더하기만 했다(iam.delegations 표, appr.org_policies goal_pct · sla_days 칸, org.admin_requests 요청 종류 role_change ·
-- 사람마다 하나 색인 · 받는 사람 제약, appr.doc_history act handover). 되돌리면 결재 위임 기록과 운영 목표 값이 사라진다 —
-- 운영 DB면 먼저 pg_dump -t 'iam.delegations' -t 'appr.org_policies'로 남긴다. 운영 목표는 기본값(90% · 3일)으로 돌아간다.
-- 실행: docker exec -i neodb-dev-postgres psql -U neodb_owner -d <DB> -v ON_ERROR_STOP=1 < packages/db/rollback/0038-down.sql
-- 한 트랜잭션 — 어느 단계든 실패하면 아무것도 바뀌지 않는다. **0038이 마지막으로 적용된 마이그레이션일 때만** 쓴다(0039 뒤면 그것부터 되돌린다).
-- 옛 제약이 받지 못하는 행이 남아 있으면 멈춘다(지우지 않는다): 역할 변경 요청(admin_requests kind role_change) · 인계 이력(doc_history act handover).
-- 그 행을 어떻게 할지(남겨 두고 되돌리지 않기 · 따로 보관한 뒤 지우기)는 사람이 정한다.
-- 0038 = journal when 1797142980495 · migrations/0038_p4_201_deleg.sql sha256 06a17375a9b38490ad78c48ed25c1f25fc7e030ec8a08c41d083dbcf92d34b4f
BEGIN;
LOCK TABLE "drizzle"."__drizzle_migrations" IN EXCLUSIVE MODE;
DO $$
DECLARE
	last_at bigint;
	last_hash text;
	n bigint;
BEGIN
	SELECT created_at, hash INTO last_at, last_hash FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC, id DESC LIMIT 1;
	IF last_at IS DISTINCT FROM 1797142980495 OR last_hash IS DISTINCT FROM '06a17375a9b38490ad78c48ed25c1f25fc7e030ec8a08c41d083dbcf92d34b4f' THEN
		RAISE EXCEPTION '마지막으로 적용된 마이그레이션이 0038이 아닙니다(created_at %, hash %) — 아무것도 바꾸지 않고 멈춥니다. 뒤의 마이그레이션부터 되돌리세요', last_at, last_hash;
	END IF;
	SELECT count(*) INTO n FROM "org"."admin_requests" WHERE "kind" = 'role_change';
	IF n > 0 THEN
		RAISE EXCEPTION '역할 변경 요청(role_change) %건이 남아 있습니다 — 아무것도 바꾸지 않고 멈춥니다. 보관 · 정리를 정한 뒤 다시 실행하세요', n;
	END IF;
	SELECT count(*) INTO n FROM "appr"."doc_history" WHERE "act" = 'handover';
	IF n > 0 THEN
		RAISE EXCEPTION '인계 이력(handover) %건이 남아 있습니다 — 아무것도 바꾸지 않고 멈춥니다. 보관 · 정리를 정한 뒤 다시 실행하세요', n;
	END IF;
END $$;
DROP TABLE "iam"."delegations";
ALTER TABLE "appr"."org_policies" DROP CONSTRAINT "org_policies_goal_ck";
ALTER TABLE "appr"."org_policies" DROP COLUMN "goal_pct";
ALTER TABLE "appr"."org_policies" DROP COLUMN "sla_days";
DROP INDEX "org"."admin_requests_rolechg_open_uq";
ALTER TABLE "org"."admin_requests" DROP CONSTRAINT "admin_requests_rolechg_target_ck";
ALTER TABLE "org"."admin_requests" DROP CONSTRAINT "admin_requests_kind_ck";
ALTER TABLE "org"."admin_requests" ADD CONSTRAINT "admin_requests_kind_ck" CHECK ("org"."admin_requests"."kind" in ('policy_loosen', 'role_grant', 'role_widen', 'profile'));
ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'undo', 'submit'));
-- 적용 기록에서 0038을 뺀다(다시 적용할 수 있게) — 위에서 확인한 0038 행만
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797142980495 AND hash = '06a17375a9b38490ad78c48ed25c1f25fc7e030ec8a08c41d083dbcf92d34b4f';
COMMIT;
-- 뒤에 meta/_journal.json · meta/0038_snapshot.json · migrations/0038_p4_201_deleg.sql을 저장소에서 빼야 같은 상태가 된다(git revert).
