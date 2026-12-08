역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403-fix3.md
작업: T-P2-403 재리뷰 3 — 범위: 브랜치 Jake0415/t-p2-403 커밋 42050a6(RED) · a5f1e1d(GREEN) — `git diff 42050a6~1..a5f1e1d`(worktree t-p2-403). 모델 gpt-6.2-sol · high.
속도 규칙 1: 이전 지적 3건이 고쳐졌는지 + 고친 부분만 본다.
- [TP2403-R1-02] 치명: 재판정 때 세션 + 사용자를 한 문장(한 스냅샷)으로 — server.ts verifyFresh · auth/session.ts loadSessionById.
- [TP2403R2-01] 높음: 재판정 중 연결 수(verifying) · 거부 연결이 문서를 내리지 않음 · 문서 인스턴스 동일성(ctx.doc) · 새 인스턴스 적재 거부(load-failed).
- [TP2403R2-02] 높음: 기한 넘긴 확인 조회 promise 재사용(doc-ctl.ts attempt.v), 체크포인트 넣기 head.p 재사용(작업자가 범위를 넓힘 — 이 부분도 본다).
새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 예: verifying 수가 새서 문서가 영영 안 내려감, 멈춘 promise를 영원히 기다려 저장이 막힘)일 때만 막는 실패. 그 밖은 '참고'. 403b로 넘긴 F-389 · 395 · 417 · 420 · 422 · 427 · 443 · 465는 다시 적지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test. 읽기 · git diff · 필요하면 `npx vitest run -c vitest.integration.config.ts apps/collab -t "수정 3"`만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적마다 고쳐짐/안 고쳐짐 + 근거, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2403R3-). outcome: 막는 실패 0이면 succeeded.
