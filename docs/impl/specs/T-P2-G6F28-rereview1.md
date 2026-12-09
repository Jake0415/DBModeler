역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F28-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F28-fix1.md
작업: T-P2-G6F28 재리뷰 1 — 수정 커밋 `7a101190`(수정 1) · `eaad522a`(수정 2 — R-18의 DDL 가져오기 단언을 P5 행 fixme 시험으로 옮김)만 본다(`git diff 55b730d8 eaad522a`). worktree t-p2-g6f28.
모델 · effort: gpt-6.2-sol · medium (수정 회차)
## 규칙(속도 규칙 1 · 도구 작업 수정 2 뒤)
- 이전 지적 01 · 02 · 03 · 04가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 01: scripts/ci-e2e-lib.mjs futureRowFixme — 뒤 단계로 배정된 모든 종류 행만 허용하고 지금 단계 · 미배정 · 섞임 · 추적표 밖 행은 불허인지. 관문 기준이 낮아지는 길(예: 제목 태그 하나만 뒤 단계여도 통과)이 있는지.
- 수정 2: 옮긴 fixme 시험의 태그(BH-import-001 · 015)가 추적표에서 실제로 P5인지, R-18이 P2 두 진입점을 빠짐없이 확인하는지.
- 03: submitBasket ‘request’ 이벤트로 POST 시작을 보는 방식이 다른 요청(같은 경로의 다른 POST)과 섞이는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F28-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
