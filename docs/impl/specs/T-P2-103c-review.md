역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-103c.md
작업: T-P2-103c 리뷰 — 범위 `main...5c9f5ce`(worktree t-p2-103c, 브랜치 Jake0415/t-p2-103c; 기준은 merge-base)
모델 · effort: gpt-6.2-sol · medium
## 중점
- F-314: 공통표준 코드 목록 표 끝 감시 행을 콜백 ref(상태)로 바꿔 탭 왕복 뒤 감시 재연결 · page=2 이어 받기(L-7). 이전 감시 disconnect, 중복 요청 · 끝 도달 · 검색어 바뀜 때 동작 회귀 없는지.
- 시험: std-common-io.test.ts(가짜 IntersectionObserver)가 실제 결함을 재현하는지, E2E -g "F-314".
- 범위: apps/web만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103c-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
