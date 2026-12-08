역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406g-fix2.md(재리뷰 1 원문 포함)
작업: T-P2-406g 재리뷰 2 — 범위 `0cfe393...1a1259f`(worktree t-p2-406g, 브랜치 Jake0415/t-p2-406g). 수정 2가 TP2406g-01 · 05(높음, 부분 고침) · R1-01(치명 — 조회 범위가 줄어든 같은 계정 재로그인 시 남은 트리 행 노출)을 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(속도 규칙 1)
- 이전 지적 01 · 05 · R1-01이 고쳐졌는지 + 고친 부분(ModelPage.tsx · views/useModelG.tsx · ModelObjTree.tsx · treeCmdBus.ts · LoginPage.tsx + model-grid-page.test.ts)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’.
- 조정자 결정(지적하지 않음): 재리뷰 1 결정 그대로. 빈 보기 안내(#vempty)는 범위 밖.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 지적 ID마다 고침/안 고침 · 근거, 새 지적(접두 TP2406g-R2-). 30줄 이내.
