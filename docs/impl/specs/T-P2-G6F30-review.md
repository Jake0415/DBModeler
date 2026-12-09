역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F30.md
작업: T-P2-G6F30 리뷰 — `git diff main...Jake0415/t-p2-g6f30`(커밋 96ee2a6f까지). worktree t-p2-g6f30.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(시험 안정화 — 단언이 약해지지 않았는지가 핵심)
- model-grid-page [TPG6F26-05]: 가짜 시계로 바꾼 뒤에도 ‘요청 정확히 6 · 시간이 더 흘러도 6 · 포커스 뒤 다시 조회 · 서버 값 수용’을 실제로 검증하는지. 잘게 흘리기 · runOnlyPendingTimers · 실제 시계 복귀가 다른 시험에 새는지.
- login [BH-login-010]: 한 waitFor 안으로 옮긴 단언들이 모두 남았는지(문구 · aria-invalid · describedby · 포커스 · 비움 · 보낸 ID).
- 제품 코드 변경 없음 확인.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F30-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
