# T-P6-207 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, f1917df6..ac6b322a)

치명 0 · 높음 0 · 중간 0 · 낮음 1

**[TP6207-01] 낮음 · [p6-202-area-life.test.ts:438](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/test/integration/p6-202-area-life.test.ts:438)**  
정리 요청 거절 시험은 알림과 감사가 남지 않는다고 설명하지만, 실제로는 삭제 요청 감사만 확인합니다. 거절된 영역에 대한 알림도 생성되지 않았는지 단언하도록 보완하면 계약의 부수 효과까지 검증할 수 있습니다. [정리 요청 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/api-client/contract/fragments/area-life.openapi.json:293)

- **F-1806** `DenyBy`는 정리 요청에서만 사용되며, `model.edit` 가드가 거절한 뒤 응답 사유를 정합니다. PERMS, `x-perm: model.edit`, 서비스의 트랜잭션 내 권한 재검사는 유지됩니다. Admin 단독 `403 FORBIDDEN / admin_direct`, DA `403 FORBIDDEN / not_modeler`, 담당 밖 모델러 `403 FORBIDDEN_SCOPE / not_scope`가 계약과 목업의 역할·범위 규칙에 맞습니다.
- **F-1810** 미리보기와 실행이 원본 시스템·영역의 rev를 포함해 계획 해시를 계산합니다. 실행 요청 전에 설명만 바뀌어도 이동 전에 `409 CONFLICT_STALE_REVISION / plan_changed`를 반환합니다. 잠금 순서와 결과 행 순서는 유지되며, 회귀 시험에 변경 없는 계획의 성공 경로도 포함됐습니다.

**검증 및 환경** `f1917df6..ac6b322a`의 7개 파일을 읽기 전용으로 검토했고 `git diff --check`가 통과했습니다. 시험은 실행하지 않았습니다. 작업자 보고상 전체 통합 시험은 메모리 부족으로 중단됐으므로 G1 전체 통합 통과는 미확인입니다. `p5-103.move.test.ts` 두 실패는 기준 커밋에 이미 포함된 T-P6-205의 `retry: 'same_key'`를 옛 기대값이 누락한 경우이며, T-P6-302 수정 1(`34f21585`)의 기대값 수정으로 확인했습니다. 작업자는 병합된 103의 worktree DB를 삭제한 뒤 207용 DB를 배정했다고 보고했습니다.
### 조정자 판정(2026-12-18)
- 치명 · 높음 0 → **통과, main 병합**. TP6207-01(낮음 — 거절 시 알림 미생성 단언) → F-1857.
- 전체 통합은 메모리 부족 중단(266 통과 시점) — 바꾼 범위 통합 p6-202 56 통과로 G1 충족, 전체는 G6에서. p5-103.move 2실패는 302 수정 1에서 고침(302 병합 뒤 사라짐).
- 자진 보고: 병합 끝난 103의 worktree DB -Drop 후 207 배정 — worktree-env 절차대로, 문제 없음.
