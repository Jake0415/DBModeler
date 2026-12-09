역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F05-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F05-fix1.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md
작업: T-P2-G6F05 재리뷰 1 — 범위 `ba4a80c...fabc60f`(worktree t-p2-g6f05, 8파일 — apps/web/src/pages/approvals/ApprovalsPage.tsx · DocPanel.tsx · apprRules.ts · checkPort.ts + 시험 4). 수정 1이 TPG6F05-01 ~ 06(높음 6) · 10 · 대기함 알림 링크를 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 8건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- 07 · 046 · 의견 남기기 · 목록 건수 · 막힌 이유는 계약(G6F15) → BE(G6F16) 뒤 연결 회차 몫, 08 · 09는 F-691 — 다시 적지 않는다.
## 중점
- 01: 처리한 사람이 신청자 본인이 아닐 때 다른 신청자의 바구니 저장 키를 **읽지도 쓰지도 않는지**(toBasket 밖의 다른 길 포함). 알림의 ‘바구니로 n건 돌려보냄’이 실제 담긴 수가 0이면 나오지 않는지.
- 02: `/auth/me` 실패(네트워크 · 5xx)에서 처리 요청이 나가는 길이 없는지, 기다리는 동안 창을 닫거나 다른 문서를 열면 보내지 않는지, 동기 잠금(running)이 **실패 · 예외에서도 풀리는지**(다시 누를 수 없게 남는 길), 401 · 비밀번호 변경 갈래가 로그인 흐름을 막지 않는지.
- 03: 반려 표시 확인 네 갈래(ok · no · fail · stale) — 404를 ‘없음’으로 보는 것이 다른 사람 문서를 드러내지 않는지, 늦은 응답이 다른 문서의 표시를 바꾸는 길, 저장이 지금 표시에 합쳐지는지(앞 표시가 사라지지 않음).
- 04: `confirmsModel`이 packages/rules approval-flow.ts 189 ~ 195 · 목업 approvals.html 886 ~ 890의 판정과 같은지 — 바닥 · 확인 체크 · 실행 가드 세 곳이 같은 함수를 쓰는지, 서버가 막는 경우를 화면이 허용으로 바꾸지 않았는지.
- 05 · 06: 코드 종류에 codeScope · sys · vals를 싣는 변환이 서버(apps/api dict-check.ctx.ts 56 ~ 67)와 같은지, 응답에 없는 항목이 ‘통과’로 보이는 길이 남았는지(`results: []` · 일부만 응답).
- 10: 문서 영역의 시스템으로 `model.edit`를 판정하는 것 — 영역을 읽지 못하면 띠를 보이지 않는지(권한 없는 계정에 동작이 보이는 길이 없는지). 영역 조회가 문서를 열 때마다 불필요하게 반복되는지는 참고로.
- 대기함 알림 링크: 목업 approvals.html 922 · 950 ~ 956과 같은지.
- 새로 쓴 문구 2개(‘로그인 상태를 확인하지 못해 처리하지 않았습니다. 잠시 뒤 다시 시도하세요’ · ‘문서 상태를 확인하지 못해 반려 표시하지 않았습니다. 잠시 뒤 다시 시도하세요’)는 목업에 없는 갈래다 — 디자인 기준(docs/ux/01-design-guide.md)의 말투와 어긋나면 참고로만.
- 조정자가 아는 것(지적하지 않음): 합격 E2E 실패 119(시험 고침 — 목업 950 ~ 956) · 123 · 127(다른 신청자 바구니 — 사전 화면 몫, 시험 고침) · 163(문서 area — G6F16) · 114(서버 이력 글자 · DA 단계 재검사 — G6F16).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F05-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
