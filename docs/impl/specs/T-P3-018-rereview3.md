역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-018-review.md(‘재리뷰 2’ 절과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-018-fix3.md
작업: T-P3-018 재리뷰 3 — `git diff 8d7925a2..eb60612a`(수정 3만). worktree t-p3-018. 목업 standardize.html 213 ~ 219 · 476 ~ 490.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3018-R2-01: flow.ts 196 ~ 219 seedListDiff — 목록 칸(이름 · 물리명 · 타입 · 길이 · 소수)이 늘 목록 행 값과 대조되는지, 보관 값은 목록 칸이 목록 값과 같을 때만 인정되는지.
- TP3018-R1-01: 보관 없음 · 실패 · 무효 · 행 없음이면 자동 반영하지 않고 재검토(닫힌 쪽)인지, 보관 뒤 s · doc · cand 변경이 잡히는지. StandardizePage.tsx 680 ~ 712 · 741 ~ 742(보관 key · 누른 때 목록과 같은 key만).
- followup 후보 2건(page.test.ts 792 대체 단언 · 693 보관 미리보기 중복 호출) 반영 여부.
- **알려진 한계(조정자 판정 — 지적하지 않음)**: 목록 응답(StdAlignRow)에 s · doc · cand 원본이 없어, 목록 응답 뒤 · 보관 전에 그 셋만 바뀌면 화면만으로는 못 잡는다 → 계약 · 서버 followup(F-955). 닫힌 쪽 재검토 행의 ‘그사이 바뀐 값’ 칸이 빈 것도 기존 표시와 같음.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3018-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
