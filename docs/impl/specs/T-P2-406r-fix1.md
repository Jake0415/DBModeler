역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-406r.md, 리뷰 원문 docs/impl/reviews/T-P2-406r-review.md(D:/project/DBModeler 경로), 406w 원칙(현재 연결 ACK만 저장 증거 — docs/impl/specs/T-P2-406w.md)
작업: T-P2-406r 수정 1 — worktree t-p2-406r(마지막 4448b3e)에서 이어서. 치명 4 · 높음 5(TP2406r-01 ~ 09)를 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 9건 모두 채택. 고칠 원칙 하나: **편집이 서버 ACK 또는 완료된 IndexedDB 쓰기로 증명되기 전에는 지우지도, 놓지도, ‘보관됨’이라 말하지도 않는다.**
- **01**: 가로채기는 경로명이 아니라 문서 식별자(영역 · 버전)로 비교 — /model?area=a1 → a2, 뒤로 가기도 가로챔. 시험: ACK 대기 중 영역 전환 · 뒤로 가기.
- **02**: 보관 쓰기 시작 전에 대기 중 입력(속성 입력 칸 등)을 확정하고, 이동 직전까지 편집을 잠그거나 쓰기 완료 뒤 최신 편집까지 들어갔는지 다시 확인한 뒤 이동. 시험: 쓰기 대기 중 편집 → 사본에 들어감(또는 이동 안 함).
- **03**: 사본 삭제 · 남은 행 판정은 **저장 확인된 서버본** 기준(session.doc 아님). 적용 거부 + 새 보관 실패가 겹쳐도 원래 사본이 남는지 시험.
- **04**: 만료는 ‘그 버전 확정됨’ 또는 ‘보관 기간 지남’의 근거가 있을 때만. 버전이 다르고 확정 여부를 모르면 보존. 시험: v3 탭이 v4 사본을 지우지 않음.
- **05**: ‘보관됨(kept)’은 최신 사본 쓰기 **완료 뒤**에만. 쓰기 실패 · IndexedDB 없음에서 실세션 저장 상태 · 안내 문구 시험.
- **06**: 적용 실행 직전 기준 서버본과 다시 대조, 비교 창 열린 사이 새로 충돌한 행은 선택 해제 후 다시 확인. ok 상태도 실행 직전 대조.
- **07**: 서버에 새로 생긴 종속 관계를 엔터티 삭제 영향에 포함하고, 확인 전까지 엔터티 삭제 적용 막음.
- **08**: 가져오기 취소는 현재 버전에서 취소 가능한 묶음만 보여야 한다. 계약(model-imports)에 버전 · 취소 가능 판정이 있으면 그것으로, **없으면 띠 · 메뉴를 숨김**(거짓 안내 금지)하고 보고에 계약 부족을 적는다(조정자가 followups · 계약 작업으로).
- **09**: 공동 편집 세션의 로그인 이동에 기존 세션 종료 표지(sessionExit.ts)를 붙여, 보관 실패 상태에서도 로그인 화면으로 이동. 시험.
- 중간 10은 F-585. 고치지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 603w(같은 ModelPage.tsx · ModelHead.tsx)가 곧 main에 병합된다 — 병합 알림을 받으면 main을 병합하고 충돌을 풀어 둔다(603w 판 유지 + 이 작업 판).
## 검사(수정 회차)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-page.test.ts apps/web/test/mypage.test.ts
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406r-01 ~ 09’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
