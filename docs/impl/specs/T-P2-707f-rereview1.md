역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 docs/impl/reviews/T-P2-707f-review.md, 수정 지시 docs/impl/specs/T-P2-707f-fix1.md
작업: T-P2-707f 재리뷰 1 — 범위 `5a01297...9822f28`(worktree t-p2-707f). **속도 규칙 1: 이전 지적 TP2707f-01 ~ 04가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖의 새 지적은 ‘followup’으로 표시한다.
모델 · effort: gpt-6.2-sol · medium
중점: 01 keepBack(같은 삭제 묶음 grp · 양 끝 · FK 속성 생존 · FK 속성을 다른 관계가 쓰면 지운 채) · 02 watch에 재사용 관계 · 409 plan_changed 재검토 · 03 살아 있는 같은 관계 건너뜀 · 04 시험이 저장된 created_ids로 취소 계산.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고쳐짐 / 아님(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2707f-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
