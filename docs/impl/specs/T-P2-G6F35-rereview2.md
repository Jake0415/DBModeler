역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/roles/qa.md(E2E 규칙), 재리뷰 1 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F35-rereview1.md
작업: T-P2-G6F35 재리뷰 2 — `git diff 6f84db42..31909721`(BH-model-065 시험 고침만 — e2e/behaviors/model-g6b01.spec.ts 629 ~ 660). worktree t-p2-g6f35.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위
- 065가 파일 전체 실행에서 실패한 원인(작업자 보고): 제품의 ‘첫 미준수 엔터티’는 모델 순서 = 엔터티 id 정렬(packages/model-doc snapshot.ts 107 liveItems sort(byId))인데 시험은 그린 순서를 가정. 고침: 두 엔터티 id를 정렬해 첫째를 기대값으로 삼고, 캔버스 노드 순서 = 모델 순서도 단언.
- 확인: ① 단언이 약해지지 않았는지(선택 이동 · 이전 선택 해제 · 토스트 이름 · 캔버스 가운데가 그대로 있는지) ② 제품 동작을 시험에 맞춰 ‘정답’으로 굳혀 목업(그린 순서)과의 차이를 숨기지 않는지 — 차이는 followups F-821로 남김(제품 순서 정책 P3). ③ 고정 sleep · DB 직접 insert 없음.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F35-R2-. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
