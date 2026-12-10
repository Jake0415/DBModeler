역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-018-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-018-fix1.md
작업: T-P3-018 재리뷰 1 — `git diff 3e0eafaf..cc2991a1`(수정 1만). worktree t-p3-018. 목업 standardize.html 476 ~ 490.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. 03 → T-P3-015 · 014(F-943), 04 ~ 09 → F-944 ~ F-949 — 다시 지적하지 않는다)
- TP3018-01: 승인 용어 [반영]의 첫 미리보기 was를 목록 당시 행 사본과 대조(rules.ts listWasDiff · flow.ts seedListDiff)해 바뀐 행이 있으면 창 + 재검토 + 확인 전 적용 제외, 없으면 창 없이 바로 반영. 가짜 미리보기가 실제 서버 형태(review=gone만, was 전체 필드)인지. TP2504-R1-02 시험 단언 변경이 약화가 아닌지.
- TP3018-02: 창 없는 반영의 응답 유실 → [다시 시도] · 다시 [반영]이 같은 본문 · 같은 멱등 키로 재전송(ST-R07 · flow.ts 255 ~ 261).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3018-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
