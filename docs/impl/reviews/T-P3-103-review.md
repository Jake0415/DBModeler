# T-P3-103 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 226549b4..f6384886)

치명 2 · 높음 7 · 중간 0 · 낮음 0

- **[TP3103-01] 치명 · `apps/api/src/dict-batch/dict-batch-ctx.ts:95`** — 반영 시 `doc_items.item_ver`는 새 버전으로 바뀌는데, 재판정은 그 칸을 기준본 버전과 비교합니다. V1 파일에서 설명만 고친 뒤 V2에서 영문명이 바뀌면 3방향 병합을 건너뛰어 V2 영문명을 덮어쓸 수 있습니다. 근거는 왕복 §E2와 `apply.service.ts:123`입니다. `before.ver`로 기준본을 찾고 비교 대상 칸을 모두 복원하세요.
- **[TP3103-02] 치명 · `apps/api/src/dict-batch/dict-batch.service.ts:452`** — 코드값 하나를 고쳐도 그룹 전체를 다시 쓰면서 기존 `parentValue`를 지우고 미사용 값까지 활성화합니다. 근거는 왕복 §E2의 변경 범위와 `apply.service.ts:153`입니다. 활성 값만 병합하고 기존 부모 관계를 보존하세요.
- **[TP3103-03] 높음 · `apps/api/src/dict-batch/dict-batch.service.ts:248`** — 기존 용어의 이름을 고치고 분해 후보를 고르면 `keepPick`이 `chg`를 `pick`으로 바꿉니다. `dictBatchItems`는 이를 신규로 만들어 기존 ID와 `curVer`를 떨어뜨립니다. 근거는 MD-09와 신청 계약입니다. 후보 선택 상태와 변경 연산을 각각 유지하세요.
- **[TP3103-04] 높음 · `apps/api/src/dict-batch/dict-batch.service.ts:295`** — 계획을 본 뒤 앞선 신청이 회수되면 같은 토큰으로 보류 행까지 신청할 수 있습니다. 사전 세대도 토큰 확인 이후 고정되지 않습니다. 근거는 왕복 §E2의 낡은 제출 차단입니다. 신청 시 계획과 재판정 결과를 대조하고 커밋까지 판정 기준의 일관성을 보장하세요.
- **[TP3103-05] 높음 · `apps/api/src/dict-batch/dict-batch.service.ts:261`** — 409의 `detail.rows`는 분류가 바뀐 행만 담습니다. `chg`를 유지하면서 병합 값이나 현재 버전이 달라진 행은 재확인 목록에서 빠집니다. 근거는 왕복 §E2와 `dictBatchesSubmit` 계약입니다. 신청 내용에 영향을 주는 값과 버전도 비교하세요.
- **[TP3103-06] 높음 · `apps/api/src/dict-batch/dict-batch-ctx.ts:21`** — 전체 재판정은 ID와 이름을 값마다 바인딩하고 `loadCheckEnv`는 이름 배열을 한 SQL에서 세 번 펼칩니다. 계약상 허용되는 10만 행에서 PostgreSQL 매개변수 한도를 넘겨 계획과 신청이 실패합니다. 근거는 T-P3-101 항목 2와 `dict-check.ctx.ts:152`입니다. 배열을 단일 매개변수로 전달하고 대량 처리 경로를 검증하세요.
- **[TP3103-07] 높음 · `apps/api/src/dict-batch/dict-batch.refs.ts:21`** — 결재 `batch.sub`가 신청 당시 판정 대신 현재 묶음 행을 집계합니다. 재판정으로 신청 대상이 바뀌거나 반려 후 보정하면 이전 결재 문서의 숫자도 달라집니다. 근거는 `ApprovalBatchRef`와 왕복 §7의 결재함 건수 일치 요구입니다. 문서별 신청 시점 집계를 보존하세요.
- **[TP3103-08] 높음 · `apps/api/src/dict-batch/dict-batch-files.ts:268`** — 일부 항목이 반려된 뒤 문서가 완료되면 반려된 변경 항목도 이름으로 조회되어 반영본에 들어갈 수 있습니다. 근거는 `files/applied` 계약과 왕복 §E4입니다. 완료 문서의 `applied` 항목 ID를 기준으로 내보내세요.
- **[TP3103-09] 높음 · `apps/api/test/integration/dict-batch.test.ts:70`** — 판정 픽스처가 검증 대상인 API의 `loadBatchJudge`를 호출하므로 worker와 API가 같은 행을 다르게 판정해도 잡지 못합니다. 같은 멱등 키 재전송과 반려·회수 뒤 재신청도 확인하지 않습니다. 근거는 T-P3-102 리뷰 03의 조정자 결정과 왕복 §E2·E4입니다. worker 결과가 포함된 독립 픽스처와 해당 전이 시험을 추가하세요.

`outcome`은 `failed`입니다. 지정 커밋 범위를 정적으로 검토했으며 시험은 실행하지 않았습니다.

### 조정자 판정
- 치명 2 · 높음 7 모두 막는 실패 → 수정 1.

## 재리뷰 1 (gpt-6.2-sol · medium, adce0f6b..110d547e + 합침 충돌 3곳)
치명 1 · 높음 5 · 중간 0 · 낮음 0

- **TP3103-R1-01 · 치명** `apps/api/src/dict-batch/dict-batch-ctx.ts:118` — `before.ver`로 기준본을 찾지만 용어의 도메인명은 현재 테이블에서 읽습니다. 도메인 개명 후 예전 이름이 재사용되면 파일에서 건드리지 않은 참조가 다른 도메인으로 바뀔 수 있습니다. 왕복 §E2에 맞게 기준 시점의 도메인명을 복원하고 이름 재사용 사례를 검증해야 합니다.
- **TP3103-R1-02 · 높음** `apps/api/src/dict-batch/dict-batch-ctx.ts:81` — 사용 중인 값의 `parentValue`는 보존됩니다. 다만 예전 파일에 남은 미사용 값은 조회에서 빠져 신규로 판정되고, 반영 시 다시 활성화됩니다(`apply.service.ts:157`). 왕복 §7.2에 맞게 미사용 상태도 판정에 전달해 명시적 재활성화 없이 신청 목록에 들어가지 않게 해야 합니다.
- **TP3103-R1-03 · 높음** `apps/api/src/dict-batch/dict-batch.service.ts:304` — 수정 1이 잠금 순서를 역전시켰습니다. 같은 코드 그룹의 일괄 신청은 세대 `FOR SHARE`를 잡고 사전 행을 기다릴 수 있고, 최종 승인은 사전 행 `FOR UPDATE`를 잡고 `judge_bump`를 기다립니다. §13.4 신청과 반영의 잠금 순서를 통일하고 동시성 시험으로 확인해야 합니다.
- **TP3103-R1-04 · 높음** `apps/api/src/dict-batch/dict-batch.service.ts:511` — 비교에 `curVer`가 없고, `:266`은 파일에서 빠진 행을 제외합니다. 기대 버전만 바뀌면 409의 `rows`에서 누락됩니다. 수정 1의 TP3103-05 기준에 맞게 검증 시점 버전을 보존하고, 설명 변경에 기대는 현재 시험에 버전만 바뀌는 사례를 추가해야 합니다.
- **TP3103-R1-05 · 높음** `apps/api/src/dict-batch/dict-batch.service.ts:330` — 신청 대상이 한 건이어도 보류 행 전체를 단일 `INSERT`에 넣어 PostgreSQL 매개변수 한도를 넘을 수 있습니다. 왕복 §4의 10만 행 범위에 맞게 보류 저장도 분할하고, 신규 행 위주인 대량 시험에 보류 위주 사례를 추가해야 합니다.
- **TP3103-R1-06 · 높음** `apps/api/src/dict-batch/dict-batch.refs.ts:40` — 새 문서의 `sub`는 문서별로 보존되지만, 기존 코드값 문서는 `batchSub`가 없어 모든 건수가 0으로 바뀝니다. 왕복 §7.1의 결재함 건수 일치에 맞게 기존 문서 조회 경로를 마련하고 수정 전 저장 문서로 검증해야 합니다.
- **이전 지적** TP3103-01 남음 · 02 남음 · 03 고쳐짐 · 04 남음 · 05 남음 · 06 남음 · 07 남음 · 08 고쳐짐 · 09 고쳐짐.
- **충돌 해소 3곳 확인** 신청 쓰기와 `DOC_COLS`의 `checkVer`·`batchId`·`batchPart`, `dict-check.ctx`의 `parts`·적용 범위 처리가 양쪽 부모의 동작을 유지합니다.
- **검증 범위** `batchSub` 입력 위조 차단, 상세·변경 이력의 원시 키 제거, 독립 판정 픽스처와 멱등·반려·회수 후 재신청 단언을 정적으로 확인했습니다. 시험은 미실행입니다.
- **outcome** `failed`

### 조정자 판정
- R1-01(치명) · R1-02 · R1-04 · R1-05(이전 지적 남음) · R1-03(수정 1 회귀) 채택 → 수정 2(medium).
- R1-06 기각: 103이 아직 main에 없어 batchSub 없는 기존 코드값 문서가 존재하지 않는다.

## 재리뷰 2 (gpt-6.2-sol · medium, cc28be5e)
- 치명 1 · 높음 2 · 중간 0 · 낮음 0
- 이전 지적: R1-01 · R1-03 · R1-04는 남음, R1-02 · R1-05는 고쳐짐.
- TP3103-R2-01 치명 · dict-batch-ctx.ts:173 — 기준본 시점 도메인 이름을 td.done_at 조건으로 골라 개명 이력을 버린다. 이름이 재사용되면 도메인 참조가 바뀐다(R1-01 남음).
- TP3103-R2-02 높음 · dict-batch.service.ts:343 — FOR SHARE 대기 중 같은 항목이 반영되면 CONFLICT_STALE_REVISION으로 빠져, DICT_BATCH_CHANGED와 rows가 없다(R1-03 남음).
- TP3103-R2-03 높음 · dict-batch-ctx.ts:41 — 보존 확인과 변경 키 조회가 서로 다른 스냅샷이다. 정리 경합 때 빈 결과가 나오고 빠짐 행도 누락된다(R1-04 남음).
- 조정자 판정: 셋 다 이전 지적이 남은 것이라 막는 실패다 → 수정 3(Opus high, 재리뷰는 Sol high). followup 후보는 F-1052 · F-1016에 이미 있다.

## 재리뷰 3 (gpt-6.2-sol · high)
- 치명 1 · 높음 0 · outcome failed
- 이전 지적: R2-01 · R2-02 · R2-03 고쳐짐
- TP3103-R3-01 치명 · dict-batch-ctx.ts:170 — 내보내기 시각 기록과 행 조회 사이에 도메인이 A→B로 개명되면, 파일에는 B가 들어가지만 병합 기준값은 A가 된다. 그 뒤 B→A로 돌아가고 다른 도메인이 B를 쓰면, 설명만 고친 파일이 다른 도메인을 가리키게 병합될 수 있다(dict-batch-files.ts:283 ~ 294, 왕복 §E2).
- followup 후보: dict-batch.test.ts:705 잠금 시험이 모든 대기를 세서 대상 신청의 대기를 보장하지 않는다(pg_blocking_pids) → F-1079
- 조정자 판정: 같은 부류(기준본 도메인 이름) 세 번째 → 원인 점검 D-101 → 수정 4(high).

## 재리뷰 4 (gpt-6.2-sol · high)
- 치명 0 · 높음 0 · outcome succeeded — R3-01 고쳐짐(D-101: scope.domNames 맵만으로 병합, 구 기준본은 이력 경로 유지). F-1079 잠금 시험 고쳐짐
- followup 후보: 용어 버전이 그대로인 채 도메인만 개명되고 옛 이름이 재사용되면 버전 조건이 병합을 건너뛴다(dict-batch-ctx.ts:237) → F-1087
- followup 후보: 회귀 시험이 도메인 값을 직접 주입 — 내려받은 엑셀 셀과 scope.domNames 대조 시험(dict-batch.test.ts:918) → F-1088
- 조정자 판정: 통과. 101과 함께 병합한다.
