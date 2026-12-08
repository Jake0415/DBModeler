치명 1 · 높음 2 · 중간 1 · 낮음 0

**[TPCB1-01] 치명 · `apps/api/src/std-align/context.ts:128`**  
문제: `openTermDocs`가 호출자의 결재 문서 열람 권한을 확인하지 않아, 모델 조회 권한만으로 열람 범위 밖의 진행 중 신청 문서 ID가 `StdAlignRow.doc`에 노출된다.  
근거: 설계 §13.2는 직접 주소와 참조 조회에 같은 열람 판정을 요구한다. 결재 상세는 `approvals.service.ts:381`에서 `canUserSeeDoc`을 적용한다.  
제안: 결재 문서 열람 조건을 적용한 뒤 가장 먼저 올라온 문서를 고르고, 열람 가능한 문서가 없으면 `doc`을 생략한다. 모델은 볼 수 있고 문서는 볼 수 없는 계정의 통합 시험을 추가한다.

**[TPCB1-02] 높음 · `apps/api/src/std-align/std-align.service.ts:298`**  
문제: collab에서 모든 항목이 재검토로 빠지면 실제 적용 수가 0이어도 `checkpointId`가 반환된다.  
근거: `std-align-contract.ts:1387`은 적용 0건에서 `checkpointId: null`을 명시한다. `batch.bulk.test.ts:377`은 collab이 적용 0건에도 `before_bulk`를 저장함을 단언한다. 새 API 시험은 collab 호출 전 0건만 확인한다.  
제안: 최종 `applied`가 0이면 `checkpointId`를 `null`로 반환하고, collab이 시점 행을 남긴 상태에서도 같은 응답이 나오는지 시험한다.

**[TPCB1-03] 높음 · `apps/api/test/integration/std-align.test.ts:411`**  
문제: 같은 키 재요청 시험의 `commit` 모드는 갱신과 시점만 저장한다. API가 멱등 재생에 사용하는 `change_batches.request_key`와 감사 결과가 없어, 재요청이 다시 collab을 호출하고 다음 순번의 시점을 만든다.  
근거: 작업 지시서 F-608의 통합 시험 요건과 시험 계획 §1 T4. 테스트 스텁의 저장 경로는 `std-align.test.ts:129`, API의 재생 조회는 `std-align.service.ts:331`이다.  
제안: 첫 요청의 변경 묶음과 감사 결과를 실제 저장 형태로 남긴 뒤, 같은 키 재요청에서 RPC 호출 수와 갱신·시점 행 수가 늘지 않고 동일 ID를 반환하는지 단언한다.

**[TPCB1-04] 중간 · `apps/worker/test/integration/judge.test.ts:641`**  
문제: 규칙 판 올림 시험은 판 1의 상태가 다시 계산되는지만 확인한다. 판 2 투영에서 판 3으로 넘어갈 때 `attr_idx.cand`가 채워지는지는 확인하지 않는다.  
근거: F-636과 설계 §13.3. 판 3에서 새로 저장해야 할 값은 `W-UNREG`의 미등록 단어다.  
제안: 판 2의 `cand = null`인 행에서 시작해 판 3으로 전체 재구축한 뒤, DB의 `cand`가 분해에서 찾지 못한 단어인지 단언한다.

**outcome `failed`**. `d4848b8...bfb1868`을 정적으로 검토했다. `git diff --check`를 통과했고 변경된 네 스키마가 API 정의·계약 조각·내보낸 OpenAPI에서 일치함을 확인했다. `api:check`, `typecheck`, 통합 시험은 읽기 전용 지시에 따라 실행하지 않았다.