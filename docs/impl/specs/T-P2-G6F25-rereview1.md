역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F25-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F25-fix1.md, 목업 docs/ux/mockups/approvals.html 588 ~ 590 · 625 ~ 626 · assets/app.js 1772 ~ 1773 · import-excel.html 726 ~ 736
작업: T-P2-G6F25 재리뷰 1 — 수정 커밋 214df0a3만 본다(`git show 214df0a3`). worktree t-p2-g6f25.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 04가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 03 · 05는 다시 적지 않는다(F-772 · F-773).
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 02 엔터티 이름 찾기(엔터티 행 > 가져온 엔터티 논리명 가장 길게 맞는 것 > 원래 이름): 마침표 든 엔터티명 · 같은 접두 이름 두 엔터티에서 틀린 이름을 고르는 길.
- 01 묶음 머리 전 값 · 비교 창 바뀐 칸만 줄이 목업과 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 30줄 이내(접두 TPG6F25-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
