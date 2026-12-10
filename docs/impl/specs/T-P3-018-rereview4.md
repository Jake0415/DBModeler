역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-018-review.md(‘재리뷰 3’ 절과 조정자 판정 · 원인 점검), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-018-fix4.md
작업: T-P3-018 재리뷰 4 — `git diff eb60612a..da717e3a`(수정 4만). worktree t-p3-018.
모델 · effort: gpt-6.2-sol · high (재리뷰 4)
## 범위(속도 규칙 1 — 이 범위만)
- TP3018-R3-01: StandardizePage.tsx 687 ~ 718 doneWas — 받은 목록에 없는 승인 행(0건 목록 포함)의 보관값을 버리고, 다시 나타나면 다시 보관하는지. 같은 목록 · 같은 행 중복 호출 막기 유지. 시험 page.test.ts 649 ~ 685.
- **조정자 판정(지적하지 않음)**: 서버 목록에 원본(s · doc · cand)이 없어 생기는 같은 종류의 경계 사례는 F-955(014 · 015)로 간다. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3018-R4-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
