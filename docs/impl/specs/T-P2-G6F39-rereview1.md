역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F39-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F39-fix1.md
작업: T-P2-G6F39 재리뷰 1 — `git diff 62c531ed..2109bf24`(수정 1 커밋만). worktree t-p2-g6f39.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F39-01 · 02가 고쳐졌는지 + 고친 부분만:
  - 01: apps/web workRules.ts syncAfterAck · ModelPage.tsx ACK 효과 — ACK 전 진행 중 조회를 기다린 뒤 기록이 없으면 ACK 이후 새 조회 한 번, 버전마다 한 번(무한 다시 읽기 없음). 회귀 시험이 겹침 순서를 실제로 재현하는지.
  - 02: apps/collab batch/tx.ts 103줄 부근 — 표준 맞추기(bulk)만 touchWork, 같은 조건 · 같은 트랜잭션 · 감사 없음. **잠금 순서 변경**(버전 행 FOR SHARE 앞에서 조건부 UPDATE → 배타 잠금을 먼저 잡음)이 일반 저장(saveBatch) · PUT …/work(FOR UPDATE) · 다른 묶음(가져오기)과 교착이나 직렬화 깨짐을 만들지 않는지, 기록 조건이 맞지 않아 UPDATE가 0행일 때도 잠금 동작이 같은지. 엑셀 가져오기는 기록 없음(F-805).
  - 통합 시험 표 이름 변경(EMP_M → WT_M)이 기존 시험 단언을 바꾸지 않았는지.
- TPG6F39-03은 F-806으로 보냄 — 다시 지적하지 않는다.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F39-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
