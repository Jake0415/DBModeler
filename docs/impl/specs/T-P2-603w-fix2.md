역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-603w.md · T-P2-603w-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-603w-rereview1.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-603w 수정 2 — worktree t-p2-603w(마지막 239b98a)에서 이어서. 재리뷰 1의 높음 1건(TP2603w-01 안 고침)을 고친다. TP2603w-02는 고쳐짐.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 막는 실패 1건 채택
- **01**: 잠금 전환 감지를 안내 문구가 아니라 **세션 잠금의 원본 사유(reason 값) + 버전 값**으로 한다. `confirmed` → `next`처럼 안내 문구가 같은 전환도 버전 목록을 다시 읽어야 한다(host.ts 32줄 · useConfirmCtl.ts 98 ~ 106줄 근처). 문구는 표시용으로만 쓴다.
- 시험 추가: 같은 탭에서 잠금이 `confirmed` → `next`로 바뀌면 버전 목록 재조회 1회, 사유가 그대로이고 버전만 바뀌어도 재조회, 사유 · 버전이 그대로면 재조회 없음. 먼저 RED를 확인한다.
- 고친 곳 밖으로 넓히지 않는다. 재리뷰는 이 지적과 고친 부분만 본다(속도 규칙 1).
## 검사(수정 회차)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm-wire.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-*.test.ts
- 커밋 메시지에 ‘수정 2 · opus medium · TP2603w-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
