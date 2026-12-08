역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-703b-fix2.md
작업: T-P2-703b 재리뷰 2 — 범위 `35564b0...05f2585`(worktree t-p2-703b, 가짜 서버 apps/web/test/outputsServer.ts + ddl-page 시험). 모델 gpt-6.2-sol · medium. 기준은 실제 702 코드(apps/api/src/outputs/basis.ts · outputs.service.ts).
속도 규칙 1: 재리뷰 1에서 남은 두 건만 본다.
- [TP2703b-02] 완료 문서 docId = 같은 사본의 볼 수 있는 완료 문서 중 최신(없으면 null) · 작업본/기본/review = 열린 버전 연결 사본의 결재 중 문서 판정.
- [TP2703b-03] 본문 검사(snap 숫자 · 64자 초과 → VALIDATION_FORMAT, tables 2,000개 초과 → VALIDATION_MALFORMED, 그 밖 쿼리 검사)가 권한 검사 전.
새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 '참고'. F-488 ~ 491은 적지 않는다. 가짜 서버의 사소한 문구 차이는 막는 실패 아님.
금지: 파일 수정 · 커밋 · npm install · trace:test · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 두 건 고쳐짐/안 고쳐짐 + 근거. 30줄 이내. outcome: 막는 실패 0이면 succeeded.
