역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 1 지시서 docs/impl/specs/T-P2-406r3-fix1.md, 리뷰 원문 docs/impl/reviews/T-P2-406r3-review.md
작업: T-P2-406r3 재리뷰 1 — 범위 `92d5879...f197614`(worktree t-p2-406r3, 브랜치 Jake0415/t-p2-406r3).
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 리뷰의 TP2406r3-01 ~ 03이 고쳐졌는지 + 이번에 고친 부분만 본다. 원칙: 비교의 이력(/changes) · Y.Doc · baseSeq가 같은 순번 기준, 그 순번까지 이력이 없으면 흐리게.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘followups 후보’로 따로 적는다.
- 조정자 결정(지적하지 않음): 동기화 중 흐리게 문구는 F-639(UX). 순번이 오를 때마다 묶이기 전 시점 재조회(같은 순번 한 번)는 받아들인다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r3-R1-). 보고는 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
