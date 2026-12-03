// main 전용 관문 DB 준비 — 판정 함수와 실행 순서 (T-P1-11a, docs/impl/03-test-plan.md §2 G6 ① · §4 main 관문)
// 진입점은 scripts/e2e-db-prepare.mjs(실제 git · docker · npm). 여기 함수는 명령 실행기를 받아서 단위 시험할 수 있게 한다.
// 안전장치(판정 순서): 인자 → --dry-run(할 일만 출력, git 밖의 명령 없음 — worktree 에서도 출력하고 실제 실행은 거부된다고 알림)
//   → worktree 거부(git-dir ≠ git-common-dir) → 개발 컨테이너 확인 → 실행. 만들거나 지우는 DB 는 허용 목록(neodb_gate · neodb_gate_tpl)만.
// 개발 DB 'neodb' · worktree DB(neodb_<작업>_<해시>)는 이름부터 거부한다. 비밀번호가 든 주소는 출력하지 않고 DB 이름만 찍는다.
import { parseEnv } from 'node:util';
import path from 'node:path';

export const GATE_DB = 'neodb_gate';
export const GATE_TEMPLATE_DB = 'neodb_gate_tpl';
export const ALLOWED_DBS = [GATE_DB, GATE_TEMPLATE_DB];
export const CONTAINER = 'neodb-dev-postgres'; // scripts/worktree-env.ps1 과 같은 개발 컨테이너 · 슈퍼유저
export const PG_SUPERUSER = 'neodb';
export const DB_OWNER = 'neodb_owner';
const URL_KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL'];

export const USAGE = [
  '사용법: npm run e2e:db:prepare [-- --dry-run] [-- --write-env]',
  '  main 체크아웃에서만 — 관문 DB neodb_gate 와 그 TEMPLATE neodb_gate_tpl 을 새로 만든다(마이그레이션 · 시드 · 시험 계정).',
  '  --dry-run   할 일만 출력(DB · Docker 를 건드리지 않음)',
  '  --write-env .env 를 백업한 뒤 DATABASE_URL · DATABASE_OWNER_URL 의 DB 이름만 neodb_gate 로 바꾼다(기본: 안내만 출력)',
].join('\n');

export function parseArgs(argv) {
  const o = { dryRun: false, writeEnv: false, help: false };
  for (const a of argv) {
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--write-env') o.writeEnv = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  return o;
}

const norm = (p, cwd, platform) => {
  const s = path.resolve(cwd, p).replace(/\\/g, '/').replace(/\/+$/, '');
  return platform === 'win32' ? s.toLowerCase() : s;
};
/** git rev-parse 의 --git-dir 와 --git-common-dir 이 다르면 worktree(main 체크아웃이면 둘이 같다). */
export function isWorktree({ gitDir, commonDir, cwd, platform = process.platform }) {
  return norm(gitDir, cwd, platform) !== norm(commonDir, cwd, platform);
}

export function assertAllowedDb(name) {
  if (typeof name !== 'string' || !ALLOWED_DBS.includes(name)) {
    throw new Error(`허용하지 않는 DB 이름: ${JSON.stringify(name)} — 관문 DB(${ALLOWED_DBS.join(' · ')})만 만들거나 지운다`);
  }
  return name;
}

/** postgres 주소의 DB 이름(경로)만 바꾼다 — 계정 · 비밀번호 · 호스트 · 포트 · 질의 문자열은 글자 그대로. */
export function replaceDbName(url, db) {
  assertAllowedDb(db);
  const m = /^(postgres(?:ql)?:\/\/[^/?#]+\/)([^?#]*)(.*)$/s.exec(String(url ?? ''));
  if (!m) throw new Error('postgres://…/<DB> 형식의 주소가 아니다');
  return `${m[1]}${db}${m[3]}`;
}

/** .env 글에서 두 주소 줄의 DB 이름만 바꾼다. 다른 줄 · 줄바꿈은 그대로. */
export function rewriteEnvText(text, db) {
  assertAllowedDb(db);
  const changed = [];
  const out = text.replace(/^(DATABASE_URL|DATABASE_OWNER_URL)=(.*?)(\r?)$/gm, (_all, key, value, cr) => {
    changed.push(key);
    return `${key}=${replaceDbName(value, db)}${cr}`;
  });
  for (const k of URL_KEYS) if (!changed.includes(k)) throw new Error(`.env 에 ${k} 줄이 없다`);
  return { text: out, changed };
}

/** 두 주소의 DB 이름만 바꾼 환경 복사본(원래 환경은 그대로). */
export function envWithDb(env, db) {
  const out = { ...env };
  for (const k of URL_KEYS) {
    if (!env[k]) throw new Error(`${k} 가 없다 — main 의 .env 에 두 주소(DATABASE_URL · DATABASE_OWNER_URL)를 먼저 맞춘다(.env.example 참고)`);
    out[k] = replaceDbName(env[k], db);
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export function backupName(d) {
  return `.env.gate-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

const q = (db) => `"${assertAllowedDb(db)}"`;
/** 할 일 목록 — 실행 · --dry-run 이 같은 목록을 쓴다. */
export function buildSteps(tpl = GATE_TEMPLATE_DB, gate = GATE_DB) {
  return [
    { id: 'container', title: `개발 컨테이너 ${CONTAINER} 실행 중인지 확인`, kind: 'container' },
    { id: 'drop-template', title: `TEMPLATE ${tpl} 이 있으면 표시를 풀고 지운다(DROP DATABASE … WITH (FORCE))`, kind: 'drop-template', db: tpl },
    { id: 'create-template', title: `TEMPLATE ${tpl} 을 ${DB_OWNER} 소유로 만든다`, kind: 'sql', sql: `CREATE DATABASE ${q(tpl)} OWNER ${DB_OWNER}` },
    { id: 'db-sql-template', title: `${tpl} 에 infra/postgres/initdb/20-database.sql 적용(슈퍼유저 psql)`, kind: 'sql-file', db: tpl },
    { id: 'migrate', title: `npm run db:migrate (두 주소의 DB 이름 = ${tpl})`, kind: 'npm', script: 'db:migrate', db: tpl },
    { id: 'seed', title: `npm run db:seed (DB = ${tpl})`, kind: 'npm', script: 'db:seed', db: tpl },
    { id: 'seed-test', title: `npm run db:seed:test (DB = ${tpl} — 시험 계정)`, kind: 'npm', script: 'db:seed:test', db: tpl },
    { id: 'mark-template', title: `${tpl} 을 TEMPLATE 으로 표시(IS_TEMPLATE true)`, kind: 'sql', sql: `ALTER DATABASE ${q(tpl)} IS_TEMPLATE true` },
    { id: 'drop-gate', title: `관문 DB ${gate} 가 있으면 지운다`, kind: 'sql', sql: `DROP DATABASE IF EXISTS ${q(gate)} WITH (FORCE)` },
    { id: 'create-gate', title: `관문 DB ${gate} 를 ${tpl} 에서 복제`, kind: 'sql', sql: `CREATE DATABASE ${q(gate)} TEMPLATE ${q(tpl)} OWNER ${DB_OWNER}` },
    // DB 단위 권한(CONNECT 등)은 TEMPLATE 복제로 따라오지 않는다 — 같은 SQL 을 관문 DB 에도
    { id: 'db-sql-gate', title: `${gate} 에 20-database.sql 적용(DB 접속 권한 — 복제로 따라오지 않음)`, kind: 'sql-file', db: gate },
  ];
}

const psqlArgs = (db, extra) => ['exec', '-e', 'PGOPTIONS=-c client_min_messages=warning', CONTAINER, 'psql', '-X', '-U', PG_SUPERUSER, '-d', db, '-q', '-v', 'ON_ERROR_STOP=1', ...extra];

/**
 * 실행. deps = { cwd, env, exec(cmd, args, { env }) → { code, stdout, stderr }, readFile, writeFile, log, error, now, sqlFile }.
 * 종료 코드: 0 성공 · 1 실행 실패 · 2 인자 · worktree 거부.
 */
export async function runPrepare(argv, deps) {
  const { cwd, exec, log, error } = deps;
  let args;
  try { args = parseArgs(argv); } catch (e) { error(`${e.message}\n${USAGE}`); return 2; }
  if (args.help) { log(USAGE); return 0; }

  const g = exec('git', ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], {});
  const [gitDir, commonDir] = (g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !gitDir || !commonDir) { error(`git 체크아웃 판정 실패(git rev-parse 종료 코드 ${g.code}) — 실행하지 않는다. ${g.stderr ?? ''}`.trim()); return 2; }
  const worktree = isWorktree({ gitDir, commonDir, cwd });
  const steps = buildSteps();

  if (args.dryRun) {
    log('e2e:db:prepare --dry-run — 할 일만 출력한다(DB · Docker 를 건드리지 않음)');
    if (worktree) log('  이 체크아웃은 worktree 다 — 실제 실행은 거부된다(main 체크아웃에서만).');
    steps.forEach((s, i) => log(`  ${i + 1}. ${s.title}${s.sql ? `\n       SQL: ${s.sql}` : ''}`));
    log(args.writeEnv
      ? `  ${steps.length + 1}. .env 를 ${backupName(deps.now())} 로 백업한 뒤 DATABASE_URL · DATABASE_OWNER_URL 의 DB 이름만 ${GATE_DB} 로`
      : `  ${steps.length + 1}. .env 는 그대로 — 끝에 두 주소를 ${GATE_DB} 로 바꾸라는 안내만`);
    return 0;
  }
  if (worktree) {
    error(`e2e:db:prepare 는 main 체크아웃에서만 실행한다 — 지금은 worktree(${gitDir}). worktree DB 는 scripts/worktree-env.ps1 이 맡는다. 아무것도 바꾸지 않았다.`);
    return 2;
  }

  // 주소: 프로세스 환경이 .env 보다 우선(packages/db 의 node --env-file-if-exists 와 같은 규칙)
  const envPath = path.join(cwd, '.env');
  let envText = null;
  try { envText = deps.readFile(envPath); } catch { envText = null; }
  const fileEnv = envText ? parseEnv(envText) : {};
  const baseEnv = { ...fileEnv, ...deps.env };
  if (args.writeEnv && envText === null) { error('.env 가 없어 --write-env 로 바꿀 수 없다 — .env.example 을 복사해 두 주소를 맞춘다. 아무것도 만들지 않았다.'); return 1; }
  let tplEnv;
  try { tplEnv = envWithDb(baseEnv, GATE_TEMPLATE_DB); } catch (e) { error(e.message); return 1; }

  const fail = (s, r) => { error(`실패: ${s.title} (종료 코드 ${r.code})${r.stderr ? ` — ${String(r.stderr).trim()}` : ''}`); return 1; };
  for (const [i, s] of steps.entries()) {
    log(`[${i + 1}/${steps.length}] ${s.title}`);
    if (s.kind === 'container') {
      const r = exec('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], {});
      if (r.code !== 0 || String(r.stdout).trim() !== 'true') {
        error(`개발 컨테이너 ${CONTAINER} 가 실행 중이 아니다 — main 에서 npm run db:up 뒤 다시 실행한다. 아무것도 만들지 않았다.`);
        return 1;
      }
    } else if (s.kind === 'drop-template') {
      const r = exec('docker', psqlArgs('postgres', ['-tA', '-c', `SELECT 1 FROM pg_database WHERE datname = '${assertAllowedDb(s.db)}'`]), {});
      if (r.code !== 0) return fail(s, r);
      if (String(r.stdout).trim() === '1') {
        const a = exec('docker', psqlArgs('postgres', ['-c', `ALTER DATABASE ${q(s.db)} IS_TEMPLATE false`]), {});
        if (a.code !== 0) return fail(s, a);
      }
      const d = exec('docker', psqlArgs('postgres', ['-c', `DROP DATABASE IF EXISTS ${q(s.db)} WITH (FORCE)`]), {});
      if (d.code !== 0) return fail(s, d);
    } else if (s.kind === 'sql') {
      const r = exec('docker', psqlArgs('postgres', ['-c', s.sql]), {});
      if (r.code !== 0) return fail(s, r);
    } else if (s.kind === 'sql-file') {
      const dst = `/tmp/neodb-gate-20-database-${assertAllowedDb(s.db)}.sql`;
      const c = exec('docker', ['cp', deps.sqlFile, `${CONTAINER}:${dst}`], {});
      if (c.code !== 0) return fail(s, c);
      const r = exec('docker', psqlArgs(s.db, ['-f', dst]), {});
      exec('docker', ['exec', CONTAINER, 'rm', '-f', dst], {});
      if (r.code !== 0) return fail(s, r);
    } else {
      const r = exec('npm', ['run', s.script], { env: tplEnv });
      if (r.code !== 0) return fail(s, r);
    }
  }

  log(`접속 DB: ${GATE_DB} (TEMPLATE ${GATE_TEMPLATE_DB}) — DATABASE_URL · DATABASE_OWNER_URL`);
  if (args.writeEnv) {
    const backup = backupName(deps.now());
    deps.writeFile(path.join(cwd, backup), envText);
    deps.writeFile(envPath, rewriteEnvText(envText, GATE_DB).text);
    log(`.env 를 ${backup} 로 백업하고 두 주소의 DB 이름을 ${GATE_DB} 로 바꿨다.`);
  } else {
    log(`.env 의 DATABASE_URL · DATABASE_OWNER_URL 을 ${GATE_DB} 로 바꾼 뒤 관문 시험을 돌린다(직접 고치거나 --write-env). 지금 .env 는 바꾸지 않았다.`);
  }
  return 0;
}
