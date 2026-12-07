역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-202.md(끝의 ‘조정자 추가(D-036)’ 포함), docs/impl/decisions/D-036-dict-check-rules-and-history-contract.md
작업: T-P2-202 리뷰 — 범위 `git diff origin/main...HEAD`(worktree t-p2-202: apps/api/src/approvals/* · auth/perm-meta.ts · guards.ts · openapi/routes.ts · dict.service.ts(pending) · 시험)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 상태 머신: 신청(예약 · 바구니 순서) · 승인 · 반려 · 항목별 반려 · 회수 · 재검사 실패 — 전이 규칙(@neodb/rules apprTransition)과 같은지, If-Match rev 경합 · 문서 행 FOR UPDATE · 한 트랜잭션, 실패 시 예약 · 단계 · rev가 그대로인지.
- 권한(가장 중요): PERMS(packages/rules) · 15-rbac · 29-rbac-r2와 역할별 허용 · 403 · 404(결재선 밖 열람 필터)가 맞는지. 자기 승인 정책(켜짐 = 사유 필수 + final 자동 부착, 꺼짐 = 403), 신청자 = 최종 승인자 금지. x-perm 배열 OR 가드가 단일 값 동작을 바꾸지 않는지, OR 판정이 권한을 넓히는 경로가 없는지. 서비스 재검사.
- 사전 상세 pending: canUserSeeDoc 거짓이면 문서 정보를 새지 않는지.
- 감사 · outbox 키 규칙(appr:<문서>:<rev>:notify) · 반영 포트(APPR_APPLY) 경계가 203이 이어받기에 충분한지.
- SQL: 주입 · N+1 · 잠금 순서(교착).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2202-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
