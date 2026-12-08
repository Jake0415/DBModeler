역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403b-fix1.md(이전 리뷰 원문 포함)
작업: T-P2-403b 재리뷰 1 — 범위 `8abba2c...9c823e7`(worktree t-p2-403b, 브랜치 Jake0415/t-p2-403b). 수정 1이 TP2403b-01 ~ 08(높음)을 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(속도 규칙 1)
- 이전 지적 01 ~ 08이 고쳐졌는지 + 고친 부분(apps/collab/src/batch/{run,tx,types}.ts · kinds/import-excel.ts · doc-ctl.ts · rpc/server.ts · server.ts · store.ts, apps/api/src/model-imports/{model-imports.service,plan-context}.ts + 시험)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’.
- 조정자 결정(지적하지 않음): 중간 09 ~ 11은 F-507 ~ 509. import_excel guard 재생 비용 · edited[] 보강은 F-518. typecheck F-397은 main G4에서.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 지적 ID마다 고침/안 고침 · 근거, 새 지적(접두 TP2403b-R1-). 30줄 이내.
