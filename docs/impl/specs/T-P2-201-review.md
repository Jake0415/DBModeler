역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-201.md, docs/arch/01-backend-architecture-v1.md §13(앞 절보다 우선)
작업: T-P2-201 리뷰 — 범위 `7b87e86...8016b8f`(worktree t-p2-201, 결재 전이표 · 사전 예약 · appr/outbox 스키마 0005 · 열람 판정 · approvals 계약 조각 · worker outbox.dispatch · F-299 · F-300)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 마이그레이션 0005: 되돌릴 수 없는 변경 · 데이터 삭제 없음, 제약(부분 고유 documents_key_open_uq · done_at check · 예약 고유 키 · 기대 버전 트리거 23514)이 동시 신청 · 경합에서 실제로 중복을 막는지, 스키마 권한(roles.ts · 업무 역할 USAGE)이 최소 권한인지.
- 전이표 APPR_TRANSITIONS(22행) · apprTransition 판정 순서(rev → 끝남 → 단계 → 표 → 행위자 → 사유 → 항목)가 목업(docs/ux/mockups 결재 화면 + assets/app.js)과 docs/ux/02-flows.md · 15-rbac.md · 29-rbac-r2.md와 맞는지 — 자기 승인 · 최종 자동 부착 · 부분 반려(사전만) · 회수 · 재검사 실패에서 rev 유지.
- docVisibility와 canUserSeeDoc 일치(시험이 대조하는지), 결재선 밖 결재 중 문서 404 근거, 목록 · 상세 x-perm ["dict.view","model.view"]가 열람 범위를 넓히지 않는지.
- 예약 키(MD-01) 정규화(NFKC · 공백 · 대문자)와 ‘이름 같고 약어 다름’ 허용이 사양과 맞는지.
- outbox: FOR UPDATE SKIP LOCKED · 재시도 · failed_at, biz_key 고유로 중복 전달 막는지. F-299 표별 권한이 지나치게 넓지 않은지(모르는 표 SELECT만), F-300 overdue 집계.
- 계약 조각 approvals.openapi.json이 PERMS(packages/rules) · errors.ts 코드와 맞는지(새 오류 코드 없음).
- 시험이 모의 대신 실제 DB로 제약을 검증하는지.
- 범위 밖으로 둔 것(P4 두 사람 확인 · 결재선 템플릿 · 메일 · outbox를 깨우는 주체 결정)은 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/domain`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2201-). outcome: 막는 실패 0이면 succeeded. 보고 전송
