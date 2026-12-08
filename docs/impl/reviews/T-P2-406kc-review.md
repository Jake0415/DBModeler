치명 0 · 높음 7 · 중간 2 · 낮음 0

[TP2406kc-01] 높음 · `apps/collab/src/batch/kinds/checkpoint-restore.ts:100`  
문제 — 정규화된 확정본에는 `schemaVer`가 없어 되돌리기가 `rejected`로 끝난다. 통합 시험은 `schemaVer`가 있는 `toSnapshot` 결과를 저장해 이 경로를 놓친다.  
근거 — T-P2-406k §406kc 할 일 4 및 확정본 통합 시험 요건. 기존 `docFromBase`는 `schemaVer` 없는 `submissionOf` 본문을 지원한다.  
제안 — 기존 확정본 변환 규칙을 재사용하고 통합 시험에 `submissionOf` 본문을 넣는다.

[TP2406kc-02] 높음 · `apps/collab/src/batch/kinds/checkpoint-restore.ts:115`  
문제 — 사용자가 엔터티를 남기고 관계 삭제 행만 직접 고르면, 화면에서는 `lone`으로 허용되지만 서버는 같은 키를 빼고 409를 반환한다.  
근거 — T-P2-406k §406kc 할 일 1·4, 목업 `model.html:2558` 및 `assets/app.js:2324`.  
제안 — 서버가 전송된 관계 삭제 키에 같은 `lone` 규칙을 적용하고, 관계만 지워지는 성공 경로를 통합 시험으로 확인한다.

[TP2406kc-03] 높음 · `packages/model-doc/src/checkpoint-restore.ts:493`  
문제 — 엔터티를 되돌려 삭제할 때 엔터티와 관계에만 `del`을 붙인다. 살아 있던 소속 속성은 화면에서 사라지지만 같은 `grp`의 삭제 항목으로 기록되지 않는다.  
근거 — 리뷰 지시의 엔터티 삭제 종속 규칙. `checkpointDiff`가 소속 속성의 개별 삭제 행을 생략하므로 적용 단계에서 함께 처리해야 한다.  
제안 — 살아 있는 소속 속성에 같은 `del`을 붙이고, 먼저 지워진 속성의 기존 `grp`가 유지되는지 단언한다.

[TP2406kc-04] 높음 · `packages/model-doc/src/checkpoint-restore.ts:445`  
문제 — 같은 자식 속성의 FK가 현재 `r-z`에 있고 시점에는 `r-a`에 있으면, 전체 되돌리기가 `r-a`를 먼저 처리하면서 `r-z`의 연결을 이유로 FK를 누락한다. 뒤에서 `r-z`가 삭제돼도 짝을 다시 맞추지 않아 200 응답 뒤에 시점과의 차이가 남는다.  
근거 — T-P2-406k §406kc 할 일 1과 전체 되돌리기 시험 요건.  
제안 — 선택한 관계의 최종 상태를 기준으로 FK 짝을 계산하고, 관계 ID 순서를 바꿔도 같은 결과가 나오는지 확인한다.

[TP2406kc-05] 높음 · `packages/model-doc/src/checkpoint-restore.ts:386`  
문제 — `defaultPick`이 동료가 수정한 관계를 처음에 제외해도, 같은 `grp`의 엔터티 되살리기를 고른 상태라면 `checkpointPick`이 `bound` 규칙으로 그 관계를 다시 선택한다.  
근거 — 설계 §13.1의 동료 변경 기본 해제 및 T-P2-406k §406kc 할 일 1.  
제안 — 기본 선택을 계산할 때 동료가 수정한 행을 강제로 포함하게 되는 상위 선택도 제외한다.

[TP2406kc-06] 높음 · `apps/collab/src/batch/run.ts:114`  
문제 — 같은 키의 두 요청이 초기 조회를 함께 통과하면, 뒤 요청이 쓰기 문을 얻은 뒤 첫 요청이 이미 바꾼 문서로 계획을 다시 만든다. 행이 사라진 경우 `plan_changed` 또는 `rejected`가 먼저 반환되어 트랜잭션 안의 재응답 조회에 도달하지 못한다.  
근거 — T-P2-406k §406kc 할 일 4 및 같은 요청 키의 멱등 재응답 요건.  
제안 — 쓰기 문을 얻은 뒤 계획을 만들기 전에 재응답을 조회하고, 겹친 두 요청이 같은 `changeBatchId`와 `applied`를 받는지 확인한다.

[TP2406kc-07] 높음 · `apps/collab/test/integration/checkpoint.restore.test.ts:224`  
문제 — 종속 규칙 통합 시험은 관계를 만들지 않고 존재하지 않는 `A:…:nope`를 보내 `gone`만 단언한다. 실제 행의 필수 선택을 빼도 서버가 적용해 버리는 회귀를 잡지 못한다.  
근거 — T-P2-406k §406kc 통합 시험 표의 ‘보낸 keys가 종속 규칙과 다름 → 409 review · 적용 0’.  
제안 — 실제 딸린 행을 만들고 부모 키를 뺀 요청으로 409와 문서·저장 순번 불변을 단언한다.

[TP2406kc-08] 중간 · `apps/collab/src/batch/kinds/checkpoint-restore.ts:148`  
문제 — 요청 후 `base_ver`가 `null`로 바뀌면 내부 조인 결과가 사라져 409 `stale` 대신 404가 반환된다. `prepare`에도 같은 분기가 있다.  
근거 — 리뷰 지시의 확정본 근거 변경과 시점 없음 구분.  
제안 — 대상 버전의 `base_ver`를 먼저 비교하고, 근거가 같은 경우에 시점 존재 여부를 판정한다.

[TP2406kc-09] 중간 · `apps/collab/src/batch/kinds/checkpoint-restore.ts:64`  
문제 — 사라진 속성·관계 키도 `kind: 'entity'`로 보고한다. 남아 있는 엔터티 행은 영향받는 ID를 정렬한 배열의 첫 값을 사용해, 속성 ID를 엔터티 ID로 반환할 수 있다.  
근거 — T-P2-406k §406kc 할 일 1·4의 안정 ID 기반 재검토 계약.  
제안 — 행 자체의 안정 ID와 종류를 사용하고, 사라진 행은 키 형식에서 종류와 ID를 복원한다.

**outcome `failed`**  
`a639e92...09cd63d`를 정적 검토했습니다. `git diff --check`에서 문제는 없었습니다. 통합 시험 8건과 관련 단위 시험의 단언을 읽었으며, 시험은 실행하지 않았습니다.