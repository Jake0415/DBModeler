역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 3 지시서 docs/impl/specs/T-P2-402-fix3.md
작업: T-P2-402 재리뷰 3 — 범위 `e52c287..a3cfc05`(worktree t-p2-402, fkplan.ts + review-fix3.test.ts)
모델 · effort: gpt-6.2-sol · **high**(수정 3부터)
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2402-S01(use 행에서 동료가 고친 설명 때문에 stale)이 고쳐졌는지 + 이번에 고친 부분만 본다. 작업자 비교 칸 표: 부모 키(auto · new) name · phys · type · len · scale · dom · pk · desc / 부모 키(use) desc 뺌 / 사용할 속성(use) desc 뺌, nn은 row.nn 지정 또는 pk일 때만, ord는 pk일 때만 / ord · nn은 적용이 건드리지 않으면 뺌.
- **조정자 결정(지적하지 않음)**: 사용할 속성(use)의 name · phys 비교를 남긴 것은 이름 겹침 해소 판단의 근거라 TP2402-04 기준대로 유지한다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음 — 예: 적용이 실제로 바꾸는 칸이 비교에서 빠져 오래된 값으로 덮어씀)만 막는 실패로 적고, 그 밖은 ‘후속 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) npx vitest run packages/model-doc만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2402-T). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
