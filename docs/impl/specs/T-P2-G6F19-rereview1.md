역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F19-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F19-fix1.md(01 ~ 04 · 06 고침, 05 F-749), 결정 D-082(덧붙임 2 — domain WRITES)
작업: T-P2-G6F19 재리뷰 1 — 수정 커밋 `4e6542c3`만 본다(`git show 4e6542c3`). worktree t-p2-g6f19.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03 · 04 · 06이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). 05는 다시 적지 않는다.
## 중점
- 01: 재생 전 영역 검사(assertCreateScope) — 본문 파싱 실패면 넘김(처리기 파서가 400)이 맞는지, 트랜잭션 밖 검사와 안 검사의 결과가 같은지.
- 02: `= any($1::text[])` 한 매개변수, 06: blocking > 0이면 cols 0.
- 03: stdJudge를 대상 엔터티만 추린 모델로 돌려 T-WAIT만 연결로 인정 — 다른 엔터티 · 속성 행 판정이 빠지거나 틀어지는 길, 비용.
- 04: 엔터티 apply_term이 **늘** doc을 지운다(작업자 결정 — T-DONE 행만이 아님). 아직 결재 중인 연결(T-WAIT 등)에서 apply_term이 가능한 경우 진행 중 신청 연결을 잃는 회귀가 있는지. domain WRITES에 doc을 더한 것이 collab bulk의 다른 처리에 영향이 없는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F19-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
