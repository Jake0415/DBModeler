-- T-P5-404 — outbox 토픽 'model.lib_changed'(공통 엔터티 원본 새 확정본 알림 — RP-R03 · 33 §3-5 · TP5402-01)를 값 목록에 더한다.
-- 발행(api 모델 확정 트랜잭션) · worker 처리기와 함께 켠다. 값 목록만 넓히므로 기존 행은 그대로 검사를 통과한다(지우는 데이터 없음).
-- 되돌리기: 'model.lib_changed' 행이 남아 있으면 먼저 처리(전달 완료)되었는지 확인하고 지운 뒤, 이 목록에서 그 값을 뺀 0037 목록으로 제약을 다시 만든다.
ALTER TABLE "outbox"."events" DROP CONSTRAINT "events_topic_ck";--> statement-breakpoint
ALTER TABLE "outbox"."events" ADD CONSTRAINT "events_topic_ck" CHECK ("outbox"."events"."topic" in ('appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed'));
