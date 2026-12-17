-- T-P6-103 계약③ — 권한 · 값 목록만 넓힌다(데이터를 지우는 변경 없음, 기존 행은 그대로 새 제약을 통과한다).
-- ① F-1408: 앱 계정이 notify.mails.to_addr를 고칠 수 있게(보낼 때 바뀐 주소를 기록에 남긴다 — 0037은 상태 열만 UPDATE 권한).
-- ② 201 요청: outbox 토픽 'ops.alert'(운영 알림 통지 — worker 알림 전이 트랜잭션이 넣는다, domain OPS_ALERT_OUTBOX_TOPIC · opsAlertBizKey).
-- ③ 201 요청: neodb_ops_worker가 outbox.events에 넣고(RETURNING id · ON CONFLICT (biz_key)에 필요한 id · biz_key 열 읽기만) 시퀀스를 쓴다.
--    읽기(payload) · 고치기 · 지우기는 주지 않는다. pg_notify는 PUBLIC 함수라 따로 주지 않는다.
-- 되돌리기: ①은 REVOKE UPDATE ("to_addr") ON notify.mails FROM neodb_app. ②는 'ops.alert' 행이 모두 전달 완료(delivered_at)인지 확인하고 지운 뒤
--   이 목록에서 그 값을 뺀 0046 목록으로 제약을 다시 만든다. ③은 아래 worker-outbox 문장의 GRANT를 REVOKE로(10-roles.sql 같은 묶음도 함께 뺀다).
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed', 'ops.alert'));--> statement-breakpoint
GRANT UPDATE ("to_addr") ON "notify"."mails" TO neodb_app;--> statement-breakpoint
-- 운영 역할 outbox 권한 — 역할이 있을 때만(없으면 NOTICE). 아래 표시 사이 문장은 10-roles.sql과 같아야 한다(test/p6-103-schema.test.ts가 본다).
DO $ops_outbox$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neodb_ops_worker') THEN
		-- ops-grants:worker-outbox:begin
		REVOKE ALL ON outbox.events FROM neodb_ops_worker;
		REVOKE ALL ON SEQUENCE outbox.events_id_seq FROM neodb_ops_worker;
		GRANT USAGE ON SCHEMA outbox TO neodb_ops_worker;
		GRANT INSERT ON outbox.events TO neodb_ops_worker;
		GRANT SELECT (id, biz_key) ON outbox.events TO neodb_ops_worker;
		GRANT USAGE ON SEQUENCE outbox.events_id_seq TO neodb_ops_worker;
		-- ops-grants:worker-outbox:end
	ELSE
		RAISE NOTICE '역할 neodb_ops_worker 없음 — outbox 권한을 건너뜁니다. 역할 초기화(npm run db:roles · worktree-env.ps1 · 새 컨테이너 initdb)가 역할을 만들고 권한을 줍니다';
	END IF;
END
$ops_outbox$;
