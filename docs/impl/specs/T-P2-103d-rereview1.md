역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-103d-fix1.md
작업: T-P2-103d 재리뷰 1 — 커밋 3343ada · dba9038(worktree t-p2-103d). 변경 보기: `git diff 553fd66 dba9038`(앞의 origin/main 병합 커밋 553fd66은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 막는 지적 4건(TP2103d-01 ~ 04)이 고쳐졌는지만: 포커스 행이 창 밖으로 나가도 고정해 그림 · ResizeObserver로 크기 변화 즉시 다시 잼 · ?sel 대상을 실제로 찾았을 때만 처리 완료 · 검색칸 ↓ · Enter는 첫 쪽 실패에서만 막음.
- 함께 본다: E2E에서 찾은 가상화 결함 2건의 수정(dba9038 — 스크롤 상자 overflow-anchor: none, 행 높이 추정을 --row 기준으로)이 회귀를 만들지 않는지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다. F-426(loadedRows)은 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103d-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
