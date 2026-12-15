# T-P5-403 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium) — 1ac000c5

치명 1 · 높음 3 · 중간 1 · 낮음 0

- [TP5403-01] 치명 · [validate.ts:141](packages/model-doc/src/validate.ts:141) · 일반 공동 편집에서도 `lib` 변경을 받으므로 사용 중인 엔터티의 등록을 `LIBRARY_IN_USE` 검사와 등록·해제 감사 없이 해제할 수 있습니다. D-169 §7과 33 §2에 맞춰 일반 편집에서는 `lib` 변경을 막고, 전용 묶음과 승인된 되돌리기 경로에서만 허용하세요.
- [TP5403-02] 높음 · [lib-flag.ts:18](apps/collab/src/batch/kinds/lib-flag.ts:18) · 재응답은 전역 `requestKey`만 조회하고 권한 재검사 전에 200을 반환합니다. D-169 §1에 맞춰 재응답에도 현재 권한을 검사하고, 원래 요청의 영역·버전·실행자·본문이 일치하는지 확인하세요.
- [TP5403-03] 높음 · [ref-refresh.ts:25](packages/model-doc/src/ref-refresh.ts:25) · 참조 사본 갱신과 서버 대조는 이름·물리명·설명 및 일부 속성 칸만 다룹니다. 원본의 `lv`, `ty`, `uks`, 속성 `sec` 등이 달라져도 사본은 그대로인 채 갱신 완료로 표시됩니다. D-169 §3에 맞춰 사본에 포함할 전체 필드를 원본 읽기·복사·서버 대조에 함께 반영하세요.
- [TP5403-04] 높음 · [validate.ts:345](packages/model-doc/src/validate.ts:345) · 참조 갱신의 실행 취소가 이전 `ref.ver`를 복원하면 서버가 거부합니다. 현재 시험은 사본 하나의 로컬 `undo()`까지만 확인합니다. T-P5-403의 묶음 실행 취소가 서버에 저장되도록 하고, 여러 사본의 갱신과 복원이 각각 한 번에 반영되는지 검증하세요.
- [TP5403-05] 중간 · [lib-flag.ts:33](apps/collab/src/batch/kinds/lib-flag.ts:33) · 이미 같은 값이라 `applied: 0`인 요청도 순번을 올리고 체크포인트와 감사 기록을 남깁니다. 402 무변경 계약에 맞춰 실제 변경이 없으면 저장과 되돌리기 시점 생성을 건너뛰세요.

기보고 항목 심각도 · 전제 검사 시점 **높음**, 영역 이동 후 `sub.kids`의 이전 ID **높음**. 위 집계에서 제외했습니다.

검증 · `1ac000c5`의 신규 단위 시험 21건 통과. 두 패키지 대상 실행은 617건 통과했으며, 임시 디렉터리 생성이 `EPERM`으로 거부돼 4건 실패하고 두 시험 파일은 시작하지 못했습니다. DB 통합 시험은 실행하지 않았습니다.
### 조정자 판정
- 막는 실패 6: TP5403-01(치명) · 02 · 03 · 04 + 작업자 보고 남은 것 2(리뷰어 심각도 높음 → TP5403-06 · 07) → 수정 1([specs/T-P5-403-fix1.md](../specs/T-P5-403-fix1.md), opus-5-5 medium).
- 중간 TP5403-05 → F-1663.
- 리뷰어가 처음에 '지정 모델 확인 불가'로 리뷰를 멈춤 → 상태 줄(GPT-6.2-Sol medium)로 확인시키고 재지시. 리뷰어 환경의 임시 디렉터리 EPERM(4건 실패 · 통합 미실행)은 리뷰어 샌드박스 문제.

## 재리뷰 1 (gpt-6.2-sol · medium) — 수정 1 6d52bed4

치명 0 · 높음 4 · 중간 0 · 낮음 0

- [TP5403-01] 고쳐짐 · 일반 편집의 `lib` 추가·삭제·값 변경을 거부합니다. `lib_flag`와 `move_in`은 해당 엔터티만, `checkpoint_restore`는 승인된 복원 범위에서 허용합니다. [validate.ts:535](packages/model-doc/src/validate.ts:535)
- [TP5403-02] 높음 · 안 고쳐짐 · 권한은 다시 판정하지만 저장 트랜잭션의 재응답 호출에는 영역·버전이 빠졌습니다. 같은 키의 첫 요청이 사전 조회 뒤 커밋되면 다른 문서 요청에도 첫 결과를 반환할 수 있습니다. 수정 지시서 2항에 맞춰 모든 재응답 호출에 영역·버전을 필수로 전달하고 경합을 시험하세요. [tx.ts:133](apps/collab/src/batch/tx.ts:133)
- [TP5403-03] 높음 · 안 고쳐짐 · 서버 대조에 추가된 `lv`, `ty`, `sec` 등을 기존 웹 갱신과 가져오기가 전달하지 않습니다. 해당 필드가 있는 정상 갱신은 `ref-modified`로 거부되고, 새 사본 검증을 켠 환경에서는 가져오기도 거부됩니다. D-169 §3에 맞춰 두 호출부가 서버와 같은 확정본 변환 함수를 쓰도록 맞추세요. [refs.tsx:70](apps/web/src/pages/model/refs/refs.tsx:70) · [refImport.ts:125](apps/web/src/pages/model/refs/refImport.ts:125)
- [TP5403-04] 높음 · 안 고쳐짐 · 같은 원본의 낮은 판과 내용이 일치하면 사본이 그 판을 거친 기록 없이도 복원이 통과합니다. `p3-041`은 옛 판의 내용을 일부러 틀리게 바꿔 수동 하향 변경을 막던 단언이 약해졌습니다. 실제 갱신 직전 상태를 복원 근거로 삼고, 한 번도 참조하지 않은 옛 판으로의 변경은 거부하는 시험을 추가하세요. [validate.ts:360](packages/model-doc/src/validate.ts:360) · [p3-041.test.ts:87](apps/collab/test/integration/p3-041.test.ts:87)
- [TP5403-06] 고쳐짐 · `sub`가 그대로여도 PK·구분 속성·마지막 하위 변경으로 새로 생긴 전략 위반을 거부합니다. [subtype-check.ts:60](apps/collab/src/subtype-check.ts:60)
- [TP5403-07] 높음 · 안 고쳐짐 · 대상 ID를 이름·물리명과 ID 패턴으로 추정해서, 이동 이력과 무관한 엔터티를 하위로 연결하거나 기존 참조의 로컬 ID로 승격된 하위를 누락할 수 있습니다. 수정 지시서 6항에 맞춰 성공한 `move_in`의 원본 ID → 실제 대상 ID 매핑으로 `sub.kids`를 연결하세요. [entity-move.ts:166](packages/model-doc/src/entity-move.ts:166)

기존 시험 중 `w2-403`, `BH-model-550`, `attr-sec-code-802`는 변경된 규칙에 맞춰 단언을 유지하거나 강화했습니다. 관련 단위 시험 85건이 통과했고, DB 통합 시험은 재실행하지 않았습니다.
### 조정자 판정
- 01 · 06 고쳐짐. 남은 높음 4(02 · 03 · 04 · 07) → 수정 2([specs/T-P5-403-fix2.md](../specs/T-P5-403-fix2.md), opus-5-5 medium). 03 호출부 apps/web 두 파일은 이번 회차에 한해 공동 편집 작업자에게 허용(병합 뒤 웹 참조 갱신 회귀 방지).

## 재리뷰 2 (gpt-6.2-sol · medium) — 수정 2 df639aa4

치명 0 · 높음 1 · 중간 0 · 낮음 0

- [TP5403-02] 고쳐짐. 사전 조회와 저장 트랜잭션 모두 요청의 영역·버전을 전달합니다. 첫 요청이 사전 조회 뒤 커밋된 상황을 가정한 통합 시험에서 다른 영역의 같은 키를 `request_key_reused`로 거부하는 단언을 확인했습니다. [tx.ts:134](apps/collab/src/batch/tx.ts:134) · [w2-403.test.ts:153](apps/collab/test/integration/w2-403.test.ts:153)
- [TP5403-03] 고쳐짐. `refs.tsx`와 `refImport.ts`의 갱신·가져오기가 서버와 같은 `refSourceFromSnapshot` 변환 결과를 사용합니다. [refs.tsx:74](apps/web/src/pages/model/refs/refs.tsx:74) · [refImport.ts:115](apps/web/src/pages/model/refs/refImport.ts:115)
- [TP5403-04] 고쳐짐. D-170에 따라 일반 편집의 판 하향을 거부하고 `checkpoint_restore`에서 이전 상태를 근거로 복원합니다. `p3-041`의 원래 단언이 복구됐으며, `BH-model-559`는 실행 취소 거부와 한 묶음으로 두 사본 복원 저장을 확인합니다. [validate.ts:494](packages/model-doc/src/validate.ts:494) · [p3-041.test.ts:106](apps/collab/test/integration/p3-041.test.ts:106)
- [TP5403-07] 높음 · 안 고쳐짐. 이름 기반 추정은 제거됐지만, 대상 문서의 쓰기 차례를 얻기 전에 이동 결과를 읽습니다. 상위 엔터티 요청이 매핑을 읽은 뒤 쓰기 차례를 기다리는 동안 하위 엔터티 이동이 먼저 커밋되면, 상위 요청은 이전 매핑으로 저장해 이미 도착한 하위를 `sub.kids`에서 누락합니다. 수정 2 지시서 4항에 맞게 쓰기 차례를 얻은 뒤 매핑을 조회하고, 두 이동이 겹치는 경우를 회귀 시험에 추가하세요. [run.ts:224](apps/collab/src/batch/run.ts:224) · [T-P5-403-fix2.md:21](docs/impl/specs/T-P5-403-fix2.md:21)

`05b6a69e..df639aa4`를 정적으로 검토했고 `git diff --check`를 통과했습니다. 시험은 재실행하지 않았습니다.
### 조정자 판정
- 02 · 03 · 04(D-170) 고쳐짐. 남은 높음 1(TP5403-07 이동 매핑을 쓰기 차례 전에 읽는 경합) → 수정 3([specs/T-P5-403-fix3.md](../specs/T-P5-403-fix3.md), Codex gpt-6.3-astra · high).

## 재리뷰 3 (gpt-6.3-astra · high, D-166) — e8ec661f

치명 0 · 높음 0 · 중간 1 · 낮음 0 — 통과

- [TP5403-07] 고쳐짐 · `run.ts:287–291` · `tx.ts:133–143` · `kinds/move.ts:141–142` — 대상 쓰기 차례와 버전 잠금을 확보한 뒤 저장 트랜잭션에서 매핑을 조회합니다. 다른 묶음의 잠금 순서 회귀는 없습니다. `w2-403.test.ts:119–156`에서 양방향 경합과 저장 결과 검증을 확인했습니다.
- [TP5403-08] 중간 · 후속 · `run.ts:287` — 대상 쓰기를 막은 상태에서 원본 조회가 묶음의 남은 기한을 적용받지 않아 후속 쓰기가 지연될 수 있습니다. `readExtraDocs` 대기에 남은 기한과 종료 신호를 적용하세요.

`52cc5276..e8ec661f` 정적 검토 및 `git diff --check` 통과. 시험은 재실행하지 않았습니다.
### 조정자 판정
- 통과 — TP5403-07 고쳐짐. TP5403-08 중간 → F-1668. 병합(수정 3 Astra, 재리뷰 3 통과).
