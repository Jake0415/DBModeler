역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-105-review.md(재리뷰 1), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105-fix2.md, docs/ux/07-dict-excel-roundtrip.md(E3)
작업: T-P3-105 재리뷰 2 — git diff f72d90d9..78247595(수정 2만). worktree t-p3-105. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 이전 지적(재리뷰 1 높음)
- TP3105-R1-01: [되돌리기]를 연달아 누르면 같은 작업을 두 번 보내고 앞선 작업의 기록까지 지울 수 있다(ReviewStep.tsx:356).
- TP3105-R1-02: 사유 저장 응답이 늦게 오면 [파일 바꾸기]로 비운 묶음을 다시 설정한다(ReviewStep.tsx:274).

## 볼 것
- R1-01 · R1-02가 고쳐졌는가(각각 고쳐짐 / 남음). 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): 미리보기 무효화 시험은 F-1074. typecheck 임시 설정은 F-397.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3105-R2-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
