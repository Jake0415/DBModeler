역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-101-review.md(리뷰 1과 조정자 판정 — 04 방향 정정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-101-fix1.md, 목업 docs/ux/mockups/excel-import.html(371 · 957 · 1025)
작업: T-P3-101 재리뷰 1 — `git diff 3d1ddeab..ae643678`(수정 1만). worktree t-p3-101.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3101-01: 같은 항목 ID 변경 예약(ctx.edits)이면 chg가 아니라 waitDiff, doc(볼 수 있을 때만 신청번호) · waitDoc(보류 해제용) 분리.
- TP3101-02: 고른 분해(parts)가 판정 → DictBatchItem.parts(계약) → checkItem까지 같은 분해로 판정되는지, 이름과 이어 붙여 같지 않거나 모르는 단어면 무시되는지, 엑셀 쪽 naming.compose 건너뛰기가 없어졌는지.
- TP3101-03: curVer(현재 버전)와 기준본 버전 분리 — 신청 행이 curVer를 쓰는지.
- TP3101-04(정정 방향): 한 문서 안 코드 그룹 하나 = 결재 항목 하나, dictBatchDocTitle ‘(항목 m)’이 목업 1025와 같은지. batch_part 그대로.
- TP3101-05: ID별 처음 두 행 · 제자리 push · Map — 10만 행 시험이 선형인지(시간 비율 단언이 의미 있는지).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 중간 06 ~ 09는 이미 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3101-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
