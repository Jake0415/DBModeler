역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-502-fix2.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-502-rereview1.md
작업: T-P2-502 재리뷰 2 — 범위 `5a5c568...3d6af22`(worktree t-p2-502, 수정 2). **속도 규칙 1: TP2502-R1-01 · R1-02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01: 사전 문서 워터마크(dictApprMark = rev 합 + 문서 수)가 모든 전이(등록 · 승인 · 반려 · 항목 반려 · 회수)에서 반드시 커지는지, 짓기 읽기(REPEATABLE READ)에서 읽고 쓰기 트랜잭션에서 머리 FOR UPDATE 뒤 다시 읽어 앞섰으면 fresh로 두지 않는지(staleAfter). appr.notify 처리기가 머리 FOR UPDATE로 짓기 커밋을 기다리는지 — 교착 · 잠금 순서 문제 없는지. 다음 훑기가 stale → full → fresh로 회복하는지. 첫 구축 도중 전이의 남는 틈은 보고만.
- R1-02: 늦은 items(t2 포함)가 머리 기준은 통과하고 묘비에서 거부되는 경로를 통합 시험이 DB에서 단언하는지.
- R1-03(F-573): 이미 stale · failed · building인 머리에도 훑기를 깨우는지 — 부작용(과도한 깨움)은 보고만.
- 조정자 결정(지적하지 않음): F-570 · F-571 · F-572. extra.reqDoc만으로 연결된 항목의 영향 탐색 누락은 보고만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2502-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
