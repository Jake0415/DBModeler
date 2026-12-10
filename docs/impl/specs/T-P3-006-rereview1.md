역할: reviewer
먼저 읽기:
- 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-006-review.md(리뷰 1과 조정자 판정)
- 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-006-fix1.md
- 004 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004-fix2.md(opId)
- 목업 docs/ux/mockups/approvals.html(830 ~ 836) + assets/app.js(BH-approvals-123 · 127)

작업: T-P3-006 재리뷰 1 — `git diff 521f00cf..460dbbe9 -- apps/web`(수정 1만. 004 병합분 packages는 보지 않는다). worktree t-p3-006.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 이전 지적이 고쳐졌는지(각각 고쳐짐 / 남음):
  - TP3006-01: 실행 취소 뒤 돌려보낸 바구니 행을 정리하고, 이후 편집한 행은 남기는가.
  - TP3006-02: redoRows가 시스템 적용 범위 · 코드값을 복원하는가. 재신청 본문까지 맞는가.
  - TP3006-03: 재검사 시험이 실패 캐시 · 진행 중 표시 회귀를 잡는가.
  - 004 맞추기: 반려 표시와 승인에 같은 opId를 보내는가. 실행 취소 403 · 409 사유 문구가 나오는가.
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): 04 · 05 · 06은 F-1055 ~ F-1057이다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3006-R1-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다.
- 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
