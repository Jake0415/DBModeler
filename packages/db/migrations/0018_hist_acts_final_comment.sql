-- T-P2-G6F15 결재 이력 act 두 개를 더한다 — final_unassigned(최종 승인 담당자 없음 — 담당 지정 필요, 목업 approvals.html 917줄 · BH-approvals-118) · comment(의견, 목업 699 · 731 ~ 732줄 · BH-approvals-090, D-072).
-- 지우는 변경 없음 — 행 · 칸은 그대로 두고 제약 doc_history_act_ck만 같은 이름으로 DROP · ADD(허용 값을 넓히기만 — 기존 행은 모두 새 제약을 만족, 0010과 같은 방식). 권한은 표 단위 그대로(새 GRANT 없음).
-- 되돌리기(제약만 옛 값 목록으로 — 이력 행은 지우지 않는다. NOT VALID라 이미 쌓인 final_unassigned · comment 행은 남고 새로 넣는 것만 막힌다):
--   ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";
--   ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'submit')) NOT VALID;
ALTER TABLE "appr"."doc_history" DROP CONSTRAINT "doc_history_act_ck";--> statement-breakpoint
ALTER TABLE "appr"."doc_history" ADD CONSTRAINT "doc_history_act_ck" CHECK ("appr"."doc_history"."act" in ('approve', 'reject', 'reject_items', 'withdraw', 'recheck_fail', 'attach_final', 'biz_unassigned', 'final_unassigned', 'comment', 'submit'));