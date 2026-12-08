역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-603w.md, 리뷰 원문 docs/impl/reviews/T-P2-603w-review.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-603w 수정 1 — worktree t-p2-603w(마지막 9f8eef4)에서 이어서. 높음 2건(TP2603w-01 · 02)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 막는 실패 2건 채택
- **01**: 406w 세션의 실시간 잠금(lock reason review · confirmed 등)을 host.ts → 머리 [확정 신청] 판정과 PN-38 제출 직전 판정에 반영한다. 잠기면 버튼 흐리게+이유, 열린 PN-38은 제출 막음(이유 표시). 잠금 전환 때 버전 목록을 다시 읽는다. 시험: 저장 끝난 상태에서 잠금 수신 → 버튼 흐리게 · PN-38 제출 안 됨(요청 0건)을 단언.
- **02**: `?snap=` 주소에서는 진입 즉시 조회 전용 — 편집 도구 · 쓰기 경로(문서 쓰기 · 단축키 · 붙여넣기 등 기존 잠금 경로와 같은 차단)를 막는다. 406w의 잠금(읽기 전용) 경로를 재사용하고 새 경로를 만들지 않는다. 같은 영역에서 사본으로 이동하면 열린 신청 패널을 닫는다. 시험: 담당 모델러가 ?snap=<이전 확정본>을 열면 편집 도구 흐리게/없음 · 쓰기 시도가 문서를 바꾸지 않음을 단언.
- 중간 03 · 04는 followups F-583 · F-584. 고치지 않는다(같은 시험 파일을 고치는 김에 03을 고쳐도 됨).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-wire.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-*.test.ts
- 커밋 메시지에 ‘수정 1 · opus medium · TP2603w-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
