역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-035-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-035-fix1.md, 결정 D-094 덧붙임 2(정정 포함)
작업: T-P3-035 재리뷰 1 — `git diff cf6fac8d..a9208798`(수정 1만). worktree t-p3-035. 도구 작업(수정 2회까지 — 다음이 마지막).
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3035-01: taskIds — 단계 목록은 실제 작업 표 ‘작업 ID’ 열만, 주석 표 제외. 회귀 시험이 두 오탐을 잡는지.
- TP3035-02: flowsScreenRows — 화면 목록 표 경계 · ID 열만. SC-99 · SC-98 · 설명 셀 오탐 시험.
- TP3035-03: assign.json 묶음 대표 ID → 행별 배정(SC-15 · SC-43 · MD-27 · R-19 · R-24 · 27 · 28 · S-23 · S-24 · MD-08 · 12 · 24 · 35 · std-common-027 · 034 · 화면 기본 4곳 · 엑셀 가져오기 행별 101행)이 p3-task-list §2-1과 맞는지 표본 대조. MD-09 · MD-07 · LG-R10을 그대로 둔 판단.
- TP3035-04: BH-approvals-005 · 121 · 172 → T-P3-703, 049 · 075 · 122 → T-P3-107.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · 임시 사본에서 trace:extract · trace-check 실행 허용. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3035-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
