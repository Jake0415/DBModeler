# D-062 — 503c 세대 확인 잠금: 0016 마이그레이션(SECURITY DEFINER 함수)을 503c 작업자가 직접 쓴다

- 날짜: 2026-12-08 · 결정: 조정자(위임 모드) · 사후 검토 대기
- 배경: T-P2-503c 수정 1 TP2503c-01(확인 → 커밋 사이 세대 갱신 끼어듦 막기). collab 앱 계정(neodb_app)은 0013에서 `model.judge_gens` SELECT만 받아 `FOR SHARE` · `LOCK TABLE SHARE`를 잡을 수 없다(UPDATE 권한 필요).
- 선택지: (A) SECURITY DEFINER 함수 `model.judge_gens_share()`(본문 `SELECT kind, gen FROM model.judge_gens FOR SHARE`, EXECUTE는 neodb_app에만) · (B) neodb_app에 UPDATE 권한 — 0013 설계(앱이 세대를 직접 못 씀)를 약하게 함 · (C) 01을 followups로 — 옛 세대로 계산한 변경이 저장될 구멍이 남음.
- **결정: A.** 권한을 넓히지 않고 잠금만 빌려 준다. 함수는 `SET search_path = model, pg_temp`로 고정하고 소유자는 0013의 세대 테이블 소유자와 같게, `REVOKE ALL ... FROM PUBLIC` 뒤 neodb_app에만 EXECUTE.
- **쓰기 범위 예외**: 공용 패키지(migrations)는 계약 담당 몫이지만, 이 한 파일(0016 + drizzle meta 저널 · 스냅샷)은 503c 작업자가 자기 worktree에서 쓴다 — 지금 다른 계약 작업 · 마이그레이션 작업이 없고(0015 뒤 겹침 없음 확인), 회차 대기를 줄이기 위해서다. 잠금 파일 · 다른 패키지는 손대지 않는다. 병합 때 G4에 `npm run db:migrate` · 통합 시험을 넣는다.
- 되돌리기: 0017에서 `DROP FUNCTION model.judge_gens_share()` 후 bulk.ts check를 이전 비교(잠금 없음)로 되돌린다. 보안을 낮추는 결정 아님(권한 확대 없음).
