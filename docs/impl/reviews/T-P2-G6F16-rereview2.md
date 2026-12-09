치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

T-P2-G6F16 재리뷰 2 · `0af4053c` · `outcome: succeeded`

- **TPG6F16-R1-01 고쳐짐.** `ent`는 열람 범위와 원본 일치 조건을 통과한 모든 버전의 `u.all`에서 집계합니다. `use`와 작업본·결재 중·확정본 건수는 컬럼 참조만 기준으로 삼아 04의 수정이 유지됩니다. [doc-impact.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:109)
- 새 통합 시험은 최신 작업본에서 참조를 제거하고 이전 확정본에만 남긴 뒤, 삭제와 사용 중지 각각의 `warn` 문구와 `use = 0`을 직접 단언합니다. [dict.usage.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/test/integration/dict.usage.test.ts:392)

`git show --check 0af4053c`는 종료 코드 0입니다. 시험은 읽기 전용 검토 범위에 따라 실행하지 않았습니다.