# T-P6-206 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...f4618d1a) — 통과

치명 0 · 높음 0 · 중간 2 · 낮음 0

**[TP6206-01] 중간 · [approvals.service.ts:639](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/approvals/approvals.service.ts:639)**  
MD-43은 권한 테이블에서 이미 바뀐 역할을 두 번째 검사에서 읽어 `403 FORBIDDEN`으로 거절하는 경우를 검증합니다. 실제 IAM 역할 회수는 사용자 행을 먼저 잠급니다. 사전 신청이 ②에서 같은 행의 `FOR SHARE`를 먼저 얻으면, IAM 회수는 신청이 번호 잠금을 기다리는 동안에도 커밋할 수 없습니다. 이 순서에서는 신청이 먼저 완료될 수 있습니다. 회수가 먼저 커밋하면 세션 리비전이 바뀌어 `401 SESSION_REVOKED`가 적용됩니다. 이는 T-P6-205의 회수 커밋 이후 거절 기준과 일치하지만, 추가된 주석과 기존 시험만으로는 두 동시 실행 결과를 구분하기 어렵습니다.  
**고칠 방향** MD-43의 기대값을 유지하고, 실제 IAM 회수와 신청이 겹칠 때 두 잠금 순서의 결과를 통합 시험에 명시합니다. 거절 경로에서 신청·감사·번호가 생성되지 않는지도 함께 확인하고, 주석을 실제 잠금 순서에 맞춥니다. [MD-43 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/test/integration/candidates.test.ts:388) · [IAM 역할 변경](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/iam/users.service.ts:358)

**[TP6206-02] 중간 · [approvals.service.ts:639](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/approvals/approvals.service.ts:639)**  
두 번째 `recheckActor`는 공용 번호 잠금 안에서 전체 사용자와 각 사용자의 역할·시스템·영역·위임, 기관 정책과 시스템·영역 목록을 다시 읽습니다. F-381이 분리한 항목 검증과 중복 신청 `409` 처리는 여전히 잠금 밖에서 끝납니다. 다만 정상 신청의 번호 잠금 보유 시간에는 기관 규모에 따라 늘어나는 조회가 추가됐고, 기존 F-381 시험은 이 시간을 측정하지 않습니다.  
**고칠 방향** 잠금 직후에는 해당 실행자와 요청 영역의 재판정에 필요한 데이터만 다시 읽고, 정상 신청이 동시에 들어올 때 번호 잠금 보유 시간을 비교합니다. [판정 문맥 조회](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/packages/db/src/judge-ctx.ts:24) · [F-381 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/test/integration/p6-203-read-perf.test.ts:128)

코드상 두 번째 재검사에서 실패하면 번호 계산·신청 저장·감사 전에 예외가 전파되어 트랜잭션이 롤백됩니다. 성공 경로는 ②의 결재선·정책·실행자 정보를 그대로 사용하므로 응답과 감사의 조립 방식은 유지됩니다. 사전·일괄·공통표준 신청은 `submitDict`를 공유합니다. 별도 채번 경로인 `commitSubmit`은 사용자 행을 번호 잠금 전에 잡고, 번호 잠금 뒤에 `model.submit`을 판정합니다. 두 경로의 사용자 행 → 번호 잠금 순서에서 이번 변경이 추가한 잠금 역전은 확인되지 않았습니다. [사전 신청 저장 경로](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/approvals/approvals.service.ts:642) · [모델 확정 신청](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-104/apps/api/src/model-versions/model-versions.service.ts:475)

`main...f4618d1a`를 읽기 전용으로 검토했고 `git diff --check`를 통과했습니다. MD-43의 RED→GREEN과 통합 시험 결과는 작업자 보고에서 확인했으며, 이번 리뷰에서 시험을 재실행하지 않았습니다.

- 조정자 판정: 치명 · 높음 0 → 통과. 중간 2 → F-1804 · F-1805.
