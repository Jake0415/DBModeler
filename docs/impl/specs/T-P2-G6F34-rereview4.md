역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 재리뷰 3 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F34-rereview3.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F34-fix4.md, 결정 D-091 덧붙임 25
작업: T-P2-G6F34 재리뷰 4 — `git diff e6c1c862..b7f3e626 -- apps/web`(수정 4 커밋만: checkPort.ts · test/g6f34-fix4.test.ts). worktree t-p2-g6f34.
모델 · effort: gpt-6.2-sol · high (재리뷰 4)
## 범위(속도 규칙 1 · 덧붙임 25)
- R3-01만: 실패한 도메인 조회를 성공값(null)으로 캐시하지 않고 오류로 두는지, 반려 표시 변경 때 실패한 조회만 다시 하는지, 서버 복구 뒤 재검사 POST가 나가 결과가 보이는지. 200 + 빈 이름 캐시 판단이 맞는지.
- **막는 실패는 ‘화면이 잘못 검사 통과를 보이는 경로’ 또는 치명뿐**(덧붙임 25). 웹 묶음 재구성의 다른 가장자리 경우는 ‘followups(F-828로 묶음)’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F34-R4-. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
