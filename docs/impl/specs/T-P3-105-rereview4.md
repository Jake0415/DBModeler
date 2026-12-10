역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-105-review.md(재리뷰 3), 결정 D:/project/DBModeler/docs/impl/decisions/D-102-p3-105-undo-overlap.md, 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105-fix4.md
작업: T-P3-105 재리뷰 4 — git diff ca339668..ae171085(수정 4만). worktree t-p3-105. apps/web.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 3 높음)
- TP3105-R3-01: 같은 칸 A → B 뒤 A 토스트 실행 취소가 B를 덮고, 그 뒤 B를 되돌리면 A 값이 되살아난다(ReviewStep.tsx:375).

## 볼 것
- R3-01이 D-102 규칙(겹친 칸이면 토스트 실행 취소를 막고 알림 · 기록 유지, 겹치지 않으면 그 작업만, 도구 줄 · Ctrl+Z 그대로)대로 고쳐졌는가(고쳐짐 / 남음).
- 판정이 차례 줄 안 실행 직전에 이뤄지는가(저장 대기 작업 포함). 시험이 실제 실패를 잡는가.
- D-102 규칙 자체는 조정자 결정이다 — 지적하지 않는다.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3105-R4-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
