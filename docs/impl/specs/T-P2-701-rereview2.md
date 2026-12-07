역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-701-fix2.md
작업: T-P2-701 재리뷰 2 — 커밋 659a243 · d31f877(worktree t-p2-701). 변경 보기: `git diff 59e11b3 d31f877`(앞의 origin/main 병합 커밋은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 재리뷰 1의 막는 지적 4건이 고쳐졌는지만:
  - [TP2701-R1-01] SQL에 넣는 식별자를 한 함수(sqlId)로 모아 출처와 무관하게 검사 — 범위 밖 FK 부모 테이블 · PK 컬럼, ALTER 옛 이름 포함.
  - [TP2701-R1-02] PostgreSQL E'' 안 \ → \, ' → '' (두 세션 설정과 무관).
  - [TP2701-R1-03] 기존 점유자가 이번 출력에서 실제로 이름을 비울 때만 허용, 아니면 GB-RENAME-DROPPED / GB-RENAME-ORDER(테이블 · 컬럼).
  - [TP2701-R1-04] DBMS 문서 기준 식별자 규칙(다국어 글자) · 바이트 길이 — 한글 스키마 통과, 주입 차단 유지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다. catalog-input 스키마 검사와 DBMS 규칙의 차이는 F-415로 넘겼다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2701-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
