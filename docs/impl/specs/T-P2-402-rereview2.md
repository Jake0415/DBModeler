역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 2 지시서 docs/impl/specs/T-P2-402-fix2.md
작업: T-P2-402 재리뷰 2 — 범위 `f118653..e52c287`(worktree t-p2-402)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2402-R01(부모 정의 미리보기 stale) · R02(phys/desc 생략 정규화 회귀)가 고쳐졌는지 + 이번에 고친 부분만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)만 막는 실패로 적고, 그 밖은 ‘후속 후보’로 표시.
- 작업자 알림: 부모 키 expect에 desc가 필수가 됨 — 호출자(apps/collab · web)는 아직 없음(403 몫)이라 지적하지 않는다. R03(F-286)도 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) npx vitest run packages/model-doc만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2402-S). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
