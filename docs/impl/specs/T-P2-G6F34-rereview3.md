역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 재리뷰 2 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F34-rereview2.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F34-fix3.md
작업: T-P2-G6F34 재리뷰 3 — `git diff dc8bd5c4..e6c1c862 -- apps/web`(수정 3 커밋만: checkPort.ts · test/g6f34-fix3.test.ts). worktree t-p2-g6f34.
모델 · effort: gpt-6.2-sol · high (재리뷰 3)
## 범위(속도 규칙 1)
- R2-01: 도메인이 필요한 용어의 지금 도메인을 확정하지 못하면(받는 중 · 실패 · 200인데 빈 이름) POST 0회 + ‘검사 제외’(옛 통과 지움)인지.
- R2-02: 조회 대상이 도메인이 필요하고 after.dom이 없는 용어로만 좁혀졌는지(엔터티 용어 · 단어 제외), 같은 항목 한 번, 동시 6(makeLimit), 반려 표시 변경 때 기다리던 조회 취소. 결과가 ‘검사 통과’로 잘못 남는 경로가 없는지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F34-R3-. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
