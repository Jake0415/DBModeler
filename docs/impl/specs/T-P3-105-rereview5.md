역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-105-review.md(재리뷰 4), 결정 D:/project/DBModeler/docs/impl/decisions/D-102-p3-105-undo-overlap.md, 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105-fix5.md
작업: T-P3-105 재리뷰 5 — git diff ae171085..54976576(수정 5만). worktree t-p3-105. apps/web.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 4 높음)
- TP3105-R4-01: B 저장이 끝난 뒤 A 토스트 [실행 취소]가 차례 줄 앞에서 ‘최근 작업 아님’으로 막힌다. 다른 칸이어도 A를 취소할 수 없고, 같은 칸이면 D-102 알림 대신 옛 안내가 나온다(ReviewStep.tsx:403).

## 볼 것
- R4-01이 고쳐졌는가(고쳐짐 / 남음). 판정이 차례 줄 안 실행 직전 한 곳에서만, D-102 순서로 이뤄지는가:
  1. 대상 없음 · 이미 되돌림 → 아무것도 안 함.
  2. 뒤 작업(저장 대기 · 끝 모두)이 같은 칸 → D-102 알림 · 기록 유지.
  3. 그 밖 → 그 작업만.
- 도구 줄 · Ctrl+Z는 실행 시점 마지막 작업 그대로인가. 시험이 실제 실패를 잡는가.
- D-102 규칙 자체는 조정자 결정이다 — 지적하지 않는다.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3105-R5-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
