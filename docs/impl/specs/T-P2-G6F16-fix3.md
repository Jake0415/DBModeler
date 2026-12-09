역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
작업: T-P2-G6F16 병합 뒤 계약 생성물 맞추기 — 같은 worktree · 브랜치(t-p2-g6f16 · Jake0415/t-p2-g6f16). 이 브랜치는 main에 병합됨(eadc658a, push 전) — 병합 뒤 G4 vitest 2건 실패를 고친다.
모델 · effort: claude-opus-5-5 · medium (병합 뒤 수정 — 회차로 세지 않음, 생성물 다시 만들기)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/contract.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만.

## 먼저
- `git merge --no-edit main`(main = G6F16 병합 + G6F18 계약 묶음 2). 충돌이 나면 멈추고 조정자에게 묻는다.

## 실패(G4 — main eadc658a)
```
FAIL packages/api-client/test/real-contract.test.ts > 커밋된 생성물(src/generated) — 실제 문서에서 만든 것 > OPERATIONS가 실제 문서의 operation 전부와 …
  expected [ 'approvalsApprove', …(71) ] to deeply equal [ …(72) ]   -  "approvalsComment"
FAIL … > 실제 문서와 같은 입력으로 다시 생성하면 커밋된 생성물과 같다 — index.ts 다름
```
원인 추정: G6F16과 G6F18이 각각 apps/api/openapi/openapi.json · packages/api-client/src/generated를 바꿨고 git이 openapi.json은 자동 병합했지만 생성물은 한쪽 판이 남음.

## 할 일
- `npm run api:export` → `npm run api:generate -- apps/api/openapi/openapi.json`(인자는 package.json · 생성물 머리 주석의 다시 만들기 명령을 따름)으로 생성물을 다시 만든다. 손으로 고치지 않는다.
- 다시 만든 결과가 approvalsComment 등 실제 문서의 operation을 모두 담는지 확인. `npm run api:verify`가 차이 없음이면 끝.
- 생성물 말고 다른 파일이 바뀌면(openapi.json 자체의 병합 오류 등) 고치지 말고 조정자에게 보고.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client`
- 보고 → `worker_done`: 바뀐 파일 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
