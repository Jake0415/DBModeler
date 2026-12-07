역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-011-fix1.md
작업: T-P2-011 재리뷰 1 — 범위 `b862c3a...3875fad`(worktree t-p2-011: idempotency.interceptor.ts · catalog.controller/service · app.module · packages/db idempotency.ts · schema-api.ts · 0006 마이그레이션 · 시험 4개)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2011-01(치명): @IdempotencyScope 검사가 차지 · 재생 **전에** 돌고, 실패 시 저장 행을 건드리지 않는지. 담당 회수 뒤 새 세션 + 기존 키 → 403 FORBIDDEN_SCOPE(본문 · ETag 없음) 시험이 실제 경로를 타는지. 대상이 있는 다른 멱등 operation(현재 main 기준)에 등록이 빠진 곳이 있는지.
- TP2011-02(높음): claim_token이 차지마다 바뀌고 complete · release · touch가 토큰 일치 행에만 적용되는지. 하트비트가 성공 · 실패 · 취소 모두에서 멈추는지(타이머 누수), 죽은 프로세스 행만 staleMs 뒤 재차지되는지.
- TP2011-03 · 04(중간, 함께 고침): 쿼리 정규화 지문 · 2xx일 때만 저장.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2011-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
