# T-P6-R04 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 90d0376f) — 통과(막는 지적 없음)

치명 0 · 높음 0 · 중간 1 · 낮음 0

[TP6R04-01] 중간 · [CompareDialog.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/recover/CompareDialog.tsx:128)  
새 엔터티를 선택에서 빼면 그 엔터티가 놓인 새 보기의 선택도 해제됩니다. 다만 보기 체크박스가 계속 활성화되어 있어, 클릭해도 선택이 즉시 풀립니다. [목업의 UX3-01](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/model.html:2739)은 필수 행이 선택되지 않으면 체크박스를 비활성화하고 해당 행에 이유를 표시합니다. 웹의 시점 비교 화면에도 `need`와 `checkpointPick`의 행별 이유를 반영하는 방향이 맞습니다.

`main...90d0376f`를 검토했습니다. 새 보기의 삭제 종속은 목업과 일치하며, collab은 적용 직전에 같은 규칙으로 선택을 검증합니다. 통합 시험은 `checkpointPick`을 거친 뒤에도 선택 키를 고정값으로 단언하고, 남긴 EMP의 두 보기 좌표를 적용 전후로 비교하므로 D-094 §6의 단언을 약화하지 않습니다.

`checkpoint-restore-406kc` 단위 시험 31개가 통과했습니다. 통합 시험은 이번 리뷰에서 재실행하지 않았습니다.
- 조정자 판정: 중간 1 → F-1738. 병합.
