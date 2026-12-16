// main 전용 관문 DB 준비 — 판정 함수와 실행 순서 (T-P1-11a, docs/impl/03-test-plan.md §2 G6 ① · §4 main 관문)
// 진입점은 scripts/e2e-db-prepare.mjs(실제 git · docker · npm). 여기 함수는 명령 실행기를 받아서 단위 시험할 수 있게 한다.
// 안전장치(판정 순서): 인자 → 실행 허용 판정(GIT_* 를 지운 환경으로 스크립트 위치에서 git — 기본 체크아웃 · main 브랜치, 리뷰 TP111A-01)
//   → --dry-run(할 일 + 판정 결과만 출력, git 밖의 명령 없음 — 어디서나 출력하고 거부될 때는 그 이유를 적는다) → 거부면 종료 2
//   → 주소 준비 · --write-env 변환 검증(TP111A-04) → 개발 컨테이너 확인 → 접속 대상 확인(호스트 · 게시 포트 · 사용자 · DB, TP111A-02) → 실행.
// 첫 DB 변경(docker exec SQL)은 위 확인이 모두 끝난 뒤에만. 만들거나 지우는 DB 는 허용 목록(neodb_gate · neodb_gate_tpl)만 —
// 개발 DB 'neodb' · worktree DB(neodb_<작업>_<해시>)는 이름부터 거부한다. 비밀번호가 든 주소는 출력하지 않고, 명령 출력은 가린 뒤 보인다(TP111A-03).
// F-184(T-P1-11c): 게시 주소+포트 함께 대조 · db:seed:test 대상 조건 사전 검사 · 여러 줄 · 색 코드 출력 가림(못 가리면 그 줄 생략) · 백업 뒤 교체 직전 .env 재확인.
// T-P1-13s: neodb_gate 복제 직후 시험 계정 중 임시 비밀번호 계정(tdatmp)만 기한을 지금 + TEMP_PASSWORD_HOURS 로 새로 고친다(tempPwRefreshSql — 시험 DB 이름만).
// 종료 코드: 0 성공 · 2 인자 · 실행 거부(아무것도 바꾸지 않음) · 1 실행 실패(npm 단계 실패는 그 명령의 종료 코드 — 단 2 는 거부 전용이라 1).
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GATE_DB = 'neodb_gate';
export const GATE_TEMPLATE_DB = 'neodb_gate_tpl';
export const ALLOWED_DBS = [GATE_DB, GATE_TEMPLATE_DB];
export const CONTAINER = 'neodb-dev-postgres'; // scripts/worktree-env.ps1 과 같은 개발 컨테이너 · 슈퍼유저
export const PG_SUPERUSER = 'neodb';
export const DB_OWNER = 'neodb_owner';
export const MAIN_REF = 'refs/heads/main';
/** 주소마다 붙어야 할 DB 역할(docs/arch/02-dev-setup.md — 앱 neodb_app · 소유 neodb_owner) */
export const DB_USERS = { DATABASE_URL: 'neodb_app', DATABASE_OWNER_URL: DB_OWNER };
export const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];
const URL_KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL'];

// ── 시험 DB 임시 비밀번호 기한 새로 고침(T-P1-13s) ─────────────────────────────────────────────
// TEMPLATE(시드 시각 기준 24시간)에서 복제한 DB 는 스냅샷 하루 뒤부터 tdatmp 로그인이 401 이다 — 복제 직후 기한만 지금 기준으로 다시.
// 시험 DB 전용: 대상은 neodb_<소문자 · 숫자 · _>(개발 DB neodb · TEMPLATE _tpl 거부) · 시드가 만든 시험 계정(메일 @test.localhost)
// 중 정의(@neodb/domain TEST_ACCOUNTS)에서 pwTemp 인 계정 · 지금 임시 비밀번호 상태인 행의 pw_temp_until 한 열만. 보안 약화 아님(운영 경로 없음).
export const TEST_MAIL_DOMAIN = '@test.localhost'; // packages/db/src/test-accounts.ts 와 같은 시드 계정 표시
const TEST_DB_RE = /^neodb_[a-z0-9_]+$/;
const TEST_ID_RE = /^[a-z][a-z0-9]{1,19}$/;
const TEMP_HOURS_MAX = 24 * 30;
const LIB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 기한 새로 고침 계획 — 시험 계정 정의 · 임시 비밀번호 기한을 이 체크아웃의 @neodb/domain 소스에서 읽는다(빌드 불필요).
 * 따로 띄운 node(26 — 타입 지우기)로 읽는다: Playwright fixture 안에서는 변환기가 .ts 동적 import 를 CommonJS 로 바꿔 실패한다.
 */
export async function loadTempPwPlan(root = LIB_ROOT, run = spawnSync) {
  const src = (f) => pathToFileURL(path.join(root, 'packages', 'domain', 'src', f)).href;
  const code = [
    `const { TEST_ACCOUNTS } = await import(${JSON.stringify(src('test-accounts.ts'))});`,
    `const { TEMP_PASSWORD_HOURS } = await import(${JSON.stringify(src('password.ts'))});`,
    'process.stdout.write(JSON.stringify({ ids: TEST_ACCOUNTS.filter((a) => a.pwTemp).map((a) => a.id), hours: TEMP_PASSWORD_HOURS }));',
  ].join(';');
  const r = run(process.execPath, ['--input-type=module', '--no-warnings', '-e', code], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (r.error || r.status !== 0) throw new Error(`node 종료 코드 ${r.status ?? '-'}${r.error ? ` · ${r.error.message}` : ''}${r.stderr ? ` — ${String(r.stderr).trim().split(/\r?\n/)[0]}` : ''}`);
  return JSON.parse(String(r.stdout));
}

/** 시험 DB 의 임시 비밀번호 기한 새로 고침 SQL(바뀐 ID 를 RETURNING) — 시험 DB 이름 · 계획이 아니면 던진다 */
export function tempPwRefreshSql(db, plan) {
  if (typeof db !== 'string' || !TEST_DB_RE.test(db) || db.endsWith('_tpl')) throw new Error(`임시 비밀번호 기한 새로 고침은 시험 DB(neodb_*)만 — 대상 ${JSON.stringify(String(db ?? '')).slice(0, 80)} 거부(개발 DB neodb · TEMPLATE 은 건드리지 않는다)`);
  const ids = plan?.ids;
  const hours = plan?.hours;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !TEST_ID_RE.test(id))) throw new Error('임시 비밀번호 기한 새로 고침 계획이 잘못됐다 — 시험 계정 ID 목록');
  if (!Number.isInteger(hours) || hours < 1 || hours > TEMP_HOURS_MAX) throw new Error(`임시 비밀번호 기한 새로 고침 계획이 잘못됐다 — 기한(시간) ${String(hours)}`);
  return `UPDATE iam.users SET pw_temp_until = clock_timestamp() + make_interval(hours => ${hours}) WHERE id IN (${ids.map((id) => `'${id}'`).join(', ')}) AND pw_temp AND lower(mail) LIKE '%${TEST_MAIL_DOMAIN}' RETURNING id`;
}

/** 새로 고침 실행(슈퍼유저 psql -tA) — { ok, r, refreshed, missing }. 정의보다 적게 바뀌면 missing(TEMPLATE 에서 이미 바꾼 계정) */
export function runTempPwRefresh(exec, db, plan) {
  const r = exec('docker', psqlArgs(db, ['-tA', '-c', tempPwRefreshSql(db, plan)]), {});
  if (r.code !== 0) return { ok: false, r };
  const refreshed = String(r.stdout ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return { ok: true, r, refreshed, missing: plan.ids.filter((id) => !refreshed.includes(id)) };
}

/** 새로 고침 결과 줄 — reset · prepare 가 같은 글 */
export function tempPwRefreshLines(db, plan, res) {
  const lines = { log: [`  임시 비밀번호 기한 새로 고침: ${res.refreshed.join(', ') || '(없음)'} (${plan.hours}시간, 시험 DB ${db})`], error: [] };
  if (res.missing.length) lines.error.push(`  경고: 임시 비밀번호 상태가 아닌 시험 계정: ${res.missing.join(', ')} — TEMPLATE 을 만들 때 이미 바꾼 것. 시드부터 다시(worktree-env.ps1 -Seed -TestAccounts 뒤 --snapshot)`);
  return lines;
}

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

/** git 을 부를 환경 — 상속된 GIT_*(GIT_DIR · GIT_WORK_TREE · GIT_COMMON_DIR · GIT_CONFIG_* …)를 모두 지운다. */
export function gitEnv(env) {
  return Object.fromEntries(Object.entries(env ?? {}).filter(([k]) => !/^GIT_/i.test(k)));
}

/**
 * 실행 허용 판정(TP111A-01) — ① GIT_* 를 지운 환경으로 스크립트 위치에서(-C) git 을 부르고 ② 스크립트 실제 경로가 기본 체크아웃
 * (git-dir = git-common-dir = <최상위>/.git, worktree 아님)의 최상위이며 ③ 현재 브랜치가 main 이어야 한다. 셋 다 맞아야 ok.
 */
export function judgeCheckout({ exec, env, scriptRoot, realpath = (p) => p, platform = process.platform }) {
  const genv = gitEnv(env);
  const real = (p) => norm(realpath(p), scriptRoot, platform);
  const g = exec('git', ['-C', scriptRoot, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'], { env: genv });
  const [top, gitDir, commonDir] = (g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !top || !gitDir || !commonDir) return { ok: false, reasons: [`git 판정 실패(rev-parse 종료 코드 ${g.code})`] };
  const reasons = [];
  if (real(gitDir) !== real(commonDir)) reasons.push(`worktree 다(${gitDir})`);
  else if (real(gitDir) !== real(path.join(top, '.git'))) reasons.push('기본 체크아웃이 아니다(.git 이 최상위 폴더 안에 없다)');
  if (real(top) !== real(scriptRoot)) reasons.push(`스크립트가 체크아웃 최상위(${top})에 있지 않다`);
  const b = exec('git', ['-C', scriptRoot, 'symbolic-ref', '-q', 'HEAD'], { env: genv });
  const ref = b.code === 0 ? String(b.stdout ?? '').trim() : '';
  if (ref !== MAIN_REF) reasons.push(`main 브랜치가 아니다(${ref ? ref.replace(/^refs\/heads\//, '') : 'HEAD 분리'})`);
  return { ok: reasons.length === 0, reasons };
}

/** docker port <컨테이너> 5432/tcp 출력(0.0.0.0:55432 · [::]:55432)에서 게시 포트만 모은다. */
export function publishedPorts(text) {
  return [...new Set(publishedBindings(text).map((b) => b.port))];
}

/** docker port 출력에서 게시 주소와 포트를 함께 모은다(F-184 · TP111A-07) — [{ host, port }], IPv6 괄호는 푼다. */
export function publishedBindings(text) {
  const seen = new Map();
  for (const l of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*\[?([^\s\]]*?)\]?:(\d+)\s*$/.exec(l);
    if (m) seen.set(`${m[1]}|${m[2]}`, { host: m[1].toLowerCase(), port: m[2] });
  }
  return [...seen.values()];
}

// 게시 주소가 그 접속 호스트를 받는가 — 0.0.0.0 은 IPv4 루프백(127.0.0.1 · localhost), :: 는 IPv6 루프백(::1 · localhost), 그 밖은 같은 주소만
const bindingServes = (bindHost, host) => {
  if (bindHost === host) return true;
  if (bindHost === '0.0.0.0') return host === '127.0.0.1' || host === 'localhost';
  if (bindHost === '::') return host === '::1' || host === 'localhost';
  if (host === 'localhost') return bindHost === '127.0.0.1' || bindHost === '::1';
  return false;
};

/**
 * 접속 대상 확인(TP111A-02) — pg 가 실제로 쓰는 pg-connection-string 의 parse 로 풀어(쿼리의 host · port · user 가 주소 칸보다 우선)
 * 호스트(localhost · 127.0.0.1 · ::1) · 포트(개발 컨테이너 게시 포트) · 사용자 · DB 이름을 본다. 이유 목록(빈 배열 = 맞음). 비밀번호는 이유에 넣지 않는다.
 * bindings(게시 주소+포트 — publishedBindings)를 주면 포트만이 아니라 그 호스트로 게시된 포트인지 함께 본다(F-184 · TP111A-07). ports 는 예전 호출(포트만).
 */
export function checkDbTarget(url, { key, user, db, ports: portsArg, bindings, parse }) {
  const ports = bindings ? [...new Set(bindings.map((b) => b.port))] : portsArg ?? [];
  const raw = String(url ?? '');
  if (!/^postgres(?:ql)?:\/\//i.test(raw)) return [`${key}: postgres:// 주소가 아니다`];
  let c;
  try { c = parse(raw); } catch { return [`${key}: 주소를 풀 수 없다`]; }
  // 이유에 넣는 값은 이름 꼴(영숫자 · . _ - : / [ ])일 때만 — 잘못 적힌 주소의 조각(비밀번호일 수 있음)을 그대로 찍지 않는다
  const show = (v) => { const t = String(v ?? ''); return !t ? '(없음)' : /^[\w.:\-/[\]]{1,100}$/.test(t) ? t : '(표시하지 않음)'; };
  const reasons = [];
  const host = String(c.host ?? '').toLowerCase().replace(/^\[(.*)\]$/, '$1');
  if (!LOCAL_HOSTS.includes(host)) reasons.push(`${key}: 호스트 ${show(host)} — ${LOCAL_HOSTS.join(' · ')} 만`);
  const port = String(c.port ?? '');
  if (!ports.includes(port)) reasons.push(`${key}: 포트 ${show(port)} — 개발 컨테이너 ${CONTAINER} 게시 포트(${ports.join(' · ') || '없음'})와 다르다`);
  else if (bindings && LOCAL_HOSTS.includes(host) && !bindings.some((b) => b.port === port && bindingServes(b.host, host))) {
    reasons.push(`${key}: ${show(host)}:${port} — 개발 컨테이너 ${CONTAINER} 의 게시 주소(${bindings.filter((b) => b.port === port).map((b) => b.host).join(' · ')})로 게시된 포트가 아니다`);
  }
  if (c.user !== user) reasons.push(`${key}: 사용자 ${show(c.user)} — ${user} 이어야 한다`);
  if (c.database !== db) reasons.push(`${key}: DB ${show(c.database)} — ${db} 이어야 한다`);
  return reasons;
}

/**
 * db:seed:test 의 대상 판정(packages/db/src/test-accounts.ts assertDevDatabase)과 같은 조건 — 마이그레이션 전에 미리 본다(F-184 · TP111A-08).
 * localhost · 127.0.0.1 · ::1 · 포트 55432 · DB neodb 또는 neodb_* · 쿼리 · 조각 없음. 이유 목록(빈 배열 = 맞음). 비밀번호는 넣지 않는다.
 */
export function seedTestUrlProblems(url) {
  let u;
  try { u = new URL(String(url ?? '')); } catch { return ['DATABASE_OWNER_URL 형식을 읽지 못했다']; }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let db = '';
  try { db = decodeURIComponent(u.pathname.replace(/^\//, '')); } catch { db = '(읽을 수 없음)'; }
  const out = [];
  if (u.search || u.hash) out.push('쿼리 매개변수 · 조각이 없어야 한다');
  if (!LOCAL_HOSTS.includes(host)) out.push('호스트가 localhost · 127.0.0.1 · ::1 이어야 한다');
  if (u.port !== '55432') out.push('포트가 55432 이어야 한다');
  if (!(db === 'neodb' || /^neodb_[a-z0-9_]+$/.test(db))) out.push('DB 이름이 neodb 또는 neodb_* 이어야 한다');
  return out;
}

const SECRET_WORD = /비밀번호|암호|password|passwd/i;
// CSI(색 · 커서) · OSC(창 제목 등) 제어 순서 — 지운 뒤에도 제어 문자가 남은 줄은 안전하게 가릴 수 없다
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?/g;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;
/**
 * 명령 출력에서 비밀 값을 가린다(TP111A-03 — seed 의 최초 관리자 임시 비밀번호 등). 줄 단위 · 줄바꿈은 그대로.
 * 주소의 사용자 정보 비밀번호 · 'PASSWORD '…'' · 비밀번호/password 낱말 뒤 첫 ':' 또는 '=' 다음 줄 끝까지.
 * F-184(TP111A-09): 색 · 제어 순서를 먼저 지우고(낱말과 값 사이에 끼어도 가려지게), 그래도 제어 문자가 남은 줄은 생략한다.
 * 낱말 줄에 값이 없으면(구분자로 끝나거나 낱말로 끝남) 값이 다음 줄에 온다고 보고 다음 빈 줄이 아닌 줄을 통째로 가린다.
 */
export function redactSecrets(text) {
  let carry = false;
  // TP111C-06: 제어 문자 줄은 그 줄이 값을 예고했는지(가림 범위) 알 수 없다 — 그 줄부터 빈 줄까지(블록)를 통째로 생략하고,
  // 블록이 끝난 뒤 첫 줄은 앞 블록이 예고한 값일 수 있으니 가린다(carry 를 켠 채로 둔다 — 지우지 않는다).
  let blocked = false;
  return String(text ?? '').split('\n').map((raw) => {
    const cr = raw.endsWith('\r') ? '\r' : '';
    const line = (cr ? raw.slice(0, -1) : raw).replace(ANSI, '');
    if (CONTROL.test(line)) { blocked = true; carry = true; return `[가림 — 제어 문자가 섞인 줄 생략]${cr}`; }
    if (blocked) {
      if (line.trim()) return `[가림 — 제어 문자 줄과 같은 블록이라 생략]${cr}`;
      blocked = false;
      return `${line}${cr}`;
    }
    if (carry && line.trim()) { carry = SECRET_WORD.test(line) && /(?:[:=]|비밀번호|암호|password|passwd)[ \t]*$/i.test(line); return `[가림]${cr}`; }
    const out = line
      .replace(/([a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)[^\s@]*@/gi, '$1[가림]@')
      .replace(/(PASSWORD\s+)'[^']*'/gi, "$1'[가림]'")
      .replace(/(비밀번호|암호|password|passwd)([^:=]*?[:=][ \t]*)[^\s].*$/i, '$1$2[가림]');
    if (SECRET_WORD.test(line) && /(?:[:=]|비밀번호|암호|password|passwd)[ \t]*$/i.test(line)) carry = true;
    return `${out}${cr}`;
  }).join('\n');
}

/** pg 가 주소를 푸는 함수 — packages/db 가 쓰는 pg 가 의존하는 pg-connection-string 을 그대로 찾는다(같은 규칙). */
export function loadPgParse(root) {
  const pgMain = createRequire(path.join(root, 'packages', 'db', 'package.json')).resolve('pg');
  return createRequire(pgMain)('pg-connection-string').parse;
}

/** 진입점(scripts/e2e-db-prepare.mjs)이 쓰는 실제 Node 연결. 명령 출력은 받아서 돌려준다 — 보이는 것은 runPrepare 가 가린 뒤. */
export function nodeDeps(root) {
  const realpath = (p) => { try { return realpathSync.native(p); } catch { return p; } };
  const scriptRoot = realpath(root);
  // npm 은 Windows 에서 npm.cmd 라 셸로 부른다(인자는 이 파일의 고정 값뿐). 비밀번호는 명령 줄이 아니라 환경으로만 넘긴다.
  const exec = (cmd, args, { env } = {}) => {
    const r = spawnSync(cmd, args, { cwd: scriptRoot, env: env ?? process.env, encoding: 'utf8', shell: cmd === 'npm' && process.platform === 'win32', stdio: ['inherit', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr || (r.error ? r.error.message : '') };
  };
  return {
    cwd: scriptRoot, scriptRoot, env: process.env, exec, realpath,
    readFile: (p) => readFileSync(p, 'utf8'),
    writeFile: (p, s, { exclusive = false } = {}) => writeFileSync(p, s, { flag: exclusive ? 'wx' : 'w' }),
    log: (s) => console.log(s),
    error: (s) => console.error(s),
    now: () => new Date(),
    sqlFile: path.join(scriptRoot, 'infra', 'postgres', 'initdb', '20-database.sql'),
    loadPgParse: () => loadPgParse(scriptRoot),
  };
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

const keyLine = (key) => new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=`, 'gm');
/**
 * .env 글에서 두 주소의 DB 이름만 바꾼다(TP111A-04) — Node parseEnv 가 받아들이는 표기(따옴표 · '=' 주변 공백 · 인라인 주석 · CRLF ·
 * export 앞붙임)는 글자 그대로 두고, parseEnv 가 쓰는 정의(같은 키가 여럿이면 마지막 줄)의 값 글자만 바꾼다.
 * 바꾼 뒤 parseEnv 로 다시 읽어 두 주소는 DB 이름만, 다른 키는 값이 같은지 검증한다 — 하나라도 다르거나 값을 글자 그대로 찾지 못하면 바꾸지 않고 던진다.
 */
export function rewriteEnvText(text, db) {
  assertAllowedDb(db);
  const unsafe = (k) => new Error(`.env 의 ${k} 를 안전하게 바꿀 수 없다(이스케이프 · 여러 줄 등 값을 글자 그대로 찾지 못함) — 직접 고친다`);
  const before = parseEnv(text);
  let out = text;
  for (const k of URL_KEYS) {
    const value = before[k];
    if (!value) throw new Error(`.env 에 ${k} 줄이 없다`);
    const next = replaceDbName(value, db);
    const re = keyLine(k);
    let last = null;
    for (let m = re.exec(out); m; m = re.exec(out)) last = m;
    const at = last ? out.indexOf(value, last.index + last[0].length) : -1;
    if (at < 0) throw unsafe(k);
    out = out.slice(0, at) + next + out.slice(at + value.length);
  }
  const after = parseEnv(out);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    const want = URL_KEYS.includes(k) ? replaceDbName(before[k], db) : before[k];
    if (after[k] !== want) throw unsafe(k);
  }
  return { text: out, changed: [...URL_KEYS] };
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
/** 관문 TEMPLATE 시험 시드에 넣는 선택 시드(쉼표 구분 — @neodb/db SEED_FIXTURES 중). worktree는 worktree-env.ps1 실행 전 같은 값을 SEED_FIXTURES 환경 변수로 */
export const GATE_SEED_FIXTURES = 'legacy';
/** 할 일 목록 — 실행 · --dry-run 이 같은 목록을 쓴다. */
export function buildSteps(tpl = GATE_TEMPLATE_DB, gate = GATE_DB) {
  return [
    { id: 'container', title: `개발 컨테이너 ${CONTAINER} 실행 중인지 확인`, kind: 'container' },
    { id: 'check-targets', title: `두 주소의 접속 대상 확인 — 호스트 ${LOCAL_HOSTS.join(' · ')} · 포트 = ${CONTAINER} 게시 포트 · 사용자 neodb_app · ${DB_OWNER} · DB ${tpl}(준비) · ${gate}(복제)`, kind: 'check-targets' },
    { id: 'drop-template', title: `TEMPLATE ${tpl} 이 있으면 표시를 풀고 지운다(DROP DATABASE … WITH (FORCE))`, kind: 'drop-template', db: tpl },
    { id: 'create-template', title: `TEMPLATE ${tpl} 을 ${DB_OWNER} 소유로 만든다`, kind: 'sql', sql: `CREATE DATABASE ${q(tpl)} OWNER ${DB_OWNER}` },
    { id: 'db-sql-template', title: `${tpl} 에 infra/postgres/initdb/20-database.sql 적용(슈퍼유저 psql)`, kind: 'sql-file', db: tpl },
    { id: 'migrate', title: `npm run db:migrate (두 주소의 DB 이름 = ${tpl})`, kind: 'npm', script: 'db:migrate', db: tpl },
    { id: 'seed', title: `npm run db:seed (DB = ${tpl})`, kind: 'npm', script: 'db:seed', db: tpl },
    // 선택 시드 legacy(F-1275 · BH-outputs-008 — 결재 문서 없는 확정본, packages/db test-accounts.ts seedFixtures) — E2E는 DB에 직접 쓰지 않으므로 TEMPLATE에 넣는다
    { id: 'seed-test', title: `npm run db:seed:test (DB = ${tpl} — 시험 계정 + 선택 시드 SEED_FIXTURES=${GATE_SEED_FIXTURES})`, kind: 'npm', script: 'db:seed:test', db: tpl, env: { SEED_FIXTURES: GATE_SEED_FIXTURES } },
    { id: 'mark-template', title: `${tpl} 을 TEMPLATE 으로 표시(IS_TEMPLATE true)`, kind: 'sql', sql: `ALTER DATABASE ${q(tpl)} IS_TEMPLATE true` },
    { id: 'drop-gate', title: `관문 DB ${gate} 가 있으면 지운다`, kind: 'sql', sql: `DROP DATABASE IF EXISTS ${q(gate)} WITH (FORCE)` },
    { id: 'create-gate', title: `관문 DB ${gate} 를 ${tpl} 에서 복제`, kind: 'sql', sql: `CREATE DATABASE ${q(gate)} TEMPLATE ${q(tpl)} OWNER ${DB_OWNER}` },
    // DB 단위 권한(CONNECT 등)은 TEMPLATE 복제로 따라오지 않는다 — 같은 SQL 을 관문 DB 에도
    { id: 'db-sql-gate', title: `${gate} 에 20-database.sql 적용(DB 접속 권한 — 복제로 따라오지 않음)`, kind: 'sql-file', db: gate },
    // T-P1-13s: 복제한 관문 DB 에서만 — 시험 계정 중 임시 비밀번호 계정의 기한을 지금 + TEMP_PASSWORD_HOURS 로(TEMPLATE 은 그대로)
    { id: 'refresh-temp-gate', title: `${gate} 의 시험 계정 임시 비밀번호 기한을 지금 기준으로 새로 고침(@neodb/domain TEMP_PASSWORD_HOURS)`, kind: 'temp-refresh', db: gate },
  ];
}

export const psqlArgs = (db, extra) => ['exec', '-e', 'PGOPTIONS=-c client_min_messages=warning', CONTAINER, 'psql', '-X', '-U', PG_SUPERUSER, '-d', db, '-q', '-v', 'ON_ERROR_STOP=1', ...extra];

/**
 * 실행. deps = { cwd, scriptRoot, env, exec(cmd, args, { env }) → { code, stdout, stderr }, realpath, readFile, writeFile(p, s, { exclusive }),
 *   log, error, now, sqlFile, loadPgParse() → parse }. 종료 코드는 머리말.
 */
export async function runPrepare(argv, deps) {
  const { cwd, exec, log, error } = deps;
  let args;
  try { args = parseArgs(argv); } catch (e) { error(`${e.message}\n${USAGE}`); return 2; }
  if (args.help) { log(USAGE); return 0; }

  const judge = judgeCheckout({ exec, env: deps.env, scriptRoot: deps.scriptRoot ?? cwd, realpath: deps.realpath });
  const steps = buildSteps();

  if (args.dryRun) {
    log('e2e:db:prepare --dry-run — 할 일만 출력한다(DB · Docker 를 건드리지 않음)');
    log(judge.ok ? '  실행 판정: 허용 — main 체크아웃 · main 브랜치' : `  실제 실행은 거부된다 — ${judge.reasons.join(' · ')}`);
    steps.forEach((s, i) => log(`  ${i + 1}. ${s.title}${s.sql ? `\n       SQL: ${s.sql}` : ''}`));
    log(args.writeEnv
      ? `  ${steps.length + 1}. .env 를 ${backupName(deps.now())} 로 백업한 뒤 DATABASE_URL · DATABASE_OWNER_URL 의 DB 이름만 ${GATE_DB} 로(변환은 첫 DB 변경 전에 검증)`
      : `  ${steps.length + 1}. .env 는 그대로 — 끝에 두 주소를 ${GATE_DB} 로 바꾸라는 안내만`);
    return 0;
  }
  if (!judge.ok) {
    error(`e2e:db:prepare 실행 거부 — ${judge.reasons.join(' · ')}. main 체크아웃에서만, main 브랜치일 때만 실행한다(worktree DB 는 scripts/worktree-env.ps1). 아무것도 바꾸지 않았다.`);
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
  let gateEnv;
  try { tplEnv = envWithDb(baseEnv, GATE_TEMPLATE_DB); gateEnv = envWithDb(baseEnv, GATE_DB); } catch (e) { error(e.message); return 1; }
  // --write-env 변환은 첫 DB 변경 전에 만들고 검증한다(쓰기는 끝에서 백업이 된 뒤에만)
  let envPlan = null;
  if (args.writeEnv) {
    try { envPlan = rewriteEnvText(envText, GATE_DB); } catch (e) { error(`--write-env 거부: ${e.message}. 아무것도 바꾸지 않았다.`); return 2; }
  }
  let tempPw;
  try { tempPw = await (deps.loadTempPwPlan ?? loadTempPwPlan)(); tempPwRefreshSql(GATE_DB, tempPw); } catch (e) { error(`시험 계정 정의(@neodb/domain)를 읽지 못했다 — ${e?.message ?? e}. 아무것도 바꾸지 않았다.`); return 1; }
  let parse;
  try { parse = deps.loadPgParse(); } catch { error('접속 대상 확인 불가 — pg-connection-string 을 찾지 못했다(main 에서 npm install). 아무것도 바꾸지 않았다.'); return 2; }

  const fail = (s, r, code = 1) => { error(`실패: ${s.title} (종료 코드 ${r.code})${r.stderr ? ` — ${redactSecrets(String(r.stderr)).trim()}` : ''}`); return code; };
  for (const [i, s] of steps.entries()) {
    log(`[${i + 1}/${steps.length}] ${s.title}`);
    if (s.kind === 'container') {
      const r = exec('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], {});
      if (r.code !== 0 || String(r.stdout).trim() !== 'true') {
        error(`개발 컨테이너 ${CONTAINER} 가 실행 중이 아니다 — main 에서 npm run db:up 뒤 다시 실행한다. 아무것도 만들지 않았다.`);
        return 1;
      }
    } else if (s.kind === 'check-targets') {
      const p = exec('docker', ['port', CONTAINER, '5432/tcp'], {});
      const bindings = p.code === 0 ? publishedBindings(p.stdout) : [];
      const ports = [...new Set(bindings.map((b) => b.port))];
      if (!ports.length) { error(`접속 대상 확인 불가 — ${CONTAINER} 의 게시 포트를 알 수 없다(docker port 종료 코드 ${p.code}). 아무것도 바꾸지 않았다.`); return 2; }
      const sets = [['TEMPLATE 단계', tplEnv, GATE_TEMPLATE_DB], ['복제 단계', gateEnv, GATE_DB]];
      if (envPlan) sets.push(['--write-env 뒤 .env', parseEnv(envPlan.text), GATE_DB]);
      const reasons = sets.flatMap(([label, env, db]) => URL_KEYS.flatMap((key) =>
        checkDbTarget(env[key], { key, user: DB_USERS[key], db, bindings, parse }).map((m) => `${label} ${m}`)));
      // db:seed:test 는 마이그레이션 · seed 뒤에 돈다 — 그 대상 조건을 첫 DB 변경 전에 미리 본다(F-184 · TP111A-08)
      reasons.push(...seedTestUrlProblems(tplEnv.DATABASE_OWNER_URL).map((m) => `db:seed:test 대상(TEMPLATE 단계 DATABASE_OWNER_URL): ${m}`));
      if (reasons.length) { error(`접속 대상이 개발 컨테이너의 관문 DB 가 아니다 — ${reasons.join(' · ')}. 아무것도 바꾸지 않았다.`); return 2; }
      log(`  접속 대상 확인: localhost · 게시 포트 ${ports.join(' · ')} · DATABASE_URL 사용자 neodb_app · DATABASE_OWNER_URL 사용자 ${DB_OWNER} · DB ${GATE_TEMPLATE_DB} → ${GATE_DB}`);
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
    } else if (s.kind === 'temp-refresh') {
      const res = runTempPwRefresh(exec, assertAllowedDb(s.db), tempPw);
      if (!res.ok) return fail(s, res.r);
      const lines = tempPwRefreshLines(s.db, tempPw, res);
      lines.log.forEach((l) => log(l));
      lines.error.forEach((l) => error(l));
    } else if (s.kind === 'sql-file') {
      const dst = `/tmp/neodb-gate-20-database-${assertAllowedDb(s.db)}.sql`;
      const c = exec('docker', ['cp', deps.sqlFile, `${CONTAINER}:${dst}`], {});
      if (c.code !== 0) return fail(s, c);
      const r = exec('docker', psqlArgs(s.db, ['-f', dst]), {});
      exec('docker', ['exec', CONTAINER, 'rm', '-f', dst], {});
      if (r.code !== 0) return fail(s, r);
    } else {
      // npm 출력은 받아서 가린 뒤 보인다 — seed 의 최초 관리자 임시 비밀번호가 터미널 · 로그에 남지 않게(TP111A-03)
      const r = exec('npm', ['run', s.script], { env: s.env ? { ...tplEnv, ...s.env } : tplEnv });
      const out = redactSecrets(r.stdout).trimEnd();
      if (out) log(out);
      if (r.code !== 0) {
        const errText = redactSecrets(r.stderr).trimEnd();
        if (errText) error(errText);
        return fail(s, { code: r.code }, r.code > 0 && r.code !== 2 ? r.code : 1);
      }
      const warn = redactSecrets(r.stderr).trimEnd();
      if (warn) error(warn);
    }
  }

  log(`접속 DB: ${GATE_DB} (TEMPLATE ${GATE_TEMPLATE_DB}) — DATABASE_URL · DATABASE_OWNER_URL`);
  if (envPlan) {
    const backup = backupName(deps.now());
    try {
      if (deps.readFile(envPath) !== envText) throw new Error('.env 가 실행 중에 바뀌었다');
      deps.writeFile(path.join(cwd, backup), envText, { exclusive: true });
      if (deps.readFile(path.join(cwd, backup)) !== envText) throw new Error('백업 내용이 원본과 다르다');
    } catch (e) {
      error(`.env 를 바꾸지 않았다 — 백업 실패(${e.code ?? e.message}). 관문 DB 는 준비됐다: .env 의 두 주소를 직접 ${GATE_DB} 로 바꾼다.`);
      return 1;
    }
    // 교체 직전 재확인(F-184 · TP111A-10) — 백업을 쓰는 사이에 .env 가 바뀌었으면 쓰지 않는다(백업은 남는다)
    let current = null;
    try { current = deps.readFile(envPath); } catch { current = null; }
    if (current !== envText) {
      error(`.env 를 바꾸지 않았다 — 교체 직전에 .env 가 바뀌었다(백업 ${backup} 은 남김). 관문 DB 는 준비됐다: .env 의 두 주소를 직접 ${GATE_DB} 로 바꾼다.`);
      return 1;
    }
    deps.writeFile(envPath, envPlan.text);
    log(`.env 를 ${backup} 로 백업하고 두 주소의 DB 이름을 ${GATE_DB} 로 바꿨다.`);
  } else {
    log(`.env 의 DATABASE_URL · DATABASE_OWNER_URL 을 ${GATE_DB} 로 바꾼 뒤 관문 시험을 돌린다(직접 고치거나 --write-env). 지금 .env 는 바꾸지 않았다.`);
  }
  return 0;
}
