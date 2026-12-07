역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-205-fix4.md
작업: T-P2-205 재리뷰 4 — 범위 `ed63f97...0f855ea`(worktree t-p2-205)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- TP2205-R3-01: 409 복구(rebasing · failed) 중 일반 정책 조회 실패를 쓰지 않음 — 우선순위 복구 상태 > 일반 조회 오류 > 일반 화면, 캐시가 비면 저장 시점 정책(OrgSync.base)으로 그림, [다시 시도]는 복구 요청 재전송 → 성공 시 캐시 새 판 · 오류 지움 · 잠금 풀림.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205-R4-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
