역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-504r.md, 리뷰 원문 docs/impl/reviews/T-P2-504r-review.md
작업: T-P2-504r 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-504r, 마지막 524c94d)에서 이어서. 리뷰(sol high)의 높음 1건.
모델 · effort: claude-opus-5-5 · high (수정 1)
## 조정자 판정
- **TP2504r-01(높음 · 회귀)** StandardizePage.tsx:472: 결과 불명(st.pending) 재시도는 **행 대조(pinGate)보다 먼저** 보관 본문 · 키로 재전송한다(TP2504-04 예외). doApply에서 pending이면 pinGate를 건너뛰고 runApply의 재전송 분기로 바로 간다. 시험: 적용 응답을 잃은 뒤 목록 갱신(같은 행의 길이 등 칸 변경)을 끼우고 [다시 시도] → 같은 본문 · 같은 키 재전송 · 창 유지.
- **TP2504r-02** 조정자가 중간으로 낮춤(F-625): findOpenTermDoc 안의 후속 조회는 읽기 요청이고, 그 결과로 만드는 미리보기 · 신청은 직전 pinGate가 다시 막는다(잘못된 본문이 나가지 않음). 손대지 않는다.
- 03(2,000건 한도) · 04(E2E hasStdApi 건너뜀)는 F-626 · F-627로 보냈다 — 손대지 않는다.
- RED → GREEN. 고친 곳 밖으로 넓히지 않는다.
## 검사
- npm run typecheck · npm run lint · `npx tsc -p apps/web --noEmit`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 1 · opus high · TP2504r-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
