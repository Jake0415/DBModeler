역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F24-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F24-fix2.md, 목업 docs/ux/mockups/model.html 1660 ~ 1663
작업: T-P2-G6F24 재리뷰 2 — 수정 커밋 2a53d9dc만 본다(`git show 2a53d9dc`). worktree t-p2-g6f24.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-04가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. R1-05는 다시 적지 않는다(F-770).
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(3건 이내).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 25줄 이내(접두 TPG6F24-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
