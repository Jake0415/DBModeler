역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-012-review.md(맨 끝 ‘재리뷰 2’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-012-fix3.md, docs/arch/01-backend-architecture-v1.md §13.1(안정 id)
작업: T-P3-012 재리뷰 3 — `git diff b5d53cdc..912011ec`(수정 3만). worktree t-p3-012.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1 — 이 범위만)
- TP3012-R2-01 고쳐졌는지: 자동 순번 표시가 문서 단위 · 메타가 아니라 **자동으로 매긴 항목 맵의 autoSeq · autoOrd 칸**에만 있는지. 지켜야 할 것 ① id 순이 아닌 옛 스냅샷 왕복 해시 그대로 ② 복원 뒤 새로 만든 엔터티 · 명시 seq/ord는 다음 스냅샷에 나옴 ③ 협업 동기화 · 체크포인트 저장/다시 불러오기 뒤에도 ①② 그대로(순번 값이 Y 내용만으로 정해져 클라이언트마다 같음) ④ compat 고정 해시.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음): 예) autoSeq 항목을 사용자가 옮기거나 편집했을 때 명시 칸으로 바뀌는지(아니면 해시가 틀림), nextEntitySeq · viewOrder가 자동 순번과 겹치지 않는지, validate가 옛 · 새 문서를 잘못 거절하지 않는지.
- 작업자가 밝힌 범위 밖(체크포인트 되살리기로 살아난 엔터티 seq 없음 — 수정 2 이전부터)은 followup 후보로만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · 바꾼 시험 파일 vitest 실행만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3012-R3-, 파일:줄 · 문제 · 근거 · 제안. TP3012-R2-01 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
