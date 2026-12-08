역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-602m.md, 리뷰 원문 docs/impl/reviews/T-P2-602m-review.md
작업: T-P2-602m 수정 1 — worktree t-p2-602m(마지막 96779fa)에서 이어서. 막는 실패 2건(TP2602m-01 · 02)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01(치명 → 조정자 판정 높음, 막는 실패)**: rules `submissionOf`(packages/rules/src/snapshot-hash.ts 69 ~ 76줄)가 참조 사본 `ref`를 `{ area, id }`로 다시 만들어 `ver`를 버린다.
  - **쓰기 범위 넓힘(조정자 승인)**: 이 회차에 한해 `packages/rules/src/snapshot-hash.ts`의 `submissionOf` 참조 분기와 그 시험(packages/rules/test)만 고쳐도 된다. rules의 다른 파일 · 잠금 파일은 건드리지 않는다.
  - `ref.ver`는 값이 있을 때만 남긴다(값 없음 = 칸 생략 → 기존 확정본 해시 그대로).
  - 함께 확인: 602m이 더한 다른 선택 칸(attrs s · reqDoc · exReason · term, entities reqDoc · term · ix · uks, relations xg · noFk)이 submissionOf · canonicalJson를 거쳐도 남는지 시험으로 고정한다(strip이 DROP만 지우므로 남을 것이나 시험이 없다).
  - 시험: ① ver 없는 기존 확정본 해시 불변 ② ver 있는 제출본 → submissionOf → 다음 작업 버전 복원(docFromBase 경로)에서 ver가 살아 있음 ③ 선택 칸 전체 왕복.
- **02(높음)**: `ixValue` · `uksValue`(packages/model-doc/src/mark-values.ts 30줄 부근)가 배열 검사 전에 `length === 0`을 본다. 배열 형식을 먼저 검사해 잘못된 입력이면 예외를 던지고 문서를 그대로 둔다. 잘못된 값(`{ length: 0 }` 등)으로 기존 ix · uks가 지워지지 않음을 시험한다.
- 중간 03(xg 묶음 해제) · 04(toDdlExtra 프로토타입 키)는 followups F-560 · F-561로 보냈으니 고치지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run packages/model-doc packages/rules apps/collab`
- 커밋 메시지에 ‘수정 1 · opus medium · TP2602m-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
