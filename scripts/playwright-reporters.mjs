// Playwright 보고기 목록 — playwright.config.ts 가 쓴다(T-P1-11c, 시험 계획 §6-1). 설정 파일에서 떼어 단위 시험한다(scripts/test/trace-playwright.test.ts).
// - 늘: list + json(출력 = PLAYWRIGHT_JSON_OUTPUT_NAME, 없으면 저장소 제외 경로 playwright-report/playwright.json)
// - NEODB_ALLURE_RESULTS 가 있을 때만(npm run trace:test — scripts/trace-runner.mjs playwrightRun) allure-playwright 를 더하고 결과 폴더를 그 값으로.
//   `npm run e2e` 직접 실행은 Allure 결과를 만들지 않는다. trace 첨부 형식은 trace:test · test:report 가 일반 zip 으로 바꾼다(F-069 — scripts/allure-trace-lib.mjs).
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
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
export function ensureCollabSecret(file, { restrict = restrictToOwner } = {}) {
  try {
    if (existsSync(file) && readFileSync(file, 'utf8').trim() !== '') return false;
  } catch { /* 읽을 수 없으면 새로 쓴다 */ }
  mkdirSync(dirname(file), { recursive: true });
  // F-630(TP2G6E-02): writeFileSync 의 mode 는 새 파일에만 적용되고 Windows 에서는 ACL 이 아니다 —
  // 빈 파일을 먼저 두고(있으면 비움) 소유 계정만 읽게 좁힌 **뒤에** 비밀을 쓴다. 좁히지 못하면 쓰지 않고 멈춘다.
  writeFileSync(file, '', { mode: 0o600 });
  try {
    restrict(file);
  } catch (e) {
    throw new Error(`collab 비밀 파일 권한을 소유 계정으로 좁히지 못해 비밀을 쓰지 않았습니다: ${file} — ${e instanceof Error ? e.message : String(e)}`);
  }
  writeFileSync(file, `${randomBytes(24).toString('hex')}\n`);
  return true;
}

/**
 * 파일을 지금 계정만 읽고 쓰게 좁힌다 — POSIX 는 0600, Windows 는 상속을 끊고 지금 계정에만 모든 권한(icacls).
 * @param {string} file
 */
export function restrictToOwner(file) {
  if (process.platform !== 'win32') {
    chmodSync(file, 0o600);
    return;
  }
  const user = process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\${userInfo().username}` : userInfo().username;
  const r = spawnSync('icacls', [file, '/inheritance:r', '/grant:r', `${user}:F`], { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`icacls 실패(${r.error?.message ?? `종료 코드 ${r.status}`}) ${String(r.stderr || r.stdout || '').trim()}`);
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
export function serverEnv(env, name, root = REPO_ROOT) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const k of ['COLLAB_PORT', 'COLLAB_RPC_PORT', 'COLLAB_RPC_URL', 'COLLAB_RPC_SECRET_FILE']) if (env[k]) out[k] = /** @type {string} */ (env[k]);
  return { ...out, ...(name === 'api' ? mockIdpServerEnv(env, root) : {}), ...(ciServerEnv(env, name) ?? {}) };
}

// 저장소 루트 — playwright.config.ts가 이 파일을 CommonJS로 바꿔 읽어 import.meta를 쓸 수 없다(__dirname이 있다). 없으면(ESM 직접 실행) 작업 폴더
const REPO_ROOT = typeof __dirname === 'string' ? resolve(__dirname, '..') : process.cwd();

/**
 * 드라이브 없는 POSIX 절대 경로(F-1434) — 비밀 참조 범위 검사(domain secretsDirFromEnv · normalizeAbsPath)는 `/`로 시작하는 경로만 받는다.
 * Windows 경로(`C:\…`)는 저장소(root)와 **같은 드라이브**일 때만 드라이브를 떼고 `/`로 바꾼다(API 프로세스는 저장소 안에서 돌아 같은 드라이브로 푼다).
 * 다른 드라이브 · 상대 경로 · UNC(`\\server\…`)는 null.
 * @param {string} p @param {string} root
 */
export function posixNoDrive(p, root) {
  if (p.startsWith('\\\\') || p.startsWith('//')) return null;
  const drive = /^([A-Za-z]):[\\/]/.exec(p);
  if (drive) {
    const rootDrive = /^([A-Za-z]):/.exec(root);
    if (!rootDrive || rootDrive[1].toLowerCase() !== drive[1].toLowerCase()) return null;
    return p.slice(2).replace(/\\/g, '/');
  }
  return p.startsWith('/') ? p : null;
}

/**
 * posixNoDrive가 null인 이유(F-1501 진단 문구). @param {string} what @param {string} p @param {string} root
 */
function unreachableWhy(what, p, root) {
  if (p.startsWith('\\\\') || p.startsWith('//')) return `${what}가 UNC 경로라 드라이브 없는 POSIX 경로로 바꿀 수 없습니다`;
  const drive = /^([A-Za-z]):[\\/]/.exec(p);
  const rootDrive = /^([A-Za-z]):/.exec(root);
  if (drive) return `${what}가 다른 드라이브(저장소 ${rootDrive ? `${rootDrive[1].toUpperCase()}:` : root})라 API 작업 폴더 기준으로 풀리지 않습니다`;
  return `${what}가 절대 경로가 아닙니다`;
}

/**
 * 시험 API(webServer api)에 줄 모의 IdP SAML 값(T-P4-G6S3 · D-156) — 관문(main .env에 SSO 값 없음)에서도 SSO 시험이 인증 방식을 저장할 수 있게.
 * NEODB_SECRETS_DIR가 이미 있으면(.env · 실행 명령 — 사람이 정한 값) 아무것도 넣지 않는다. 다른 칸도 있는 값은 덮지 않는다.
 * 비밀 폴더 = MOCK_IDP_DATA_DIR(없으면 <저장소>/infra/data/mock-idp — 모의 IdP compose가 처음 시작할 때 인증서를 만드는 곳), 드라이브 없는 POSIX 경로.
 * 값은 e2e/fixtures/mock-idp.ts mockIdpSsoEnv('saml')과 같다. 보안 검사(비밀 참조 범위)는 그대로 — 범위 안 경로를 줄 뿐이다. 운영 설정과 무관(시험 webServer만).
 * 드라이브 없는 경로로 바꿀 수 없으면(다른 드라이브 · UNC · 상대 경로) 값을 넣지 않고 warn으로 이유 · 고칠 방법을 한 번 알린다(F-1501 — 조용히 생략하지 않는다).
 * @param {Record<string, string | undefined>} env @param {string} root @param {(m: string) => void} [warn]
 * @returns {Record<string, string>}
 */
export function mockIdpServerEnv(env, root, warn = (m) => console.warn(m)) {
  if (env.NEODB_SECRETS_DIR) return {};
  const rootP = posixNoDrive(root, root);
  const given = env.MOCK_IDP_DATA_DIR;
  const dir = given ? posixNoDrive(given, root) : rootP && `${rootP.replace(/\/+$/, '')}/infra/data/mock-idp`;
  if (!dir) {
    warn(`[e2e] 경고: ${unreachableWhy(given ? `MOCK_IDP_DATA_DIR(${given})` : `저장소(${root})`, given ?? root, root)} — 시험 API에 모의 IdP SSO 값을 넣지 않습니다. SSO 시험은 인증 방식 저장(409)에서 실패하니 저장소와 같은 드라이브 절대 경로로 MOCK_IDP_DATA_DIR를 두거나 NEODB_SECRETS_DIR · NEODB_SSO_* 를 직접 주세요`);
    return {};
  }
  const base = (env.MOCK_IDP_URL || 'https://localhost:18443').replace(/\/+$/, '');
  const d = dir.replace(/\/+$/, '');
  /** @type {Record<string, string>} */
  const want = {
    NEODB_SSO_IDP_CERT_FILE: `${d}/saml-idp.pem`, NEODB_SSO_ISSUER: `${base}/saml/metadata`, NEODB_SSO_SP_ENTITY_ID: 'urn:neodb:dev:sp',
    NEODB_SSO_ID_CLAIM: 'uid', NODE_EXTRA_CA_CERTS: `${d}/tls-ca.pem`,
  };
  /** @type {Record<string, string>} */
  const out = { NEODB_SECRETS_DIR: d };
  for (const [k, v] of Object.entries(want)) if (!env[k]) out[k] = v;
  return out;
}
