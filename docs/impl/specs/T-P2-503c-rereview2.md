역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-503c-fix2.md, 재리뷰 원문 docs/impl/reviews/T-P2-503c-rereview1.md, 결정 docs/impl/decisions/D-062-p2-503c-judge-gens-share-migration.md
작업: T-P2-503c 재리뷰 2 — 범위 `c45aa37...94f17c1`(worktree t-p2-503c, 시험 파일 하나 apps/collab/test/integration/batch.bulk.test.ts).
모델 · effort: gpt-6.2-sol · medium
## 범위 제한(속도 규칙 1)
- TP2503c-R1-01이 고쳐졌는지만 본다: 걸쇠가 최종 세대 확인 뒤 · 커밋 전에 걸리는지, pg_blocking_pids 단언이 시간 대기가 아니라 조건 폴링 + 시간 초과 실패인지, 양방향(bulk가 bump를 막음 · bump가 bulk를 막음) 모두 단언하는지, 걸쇠가 제품 코드 · 환경 변수 분기 없이 시험에만 있는지, 실패 시 정리가 막히지 않는지.
- 새 지적은 치명이거나 이번 수정의 회귀(높음)만 막는 실패. 그 밖은 ‘후속 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. R1-01 고침 확인 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2503c-R2-). 보고는 30줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
