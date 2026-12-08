# T-P2-G6E 완료 보고 (Opus 5.5 · medium · 처음)

커밋: 32299be (브랜치 Jake0415/t-p2-g6e)

## 바꾼 파일
- playwright.config.ts — `applyCollabEnv(process.env, __dirname)`(.env 읽은 뒤), api · web webServer env = `serverEnv(...)`
- scripts/playwright-reporters.mjs — `collabEnvDefaults` · `ensureCollabSecret` · `applyCollabEnv` · `serverEnv`(ciServerEnv의 PGAPPNAME은 그대로 더함)
- scripts/test/collab-e2e-env.test.ts — 새 단위 시험 9개
- scripts/worktree-env.ps1 — COLLAB_PORT · COLLAB_RPC_PORT 배정 · .env 기록 · 배정 기록(collabPort · collabRpcPort) · 출력 한 줄
- .env.example — 설명 주석 3줄(키는 넣지 않음 — main 개발 실행은 collab 기본값 4320 · 4321)
- e2e/behaviors/standardize.spec.ts — F-627
- apps/web/test/standardize/page.test.ts — F-618(BH-standardize-050만)

## 명령 결과 (통과 · 실패 · 건너뜀)
- `npm run typecheck` — 통과(오류 0). 추가로 `npx tsc --noEmit -p apps/web/tsconfig.json` 오류 0
- `npm run lint` — 통과(경고 · 오류 0)
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize scripts/test/collab-e2e-env.test.ts scripts/test/trace-playwright.test.ts` — 8파일 241 통과 · 0 실패 · 0 건너뜀
- `npx playwright test e2e/scenarios/s25-biz-review.spec.ts --workers=1` (COLLAB_* 변수 0개인 셸) — 12 통과 · 0 실패 · 0 건너뜀(54초)
  - 첫 시도는 TEMPLATE 없음(환경)으로 실패 → `worktree-env.ps1 -Reset -Seed -TestAccounts`(처음 -Seed는 이미 든 시드와 중복 키로 실패했었음) + `npm run e2e:db:reset -- --snapshot` 뒤 통과
- `npx playwright test e2e/behaviors/standardize.spec.ts` — 6 통과 · 0 실패 · **0 건너뜀**(파일에 남은 skip 없음)
- trace:test · test:record · release-bundle: 하지 않음(규칙)
- TDD: 단위 시험은 도우미 작성 직후에 썼다(RED 단계 증거 없음 — 도구 작업). 바꾼 도우미 함수 4개는 시험이 모든 분기(값 없음 · 있음 · URL만 · 상대 경로 · 빈 파일 · 재호출 · CI 이름)를 지난다.

## 고른 방식
권장안 그대로. collab 서버는 webServer에 넣지 않았다(시험 파일이 띄움).
- 포트 규칙: COLLAB_PORT = API_PORT + 2000(6400 ~ 6899), COLLAB_RPC_PORT = API_PORT + 3000(7400 ~ 7899). API_PORT가 배정 기록에서 겹치지 않으므로 collab 포트도 겹치지 않는다. 새 배정은 네 포트(API · WEB · COLLAB · RPC)가 모두 비어 있어야 고른다. 이미 배정된 worktree는 API_PORT 그대로 두고 collab 키만 더한다.
- config 기본값: .env에 없으면 같은 규칙으로 API_PORT(없으면 4310 → 6310 · 7310). COLLAB_RPC_URL = http://127.0.0.1:<COLLAB_RPC_PORT>. URL만 주면 RPC 포트는 URL에서.
- 비밀 파일: `<저장소>/test-results/collab-rpc.secret`(절대 경로). 없거나 비면 48자 16진 무작위 값으로 만든다(출력 안 함, mode 600). Playwright가 시작 때 test-results를 비우므로 작업자 프로세스가 설정을 다시 읽을 때 다시 만든다(API는 요청마다 파일을 읽어 문제 없음). s25는 지금처럼 이 파일을 자기 값으로 덮어쓴다.
- 이미 실행 명령으로 준 값은 덮지 않는다(상대 경로 COLLAB_RPC_SECRET_FILE만 저장소 기준 절대 경로로 바꿈 — F-616).
- -Drop: 따로 정리할 것 없음(배정 기록 항목째 지워짐, 비밀 파일은 test-results 산출물).

## worktree-env.ps1 다시 실행 결과 (.env 차이 — 비밀 값 없음)
기존 키(DATABASE_URL · DATABASE_OWNER_URL · API_PORT=4880 · WEB_PORT=5880 · 그 밖) 그대로, 새 키 두 줄만 추가:
```
COLLAB_PORT=6880
COLLAB_RPC_PORT=7880
```

## 실행 명령 전후
- 전: `COLLAB_PORT=… COLLAB_RPC_URL=http://127.0.0.1:… COLLAB_RPC_SECRET_FILE=<절대 경로> npx playwright test e2e/scenarios/s25-biz-review.spec.ts --workers=1`
- 후: `npx playwright test e2e/scenarios/s25-biz-review.spec.ts --workers=1` (s06 · s16 · model-history도 같은 값을 받음 — 이 작업에서 실행하지는 않음)

## 주의 · 영향
- 이제 모든 기본 E2E 실행에서 API가 COLLAB_RPC_URL을 받는다 → model-imports의 MODEL_APPLY_PORT가 등록된다(기존: 없으면 collab_apply_pending). e2e에서 collab_apply_pending · collab_unavailable을 기대하는 시험은 grep으로 0건. collab을 띄우지 않은 시험이 기존 영역 적용을 부르면 collab 연결 실패가 된다 — G6 전체 실행에서 확인 필요.
- s05 · s07(startCollab — 포트 0 · 임의 비밀)은 env를 펼친 뒤 덮어쓰므로 영향 없음. 다만 그 collab은 API가 보는 고정 URL과 다르다(기존과 같음).
- s25 stopCollab이 고정 비밀 파일을 지운다(collab-server.ts) — 같은 실행에서 뒤 시험이 collab을 띄우면 그 시험이 다시 쓴다(s25 꼴이면 문제 없음).

## 문서 문구 제안 (조정자용 — 직접 고치지 않음)
- 03-test-plan.md §2(G6 명령) 아래: "collab이 필요한 E2E는 변수 없이 돈다 — playwright.config.ts가 COLLAB_PORT · COLLAB_RPC_PORT(.env, 없으면 API_PORT + 2000 · + 3000) · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/collab-rpc.secret 절대 경로)을 없을 때만 채운다. 실행 명령으로 준 값이 우선."
- 02-dev-setup.md worktree 절: "worktree-env.ps1은 COLLAB_PORT = API_PORT + 2000 · COLLAB_RPC_PORT = API_PORT + 3000도 .env에 쓴다(기존 worktree는 다시 실행하면 추가). 개발 중 collab을 띄우면 같은 .env 값을 쓰고, 웹 /collab 프록시(vite)도 COLLAB_PORT를 따른다. 시드 TEMPLATE이 없으면 `npm run e2e:db:reset -- --snapshot`."

## followups 처리
- F-574 · F-621: 닫음 — 기본 실행이 collab 변수를 공급(s25 변수 없이 12 통과).
- F-616: 닫음 — 상대 경로를 저장소 기준 절대 경로로 바꿈(단위 시험) · 기본값도 절대 경로.
- F-627: 닫음 — 목록 API 200 단언, 건너뜀 분기 · NO_API 제거, standardize E2E 6 통과 · 0 건너뜀.
- F-618: 닫음(부하 재현은 안 함) — BH-050의 칩 · 강조 · 띠 확인 4곳을 waitFor로, standardize 단위 시험 통과.
- 남김: s06 · s16 · model-history를 새 기본값으로 돌리는 확인은 각 작업 · G6에서.
