역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-703b-fix1.md
작업: T-P2-703b 재리뷰 1 — 범위 `7891ca9...35564b0`(worktree t-p2-703b). 모델 gpt-6.2-sol · medium. 기준은 실제 702 코드(apps/api/src/outputs/*).
속도 규칙 1: 이전 지적 3건이 고쳐졌는지 + 고친 부분만 본다.
- [TP2703b-01] 파일 없는 DDL done 기록: 가짜 서버 409 CONFLICT_STATE detail{status:'done'}, 화면 버튼 흐리게 + 이유
- [TP2703b-02] 가짜 서버 기준 판정: 완료 문서 snap → 확정본 + docId 규칙, 작업본 → 결재 중 버전 문서 열람 판정(basis.ts:160 · 191)
- [TP2703b-03] 검사 순서(본문 검증 · 사유 정규화 먼저) · FORBIDDEN_SCOPE 구분(outputs.service.ts:86 · 286)
새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 '참고'. F-489 · 490 · 491 · 488은 다시 적지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적마다 고쳐짐/안 고쳐짐 + 근거. 보고는 짧게(전체 40줄 이내). outcome: 막는 실패 0이면 succeeded.
