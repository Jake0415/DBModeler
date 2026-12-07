역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-011-fix2.md
작업: T-P2-011 재리뷰 2 — 범위 `3875fad...00c8e75`(worktree t-p2-011: idempotency.interceptor.ts · idempotency.test.ts · idempotency-heartbeat.test.ts)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2011-R1-01: 처리 중 설정 하한(MIN_STALE_MS 500ms, 작은 값은 하한으로 올림 + 시작 경고)이 env · 인스턴스 설정 모두에 적용되는지, 하트비트 주기 = 적용값/3이 하한에서도 재차지를 막는지, 하트비트가 complete · release가 끝난 뒤 finally에서 멈추는지(성공 · 실패 · 취소 · 예외 모두, 타이머 누수 없음). 새 시험이 실제 경합을 재현하는지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2011-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
