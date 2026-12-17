# 0045_p5_402_w2 되돌림 절차 (F-1657 · T-P6-103)

0045는 더하기만 했다: `catalog.system_columns.excl_types`(제외할 테이블 유형) 칸 · `system_columns_excl_ck`, `appr.doc_items.applied_seq`(사전 항목 반영 순번) 칸 ·
`doc_items_applied_seq_ck` · `doc_items_applied_seq_uq`, 시퀀스 `appr.dict_apply_seq` · 함수 · 트리거 `doc_items_apply_seq`.
마이그레이터가 읽지 않는 문서다. 사전 점검 SQL은 `packages/db/src/upgrade-checks.ts` `ROLLBACK_PRECHECKS`(`0045.excl_types` · `0045.applied_seq` · `0045.lib_changed_pending`).

## 되돌리기 전 확인

- 0045가 마지막 적용 마이그레이션이 아니면(0046 ~ 0049 …) 뒤의 것부터 차례로 되돌린다. 운영은 되돌리지 않고 스키마를 유지하는 것을 먼저 고른다(이전 앱은 두 칸을 읽지 않는다 — 기본값 `'{}'` · null).
- `runPrechecks(pool, ROLLBACK_PRECHECKS)` 결과를 남긴다. 0건이 아닌 점검이 있으면 아래 ‘보존’을 먼저 한다.

## 보존

칸을 지우기 전에 같은 트랜잭션에서 보존 표로 복사한다(지운 값은 다시 계산할 수 없다 — 반영 순번은 같은 반영 시각의 순서다):

```sql
create table catalog.system_columns_0045_keep as select id, excl_types from catalog.system_columns where excl_types <> '{}'::text[];
create table appr.doc_items_0045_keep as select doc_id, key, applied_seq from appr.doc_items where applied_seq is not null;
select coalesce(max(applied_seq), 0) as last_seq from appr.doc_items;  -- 기록해 둔다(복원 때 시퀀스 위치)
```

그다음 트리거 `doc_items_apply_seq` · 함수 `appr.doc_items_apply_seq` · 시퀀스 `appr.dict_apply_seq` · 제약(`doc_items_applied_seq_ck` · `doc_items_applied_seq_uq` · `system_columns_excl_ck`) · 칸(`applied_seq` · `excl_types`) 순으로 지운다.

## 복원

0045를 다시 올린 뒤(칸 · 트리거가 다시 생김) 같은 트랜잭션에서:

```sql
alter table appr.doc_items disable trigger doc_items_apply_seq;
update catalog.system_columns s set excl_types = k.excl_types from catalog.system_columns_0045_keep k where s.id = k.id;
update appr.doc_items d set applied_seq = k.applied_seq from appr.doc_items_0045_keep k where d.doc_id = k.doc_id and d.key = k.key and d.status = 'applied';
select setval('appr.dict_apply_seq', greatest((select coalesce(max(applied_seq), 0) from appr.doc_items), 1));
alter table appr.doc_items enable trigger doc_items_apply_seq;
```

되돌린 동안 새로 applied가 된 항목은 순번이 없다(null) — 시점 비교(dictCompare)는 반영 시각만으로 본다. 보존 표는 복원 확인 뒤 지운다.

## 새 토픽 행

- `'model.lib_changed'` 토픽은 0046이 값 목록에 더했다(0045가 아니다 — TP5402-01). 0045까지 되돌리려면 0046을 먼저 되돌려야 하고, 그 전에
  `0045.lib_changed_pending`(전달 안 된 `'model.lib_changed'` 행)이 0건이 될 때까지 worker가 전달을 끝내게 둔다.
- 전달이 끝난 `'model.lib_changed'` 행도 옛 제약을 통과하지 못한다 — `create table outbox.events_0046_keep as select * from outbox.events where topic = 'model.lib_changed'`로 보존한 뒤 지우고 제약을 다시 만든다.
- 실패(failed_at)로 끝난 행은 보존 표에만 남긴다 — 다시 올린 뒤 다시 보낼지는 사람이 정한다.
