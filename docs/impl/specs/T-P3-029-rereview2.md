역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-029-review.md(맨 끝 ‘재리뷰 1’), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-029-fix2.md
작업: T-P3-029 재리뷰 2 — `git diff 248adb80..351833ff`(수정 2만). worktree t-p3-029.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3029-R1-01: model-p3cov.spec.ts 309 ~ BH-model-036 — 창 열기 전 서버본(관계 전체 · 자식 속성 전체) 기준으로 열린 동안 · Esc 뒤 완전 일치를 단언하는지(취소 중 자식 속성만 저장돼도 실패하는지), 확정 뒤 관계 + FK 짝 단언 유지.
- F-922(함께): BH-ddl-024 열 이름을 각 CREATE TABLE 본문 안에서 확인하는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3029-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
