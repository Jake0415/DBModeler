역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 결정 D:/project/DBModeler/docs/impl/decisions/D-078-p2-g6f12c-focus-recheck-no-hold.md, 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview2.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix2.md
작업: T-P2-G6F12c 수정 3 — 같은 worktree · 브랜치(t-p2-g6f12c · Jake0415/t-p2-g6f12c, 마지막 79267ef8)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 3)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 결정(D-078) — 보류를 없애 단순하게
| 지적 | 처리 |
|---|---|
| R2-01 · R2-02 · R2-03(보류 · 재실행 경로) | **보류(held · runHeld · guard(again) 콜백) 경로를 없앤다.** 배경 재확인이 도는 동안에도 편집은 막지 않고 지금 화면이 아는 작성 상태로 판정한다 — ‘작업 완료’면 목업 workAsk, ‘작업 중’이면 바로 편집(수정 1 이전의 편집 시작 확인 동작 그대로). 확인 중 가드에 막히는 길(다른 파일의 guard() 포함)이 하나도 남지 않게. 수정 1 · 2에서 ‘보류 후 적용’ · ‘확인 중 막힘’을 단언한 시험은 이 동작에 맞게 바꾼다(확인 중 이름 입력 + Enter → 바로 저장 · 작업 완료로 알던 상태면 workAsk) |
| R2-04(캐시 덮어쓰기) | 재확인 응답으로 캐시를 갱신할 때도 applyWork와 같은 비교를 지난 때만: 응답 버전 ≠ 캐시의 지금 버전이면 캐시 · 화면 모두 건드리지 않음, 응답 rev < 캐시 rev면 버림. 시험: 지연된 포커스 GET 도착 전 페이지 조회가 더 새 영역(rev 높음 · 다른 버전)을 캐시에 넣음 → 늦은 GET이 캐시 · 화면을 덮지 않음 |
| R2-05(중간 · 참고) — PUT 성공 · 409 응답의 작성 상태가 applyWork를 우회 | **함께 고친다**(한 줄 수준): PUT 성공 · 409 응답 반영도 applyWork를 지나게. 시험 1건 |
- R1-01(docRev) · R1-02(applyWork) · R1-04(실패 삼킴)는 그대로 둔다.

## 범위
- apps/web/src/pages/model/ModelPage.tsx · workRules.ts + test/model-work.test.ts(필요하면 model- 다른 시험의 보류 단언만). 끌기 · 미리보기 · 분해 · 시스템 홈 · AreaHead · packages/* · apps/api · apps/collab · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model- apps/web/test/work-rules.test.ts`
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(R2-04 · R2-05 새 시험, 보류 제거는 바뀐 시험). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
