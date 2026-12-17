# 0010_user_areas_hist_acts 되돌림 조건 (F-471 · T-P6-103)

0010은 더하기만 했다: `iam.user_areas`(할당 업무 영역) 표 · 색인 · 외래 키, `appr.doc_history_act_ck` 허용 값 넓히기(`'attach_final'` · `'biz_unassigned'`).
마이그레이터가 읽지 않는 문서다. 사전 점검 SQL은 `packages/db/src/upgrade-checks.ts` `ROLLBACK_PRECHECKS`(`0010.new_acts` · `0010.user_areas`) — `runPrechecks`로 돌린다(읽기만).

## 스키마 유지(권장)

- 0010 뒤 마이그레이션(0011 ~)이 이 표 · 값을 전제로 한다. 운영에서 0010만 골라 되돌리지 않는다 — 앱을 이전 판으로 돌릴 때도 **스키마는 그대로 둔다**.
- 넓힌 CHECK는 이전 앱이 쓰는 값(`approve` · `reject` · `reject_items` · `withdraw` · `recheck_fail` · `submit`)을 모두 받는다. 이전 앱은 `iam.user_areas`를 읽지 않으므로 표가 남아도 동작이 같다.

## 이전 앱으로 돌아가는 조건

- 이전 앱(0010 전 판)으로 돌아가도 되는 때: `0010.new_acts` 점검과 상관없이 가능 — 이전 앱은 이력을 읽을 때 모르는 act를 이름 없이 보인다(결재 이력 화면의 ‘최종본 첨부’ · ‘업무 할당 해제’ 줄이 빈 이름).
- 할당 영역으로 거른 화면(검토 단계 · FB-7)은 이전 앱에 없다 — 할당은 남아 있고, 앱을 다시 올리면 그대로 쓰인다.

## 복구점 복원 조건

- 0010 전 복구점(백업)으로 DB 전체를 되돌리면 그 뒤 기록(결재 이력 · 할당 · 그 밖 모든 업무 기록)이 함께 사라진다. 복구점 복원은 **장애 복구일 때만** — 이력 값 때문에 하지 않는다.
- 복원 전 `pg_dump -t appr.doc_history -t iam.user_areas`로 남기고, 복원 뒤 다시 넣을 행은 사람이 고른다.

## 제약을 되돌릴 때 행 보존

옛 CHECK(0005 목록)를 다시 만들어야만 하는 경우(개발 · worktree DB에서만):

1. `0010.new_acts`가 0건이 아니면 멈춘다 — `'attach_final'` · `'biz_unassigned'` 이력 행은 옛 제약을 통과하지 못한다. 지우지 않는다: `create table appr.doc_history_0010_keep as select * from appr.doc_history where act in ('attach_final', 'biz_unassigned')`로 보존한 뒤에만 지울지 사람이 정한다.
2. `0010.user_areas`가 0건이 아니면 `create table iam.user_areas_0010_keep as select * from iam.user_areas`로 보존한 뒤 표를 지운다. 다시 올릴 때 `insert into iam.user_areas select * from iam.user_areas_0010_keep on conflict do nothing`.
3. 0011 이후가 적용돼 있으면 그것부터 차례로 되돌린다(뒤 마이그레이션이 이력 값을 더 넓혔다 — 0038 `handover` 등).
