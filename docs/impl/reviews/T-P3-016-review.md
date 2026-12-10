# T-P3-016 리뷰 (5a677346 · gpt-6.2-sol medium)

치명 0 · 높음 2 · 중간 4 · 낮음 1

- **[TP3016-01] 높음 · [model-versions.service.ts:496](apps/api/src/model-versions/model-versions.service.ts#L496)** — F-746의 스키마 재조회는 제출 트랜잭션 안에 있지만 교착을 만든다. 제출은 버전 `FOR UPDATE` → 시스템 `FOR SHARE` 순으로 잠그고, 같은 버전의 가져오기 취소는 시스템 `FOR NO KEY UPDATE` → 버전 잠금 순으로 진행한다. 두 요청이 각각 첫 잠금을 잡으면 한쪽이 중단된다. 두 경로의 잠금 순서를 통일하고 동시 실행을 시험한다. 근거는 아키텍처 §13.1과 [취소 경로 200·460줄](apps/api/src/model-imports/model-imports.service.ts#L200).
- **[TP3016-02] 높음 · [model-imports.service.ts:539](apps/api/src/model-imports/model-imports.service.ts#L539)** — F-421의 영역째 취소는 복구 묶음, `undone_by`, 감사 `changeBatchId`를 같은 트랜잭션에 남긴다. 멱등 응답 캐시가 없으면 감사에 `after.result`가 없어 DB 복원이 실패하고 같은 `If-Match` 재요청이 409를 받는다. 복원 로직도 `areaDeleted: false`로 고정돼 있다. 최초 결과를 감사에 저장하고 `areaDeleted: true`와 같은 UUID를 복원하는 시험을 추가한다. 근거는 TP2403b-07과 [응답 복원 경로](apps/api/src/model-imports/model-imports.service.ts#L581).
- **[TP3016-03] 중간 · [judge.test.ts:485](apps/worker/test/integration/judge.test.ts#L485)** — F-571 통합 시험은 늦은 훑기가 `fresh`를 덮는 회귀를 잡지만, T-P3-016 시험 절에서 요구한 단위 시험이 없다. 계획과 현재 머리의 상태·`updated_at` 일치 및 불일치를 단위 시험으로 고정한다.
- **[TP3016-04] 중간 · [model-versions.test.ts:131](apps/api/test/integration/model-versions.test.ts#L131)** — F-566의 추가 시험은 만료 정리를 검증한다. 버전 없는 `unfreeze`를 `not_frozen`으로 되돌려도 이 시험은 통과한다. 실제 `FreezeService`와 같은 `not_found`를 단언하는 사례를 추가한다. 근거는 T-P3-016의 F-566 항목.
- **[TP3016-05] 중간 · [batch.bulk.test.ts:420](apps/collab/test/integration/batch.bulk.test.ts#L420)** — F-613의 감사 단언은 보강됐지만 `dec.structs`가 비어 있어도 Yjs 삭제 집합으로 기존 구조를 지울 수 있다. 저장 직전 문서에 갱신을 적용해 내용이 그대로인지 검증한다. 근거는 F-613의 적용 0건·빈 갱신 요구.
- **[TP3016-06] 중간 · [batch.bulk.test.ts:282](apps/collab/test/integration/batch.bulk.test.ts#L282), [judge.integration.ts:363](packages/db/test/integration/judge.integration.ts#L363)** — F-623·F-563의 정리 순서는 코드에서 확인했다. `pool.connect()` 또는 잠금 대기 확인에 실패를 주입하고, 바깥 시험에서 걸쇠 해제·롤백·대기 중 작업 종료를 단언할 수 있으므로 RED 불가 주장은 타당하지 않다. 근거는 T-P3-016 시험 절.
- **[TP3016-07] 낮음 · [model-imports.collab.test.ts:275](apps/api/test/integration/model-imports.collab.test.ts#L275)** — F-658의 삭제 ID 전체 비교는 추가됐지만 두 시험 제목에 `[F-658]`이 빠져 있다. 지시서의 추적 ID 규칙에 맞춰 제목에 붙인다.

`5a677346`에서 F-565의 이어받기 만료 유지, F-570의 pg-boss 12.41.0 `singletonKey` 전달, F-571의 상태·갱신 시각 비교를 확인했다. `model.submit`·`model.edit` 가드와 서비스 재검사, nullable UUID 계약을 확인했다. 권한표 변경은 없고, D-092 §12 예외는 지정된 시험 파일 3개에 한정됐다. F-521은 기존 동작을 시험으로 고정했다.

**outcome `failed`** · `git diff --check` 통과. 읽기 전용 리뷰로 시험은 실행하지 않았으며, 결함 주입 RED 실행 기록은 제공된 자료에서 확인하지 못했다.

## 재리뷰 1 (7af6dd91 · Sol medium)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP3016-01 고쳐짐.** 제출은 시스템 `FOR SHARE` → 버전 `FOR UPDATE` → 신청번호 권고 잠금 순이다. 가져오기 `writeTx`, collab `batch/tx.ts`, 업로드, 카탈로그와 순서가 일치하며 검토 범위에서 버전 → 시스템 역순 호출은 없었다. 시스템 쓰기와 경합하면 제출이 버전 잠금 전에 기다리고, 잠금 획득 뒤 최신 버전 상태와 고정 만료를 검사한다. [model-versions.service.ts:475](apps/api/src/model-versions/model-versions.service.ts#L475)
- **TP3016-01 시험 검토.** 새 시험은 이전 순서에서 같은 버전의 취소와 교착하는 타이밍을 구성하고, 제출 201·취소 `409 LOCK_HELD`·교착 수 불변을 단언한다. F-746은 스키마 변경을 첫 잠금 직전으로 옮긴 뒤에도 고정 이후에 변경된 값이 사본에 저장되는지 그대로 단언한다. [model-versions.test.ts:905](apps/api/test/integration/model-versions.test.ts#L905)
- **TP3016-02 고쳐짐.** 키 행 삭제 후 같은 `If-Match`로 재요청하면 최초 본문과 같은 `areaDeleted: true` 및 `changeBatchId`를 반환하며 업무 데이터와 감사 기록에 추가 쓰기가 없다. 멱등 캐시 행은 다시 저장된다. 영역째 취소에서는 `edited`가 빈 배열이므로 감사에 편집자 이름 등 민감 값이 추가되지 않는다. [model-imports.service.ts:541](apps/api/src/model-imports/model-imports.service.ts#L541)
- **followup 후보 TP3016-R1-01** · 대기 쿼리는 DB 전체의 잠금 대기를 센다. 제출·취소 연결 PID를 지정해 두 요청 사이의 대기만 단언하면 무관한 대기로 시험이 넘어가는 경우를 막을 수 있다. [model-versions.test.ts:943](apps/api/test/integration/model-versions.test.ts#L943)
- **TP3016-03 · 04 · 05 · 06 · 07 남음.** 수정 1 범위에서 제외된 기존 후속 항목이다.

**outcome `succeeded`** · `git diff --check 5a677346..7af6dd91` 종료 코드 0. 지시대로 시험은 실행하지 않았다.

### 조정자 판정
- 통과. followup 후보 R1-01(대기 쿼리 PID 지정) → F-879.
