# 0045_p5_402_w2 되돌림 절차 (F-1657 · T-P6-103)

0045는 더하기만 했다: `catalog.system_columns.excl_types`(제외할 테이블 유형) 칸 · `system_columns_excl_ck`, `appr.doc_items.applied_seq`(사전 항목 반영 순번) 칸 ·
`doc_items_applied_seq_ck` · `doc_items_applied_seq_uq`, 시퀀스 `appr.dict_apply_seq` · 함수 · 트리거 `doc_items_apply_seq`.
마이그레이터가 읽지 않는 문서다. 사전 점검 SQL은 `packages/db/src/upgrade-checks.ts` `ROLLBACK_PRECHECKS`(`0045.excl_types` · `0045.applied_seq` · `0045.lib_changed_pending`).

## 되돌리기 전 확인

- 0045가 마지막 적용 마이그레이션이 아니면(0046 ~ 0049 …) 뒤의 것부터 차례로 되돌린다. 운영은 되돌리지 않고 스키마를 유지하는 것을 먼저 고른다(이전 앱은 두 칸을 읽지 않는다 — 기본값 `'{}'` · null).
- `runPrechecks(pool, ROLLBACK_PRECHECKS)` 결과를 남긴다. 0건이 아닌 점검이 있으면 아래 ‘보존 · 지우기’의 보존 표를 반드시 만든다.

## 보존 · 지우기

칸을 지우기 전에 같은 트랜잭션에서 보존 표로 복사한다(지운 값은 다시 계산할 수 없다 — 반영 순번은 같은 반영 시각의 순서다). 마지막 순번도 표로 남긴다(복원 때 시퀀스 위치).
그다음 트리거 · 함수 · 시퀀스 · 제약 · 고유 인덱스 · 칸을 지우고, 적용 기록에서 0045 행만 뺀다(다시 올릴 수 있게). 소유 계정(`neodb_owner`)으로 한 트랜잭션에서
(아래 SQL 블록은 통합 시험 `p6-103-hygiene.integration.ts`가 그대로 읽어 돌린다 — 고치면 시험도 함께 확인).
보존하기 전에 두 표를 **같은 순서(`appr.doc_items` → `catalog.system_columns`)로 EXCLUSIVE 잠금**한다(TP6103-RR1-01). EXCLUSIVE는 읽기(ACCESS SHARE)만
허용하고 INSERT · UPDATE · DELETE(ROW EXCLUSIVE)와 `SELECT ... FOR UPDATE`(ROW SHARE)를 커밋까지 기다리게 한다 — 복사한 뒤 · 칸을 지우기 전에 결재 반영이나
시스템 컬럼 설정 저장(`system-life.service.ts`)이 커밋되어 보존 표에 없는 값이 사라지는 일을 막는다. SHARE ROW EXCLUSIVE도 쓰기는 막지만 행 잠금 읽기를
통과시켜 잠금 순서가 섞일 수 있어 doc_items와 같은 EXCLUSIVE로 맞췄다. 뒤의 `alter table`은 어차피 ACCESS EXCLUSIVE로 올린다.

```sql
begin;
lock table appr.doc_items in exclusive mode;
lock table catalog.system_columns in exclusive mode;
create table catalog.system_columns_0045_keep as select id, excl_types from catalog.system_columns where excl_types <> '{}'::text[];
create table appr.doc_items_0045_keep as select doc_id, key, applied_seq from appr.doc_items where applied_seq is not null;
create table appr.dict_apply_seq_0045_keep as select coalesce(max(applied_seq), 0)::bigint as last_seq from appr.doc_items;
drop trigger doc_items_apply_seq on appr.doc_items;
drop function appr.doc_items_apply_seq();
drop sequence appr.dict_apply_seq;
alter table appr.doc_items drop constraint doc_items_applied_seq_ck;
drop index appr.doc_items_applied_seq_uq;
alter table catalog.system_columns drop constraint system_columns_excl_ck;
alter table appr.doc_items drop column applied_seq;
alter table catalog.system_columns drop column excl_types;
delete from drizzle.__drizzle_migrations where created_at = 1797323449956;  -- 0045 행만(meta/_journal.json의 0045 when)
commit;
```

## 복원

**재적용 직전부터 아래 복원 트랜잭션 커밋까지 앱을 멈춘다**(api · worker 프로세스 중지 — 점검 모드는 쓰지 않는다: 결재 반영 · 시스템 컬럼 설정 저장은
점검 모드로 막는 경로가 따로 없다). 재적용으로 칸이 다시 생긴 뒤 복원 전에 들어온 결재 반영 · 시스템 컬럼 설정 쓰기는 복원이 덮어써 최신 값이 사라지기
때문이다. 앱을 멈춘 뒤 0045를 다시 올린다(`npm run db:migrate` — 칸 · 트리거가 다시 생긴다). 복원 트랜잭션도 두 표를 되돌림과 같은 순서 · 같은 EXCLUSIVE
잠금으로 잡아, 멈추지 못한 연결이 남아 있어도 복원 중에는 쓰지 못하게 한다. 복원을 커밋하고 값을 확인한 뒤 앱을 다시 띄운다. 재적용은 **이미 반영된 모든 항목**(되돌린 동안 반영된
항목 포함)에 끝난 시각 순으로 순번을 새로 매긴다 — 보존 순번과 순서가 다르면(같은 문서가 늦게 끝났는데 먼저 반영된 경우 등) 보존값을 그대로 덮을 때
다른 행이 그 순번을 이미 갖고 있어 `doc_items_applied_seq_uq`(23505)에 걸린다. 그래서 소유 계정으로 쓰기를 막은 한 트랜잭션에서
① 재적용이 채운 순번을 모두 비우고 ② 보존값을 복원하고(되돌린 동안 반영된 항목은 NULL 그대로) ③ 시퀀스 위치를 맞춘다:

```sql
begin;
lock table appr.doc_items in exclusive mode;
lock table catalog.system_columns in exclusive mode;
alter table appr.doc_items disable trigger doc_items_apply_seq;
update appr.doc_items set applied_seq = null where applied_seq is not null;
update catalog.system_columns s set excl_types = k.excl_types from catalog.system_columns_0045_keep k where s.id = k.id;
update appr.doc_items d set applied_seq = k.applied_seq from appr.doc_items_0045_keep k where d.doc_id = k.doc_id and d.key = k.key and d.status = 'applied';
select setval('appr.dict_apply_seq', greatest((select coalesce(max(applied_seq), 0) from appr.doc_items), (select last_seq from appr.dict_apply_seq_0045_keep), 1));
alter table appr.doc_items enable trigger doc_items_apply_seq;
commit;
```

- 트리거를 끈 것은 ①을 위해서다(켜 둔 트리거는 이미 매긴 순번을 지우는 갱신을 되돌린다). 트랜잭션이 실패하면 트리거 끄기도 함께 되돌아간다.
- 되돌린 동안 새로 applied가 된 항목은 순번이 없다(null) — 시점 비교(dictCompare)는 반영 시각만으로 본다.
- 보존 당시 applied였다가 지금은 아닌 항목은 복원하지 않는다(`doc_items_applied_seq_ck`).
- 보존 표(`*_0045_keep` 셋)는 복원 확인 뒤 지운다.

## 새 토픽 행

- `'model.lib_changed'` 토픽은 0046이 값 목록에 더했다(0045가 아니다 — TP5402-01). 0045까지 되돌리려면 0046을 먼저 되돌려야 하고, 그 전에
  `0045.lib_changed_pending`(전달 안 된 `'model.lib_changed'` 행)이 0건이 될 때까지 worker가 전달을 끝내게 둔다.
- 전달이 끝난 `'model.lib_changed'` 행도 옛 제약을 통과하지 못한다 — `create table outbox.events_0046_keep as select * from outbox.events where topic = 'model.lib_changed'`로 보존한 뒤 지우고 제약을 다시 만든다.
- 실패(failed_at)로 끝난 행은 보존 표에만 남긴다 — 다시 올린 뒤 다시 보낼지는 사람이 정한다.
