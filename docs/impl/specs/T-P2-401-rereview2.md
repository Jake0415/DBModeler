역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 2 지시서 docs/impl/specs/T-P2-401-fix2.md
작업: T-P2-401 재리뷰 2 — 범위 `fea2227..2095e55`(worktree t-p2-401)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2401-R01이 조정자 결정(① 역할 · 상태 403 FORBIDDEN → ② 범위 밖 코드는 존재와 상관없이 403 FORBIDDEN_SCOPE → ③ 범위 안인데 없으면 404)대로 계약 문구 · 권한 표 시험 · 구현이 일치하는지 + 이번에 고친 부분만 본다.
- 작업자 알림: 없는 영역(areaId)은 소속 시스템을 알 수 없어 담당 범위 계정에 403 — 결정 ②와 맞으므로 지적하지 않는다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)만 막는 실패로, 그 밖은 ‘후속 후보’. TP2401-03(F-282) · journal · schemaFilter는 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) npx vitest run packages/rules packages/api-client만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2401-S). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
