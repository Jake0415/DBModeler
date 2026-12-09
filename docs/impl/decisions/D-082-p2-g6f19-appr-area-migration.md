# D-082 — G6F19가 결재 문서 검사 제약 마이그레이션(0020)을 직접 더한다

- 날짜: 2026-12-09 · 결정: 조정자(위임 모드) · 사후 검토용
- 경과: G6F19는 F-735 ②로 approvalsCreate가 `area`를 받게 했다(BH-approvals-163). 그런데 DB 검사 제약 `appr.documents_target_ck`(migrations/0005, schema-appr.ts 106)가 ‘type = dict면 area is null’을 강제해서, dict 문서에 area를 넣으면 500(23514)이 난다.
- 결정: **(B) 이 작업(BE)이 `packages/db/migrations/0020_*.sql` + `packages/db` schema-appr.ts 제약 정의를 더한다**(공용 패키지 범위 예외).
  - 새 제약: dict 문서는 `system_code is null`만 지키고, area는 null이어도 값이 있어도 된다.
  - 제약을 **넓히기만** 하므로 데이터를 지우지 않는다.
  - 지금 도는 다른 계약 작업이 없어 번호가 겹치지 않는다.
- 이유: 계약 작업을 따로 하나 세우면 한 단계가 더 늘어난다. 바뀌는 것은 제약 하나를 넓히는 일뿐이다.
- 지키는 것: 잠금 파일 · 계약 조각(api-client)은 고치지 않는다. 마이그레이션은 이 worktree DB에만 적용한다. G4에서 main DB에 `db:migrate`를 돌린다.
- 되돌리는 방법: 0021로 원래 제약을 다시 건다(그 전에 dict 문서의 area를 null로).

## 덧붙임(12-09) — packages/rules std-align.ts 범위 예외
- standardize-068(T-DONE 행 ‘용어 적용’): alignChanges가 alignActions에 없는 처리를 not_allowed로 건너뛰어 T-DONE 행의 apply_term이 0건이 된다(std-align.ts 159, 목업 standardize.html 467 ~ 480).
- 결정: **(A) G6F19가 alignChanges에서 `T-DONE + apply_term`만 허용한다.** 목록 actions는 그대로 둔다. API에서 규칙을 우회하는 처리는 규칙을 둘로 나누므로 쓰지 않는다.
- 되돌리는 방법: 그 조건 한 줄을 지운다.

## 덧붙임 2(12-09) — packages/domain std-align.ts WRITES
- G6F19 수정 1의 04(엔터티 T-DONE + apply_term 뒤 신청 연결 해제): 쓰기 필드 표 WRITES의 entity.apply_term이 ['phys', 'term']뿐이어서, doc을 함께 쓰면 collab bulk(apps/collab/src/batch/kinds/bulk.ts 144)가 예외를 던진다.
- 결정: **(A) WRITES entity.apply_term에 'doc'을 더한다.** collab writeEntity는 wait_term에서 이미 doc을 쓰므로 collab 코드는 바꾸지 않는다.
- 되돌리는 방법: 그 한 칸과 rules 쪽 doc: null을 지운다.
