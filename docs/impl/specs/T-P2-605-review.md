역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-605.md, 결정 docs/impl/decisions/D-044-p2-605-assign-widen-test-seed.md
작업: T-P2-605 리뷰 — 범위 `deaa487...6375685`(worktree t-p2-605, 브랜치 Jake0415/t-p2-605). 제품 BE + FE(업무 검토 단계 FB-7 · 권한 영향 있음).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 할당 업무 영역 저장 API: 좁히기 즉시 · 넓히기 409 needs_owner_confirm(D-044 · 목업 app.js:527), 없는/지운 영역 400, 지운 영역은 빼기만, 감사 전 → 후, 권한 가드 + 서비스 재검사(PERMS 한 곳).
- 판정 입력 areas: approvals.sql.ts loadUsers · users.service recheckActor 반영, session toActor 미반영이 판정에 영향 없는지(대상 없는 canUser), 할당 밖 404 · 신청자/DA 승인자 403 · 업무 검토 승인자 최종 403.
- 할당 0명 이력 biz_unassigned + 감사 + outbox recipients, 자기 승인 attach_final 이력(F-438 — 같은 tx, 승인 행 다음).
- 모델 부수 효과 포트(model-effects.ts): confirm(FOR UPDATE · review 확인 · 다음 버전 ver+1 edit 생성 — 0009 open_uq · snapshot_ck 일치) · backToEdit · 409 CONFLICT_STATE 롤백 · NOTIFY 내용. recheckBeforeConfirm 기본 통과는 602가 채우는 자리(지적 아님).
- e2e 시드 명령 scripts/e2e-seed-user-areas.mjs: D-044 안전장치(e2e-db-reset과 같은 DB 이름 검사 · NODE_ENV=production 거부), SQL 주입 · 인자 검사.
- FE: 설정 할당 칸(업무 담당자일 때만 켜짐 — 지시서대로), 결재함 미니 스테퍼 · finalBlock 이유 · 토스트 문구가 목업과 맞는지, 409 처리.
- 생성물(openapi.json · types.gen.ts)이 schemas.ts와 일치(api:verify 0 보고됨).
- 조정자 결정(지적하지 않음): 통계 화면(BH-approvals-172)은 P3, 토스트 'N명'은 계약 칸 없음(602a2 후보), worktree의 apps/web tsc가 main dist를 읽는 문제(F-397 환경).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2605-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
