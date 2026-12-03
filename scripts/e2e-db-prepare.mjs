#!/usr/bin/env node
// npm run e2e:db:prepare — main 전용 관문 DB(neodb_gate)와 TEMPLATE(neodb_gate_tpl) 준비 (T-P1-11a).
// 판정 · 순서는 scripts/e2e-db-prepare-lib.mjs(단위 시험). 여기서는 실제 git · docker · npm 만 잇는다.
// worktree 에서는 거부한다(worktree DB 는 scripts/worktree-env.ps1). --dry-run 은 어디서든 할 일만 출력한다.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { runPrepare } from './e2e-db-prepare-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// npm 은 Windows 에서 npm.cmd 라 셸로 부른다(인자는 이 파일의 고정 값뿐). 출력은 그대로 보이고, git · docker 의 짧은 결과만 받는다.
const exec = (cmd, args, { env } = {}) => {
  const npm = cmd === 'npm';
  const r = spawnSync(cmd, args, { cwd: root, env: env ?? process.env, encoding: 'utf8', shell: npm && process.platform === 'win32', stdio: npm ? 'inherit' : 'pipe' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? r.error.message : '') };
};

process.exitCode = await runPrepare(process.argv.slice(2), {
  cwd: root,
  env: process.env,
  exec,
  readFile: (p) => readFileSync(p, 'utf8'),
  writeFile: (p, s) => writeFileSync(p, s),
  log: (s) => console.log(s),
  error: (s) => console.error(s),
  now: () => new Date(),
  sqlFile: path.join(root, 'infra', 'postgres', 'initdb', '20-database.sql'),
});
