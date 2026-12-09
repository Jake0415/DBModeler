역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F24-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F24-fix1.md, 목업 docs/ux/mockups/model.html 217 · 1655 ~ 1663
작업: T-P2-G6F24 재리뷰 1 — 수정 커밋 6ae9d631만 본다(`git show 6ae9d631`). worktree t-p2-g6f24.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 04 ~ 06은 다시 적지 않는다(F-765 ~ 767).
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- match=name 추가: 계약 · domain · rules 사본 · parseSearchFilters · api가 같은지, 기존 auto · contains 결과가 바뀌지 않았는지. contains · name 조건의 like 이스케이프.
- 비슷한 용어: 조각별 조회 합치기(라운드로빈 · 조각당 50 · 최대 20 · hit 제외)가 목업 1660 ~ 1663 결과와 크게 다르지 않은지, 요청 수(입력 길이 n이면 n) 부담 · 빠른 입력 때 늦은 응답이 덮는 문제.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F24-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
