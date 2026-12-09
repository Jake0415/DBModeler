역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: followups docs/impl/followups.md의 F-730 행, 결정 docs/impl/decisions/D-070-p2-g6b01-model-spec.md(1번 — 다음 버전은 POST /api/v1/areas/{areaId}/versions/{ver}/next로 명시적으로 만든다), 계약 packages/api-client/contract의 modelVersionsStartNext
작업: T-P2-G6B07 수정 2(F-730) — 같은 worktree · 브랜치(t-p2-g6b07 · Jake0415/t-p2-g6b07)에서 이어서. 먼저 `git merge --no-edit main`(충돌이면 멈추고 묻는다).
모델 · effort: claude-opus-5-5 · medium (수정 2 · 도구 작업 마지막 회차)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 할 일
- e2e/behaviors/model-g6b07-b.spec.ts 781줄 부근(BH-model-468): 승인 뒤 v2 **자동 생성을 기다리는** 대목 앞에, 시험 계정으로 다음 버전 시작 API(modelVersionsStartNext — Idempotency-Key)를 부르는 단계를 넣는다. 그 뒤 v2 edit를 확인한다(기대는 약하게 하지 않는다 — 201 또는 200 created false, 결과 ver === 2).
- 같은 파일과 model-g6b07-a.spec.ts에서 **자동 생성을 기다리는 다른 곳**(`ver === 2` · ‘다음 작업 버전’ 대기 등)도 같은 방식으로 고친다. 고친 줄을 모두 보고에 적는다.
- E2E에서 DB에 직접 insert하지 않는다(API로만).

## 범위
- e2e/behaviors/model-g6b07-*.spec.ts(필요하면 그 파일이 쓰는 e2e 도우미에 함수 하나 더하기). apps/* · packages/* · 목업 금지.

## 검사
- `npm run lint` · `npx tsc --noEmit -p e2e`(있으면) · Playwright: 여유 메모리 6GB 이상이면 `npx playwright test e2e/behaviors/model-g6b07-b.spec.ts -g "468" --workers=1` 1번. main에 G6F10(다음 버전 시작 API)이 들어 있어야 통과한다. 화면 · 서버 원인 실패는 고치지 말고 보고한다.
보고 → `worker_done`: 고친 파일 · 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
