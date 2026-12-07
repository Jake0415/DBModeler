역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-603.md(맨 끝 조정자 결정 포함), docs/impl/decisions/D-042-p2-406-603-port-before-collab.md
작업: T-P2-603 리뷰 — 범위 `774ee92...1f69540`(worktree t-p2-603, 브랜치 Jake0415/t-p2-603). FE L2(제품 — 수정 5회 규칙).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 화면 동작이 목업 docs/ux/mockups/model.html(확정 신청 · 모델 검증 패널 · PN-38 · 회수 · ?snap= 잠금 띠)와 approvals.html(모델 확정 문서 — 링크 줄 · 제출 사본 항목 탭 · MO-26 · 바닥 · 결과 문구) + assets/app.js와 맞는지. 맡은 BH 행 중 ‘구현’으로 보고한 행이 실제로 맞는지.
- 권한: packages/rules PERMS · canUser(model.confirm 계열 · appr.*), 숨김 · 흐리게+이유 · 403/404 처리. 사본 열람 404는 F-449 규칙(확정본 = model.view, 그 밖 = 문서 열람) — 존재를 드러내지 않는지(BH-model-007).
- 포트(pages/model-confirm/modelVersionsPort.ts · modelCheckPort.ts)가 계약(packages/api-client contract fragments model-versions · approvals)의 경로 · 본문 · 오류 코드와 맞는지. 가짜 서버(apps/web/test/modelVersionsServer.ts)가 계약과 다른 응답으로 시험을 거짓 통과시키는지.
- 신청 본문 expectedSeq · If-Match/rev, 늦은 응답이 상태를 덮지 않는지(영역 · 버전이 바뀐 뒤), 중복 클릭 · 회수 경쟁.
- DocPanel.tsx · apprRules.ts · ApprovalsPage.tsx 변경이 사전(dict) 문서 분기를 깨지 않는지(회귀).
- 406 꽂는 자리 계약(types.ts ModelConfirmHost)이 406 지시서 docs/impl/specs/T-P2-406.md와 맞는지 — 406이 같은 시점에 개발 중이므로 어긋나면 지적.
- 이미 넘긴 것(지적하지 않음): 계약이 없는 칸(F-455 — 다음 작업 버전 시작 · 참조자 후보 · 확정본 비교 수 · 연결 용어 신청 목록 · 당시 표준 판정), 토스트 동작 버튼(문구만), E2E(604 몫), 화면 꽂기(406 몫), 검증 규칙 본문(602a · 504).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2603-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
