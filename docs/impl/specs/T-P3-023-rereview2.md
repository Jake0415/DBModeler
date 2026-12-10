역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-023-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-023-fix2.md, D-091(단언 약화 금지)
작업: T-P3-023 재리뷰 2 — `git diff 3e2ff168..e5526121`(수정 2만). worktree t-p3-023.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3023-R1-01: modelDocRules.ts:122 reKey(entityId, attrId) · :132 reIndex · SnapItemsTab.tsx:203 배지 판정이 같은 엔터티 안에서만 재추가를 판정하는지(approvals.html 572 ~ 575), 키 구분자가 id 값과 충돌하지 않는지, 회귀 시험(두 엔터티 같은 attrId)이 한쪽만 배지를 단언하는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩. BH-approvals-085 실패(작업자는 불안정으로 봄)가 이번 변경과 무관한지 한 줄.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3023-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
