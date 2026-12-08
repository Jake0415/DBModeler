역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403-fix4.md
작업: T-P2-403 재리뷰 4 — 범위 `git diff 746b05c~1..2c71c17`(worktree t-p2-403). 모델 gpt-6.2-sol · high.
속도 규칙 1: 재리뷰 3의 회귀 2건이 고쳐졌는지 + 고친 부분만 본다.
- [TP2403R3-01] verifying 수를 한 번만 푸는 release(반환 · 예외 · 인증 소켓 종료 · 기한 COLLAB_AUTH_VERIFY_TIMEOUT_MS) · 늦은 결과 등록 안 함 · 문서 내림. handleConnection/handleClose 감싸기(Hocuspocus 4.9.0 공개 API).
- [TP2403R3-02] 풀 연결마다 statement_timeout(COLLAB_DB_STATEMENT_TIMEOUT_MS, pool 'connect'에서 SET) → 57014로 끝남 → attempt.v · head.p 비우고 같은 범위 재시도, 동시 확인 조회 1 이하 유지.
새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 예: release 두 번 · 음수 수, SET 전에 풀 연결이 쓰이는 경합, statement_timeout이 정상 긴 작업(체크포인트 · 적재)을 끊음)일 때만 막는 실패. 그 밖은 '참고'. 반만 열린 네트워크(클라이언트 query_timeout · keepAlive)는 F-493으로 넘겼으니 적지 않는다. 403b로 넘긴 F-389 · 395 · 417 · 420 · 422 · 427 · 443 · 465도 적지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적마다 고쳐짐/안 고쳐짐 + 근거. 보고는 40줄 이내. outcome: 막는 실패 0이면 succeeded.
