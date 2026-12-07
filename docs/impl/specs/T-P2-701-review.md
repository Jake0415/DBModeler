역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-701.md
작업: T-P2-701 리뷰 — 범위 `b009e62...8cfa537`(worktree t-p2-701, 브랜치 Jake0415/t-p2-701)
모델 · effort: gpt-6.2-sol · medium
## 중점
- DDL 생성기(packages/rules/src/ddl.ts · ddl-dialects.ts): 4종 DBMS(Oracle · Tibero · PostgreSQL · MySQL/MariaDB) 문장이 **실제로 실행 가능한지** — CREATE · ALTER(RENAME · ADD · MODIFY · 기본값 · 주석) · FK ON DELETE · 주석 이스케이프(주석 안 줄바꿈 · 따옴표가 SQL로 새지 않는지 — SQL 주입 경로) · 맞바꾸기 임시 이름(TMP$n) 순서. 골든 SQL 8개 내용 검토.
- 게이트 B(gate-b.ts): 차단/경고 규칙과 문구가 목업 docs/ux/mockups/ddl.html + assets/app.js 동작과 맞는지, 차단 0일 때만 통과(gateBPasses).
- 준수율(compliance.ts): 분모 0 = null, 예외 · 대상 아님 처리.
- domain outputs.ts · 오류 CONFLICT_GATE_BLOCKED(409) · 문구, 계약 조각 outputs.openapi.json: operation 8개의 권한(x-perm — model.view · out.export)이 packages/rules PERMS와 맞는지, 오류 코드 목록 · Idempotency-Key · 202.
- dict-check.ts 리팩터(modelRuleProblems 분리)가 기존 동작을 바꾸지 않는지.
- 작업자가 스스로 정한 것 ① ~ ⑦(아래)은 조정자가 채택했다 — 틀린 근거가 있으면만 지적.
  ① 확정본 출처 주석에서 ‘(목업 시드)’ 빼고 ‘결재 문서 기록 없음’ ② baseVer 없으면 ‘직전 확정본’ ③ 주석 안 이름 · 머리 주석 줄바꿈 → 공백 ④ CREATE 마지막 요소 뒤 쉼표 없음 ⑤ FK Seq = 자식별 부모 물리명 순 · UK 이름 <표>_UKn ⑥ 결재선 밖 사람이 결재 중 사본 → 403 FORBIDDEN, 범위 밖 영역 FORBIDDEN_SCOPE ⑦ modelRuleProblems 분리.
- 이미 넘긴 것(지적하지 않음): ALTER의 NOT NULL · PK/UK · 표 주석 변경 · 새 테이블 FK 미생성(F-410) · CLAMPED/OUT_OF_RANGE 점검 없음(F-411) · 비교 확정본 타입 재계산(F-412) · BH-ddl-042 · 044(406 · 703).
- 범위: packages/rules · packages/domain · packages/api-client 조각. worktree typecheck의 ‘no exported member’는 F-397 환경 문제(병합 G4에서 확인).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2701-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
