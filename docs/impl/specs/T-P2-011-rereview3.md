역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-011-fix3.md
작업: T-P2-011 재리뷰 3 — 범위 `00c8e75...43b198f`(worktree t-p2-011: idempotency.interceptor.ts · idempotency-heartbeat.test.ts)
모델 · effort: gpt-6.2-sol · **high**(수정 3부터)
## 볼 것(속도 규칙 1 — 이것만)
- TP2011-R2-01: 하트비트가 끝남 기록 · 해제 promise가 끝난 뒤에만 멈추는지(settleOnce — 한 번만 실행, 실패해도 정리, 거부 안 됨). 경로: 성공 · 업무 예외 · 머리 조회 예외 · next.handle() 동기 예외(defer) · 끝남 기록/해제 진행 중 구독 해제.
- 조정자 판정(2026-12-07): 업무 진행 중 구독 해제 = 해제하지 않고 하트비트만 정지(행은 처리 중, staleMs 뒤만 재차지) — abandon이 이대로인지, 업무가 나중에 끝났을 때 끝남 기록이 실행되지 않음(행은 staleMs 뒤 재차지)도 의도대로임.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2011-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
