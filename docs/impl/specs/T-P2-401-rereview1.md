역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 1 지시서 docs/impl/specs/T-P2-401-fix1.md
작업: T-P2-401 재리뷰 1 — 범위 `e91c780..fea2227`(worktree t-p2-401)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2401-01(시스템 코드 형식 · 이름 = 다른 코드 충돌 · 409 계약) · 02(범위 밖 목록 거르기 vs 직접 조회 403/404 규칙 · 계약)가 고쳐졌는지 + 이번에 고친 부분만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)만 막는 실패로 적고, 그 밖은 ‘후속 후보’.
- 지적하지 않음: TP2401-03(FK _FK1 — F-282), journal idx · 0004 prevId · schemaFilter 합치기(조정자가 101 병합 뒤 맞춤), 시스템 ‘사용 중지’ 상태(W1 범위 밖 — deleted_at만).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) 바뀐 패키지 vitest만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2401-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
