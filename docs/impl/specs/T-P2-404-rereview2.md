역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-404-fix2.md
작업: T-P2-404 재리뷰 2 — 범위 `faca87e...cece157`(worktree t-p2-404, catalog.service.ts · apps/api/test/integration/catalog.test.ts)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2404-R1-01(영역 만들기: 시스템 행 잠금 → 실행자 재검사 → INSERT)과 R1-02(매핑 행 없을 때도 잠금 → 재검사 → INSERT ON CONFLICT)가 고쳐졌는지, 다른 쓰기 경로(시스템 수정 · 영역 수정 · 명명 템플릿)도 같은 순서인지.
- 경합 시험이 pg_blocking_pids로 잠금 보유 세션에 막힌 것을 직접 확인하는지.
- 이번 수정이 만든 회귀(높음 이상 — 교착 · 잠금 순서 뒤바뀜 · 트랜잭션 누수)만 새 지적으로 센다. 그 밖의 새 지적은 ‘followups 후보’로 따로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2404-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송
