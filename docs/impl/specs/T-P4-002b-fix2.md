# T-P4-002b 수정 2 — 재리뷰 1 높음 4(이전 지적 01 ~ 04가 덜 고쳐짐)


> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
- worktree t-p3-101, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 BE+FE. 모델 claude-opus-5-5 · medium. 지시서 docs/impl/specs/T-P4-002b.md · T-P4-002b-fix1.md 그대로. 리뷰 docs/impl/reviews/T-P4-002b-review.md(재리뷰 1).
- main checkout의 packages dist를 바꾸지 않는다(main에서 tsc -b 금지).

## 고칠 것
- **TP4002b-R01(01 덜 고침)**: apps/api/src/dict-batch/dict-batch.service.ts:306 — 재검사에서 약어 중복으로 오류가 된 두 행을 **한 요청으로 함께** 고치면, 편집한 행이 peers 없이 재판정되고 짝 조회에서도 빠진다. 편집한 행 · 편집하지 않은 짝을 **보정 뒤 값으로 함께** 판정한다(한 요청 · 여러 요청 모두). 시험: ① 두 행을 한 요청으로 같은 약어로 고침 → 둘 다 오류 유지 ② 한 요청으로 서로 다른 약어로 고침 → 둘 다 풀림 ③ 기존 한 행만 고침 경로 유지.
- **TP4002b-R02(02 덜 고침)**: dict-batch.service.ts:254 — 같은 ID가 겹친 두 행의 ID를 한 요청으로 지운 뒤 한 행에서 088로 원래 ID를 다시 붙이면 fixed.id가 지워지고, 화면 되돌리기의 itemId: null이 400이 된다. **원래 파일 ID와 088 되돌리기에 필요한 상태를 따로 보존**한다. 시험: 그 순서 그대로 → 되돌리기 200 · 새 항목 의도 유지.
- **TP4002b-R03(03 덜 고침)**: packages/rules/src/dict-batch.ts:447 — 사용자가 직접 넣은 약어가 이전 자동 계산값과 문자열이 같으면 자동으로 취급되어 분류를 바꿀 때 덮인다. **약어가 자동 계산됐는지 표시를 남기고** API · worker가 그 표시를 쓴다(문자열 비교 금지). 표시를 저장하는 칸이 DB · 계약에 없어 마이그레이션이나 계약 변경이 필요하면 **멈추고 ask**(행 JSON 안 칸으로 충분하면 그대로).
- **TP4002b-R04(04 덜 고침)**: e2e/behaviors/p4-008-excel-import.spec.ts:499 — BH-excel-import-123 토스트 단언을 행 사양(docs/impl/trace/behaviors/excel-import.json:1232) 그대로 **항목 이름 · 문제 · 오류로 돌린 행 수 · 재신청 안내**까지 확인한다.
- 이전 지적 01 ~ 05의 시험 · 단언은 그대로 둔다.

## G1
- `npm run typecheck`(main dist 불일치는 worktree dist를 잡은 임시 tsconfig로 확인하고 방법을 적는다) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker` · 통합 p4-002b 파일.
- E2E 2파일(p4-008-excel-import · p4-008-import-excel)은 **여유 메모리 5GB 이상일 때만** 하나씩 `--workers=1`. 못 돌리면 그렇다고 적는다(조정자가 병합 뒤 main에서 돌린다).
- 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 2`.
