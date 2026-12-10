역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F36-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F36-fix1.md
작업: T-P2-G6F36 재리뷰 1 — `git diff 3f03c37e..86534e77 -- apps/web/src/shell/objTreeRows.ts apps/web/src/pages/model/views/useModelG.tsx apps/web/test/model-tree-g6f09.test.ts e2e/behaviors/model-g6b07-b.spec.ts e2e/behaviors/model-g6b07-a.spec.ts e2e/behaviors/ddl-ms-g6b15.spec.ts e2e/fixtures/import-worker.ts`(수정 1 커밋만 — main 병합분 제외). worktree t-p2-g6f36.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F36-01 · 02 · 04 · 05가 고쳐졌는지 + 고친 부분만:
  - 01: useModelG 판정에 sig · 이름을 달고 현재 문서 지문과 같을 때만 입히는지, 불일치면 한도(5회) 안 재조회 · 무한 폴링 없음, 단위 시험이 ‘이름 바꾼 뒤 옛 판정 안 붙음’을 실제로 덮는지.
  - 02: 522 — 복원 전 기대 상태를 구체 값(엔터티 · 속성 이름)으로 확정하고 두 화면을 각각 대조, 빈 상태로 통과할 수 없는지. 준비 되돌리기가 DB 직접 insert 없이 화면 · API인지.
  - 04: ddl-ms-g6b15 763 고정 대기 제거.
  - 05: model-g6b07-a finally 정리 · import-worker.ts 준비 실패 시 자식 종료 후 다시 던짐(다른 호출자 영향 없음).
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F36-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
