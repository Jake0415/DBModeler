-- T-P2-503c 수정 1(D-062 · 리뷰 TP2503c-01) 판정 세대 공유 잠금 읽기: collab 표준 맞추기 적용(bulk)의 최종 세대 확인이 세대 올리기(judge_bump — 0013, 행 FOR UPDATE)와
-- 같은 잠금 규약을 쓰게 한다. 앱 계정은 judge_gens를 SELECT만 할 수 있어(0013 ④) FOR SHARE를 직접 걸 수 없다 — 정의자 함수가 행을 FOR SHARE로 읽는다.
-- 행 잠금은 부른 트랜잭션에 걸린다: 확인한 묶음이 커밋할 때까지 judge_bump는 기다리고, 이미 진행 중인 judge_bump가 있으면 이 함수가 그 커밋을 기다린 뒤 새 세대를 읽는다.
-- 표 · 데이터 변경 없음(함수만). 소유자 = 마이그레이션 계정(neodb_owner — judge_gens 소유자와 같음).
CREATE FUNCTION model.judge_gens_share() RETURNS TABLE(kind text, gen bigint) LANGUAGE sql SECURITY DEFINER
  SET search_path = model, pg_temp AS $$
  SELECT g.kind, g.gen FROM model.judge_gens g ORDER BY g.kind FOR SHARE
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION model.judge_gens_share() FROM PUBLIC, neodb_app, neodb_ro, neodb_backup;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION model.judge_gens_share() TO neodb_app;
