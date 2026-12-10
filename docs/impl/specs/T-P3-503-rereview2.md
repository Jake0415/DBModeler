역할: reviewer
먼저 읽기:
- 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-503-review.md(리뷰 1 · 재리뷰 1과 조정자 판정)
- 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-503-fix2.md
- 결정 D:/project/DBModeler/docs/impl/decisions/D-098-p3-503-print-referer.md
- 목업 docs/ux/mockups/outputs.html(118 ~ 127 트리 선택 · 미리보기) + assets/app.js(P.tbl)

작업: T-P3-503 재리뷰 2 — git diff 4cf36958..1d1ef7be(수정 2만). worktree t-p3-503. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- R1-02가 고쳐졌는지(고쳐짐 / 남음): A → B를 고른 뒤 미리보기 본문에 B의 컬럼이 보이고 A의 컬럼은 없는가.
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단이 끝난 것(지적하지 않음):
  - R1-01은 D-098로 수용했다.
  - 작업본 컬럼 미리보기를 안내 문구로만 두는 것은 followup이다.
  - typecheck 실패는 main의 옛 dist와 502 생성 타입이 없는 데서 온 환경 문제다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3503-R2-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- R1-02가 고쳐짐인지 남음인지 적는다.
- 6줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
