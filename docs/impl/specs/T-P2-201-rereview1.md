역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-201-fix1.md
작업: T-P2-201 재리뷰 1 — 범위 `9c62cae...1f5b834`(worktree t-p2-201, approval-flow.ts · approvals.openapi.json · schema-appr.ts · 0005_appr_outbox.sql · 0005_snapshot.json · 시험)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2201-01: selfApprovalHasFinal이 목업 approvals.html:900 ~ 904와 같은 판정인지(DA 승인 이력 반영 · 최종 단계 부착 뒤 신청자가 아닌 업무 검토자 → 최종 승인자 조합), 거부가 NOT_ACTOR(403)로 가는지.
- TP2201-02: 자기 승인 · 회수 사유 필수(공백만 = 빈 사유, 행위자 확인 다음) · 조각 required · minLength · pattern이 전이 함수와 맞는지.
- TP2201-03: 0005 CHECK에 name_key · expected_ver IS NOT NULL, 트리거 IS DISTINCT FROM, Drizzle 스키마 · 스냅숏 일치, 실제 DB 시험.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2201-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
