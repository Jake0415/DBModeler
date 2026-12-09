역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, 재리뷰 4 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F01-rereview4.md, 앞 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F01-fix4.md, 목업 docs/ux/mockups/model.html 299 부근(범위별 배율 · 좌표 변환)(목업 = 사양)
작업: T-P2-G6F01 수정 5 — **마지막 회차**(이 뒤 남는 막는 실패는 조정자가 결정). 이미 있는 worktree · 브랜치(t-p2-g6f01 · Jake0415/t-p2-g6f01, 마지막 9355363)에서 이어서 — worktree-env.ps1 다시 돌리지 않는다 · db:up · npm install 금지 · main을 받지 않는다.
모델 · effort: claude-opus-5-5 · high (수정 5 — 새 세션)

## 고칠 것 — TPG6F01-R4-01(높음, 수정 4의 회귀) 한 건
- 통합 배치에서 엔터티 · 메모를 끄는 도중 배치 · 보기(범위)가 바뀌면(예: Alt+2), 놓을 때 `L().spread`가 **새 범위의 배율**이라 원래 범위의 좌표가 틀리게 저장된다(ModelPage.tsx 718 ~ 735).
- 조정자 결정: **끌기를 시작한 범위(영역 + 보기 + 배치)와 놓는 순간의 범위가 다르면 그 끌기는 저장하지 않는다**(취소 — 자리는 원래대로). 같으면 수정 4대로 놓는 순간의 그려진 배율 한 값을 쓴다. 끌기 시작 때 범위를 잡아 두고 놓을 때 견주는 한 곳으로 만든다(엔터티 끌기 · 메모 끌기 두 길이 같은 판정을 쓴다). `getSpread`를 다시 들이지 않는다.
- 범위: apps/web/src/pages/model/ModelPage.tsx(끌기 시작 · 놓기 줄만) + 필요하면 canvas/Canvas.tsx의 끌기 취소 한 곳 + 시험. toFlow.ts · spreadKey · 타이머(R3-02 — 고쳐짐) · G6F02 연결 줄은 건드리지 않는다.

## 시험(실패하는 시험 먼저 — RED 확인 → GREEN)
- 통합(배율 1.5)에서 엔터티를 끄는 도중 물리로 바꾸고 놓음 → 저장 요청이 나가지 않고 원래 좌표가 그대로다. 메모도 같은 시험.
- 회귀 막이: 범위가 그대로인 끌기는 수정 4의 기대 좌표 그대로 저장된다(수정 4 시험 12건 통과 유지).
- 재리뷰 4 참고(R4-02): ‘논리로 되돌림’ 시험이 `n.ran === 1`만 본다 — 어느 예약이 돌았는지 가르는 단언 한 줄을 더한다(시험만).

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-` · 바꾼 파일 줄 커버리지 80%.
- E2E: `npx playwright test e2e/behaviors/model-g6f01.spec.ts --workers=1` 1회(여유 메모리 7GB 이상일 때만 · 멈추면 다시 돌리지 않고 보고).
- 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 가져온 보강 시험 파일은 커밋하지 않는다.

쓰기 범위: apps/web(+ 그 시험) · e2e/behaviors/model-g6f01.spec.ts. packages/* · 목업 금지.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
