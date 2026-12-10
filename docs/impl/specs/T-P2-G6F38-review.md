역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F38.md, 결정 D-091(덧붙임 3)
작업: T-P2-G6F38 리뷰 — `git diff main...Jake0415/t-p2-g6f38`(커밋 b67fdecf까지). worktree t-p2-g6f38.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- packages/rules/src/naming.ts: 새 자리표시 Seq2 · 정규식 `[A-Za-z][A-Za-z0-9]*` 변경이 기존 자리표시 해석 · 모르는 자리표시 경고(unknownTokens)를 바꾸지 않는지(예: `%(Seq)2`, `%(Table1)` 같은 사용자 템플릿), 이미 저장된 물리명을 다시 만들거나 바꾸지 않는지(새로 만들 때만 적용).
- packages/domain/src/catalog.ts 기본 index 템플릿 `%(TableName)_IX%(Seq2)`: 목업(docs/ux/mockups/assets/app.js 789 padStart(2))과 같은지, 100 이상 · 사용자 `%(Seq)` 템플릿 동작. FK · UK는 바뀌지 않았는지.
- 시드 onConflictDoNothing 때문에 이미 시드된 DB는 옛 패턴이 남는 점: API · collab · 웹이 템플릿을 어디서 읽는지(DB 판 vs 코드 기본값) — 같은 기관에서 두 패턴이 섞여 생기는 문제가 있는지. 관문 E2E DB(e2e:db:prepare)는 새로 시드되는지.
- 커밋에 임시 우회(tsconfig paths)가 섞이지 않았는지.
- 웹 시험 기대값 변경(ORD_IX1 → ORD_IX01)이 단언을 약하게 하지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F38-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
