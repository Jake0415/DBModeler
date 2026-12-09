역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F29-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F29-fix2.md
작업: T-P2-G6F29 재리뷰 2 — 수정 커밋 `21085cac`만 본다(`git diff df2157e4 21085cac`). worktree t-p2-g6f29.
모델 · effort: gpt-6.2-sol · medium (수정 회차)
## 규칙(속도 규칙 1)
- R1-03 · R1-06이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 사전 조회가 필요한 유효성(F-788) · 엔터티만 미준수 이동(F-787) · R1-07(F-792)은 판정으로 P3 — 다시 지적하지 않는다.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(3건 이내).
## 중점
- complianceMarkOf(compliance.ts 54)가 std-judge 133의 표시 유효성 중 사전 조회 없는 부분과 같은지 — 더 엄격하거나 느슨한 곳.
- 기존 시험 고정 자료 3곳(web · outputs-unit · outputs 통합 ⑦)을 ‘유효 표시’로 바꾼 것이 규칙 변경에 맞는 정당한 갱신인지, 단언을 약하게 만든 곳은 없는지.
- firstBad가 집계와 같은 병합 extra · 정책 · 함수를 쓰는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 25줄 이내(접두 TPG6F29-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
