역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F26-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F26-fix2.md
작업: T-P2-G6F26 재리뷰 2 — 수정 커밋 `69f3693c`만 본다(`git show 69f3693c`). worktree t-p2-g6f26.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-01 · R1-02가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). F-775 · F-776(같은 속성 id 둘째 행 서버 판정 없음)은 다시 적지 않는다.
## 중점
- R1-01: API가 새 형식(32자 소문자 16진수) sig만 내보내는지 — sig를 싣는 다른 응답 경로가 있는지.
- R1-02: 판정 조회가 늘 (엔터티 id → 속성 id) 두 단계인지 · 이름 즉시 판정(nameJudge) · byId 평면 지도가 다른 엔터티 행 판정을 섞는 길이 남았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F26-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
