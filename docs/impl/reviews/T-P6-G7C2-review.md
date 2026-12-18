# T-P6-G7C2 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 커밋 9d930dc4 · 0ccd1bf2 · 020fac84

치명 0 · 높음 2 · 중간 3 · 낮음 0

**TP6G7C2-01 · 높음 · [dict-batch.service.ts:628](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/dict-batch/dict-batch.service.ts:628)**  
문제 — 같은 사업의 외주 모델러가 올린 선행 문서를 기다리는 일괄 신청은 사업 종료와 교착할 수 있습니다. 일괄 신청은 실행자 행을 `FOR SHARE`로 잡고 선행 문서를 기다립니다. 사업 종료가 해당 선행 문서를 `FOR UPDATE`로 먼저 잡으면, 이어서 신청자의 사용자 행을 기다리면서 양쪽이 서로를 막습니다. TP4102-02에서 다룬 사업 종료와 결재 쓰기의 잠금 순서에 이번 변경이 역순을 추가합니다. [사업 종료 잠금 코드](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/org/org.service.ts:197)  
고칠 방법 — 결재 전이와 같은 IAM 공유 권고 잠금을 일괄 신청 트랜잭션의 `freshWriter` 앞에서 잡아 사업 종료와 순서를 맞추고, 해당 경합을 통합 시험으로 검증합니다.

**TP6G7C2-02 · 높음 · [basketRestore.ts:126](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basketRestore.ts:126)**  
문제 — 늦은 반려 복원은 실제 사용자에게도 영향을 줍니다. 다른 항목은 최신 바구니에 추가되므로, 작업자 보고의 “반려 항목만 남았다”는 현상은 복원 코드만으로 설명되지 않습니다. 다만 사용자가 상세 응답을 기다리는 사이 같은 사전 항목의 변경을 새로 담으면, 복원 행이 뒤에 병합되어 겹치는 칸의 새 값을 과거 반려 값으로 덮습니다. 바구니를 비운 직후에는 반려 항목이 다시 들어올 수 있습니다. 시험 도우미는 복원이 끝날 때까지 편집을 미뤄 이 경합을 피합니다. [뒤의 변경값이 이기는 병합 코드](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basket.ts:165) · [반려 복원 기준 D-072](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md:16)  
고칠 방법 — 제품 화면에서 초기 복원과 바구니 비우기·편집·신청의 순서를 보장합니다. 반려 상세 응답을 지연시킨 화면 회귀 시험에서 사용자가 새로 입력한 값과 실제 신청 본문을 확인합니다.

**TP6G7C2-03 · 중간 · [dict-batch.test.ts:762](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/dict-batch.test.ts:762)**  
문제 — 1.5초 동안 전이 요청이 끝나지 않았다는 단언으로는 요청이 문서 잠금까지 도달했는지 확인할 수 없습니다. RED의 반려가 `createDict` 반환 직후 끝나면 기존 `endedWaitDocs` 검사보다 앞서므로, 기존 409 경로를 밟습니다. 확인을 통과한 뒤 커밋 전에 전이가 끼어드는 원래 틈은 재현하지 못합니다. 최종 승인 사례도 기존 사전 세대 잠금으로 지연될 수 있어 문서 잠금의 효과를 따로 증명하지 못합니다. 7만 건 시험의 `NOWAIT`·`55P03` 단언은 공유 잠금 자체를 직접 확인합니다.  
고칠 방법 — 선행 문서 확인 직후에 신청을 멈추고, 기존 `pg_blocking_pids` 방식으로 전이가 해당 신청 세션을 실제로 기다리는지 확인합니다. RED에서는 같은 지점에서 전이가 먼저 끝날 수 있음을, GREEN에서는 양쪽이 교착 없이 끝남을 확인합니다. [기존 잠금 대기 확인 코드](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/dict-batch.test.ts:1515)

**TP6G7C2-04 · 중간 · [dict-batch.test.ts:777](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/test/integration/dict-batch.test.ts:777)**  
문제 — `[F-1131]` 반려 시험 제목은 알림 처리가 보류를 푼다고 되어 있지만 결과를 단언하지 않습니다. 워커는 `ready`만 재판정하므로 이 시험에서 신청이 성공한 `submitted` 묶음의 보류는 이력으로 남습니다. [워커 상태 조건](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/worker/src/jobs/dict-batch-holds.ts:39)  
고칠 방법 — 시험 제목과 단언을 맞춰 원본 보류가 이력으로 남는지 확인합니다. 후속 처리를 검증하려면 보류 행 다시 검증으로 만든 새 묶음의 재판정 결과를 단언합니다.

**TP6G7C2-05 · 중간 · [std-import-g6b14-a.spec.ts:212](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/std-import-g6b14-a.spec.ts:212)**  
문제 — 도우미는 목록의 모든 `rejected` 문서에 복원 표지가 찍히기를 기다립니다. 제품은 30일이 지난 종료 문서와 공통표준 문서를 제외하고, 진행 중이거나 완료된 문서의 항목별 반려도 처리합니다. 따라서 시험은 제품이 만들지 않을 표지를 기다리거나 실제 복원 작업이 남은 상태에서 진행할 수 있습니다. [제품의 복원 대상 조건](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basketRestore.ts:51)  
고칠 방법 — 시험이 직접 만든 반려 문서와 화면에 나타난 복원 결과로 준비 상태를 확인합니다. BH-061의 신청 항목 이름 배열 단언은 유지합니다. BH-068은 `makeEntityTerm`을 호출하지 않으므로, 작업자 보고의 파일 반복 통과와 기존 전체 실행의 워커 시작 실패 원인 확인을 구분합니다. [BH-068 준비 경로](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/e2e/behaviors/std-import-g6b14-a.spec.ts:1126)

F-1131의 일괄 신청은 선행 문서를 ID 순으로 `FOR SHARE` 잠그고, 성공한 저장점의 잠금을 바깥 트랜잭션 커밋까지 유지합니다. 반려·회수·최종 승인은 같은 문서 행을 `FOR UPDATE`로 잡으므로 해당 확인~커밋 틈은 닫힙니다. 최종 승인 자체에는 보류 행 생성 경로가 없어 같은 틈을 확인하지 못했습니다. 작업자 잠금 순서 표에서 발견한 예외는 TP6G7C2-01의 사업 종료입니다. PostgreSQL 매개변수 한도는 기준 커밋 `0afb8c19`에서 이미 문서 ID 배열 하나를 `ANY`에 넘기는 방식으로 처리합니다. 기존 `[F-1131]`, `[TP3114-03]`, `[BH-standardize-061]`, `[BH-standardize-068]` 제목 태그도 확인했습니다. [문서 잠금](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/dict-batch/dict-batch-ctx.ts:25) · [결재 전이](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/api/src/approvals/approvals.service.ts:1015)

지정한 커밋 범위를 읽기 전용으로 검토했고 `git diff --check`는 통과했습니다. RED·GREEN과 E2E 실행 결과는 작업자 보고를 확인했으며, 이 리뷰에서 재실행하지 않았습니다.

치명 0 · 높음 2 · 중간 3 · 낮음 0
- 조정자 판정: 막는 실패 = 01 · 02(높음) → 수정 1(opus medium). 03 ~ 05 → F-1935 ~ F-1937(중간).
