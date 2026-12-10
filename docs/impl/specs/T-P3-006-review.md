역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-006.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-097-p3-004-undo-limits.md, 계약 packages/api-client/contract/fragments/approvals.openapi.json · client-audit.openapi.json(004), docs/impl/followups.md의 F-690 · F-828 · F-642 · F-829 · F-702 · F-708 · F-717 · F-782 · F-820 행, 목업 docs/ux/mockups/approvals.html(820 ~ 860 · 940 ~ 960) · model.html(2267) + assets/app.js(결재 부분)
작업: T-P3-006 리뷰 — git diff 5acde728..521f00cf -- apps/web (004 계약 병합분을 뺀 이 작업만). worktree t-p3-006. apps/web(결재함 · 모델 버리고 이동 · 사전 바구니 복원).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- [실행 취소]: 대기함 승인 · 반려 알림에만, 최종 승인(done)에는 없음(D-097), If-Match · 409 · 403 · 404 · 401 처리, 되돌린 뒤 그 문서를 다시 여는지, 목업 832 · 834 문구.
- 반려 표시 재검사를 서버로(F-828): 요청 하나 · exclude 내용 · 실패를 캐시하지 않음 · 권한(dict.view) · 상세 조회 제거로 잃은 동작이 없는지.
- [버리고 이동] 감사: 한 번만 · 실패해도 이동 · [머무르기]에는 없음 · 보내는 칸이 계약과 맞는지(서버가 이름을 채우므로 이름을 보내지 않는지).
- 바구니 복원(F-782): 한 번만 담기 · 사용자별 표지 · 저장 실패 때 표지 안 남김 · 다른 사용자 문서를 담지 않는지 · 요청 수(첫 200건 · 상세 조회)가 과하지 않은지.
- F-820 · F-708 · F-717 · F-702가 각 F 행대로인지.
- 시험이 실제 실패를 잡는지(지운 시험 g6f34-fix3 · fix4 · g6f34-fix2 3건이 정말 대상이 없어진 것인지).
- 조정자 판단(지적하지 않음): F-713은 범위 밖으로 followups 유지. 화면 대조 · E2E는 005 병합 뒤. typecheck는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3006-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
