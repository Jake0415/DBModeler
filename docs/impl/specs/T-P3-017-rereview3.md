역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-017-review.md(맨 끝 ‘재리뷰 2’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-017-fix3.md, D-091(단언 약화 금지)
작업: T-P3-017 재리뷰 3 — `git diff 939021ca..5ad1a5c0`(수정 3만). worktree t-p3-017.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3017-R2-01: ConfirmPanel.tsx 80 ~ 84 docOf — 조회 상태가 success일 때만 data를 쓰는지(오류 · 조회 중 재조회에서 이전 data 미사용), 그래서 성공 뒤 재조회 500이면 건수 ‘—’ · 확인 못 함 안내 · 행 사라짐인지. success 판정이 403 · 404(null 처리, 수정 1 규칙)와 백그라운드 재조회 중(isFetching · 이전 success data)에서 깜빡임 · ‘없음’ 오표시를 만들지 않는지. 새 시험(성공 → 닫기 → 다시 열기 → 500)이 실제로 잡는지, 수정 2 시험이 약해지지 않았는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3017-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
