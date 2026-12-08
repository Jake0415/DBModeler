역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 docs/impl/reviews/T-P2-CB1-review.md, 수정 지시 docs/impl/specs/T-P2-CB1-fix1.md
작업: T-P2-CB1 재리뷰 1 — 범위 `bfb1868...18031c2`(worktree t-p2-cb1). **속도 규칙 1: 이전 지적 TPCB1-01 ~ 04가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘followup’으로 표시한다.
모델 · effort: gpt-6.2-sol · medium
중점: 01 openTermDocs 열람 판정이 결재 상세(approvals.service get · canUserSeeDoc)와 정확히 같은지(신청자 · 결재선 · 이력 · 역할 · 범위), 볼 수 없는 문서만 있을 때 doc 생략 · 시험 · 02 적용 0건 checkpointId null · 03 재요청 시험이 실제 저장 형태 · 04 판 올림 cand 단언.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고쳐짐 / 아님(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPCB1-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
