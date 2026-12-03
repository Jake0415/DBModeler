#!/usr/bin/env node
// npm run e2e:install — 고정 판(@playwright/test)의 실행 파일로 Chromium 만 설치한다 (T-P1-11a).
// 캐시 위치는 PLAYWRIGHT_BROWSERS_PATH 를 그대로 따른다(없으면 Playwright 기본 위치) — 오프라인 설치 묶음(T-P1-15)이
// 이 변수로 미리 받은 브라우저 폴더를 가리킬 수 있다. 실패하면 이유 한 줄과 함께 0 이 아닌 종료 코드로 끝난다.
// (루트 node_modules/.bin/playwright 대신 @playwright/test 의 cli.js 를 직접 부른다 — @playwright/cli 가 끌어온 alpha 판과 섞이지 않게)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLAYWRIGHT_CLI = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');

export function installFailureMessage(code, env) {
  const where = env.PLAYWRIGHT_BROWSERS_PATH ? `PLAYWRIGHT_BROWSERS_PATH=${env.PLAYWRIGHT_BROWSERS_PATH}` : 'Playwright 기본 위치(PLAYWRIGHT_BROWSERS_PATH 없음)';
  return `Chromium 설치 실패(종료 코드 ${code}) — 망 연결 · 프록시(HTTPS_PROXY)를 확인하거나, 오프라인이면 PLAYWRIGHT_BROWSERS_PATH 를 미리 받은 브라우저 폴더로 지정한다. 지금 캐시: ${where}`;
}

/** deps = { env, spawn(args, env) → 종료 코드 | null, error }. */
export function runInstall({ env, spawn, error }) {
  const code = spawn([PLAYWRIGHT_CLI, 'install', 'chromium'], env);
  if (code === 0) return 0;
  const c = typeof code === 'number' && code > 0 ? code : 1;
  error(installFailureMessage(c, env));
  return c;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runInstall({
    env: process.env,
    spawn: (args, env) => spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' }).status,
    error: (s) => console.error(s),
  });
}
