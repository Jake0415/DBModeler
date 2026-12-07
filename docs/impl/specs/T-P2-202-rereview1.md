역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-202-fix1.md
작업: T-P2-202 재리뷰 1 — 범위 `git diff 21b05ad 8b54022`(수정 1) + `git diff 68d839c 39bcc99`(main 반영 뒤 F-351 마무리). worktree t-p2-202.
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2202-01: 커서가 DB 마이크로초 + id를 보존하고 키셋 (created_at, id)가 같은 µs 문서에서도 빠짐 · 중복 없는지, 옛 밀리초 커서 호환이 잘못된 쪽으로 넘기지 않는지.
- TP2202-02: 문서 잠금 → 재검사 → 열람 판정 순서에서 못 보는 문서는 재검사 결과와 관계없이 404, 볼 수 있는 문서만 401 · 403인지(존재 노출 없음).
- 함께 고친 03 · 05 · 06, F-351(approvalsCreate @IdempotencyScope — 조정자 판정: 오류 코드는 계약에 있는 FORBIDDEN_STALE_PERMISSION 수용).
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2202-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
