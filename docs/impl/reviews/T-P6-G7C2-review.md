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

## 재리뷰 1(gpt-6.2-sol medium, 2026-12-19) — 수정 1 커밋 a29c2f07 ~ 0bbbcfff

치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP6G7C2-RR1-01] 높음 · [basketRestore.ts:93](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basketRestore.ts:93)**  
문제 — 빈 바구니에서 복원을 시작한 뒤, 상세 응답을 기다리는 동안 사용자가 항목을 담았다가 마지막 줄을 빼면 반려 항목이 다시 들어옵니다. 시작 시점에 비교할 행 키가 없어서 중간에 바구니를 비운 사실을 감지하지 못합니다. 추가된 시험은 시작할 때 이미 항목이 담긴 경우만 확인합니다.  
근거 — `T-P6-G7C2-fix1.md` §막는 지적 2는 제품 화면에서 초기 복원과 바구니 비우기의 순서를 보장하도록 요구합니다.  
고칠 방법 — 비우기 동작을 복원 시작 이후에 감지할 수 있게 하고, 복원 표지 기록을 다음 화면 진입까지 미룹니다. 빈 바구니에서 시작해 항목을 담았다가 마지막 줄을 빼는 경우를 시험에 추가합니다.

**[TP6G7C2-RR1-02] 중간 · 후속 · [basketRestore.ts:142](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basketRestore.ts:142)**  
문제 — 바구니에 여러 줄이 있을 때 반려와 무관한 한 줄만 빼도 현재 문서와 뒤 문서의 복원이 모두 중단됩니다. 남은 항목을 편집하고 있어도 반려 항목을 보려면 사전 화면을 다시 열어야 합니다.  
고칠 방법 — 개별 행 삭제와 바구니 전체 비우기를 구분합니다. 개별 삭제 시 지운 항목은 그대로 두고 관련 없는 반려 항목의 복원은 계속합니다.

- **TP6G7C2-01 해결.** 일괄 신청은 `IAM 공유 → 실행자 행 FOR SHARE → 예약 → 선행 문서 FOR SHARE → 사전 행 → 세대` 순서입니다. 사업 종료와 결재 전이도 같은 IAM 키를 각 트랜잭션의 앞에서 잡습니다. 검토한 경로에서 새 역순은 발견되지 않았습니다. 공유 잠금끼리는 호환되며, IAM 배타 작업은 트랜잭션 종료까지 기다립니다. 처리량은 실측하지 않았습니다.
- **TP6G7C2-02 미해결.** 같은 항목의 새 값과 다른 항목을 보존하고, 시작할 때 담겨 있던 바구니를 비운 경우에는 다음 진입에서 한 번 복원합니다. 빈 바구니에서 시작하는 경우는 RR1-01이 남습니다.

`git diff --check`와 반려 복원 단위 시험 20건이 통과했습니다. 통합·E2E는 재실행하지 않았습니다. 작업자 보고에는 통합 86건 통과, BH-068 통과, BH-044 전체 실행 실패 후 단독 재실행 통과로 기록돼 있습니다.

치명 0 · 높음 1 · 중간 1 · 낮음 0
- 조정자 판정: 01 해결. RR1-01(02 미해결) → 수정 2(opus medium). RR1-02 → F-1946(중간).

## 재리뷰 2(gpt-6.2-sol medium, 2026-12-19) — 수정 2 커밋 79bdee81 · 22426bfe

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6G7C2-RR2-01] 높음 · [basketStore.ts:58](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/src/pages/dictionary/request/basketStore.ts:58)**  
**문제** — 다른 탭에서 빈 바구니에 담았다가 마지막 줄을 뺀 뒤 두 `storage` 이벤트가 도착하면, 리스너는 두 번 모두 이미 비어 있는 바구니를 읽습니다. JSDOM의 같은 출처 창 두 개로 재현한 결과, 복원이 반려 항목 1건을 다시 담고 복원 표지까지 기록했습니다. 추가된 [회귀 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-106/apps/web/test/dict-basket-restore.test.ts:268)은 저장할 때마다 이벤트를 동기 호출해 이 순서를 놓칩니다.  
**근거** — [T-P6-G7C2-fix2.md §막는 지적 1](/D:/project/DBModeler/docs/impl/specs/T-P6-G7C2-fix2.md)은 상세 대기 중 마지막 줄을 빼면 이번 복원에서 항목과 표지를 남기지 않고 다음 진입에 한 번 복원하도록 요구합니다.  
**고칠 방법** — 바구니별 삭제 세대를 저장하고 복원 직전에 시작 시점과 비교합니다. 담기와 빼기를 모두 마친 뒤 `storage` 이벤트를 전달하는 시험을 추가해 이번 복원 보류, 표지 미기록, 다음 진입에서 한 번 복원을 확인합니다.

**이전 TP6G7C2-RR1-01은 부분 해결입니다.** 같은 탭에서는 이번 복원 보류와 다음 진입 시 한 번 복원이 확인됐습니다. 다른 탭 경로는 위 지적이 남습니다. 복원이 끝나면 `finally`에서 두 리스너를 모두 제거하는 것을 코드에서 확인했습니다. 다른 사용자 바구니 키 변경은 별도 재현에서 복원을 지연시키지 않았습니다. 기존 RR1-02는 후속 항목입니다.

**검증** — `git diff --check` 통과. Vitest는 기본 fork가 `spawn EPERM`으로 시작하지 못해 스레드 풀로 재실행했고, 같은 항목의 새 값과 다른 항목을 보존하는 수정 1 시험을 포함해 22건이 통과했습니다. BH-standardize-068을 포함한 E2E 파일은 작업자 보고상 33건 통과이며, 이번 재리뷰에서는 직접 실행하지 않았습니다.

치명 0 · 높음 1 · 중간 0 · 낮음 0
- 조정자 판정: 통과(병합). RR1-01은 같은 탭 경로 해결. RR2-01(다른 탭에서 담았다 빼고 storage 이벤트가 늦게 함께 도착)은 높음 → 중간으로 F-1953. 이유: 반려 상세를 기다리는 짧은 창(요청 한 번) 동안 **다른 탭**에서 담기와 마지막 줄 빼기를 모두 끝내야 생기는 경우이고, 결과도 반려 항목 1건이 바구니에 다시 보이는 것(사용자가 지울 수 있음 · 서버 데이터 · 권한 영향 없음)이다. 수정 3(Astra) 회차를 쓸 만큼의 위험이 아니다.
