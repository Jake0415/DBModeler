-- T-P4-002 엑셀 일괄 기준본 범위(applyScope — BH-excel-import-052 · F-1271 · D-126): dict_batch_rows.st에 'out'(기준본 범위 밖 — 비교 · 신청 안 함)을 더한다. 지우는 변경 없음 — CHECK 값만 넓힌다.
-- 되돌리기: st = 'out' 행을 지운 뒤(범위 밖 행 — 보정본에만 쓰이는 행) 제약 dict_batch_rows_st_ck를 DROP하고 'out' 없는 목록으로 다시 ADD.
ALTER TABLE "intake"."dict_batch_rows" DROP CONSTRAINT "dict_batch_rows_st_ck";--> statement-breakpoint
ALTER TABLE "intake"."dict_batch_rows" ADD CONSTRAINT "dict_batch_rows_st_ck" CHECK ("intake"."dict_batch_rows"."st" in ('new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing', 'out'));
