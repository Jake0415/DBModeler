-- T-P3-004 수정 3(TP3004-R2-01) — 한 처리 id(op_id)는 결정(승인 · 반려) 하나에만. 지우는 변경 없음(색인 하나만 추가 — 행 · 칸 그대로).
-- appr.doc_history 결정 행(act approve · reject, op_id 있음)의 (doc_id, op_id) 부분 유일 색인 doc_history_op_uq.
--   같은 문서에서 이미 결정 행이 쓴 op_id로 두 번째 결정을 넣으면 23505(제약 이름 doc_history_op_uq) → 서버 409 CONFLICT_STATE(detail.reason OP_ID_USED · T-P3-005).
--   반려 표시(reject_items) · 실행 취소(undo) 행, op_id 없는 행, 다른 문서는 색인 밖(같은 처리의 반려 표시는 여러 줄이어도 된다).
--   실행 취소의 복원 대상은 결정보다 앞서 같은 op_id로 남은 반려 표시만(@neodb/rules apprUndoWithItems · apprLiveHist).
-- 기존 행: op_id는 0025에서 생긴 칸이고 0025 전 행은 NULL — 같은 문서 · 같은 op_id 결정 행이 둘 이상이면 색인 만들기가 실패한다(23505).
--   수정 4(followup): 색인 전에 중복을 먼저 찾아, 있으면 중복 묶음 수 · 행 수를 담은 오류(RAISE EXCEPTION · P0001)로 멈춘다 — 행은 지우지 않는다(트랜잭션 롤백).
--   그때는 행을 지우지 말고 위반 행을 찾아 처리한다(오류 HINT에도 같은 조회):
--   select doc_id, op_id, count(*) from appr.doc_history where op_id is not null and act in ('approve', 'reject') group by 1, 2 having count(*) > 1;
-- op_id 칸 보강: 0025는 수정 2(TP3004-R1-02)에서 op_id 칸이 더해졌다 — 그 전 0025를 이미 적용한 DB(worktree DB 등)에는 칸이 없으므로
--   여기서 IF NOT EXISTS로 더한다(새 DB는 0025에서 이미 생겨 아무 일도 하지 않는다. NULL 허용 · 기본값 없음 — 기존 행 NULL).
-- 되돌리기: DROP INDEX "appr"."doc_history_op_uq"; (op_id 칸은 남겨 둔다 — 0025 되돌리기와 같은 이유)
ALTER TABLE "appr"."doc_history" ADD COLUMN IF NOT EXISTS "op_id" uuid;--> statement-breakpoint
DO $$
DECLARE
  g bigint;
  n bigint;
BEGIN
  SELECT count(*), coalesce(sum(c), 0) INTO g, n FROM (
    SELECT count(*) AS c FROM "appr"."doc_history"
    WHERE "op_id" is not null and "act" in ('approve', 'reject')
    GROUP BY "doc_id", "op_id" having count(*) > 1
  ) d;
  IF g > 0 THEN
    RAISE EXCEPTION '0026 doc_history_op_uq: 같은 문서 · 같은 처리 id(op_id)의 결정 행(approve · reject)이 이미 중복 %묶음 · %행 — 색인을 만들 수 없어 멈춘다(행은 지우지 않았다)', g, n
      USING HINT = 'select doc_id, op_id, count(*) from appr.doc_history where op_id is not null and act in (''approve'', ''reject'') group by 1, 2 having count(*) > 1;';
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "doc_history_op_uq" ON "appr"."doc_history" USING btree ("doc_id","op_id") WHERE "appr"."doc_history"."op_id" is not null and "appr"."doc_history"."act" in ('approve', 'reject');
