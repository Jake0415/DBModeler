역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
작업: T-P2-G6F18 수정 2 — 같은 worktree · 브랜치(t-p2-g6f18 · Jake0415/t-p2-g6f18, 마지막 4541050a)에서 이어서. 이 브랜치는 이미 main에 병합됨(e8d132a0) — 병합 뒤 G4 통합 시험 1건이 실패해 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/contract.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 먼저
- `git merge --no-edit main`으로 main을 받는다(실패한 시험 파일이 main 판이어야 한다). 충돌이 나면 멈추고 조정자에게 묻는다.

## 실패(G4 — main e8d132a0, 통합 877 중 1 실패)
```
FAIL apps/api/test/integration/model-work.test.ts > 통합: 작성 상태(T-P2-G6F12b) > … > [BH-system-019] 영역 목록 응답의 칸이 조각 스키마(catalog Area · ModelVersion)의 칸과 같다
AssertionError: 감사영역: expected [ 'description','id','name', …(9) ] to deeply equal [ …(11) ]
-   "noEditor",
-   "reviewDocId",
❯ apps/api/test/integration/model-work.test.ts:317
```
원인: 이 작업이 catalog Area에 선택 칸 `noEditor`(areasCreate 201에만) · `reviewDocId`(진행 중 신청 문서를 볼 수 있을 때만)를 더했는데, 이 시험은 ‘목록 응답 칸 = 조각의 모든 칸’을 단언한다.

## 고치는 방향(조정자 판정 — 허용 예외: apps/api/test/integration/model-work.test.ts 한 파일)
- 기대를 약하게 하지 않는다. 기대 칸 = 조각 Area의 칸 − **조건부 선택 칸 목록**(`noEditor` · `reviewDocId` — 시험 안에 이름을 적고 왜 빠지는지 주석). 그 밖의 칸은 지금처럼 정확히 같아야 한다.
- 함께 단언: 목록 응답에 `noEditor`는 없다(201 전용). 이 시험 데이터(진행 중 신청 없음)에서 `reviewDocId`도 없다. 조정 목록의 두 칸이 조각 Area.properties에 실제로 있다(조각에서 빠지면 시험이 알려 주게).
- 제품 코드(apps/api/src) · 조각은 고치지 않는다(칸 값 채우기는 G6F10 수정 1 몫).
- 같은 꼴의 단언(응답 칸 = 조각 Area 전체 칸)이 다른 통합 · 단위 시험에도 있는지 `grep -rn "S.Area" apps/api/test` 등으로 찾아, 있으면 같은 방식으로 고친다(찾은 결과를 보고에).

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `npx vitest run --config vitest.integration.config.ts apps/api/test/integration/model-work.test.ts`(설정 파일 이름은 package.json의 test:integration 스크립트를 보고 맞춘다) + 고친 다른 파일이 있으면 그 파일.
- RED(지금 실패) → GREEN 증거. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
