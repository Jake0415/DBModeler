// Playwright 보고기 목록 — playwright.config.ts 가 쓴다(T-P1-11c, 시험 계획 §6-1). 설정 파일에서 떼어 단위 시험한다(scripts/test/trace-playwright.test.ts).
// - 늘: list + json(출력 = PLAYWRIGHT_JSON_OUTPUT_NAME, 없으면 저장소 제외 경로 playwright-report/playwright.json)
// - NEODB_ALLURE_RESULTS 가 있을 때만(npm run trace:test — scripts/trace-runner.mjs playwrightRun) allure-playwright 를 더하고 결과 폴더를 그 값으로.
//   `npm run e2e` 직접 실행은 Allure 결과를 만들지 않는다. trace 첨부 형식은 trace:test · test:report 가 일반 zip 으로 바꾼다(F-069 — scripts/allure-trace-lib.mjs).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

/** @param {Record<string, string | undefined>} env */
export function playwrightReporters(env = process.env) {
  /** @type {Array<[string] | [string, Record<string, unknown>]>} */
  const reporters = [['list'], ['json', { outputFile: env.PLAYWRIGHT_JSON_OUTPUT_NAME || 'playwright-report/playwright.json' }]];
  if (env.NEODB_ALLURE_RESULTS) reporters.push(['allure-playwright', { resultsDir: env.NEODB_ALLURE_RESULTS }]);
  return reporters;
}

/**
 * ci:e2e 실행(NEODB_CI_RUN = 실행 ID)일 때 webServer 마다 줄 고유 DB 접속 이름(TP101B-04) — PGAPPNAME = '<실행 ID>-<서버 이름>'.
 * ci:e2e 가 /readyz 뒤 pg_stat_activity 에서 이 이름의 세션 DB 를 확인한다. ci:e2e 밖이면 undefined(설정 그대로).
 * @param {Record<string, string | undefined>} env @param {string} name
 */
export function ciServerEnv(env, name) {
  return env.NEODB_CI_RUN ? { PGAPPNAME: `${env.NEODB_CI_RUN}-${name}` } : undefined;
}

// ── collab 환경 변수 기본값(T-P2-G6E — F-574 · F-621 · F-616) ──
// collab이 필요한 E2E(s25 · s06 · s16 · model-history)는 API · 웹 · 시험 프로세스가 같은 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE을 받아야 한다.
// playwright.config.ts 가 .env 를 읽은 뒤 applyCollabEnv 를 부른다 — 값이 없을 때만 채우고, 실행 명령으로 준 값은 덮지 않는다.
// - 포트: .env 의 COLLAB_PORT · COLLAB_RPC_PORT(scripts/worktree-env.ps1 이 API_PORT + 2000 · + 3000 으로 배정). 없으면 같은 규칙으로 API_PORT(없으면 4310)에서.
// - COLLAB_RPC_URL: http://127.0.0.1:<COLLAB_RPC_PORT>. URL 만 주고 COLLAB_RPC_PORT 가 없으면 URL 의 포트를 쓴다.
// - COLLAB_RPC_SECRET_FILE: 없으면 <저장소>/test-results/collab-rpc-secret.key. 상대 경로는 저장소 기준 절대 경로로(F-616 — API 작업 폴더는 apps/api).
//   파일이 없으면 무작위 비밀을 만든다(값은 출력하지 않음). Playwright 가 시작 때 test-results 를 비우므로 작업자 프로세스가 설정을 다시 읽을 때 다시 만든다.
//   이름 끝 .key = vite 기본 server.fs.deny(`*.{crt,pem,key,p12,pfx,cer,der}`, vite 8.4.0)에 걸려 웹 개발 서버 /@fs/ 로 읽히지 않는다(TP2G6E-01).
//   사용자가 준 경로는 바꾸지 않고, 그 차단 규칙에 걸리지 않으면 경로만 담은 경고 한 줄을 낸다(값은 내지 않음).
// - collab 서버 자체는 시험 파일이 띄운다(webServer 에 넣지 않음 — s25 · s06 이 같은 포트로 직접 띄움).
export const COLLAB_PORT_OFFSET = 2000;
export const COLLAB_RPC_PORT_OFFSET = 3000;
export const COLLAB_SECRET_REL = 'test-results/collab-rpc-secret.key';

// vite 8.4.0 기본 server.fs.deny(node_modules/vite/dist/node/chunks/node.js serverConfigDefaults): .env · .env.* · *.{crt,pem,key,p12,pfx,cer,der} · .npmrc · .yarnrc.yml · **/.git/**
// (vite 는 '/' 없는 규칙에 **/ 를 붙여 picomatch dot · nocase 로 맞춘다 — 같은 판정을 scripts/test/collab-e2e-env.test.ts 가 vite fsDenyGlob 과 대조)
const VITE_DENY_BASE = /^(?:\.env|\.env\..*|.*\.(?:crt|pem|key|p12|pfx|cer|der)|\.npmrc|\.yarnrc\.yml)$/i;

/**
 * 웹 개발 서버(vite 기본 server.fs.deny)가 이 파일을 내주지 않는가 — 경고 판단용.
 * @param {string} file 절대 경로
 */
export function viteDeniesFile(file) {
  const parts = file.split(/[\\/]+/);
  return VITE_DENY_BASE.test(parts[parts.length - 1] ?? '') || parts.slice(0, -1).some((p) => p.toLowerCase() === '.git');
}

/**
 * 채울 collab 값 계산(부작용 없음) — 이미 있는 키는 결과에 넣지 않는다. 상대 경로 비밀 파일은 절대 경로로 바꾼 값을 돌려준다.
 * @param {Record<string, string | undefined>} env @param {string} root 저장소 루트(절대 경로)
 * @returns {Record<string, string>}
 */
export function collabEnvDefaults(env, root) {
  /** @type {Record<string, string>} */
  const out = {};
  const has = (/** @type {string} */ k) => typeof env[k] === 'string' && env[k].trim() !== '';
  const apiPort = Number(env.API_PORT || 4310);
  if (!has('COLLAB_PORT')) out.COLLAB_PORT = String(apiPort + COLLAB_PORT_OFFSET);
  let rpcPort = has('COLLAB_RPC_PORT') ? String(env.COLLAB_RPC_PORT).trim() : '';
  if (!rpcPort && has('COLLAB_RPC_URL')) {
    try { rpcPort = new URL(String(env.COLLAB_RPC_URL)).port; } catch { rpcPort = ''; }
  }
  if (!rpcPort) rpcPort = String(apiPort + COLLAB_RPC_PORT_OFFSET);
  if (!has('COLLAB_RPC_PORT')) out.COLLAB_RPC_PORT = rpcPort;
  if (!has('COLLAB_RPC_URL')) out.COLLAB_RPC_URL = `http://127.0.0.1:${rpcPort}`;
  const file = has('COLLAB_RPC_SECRET_FILE') ? String(env.COLLAB_RPC_SECRET_FILE).trim() : COLLAB_SECRET_REL;
  const abs = isAbsolute(file) ? file : resolve(root, file);
  if (abs !== env.COLLAB_RPC_SECRET_FILE) out.COLLAB_RPC_SECRET_FILE = abs;
  return out;
}

/**
 * 비밀 파일이 없거나 비었으면 무작위 비밀(48자 16진)로 만든다. 만들었으면 true. 값은 돌려주지도 출력하지도 않는다.
 * @param {string} file 절대 경로
 */
export function ensureCollabSecret(file) {
  try {
    if (existsSync(file) && readFileSync(file, 'utf8').trim() !== '') return false;
  } catch { /* 읽을 수 없으면 새로 쓴다 */ }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  return true;
}

/**
 * env 에 collab 기본값을 채우고(있는 값은 그대로) 비밀 파일을 준비한다. 바꾼 키 목록을 돌려준다.
 * 사용자가 준 비밀 파일이 vite 기본 차단에 걸리지 않으면 warn 으로 경로만 알린다(TP2G6E-01).
 * @param {Record<string, string | undefined>} env @param {string} root @param {(m: string) => void} [warn]
 */
export function applyCollabEnv(env, root, warn = (m) => console.warn(m)) {
  const given = typeof env.COLLAB_RPC_SECRET_FILE === 'string' && env.COLLAB_RPC_SECRET_FILE.trim() !== '';
  const add = collabEnvDefaults(env, root);
  Object.assign(env, add);
  const file = /** @type {string} */ (env.COLLAB_RPC_SECRET_FILE);
  if (given && !viteDeniesFile(file)) warn(`[e2e] 경고: COLLAB_RPC_SECRET_FILE(${file})이 웹 개발 서버 기본 차단(.key · .pem · .env.* 등)에 걸리지 않습니다 — /@fs/ 로 읽힐 수 있으니 이름 끝을 .key 로 바꾸세요`);
  ensureCollabSecret(file);
  return Object.keys(add);
}

/**
 * webServer(api · web)에 넘길 env — ciServerEnv 값에 collab 값을 더한다.
 * @param {Record<string, string | undefined>} env @param {string} name
 */
export function serverEnv(env, name) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const k of ['COLLAB_PORT', 'COLLAB_RPC_PORT', 'COLLAB_RPC_URL', 'COLLAB_RPC_SECRET_FILE']) if (env[k]) out[k] = /** @type {string} */ (env[k]);
  return { ...out, ...(ciServerEnv(env, name) ?? {}) };
}
