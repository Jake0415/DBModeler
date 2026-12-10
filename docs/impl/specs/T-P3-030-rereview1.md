역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-030-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-030-fix1.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-094-p3-coverage-fill.md, D-091(단언 약화 금지)
작업: T-P3-030 재리뷰 1 — `git diff 837cfa19..4968e6c4`(수정 1만). worktree t-p3-030.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. D-094 6: TP3030-04 ~ 07 · 08 · 09는 P6 — 다시 지적하지 않는다)
- TP3030-02: system-p3cov.spec.ts 155 ~ BH-system-025 — 메뉴를 연 채 옮기기 · 복제 · 사용 중지 · 삭제 항목 부재를 단언하는지(메뉴 없는 역할은 ⋯ 버튼 부재), 주소(act=move|off) 검사가 ‘직접 정리 창 안 열림’을 의미 있게 보는지, 담당 모델러 act=off → 삭제 요청 창 분기가 별도 fixme로 정확히 나뉘었는지.
- TP3030-01: 666 ~ BH-system-071 fixme(목업 app.js:355 — 감사 기록 · 삭제 제외 조건) · 053 머리 주석(D-094 3).
- TP3030-03: model-g6b02.spec.ts 548 PH-R02 덮는 범위 주석 · 613 fixme [PH-R02] 논리 변경 대기 띠(F-904) — 기존 게이트 A 단언 그대로인지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3030-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
