// Playwright E2E 설정 (T-P1-11a) — docs/impl/03-test-plan.md §0-8 · §4 · §6-1
// - 실행: npm run e2e(고정 판 @playwright/test). trace:test 는 `npx playwright test --forbid-only` + PLAYWRIGHT_JSON_OUTPUT_NAME · NEODB_ALLURE_RESULTS 로 돈다(scripts/trace-runner.mjs playwrightRun).
// - 포트: 루트 .env 의 WEB_PORT(없으면 5173) · API_PORT(없으면 4310 — apps/api main.ts 기본값). 이미 환경에 있는 값이 .env 보다 우선
//   (process.loadEnvFile 은 있는 값을 덮지 않는다). worktree 는 scripts/worktree-env.ps1 이 .env 에 포트를 배정한다.
// - collab: COLLAB_PORT · COLLAB_RPC_PORT(.env, 없으면 API_PORT + 2000 · + 3000) · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/collab-rpc-secret.key 절대 경로)을
//   없을 때만 채워 api · web 서버와 시험에 넘긴다(scripts/playwright-reporters.mjs applyCollabEnv). collab 서버는 시험 파일이 띄운다.
// - 서버: 다른 worktree · 다른 서버를 시험하지 않게 기존 서버를 재사용하지 않는다. E2E_REUSE_SERVER=1 일 때만 재사용.
// - 불안정은 감추지 않는다(retries 0 — 계획 §5). 실패 때만 스크린샷 · trace 를 남긴다(계획 §6-1).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
// 보고기: list + json, NEODB_ALLURE_RESULTS 가 있을 때만(trace:test) allure-playwright 를 더한다(T-P1-11c — 단위 시험은 scripts/test/trace-playwright.test.ts)
import { applyCollabEnv, playwrightReporters, serverEnv } from './scripts/playwright-reporters.mjs';
// 관문 실행 막기(TP113-08): 확인용 강제 실패 변수(NEODB_E2E_FAIL_AT)가 CI · ci:e2e · trace:test · test:record 실행에 있으면 시작 전에 거부
import { gateRunProblems } from './e2e/fixtures/e2e-guard';
import { installActorHeader } from './e2e/fixtures/actor-header';

// 시험이 API로 직접 보내는 쓰기에 행위자 헤더(X-NeoDB-Actor)를 붙인다 — 설정 파일은 작업자 프로세스마다 읽힌다(T-P3-027 · e2e/fixtures/actor-header.ts)
installActorHeader();

// 루트 package.json 에 type: module 이 없어 Playwright 가 이 파일을 CommonJS 로 읽는다 — import.meta 대신 __dirname
const envFile = join(__dirname, '.env');
if (typeof process.loadEnvFile === 'function' && existsSync(envFile)) process.loadEnvFile(envFile);

// 사전 엑셀 행 서명 키(F-991) — 값이 없을 때만 넣는 시험 전용 고정값이다(운영 키가 아니다 · 운영에 쓰지 않는다). api(webServer)와 시험이 띄우는 worker가
// 이 프로세스의 env를 물려받아 같은 키를 쓴다. 키가 없으면 편집용 파일의 항목 ID를 믿지 않아 충돌 · 빠짐 시험(S-23)이 성립하지 않는다.
process.env.DICT_ROW_SIG_KEY ||= 'e2e-only-dict-row-sig-key';

// collab 변수(T-P2-G6E — F-574 · F-621 · F-616): 값이 없을 때만 채운다(실행 명령 · .env 값 우선). 시험 프로세스 · webServer(api · web)가 같은 값을 받는다.
// 작업자 프로세스도 이 설정을 다시 읽어 같은 값(이미 env 에 있음)을 쓰고, 비워진 test-results 의 비밀 파일만 다시 만든다.
applyCollabEnv(process.env, __dirname);

const gateProblems = gateRunProblems(process.env);
if (gateProblems.length) throw new Error(`Playwright 시작 거부 — ${gateProblems.join(' / ')}`);

const webPort = Number(process.env.WEB_PORT || 5173);
const apiPort = Number(process.env.API_PORT || 4310);
const reuseExistingServer = process.env.E2E_REUSE_SERVER === '1';
// 첫 실행은 tsc -b(패키지 · api · api-client) + vite 준비까지 기다린다
const serverTimeout = 240_000;
// DB를 다시 만드는 시험(e2e/fixtures/scenario-db.ts 의 resetScenarioBeforeAll — 시드 TEMPLATE에서 worktree DB를 DROP · CREATE)이 있는 폴더(T-P1-13c).
// 이 폴더의 파일은 프로젝트 chromium-db(workers 1)에서 차례로 돈다 — 새 시나리오 · 권한 감사 파일은 폴더만 맞으면 따라온다.
// 그 밖(DB를 다시 만들지 않는 시험 — 연기 · 뒤의 states 등)은 프로젝트 chromium 에서 병렬 그대로. 겹치면 fixture 가 DB 잠금(Postgres advisory lock —
// e2e/fixtures/db-lock.ts)을 못 잡아 ‘병렬 초기화 — 설정 확인: chromium-db 프로젝트 workers 1’로 멈춘다(TP113-06).
// 이 묶음을 병렬로 돌리면 파일마다 beforeAll 초기화가 엇갈려 DROP/CREATE 가 duplicate key 로 깨지고 다른 파일의 시험 중 DB 가 지워진다(T-P1-13s 재현) — 그래서 workers 1.
const DB_RESET_DIRS = ['auth', 'scenarios', 'rbac', 'behaviors'];
const dbResetFiles = DB_RESET_DIRS.map((d) => `**/e2e/${d}/**/*.spec.ts`);
// 목업 기준 스크린샷(저장소 제외) — 시험이 아니다. 도우미 파일은 .spec. · .test. 이름을 쓰지 않는다(F-080).
// seed.spec.ts 는 Playwright Test Agents(planner · generator)의 화면 준비용 — E2E_AGENTS=1(MCP 서버 · npm run e2e:agents)일 때만 모은다.
const baseIgnore = process.env.E2E_AGENTS === '1' ? ['baseline/**'] : ['baseline/**', 'seed.spec.ts'];

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: baseIgnore,
  // 전역도 차례로(D-014 판정으로 유지): 프로젝트 분리만으로는 chromium 시험(states MS-error-4 세션 생성 500)이 chromium-db 초기화(DROP/CREATE)와 겹쳐 깨졌다(통합 확인 1회차)
  workers: 1,
  forbidOnly: true,
  // 실행 끝 시드 확인(TP113-03): 모든 작업자가 끝난 뒤 시나리오 DB 가 TEMPLATE(시드)과 같은지 — 다르면 전역 오류(결과 JSON errors · ci:e2e ‘전역 오류’)
  globalTeardown: './e2e/fixtures/seed-teardown.ts',
  // 행위자 헤더 장치 자체 점검(T-P3-027 · TP3027-01): request · page.request에 헤더가 실제로 붙지 않으면 호환성 오류로 실행 중단
  globalSetup: './e2e/fixtures/actor-header-setup.ts',
  retries: 0,
  reporter: playwrightReporters(process.env),
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // 전역 workers 는 지정하지 않는다(기본 = CPU 절반) — DB를 다시 만드는 묶음만 프로젝트 workers 1(Playwright 1.52+ testProject.workers).
  // 프로젝트 이름은 결과 JSON 의 projectName · ci:e2e 판정(설정 프로젝트마다 실행 > 0)에 쓰인다 — 두 프로젝트 모두 시험이 있어야 한다.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: [...baseIgnore, ...dbResetFiles] },
    { name: 'chromium-db', use: { ...devices['Desktop Chrome'] }, testMatch: dbResetFiles, testIgnore: baseIgnore, workers: 1, fullyParallel: false },
  ],
  webServer: [
    // ci:e2e(NEODB_CI_RUN)면 서버마다 고유 DB 접속 이름(PGAPPNAME) — ci:e2e 가 실제 접속 DB 를 확인한다(TP101B-04)
    { name: 'api', command: 'npm run dev:api', env: serverEnv(process.env, 'api'), url: `http://localhost:${apiPort}/healthz`, reuseExistingServer, timeout: serverTimeout, stdout: 'ignore', stderr: 'pipe' },
    // 웹은 @neodb/api-client 의 빌드 산출물(dist)을 import 한다 — 깨끗한 worktree 에서도 뜨게 먼저 빌드(tsc -b 는 증분)
    { name: 'web', command: 'npx tsc -b packages/api-client && npm run dev:web', env: serverEnv(process.env, 'web'), url: `http://localhost:${webPort}`, reuseExistingServer, timeout: serverTimeout, stdout: 'ignore', stderr: 'pipe' },
  ],
});
