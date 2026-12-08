역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다. **도구 · 운영 작업 — 수정 2회까지(속도 규칙 2).**
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, docs/impl/03-test-plan.md §0-2(건너뜀 = 관문 실패) · §2(G6 명령), followups F-574 · F-616 · F-618 · F-621 · F-627 행(docs/impl/followups.md), `e2e/scenarios/s25-biz-review.spec.ts` 27 ~ 60줄(지금의 우회: 실행 변수로 collab을 띄움), `e2e/scenarios/collab-server.ts`(고치지 않음), `playwright.config.ts`, `scripts/playwright-reporters.mjs`(ciServerEnv), `scripts/worktree-env.ps1`
작업: T-P2-G6E — G6 전 E2E 환경 정리: **collab 환경 변수를 기본 E2E 실행에 넣기**(F-574 · F-621 · F-616) + 관문 판정에 걸리는 시험 보강 2건(F-627 · F-618)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 t-p2-g6e(main 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`. db:up 금지 · npm install 금지.

## 문제
- API는 `COLLAB_RPC_URL` · `COLLAB_RPC_SECRET_FILE`이 없으면 collab RPC를 쓰지 않는다(apps/api/src/*/…module.ts). 기본 `npx playwright test <파일>` 실행에는 이 값과 `COLLAB_PORT`가 없어서, collab이 필요한 E2E(s25 · 604의 s06 · 505의 s16 · 406r2의 model-history)가 준비 단계에서 ‘환경’ 사유로 실패한다. 지금은 사람이 실행 명령에 변수 3개를 손으로 붙여 우회한다.
- `COLLAB_RPC_SECRET_FILE`을 상대 경로로 주면 API(작업 폴더 apps/api)가 다른 파일을 읽어 503 collab_unavailable(F-616).

## 할 일
1. **기본 실행에 collab 변수 공급(권장안 — 다르게 하면 이유 보고)**: playwright.config.ts(또는 scripts/playwright-reporters.mjs의 도우미)가 **값이 없을 때만** 다음을 채워 `process.env`(시험 프로세스)와 api · web webServer env에 넘긴다.
   - `COLLAB_PORT` · `COLLAB_RPC_URL`(http://127.0.0.1:<고정 포트>): worktree마다 겹치지 않는 포트. `scripts/worktree-env.ps1`이 이미 API_PORT · WEB_PORT를 배정하듯 `COLLAB_PORT` · `COLLAB_RPC_PORT`도 배정해 `.env`에 쓰고, config는 .env 값을 읽는다(없으면 API_PORT 기준 오프셋 등 결정적 기본값).
   - `COLLAB_RPC_SECRET_FILE`: `test-results/` 아래 고정 파일의 **절대 경로**. 파일이 없으면 무작위 비밀을 만들어 쓴다(비밀 값은 출력하지 않음). 상대 경로가 들어오면 절대 경로로 바꾼다(F-616).
   - **collab 서버 자체는 지금처럼 시험 파일이 띄운다**(s25 꼴). webServer에 collab을 넣지 않는다 — s25 · s06이 같은 포트로 직접 띄우므로 EADDRINUSE가 난다. 넣는 쪽이 낫다고 판단하면 고치지 말고 근거와 함께 보고한다.
   - 이미 실행 변수로 값을 주는 기존 방식은 그대로 동작해야 한다(덮어쓰지 않음).
2. **worktree-env.ps1**: COLLAB_PORT · COLLAB_RPC_PORT 배정(기존 포트 배정과 같은 해시 방식 · 충돌 검사) · `.env`에 기록 · `-Drop` 때 정리할 것이 있으면 정리. 기존 동작(DB · API_PORT · WEB_PORT)은 바꾸지 않는다.
3. **F-627** `e2e/behaviors/standardize.spec.ts` 100줄 근처 `hasStdApi`: 503b가 병합됐으므로 ‘미병합이면 건너뜀’ 분기를 없애고 목록 API 200을 단언한다(403 · 500은 실패). 이 파일에서 다른 건너뜀이 남으면 목록으로 보고.
4. **F-618** `apps/web/test/standardize` BH-standardize-050: open() 직후 칩 확인 전에 기다림(waitFor/findBy)을 넣어 부하 때 흔들리지 않게 한다. 다른 시험은 건드리지 않는다.

## 쓰기 허용 범위(조정자 지정 — 이 작업만의 예외)
`playwright.config.ts` · `scripts/playwright-reporters.mjs` · `scripts/worktree-env.ps1` · `.env.example`(있으면) · `e2e/behaviors/standardize.spec.ts` · `apps/web/test/standardize/` 중 BH-050이 든 파일 · 필요하면 `scripts/test/` 아래 이 도구의 단위 시험. 그 밖(apps 소스 · packages · e2e/scenarios · 목업 · docs · 잠금 파일)은 쓰지 않는다 — 필요하면 `orca orchestration ask`.

## 시험 · 검사(G1)
- `npm run typecheck` · `npm run lint`
- 바꾼 도우미에 단위 시험이 있으면(scripts/test) 그 파일만 vitest: 값 없음 → 채움 · 값 있음 → 그대로 · 상대 경로 → 절대 경로 · 비밀 파일 생성.
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize`
- **증거 실행**(변수를 손으로 주지 않고): `npx playwright test e2e/scenarios/s25-biz-review.spec.ts --workers=1` 통과 · `npx playwright test e2e/behaviors/standardize.spec.ts` 통과(건너뜀 0 목표 — 남으면 이유).
- `worktree-env.ps1` 다시 실행 → .env에 새 키 · 기존 키 그대로임을 보고(비밀 값 제외).
- **trace:test · test:record · release-bundle 시험 하지 않음.** 시도는 3번 · 30분 안에서.

금지: npm install · 잠금 파일 · 목업 · PERMS · main 개발 DB · 다른 worktree DB · main 병합/push · 비밀 값 출력.

보고(_common.md §3) → `worker_done`:
- 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수
- 고른 방식(권장안 그대로 / 다름 + 이유) · 포트 배정 규칙 · 비밀 파일 위치
- 실행 명령 전후 비교(이제 변수 없이 되는 명령)
- 시험 계획(03-test-plan.md) · 개발 환경 문서(docs/arch/02-dev-setup.md)에 조정자가 넣을 문구 제안(직접 고치지 않음)
- F-574 · F-616 · F-618 · F-621 · F-627 각각 닫음 근거 / 남김
