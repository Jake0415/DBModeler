역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 재리뷰 1 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F36-rereview1.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F36-fix2.md
작업: T-P2-G6F36 재리뷰 2 — `git diff 86534e77..701be7f2 -- apps/web/src/pages/model/views/useModelG.tsx apps/web/test/model-tree-judge-poll.test.ts e2e/behaviors/model-g6b07-b.spec.ts`(수정 2 커밋만). worktree t-p2-g6f36.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1)
- R1-01: 재조회 상한에 실패한 조회도 들어가는지(dataUpdateCount + errorUpdateCount 5회), 정상 판정 도착 · 일치 때 폴링이 바로 멈추는지, 단위 시험이 ‘계속 실패해도 5회 뒤 멈춤’을 덮는지.
- R1-02: BH-model-522가 두 화면 각각 엔터티 제목 · 속성 이름 목록을 정확한 글자로 비교하는지(부분 일치로 통과하지 않음).
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F36-R2-. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
