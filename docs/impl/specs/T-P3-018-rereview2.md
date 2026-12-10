역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-018-review.md(‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-018-fix2.md
작업: T-P3-018 재리뷰 2 — `git diff cc2991a1..8d7925a2`(수정 2만). worktree t-p3-018. 목업 standardize.html 213 ~ 219 · 476 ~ 490.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3018-R1-01: 목록을 받을 때 승인 행의 미리보기 was를 한 번 받아 보관(StandardizePage.tsx 680 ~ 698 · 728)하고 [반영]에서 첫 미리보기 was와 전 필드(s · doc · cand 포함)로 대조(flow.ts 196 ~ 212) — 신청 문서 · 후보 연결만 바뀐 행도 창 + 확인 전 적용 제외. 보관 실패 때 옛 목록 칸 대조로 떨어지는 것이 수용 가능한지.
- TP3018-R1-02: 창 없는 [반영]의 시도에 흐름 상태를 묶음(152 ~ 160 DirectRun · 683 · 721 · 760) — 다른 창 열고 취소 뒤 [다시 시도] = 원래 본문 · 키.
- 기존 띠 시험 6건의 미리보기 횟수 · 순번 변경이 약화가 아닌지. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩(목록마다 미리보기 1회 추가 비용 포함).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3018-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
