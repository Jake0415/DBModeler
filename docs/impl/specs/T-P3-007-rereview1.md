역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-007-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-007-fix1.md
작업: T-P3-007 재리뷰 1 — `git diff de0ff219..dfc0ec12`(수정 1만). worktree t-p3-007.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. 03 ~ 07은 F-934 ~ F-938 — 다시 지적하지 않는다)
- TP3007-01: 변경 신청에서 checkItem(CheckCtxInput.orig 추가 → finalDictScope → dictScopeProblems)과 반영 쪽 finalDictScope가 **같은 원본 + 변경값으로 같은 결과**인지. 작업자는 ‘원본이 없으면 원본에 따라 갈리는 경우는 반영 쪽에 맡김’이라 했다 — 신청 때 원본을 실제로 넘기는 경로(서버 · 클라이언트 호출처)가 있는지, 원본 없이 통과한 신청이 반영에서 막히는 경우 사용자에게 무엇이 보이는지가 수용 가능한지. 다섯 종류 부분 변경 9사례 시험이 의미 있는지.
- TP3007-02: usageSplit.work = 작업본 사용 컬럼 수(계약 설명 1474 · rules dictUsageSplit) — 목업 app.js 686 ~ 689와 같은 셈, 같은 영역 두 컬럼 = 2.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3007-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
