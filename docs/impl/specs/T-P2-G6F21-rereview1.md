역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F21-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F21-fix1.md
작업: T-P2-G6F21 재리뷰 1 — 수정 커밋 bea0f53e만 본다(`git show bea0f53e`). worktree t-p2-g6f21.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- relAreas(물리 타입 사본)가 관계 타입 판정에만 쓰이고 적용 · 참조 복사 · fileDiff에는 원본(areas)만 쓰이는지 — planModelDefCtx를 거치지 않고 planModelDef를 부르는 남은 길(api replan · worker 첫 계획 · 다른 호출처)이 없는지.
- fileDiff를 원본 엔터티로 다시 계산할 때 일치 대상 짝 · 순서가 planModelDef 결과와 어긋나지 않는지.
- api · worker 사본 plan-context가 같은지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F21-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
