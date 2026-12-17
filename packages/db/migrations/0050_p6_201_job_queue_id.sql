-- T-P6-201 수정 2(D-187) — ops.job_runs에 큐(pg-boss) 작업 id 칸(NULL 허용) + 조회 색인. 더하기만(기존 행 · 칸 변경 없음, 기존 행은 NULL).
-- 강제 종료 시도의 소진 여부를 같은 큐의 아무 실패가 아니라 그 작업의 상태로만 확정한다(설계 04 §8.10 T-09 · 재리뷰 TP6201-RR1-02).
-- 권한: neodb_ops_worker는 표 단위(0048 · infra/postgres/initdb/10-roles.sql)라 새 칸에도 그대로 닿는다 — 따로 주지 않는다.
-- 되돌리기: packages/db/rollback/0050-down.sql(마지막 적용이 0050일 때만 — 색인 · 칸 · 적용 기록을 뗀다).
ALTER TABLE "ops"."job_runs" ADD COLUMN "queue_job_id" uuid;--> statement-breakpoint
CREATE INDEX "job_runs_queue_job_idx" ON "ops"."job_runs" USING btree ("queue_job_id");