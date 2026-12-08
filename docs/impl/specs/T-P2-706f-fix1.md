역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-706f.md, 리뷰 원문 docs/impl/reviews/T-P2-706f-review.md
작업: T-P2-706f 수정 1 — 같은 worktree t-p2-706f · 브랜치에서 이어서. 리뷰(sol medium)의 높음 2건 + 같은 시험의 중간 1건을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01(높음, 채택)** builtin.tsx:116 — ‘이 화면에만 있습니다’ 예외 문구는 브라우저 보관이 **실패로 확인된 경우에만** 보인다. 보관 진행 중(keep.ts 비동기 저장 대기)에는 목업 model.html 107 · 382 기본 문구를 유지한다. 대기 · 실패 상태를 각각 단위 시험으로 고정한다(저장을 늦춘 경우 = 기본 문구, 저장 실패 = 예외 문구).
- **02(높음, 채택)** Toast.tsx:111 — 이동 단추가 있는 토스트는 목업 assets/app.js 3728 ~ 3735대로 **12초 표시 + [닫기] 단추**. 초점이 토스트 안에 있는 동안 자동 닫기를 멈춘다. 이동 단추 없는 기존 토스트 동작(4초)은 바꾸지 않는다.
- **04(중간, 02와 같은 시험이라 함께)** model-recover-page.test.ts — 키보드(Enter)로 [복구 사본 보기]를 실행한 뒤 마이페이지 복구 사본 탭이 선택되고 패널이 보이는지 단언한다.
- 03(중간 — 주소 파싱 검사)은 followups F-645로 보냈다. 손대지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차 — 고친 범위만)
- npm run typecheck · npm run lint · `npx tsc -p apps/web/tsconfig.json --noEmit`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-page.test.ts` + 토스트 · 띠 문구 시험 파일
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TP2706f-01 · 02 · 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
