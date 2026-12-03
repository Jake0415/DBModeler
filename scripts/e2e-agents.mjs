#!/usr/bin/env node
// npm run e2e:agents [-- --check] — Playwright Test Agents 정의 다시 만들기 · 검사 (T-P1-11a)
// ※ Playwright 판을 올리면 이 스크립트(인자 없음)로 정의를 다시 만들고, --check 가 통과하는지 확인한 뒤 커밋한다.
// 판정 · 후처리는 scripts/e2e-agents-lib.mjs(단위 시험). init-agents 는 고정 판(@playwright/test cli.js)으로 돌린다.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { runAgents } from './e2e-agents-lib.mjs';
import { PLAYWRIGHT_CLI } from './e2e-install.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const abs = (p) => path.join(root, p);

process.exitCode = runAgents(process.argv.slice(2), {
  env: process.env,
  read: (p) => (existsSync(abs(p)) ? readFileSync(abs(p), 'utf8') : null),
  write: (p, s) => { mkdirSync(path.dirname(abs(p)), { recursive: true }); writeFileSync(abs(p), s); },
  remove: (p) => rmSync(abs(p), { force: true }),
  run: (args, env) => spawnSync(process.execPath, [PLAYWRIGHT_CLI, ...args], { cwd: root, env, stdio: 'inherit' }).status ?? -1,
  log: (s) => console.log(s),
  error: (s) => console.error(s),
});
