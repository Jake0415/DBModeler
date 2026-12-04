// npm run ci:e2e — 한 번 실행으로 E2E 까지 (T-P1-01b, docs/impl/03-test-plan.md §2 G3 · G6 · §4). 진입점은 scripts/ci-e2e.mjs.
// 흐름: ① 체크아웃 판정(worktree / 기본 체크아웃 — e2e-db-prepare-lib 의 isWorktree 재사용)
//       ② DB 준비 — worktree = npm run e2e:db:reset(TEMPLATE 이 없으면 그 스크립트가 --snapshot 안내 후 실패) · 기본 체크아웃 = npm run e2e:db:prepare
//          (main · main 브랜치 판정은 그 스크립트가 한다). 기본 체크아웃은 준비 뒤 .env 두 주소가 관문 DB(neodb_gate)를 가리키는지 확인(계획 §4 ①).
//       ③ 이 체크아웃 포트(.env API_PORT · WEB_PORT)가 비어 있는지 확인 — 이미 떠 있으면 실패(다른 체크아웃 서버를 시험하지 않게).
//       ④ npm run e2e — 서버는 playwright.config.ts 의 webServer 가 띄우고 끝나면 내린다(E2E_REUSE_SERVER 는 지워 재사용을 끈다).
//       ⑤ 정리 확인(실패해도) — 두 포트가 닫혔는지 기다리고, 남았으면 그 포트에서 듣는 프로세스(③에서 비어 있었으니 이번 실행의 것)를 끝낸다.
//       ⑥ 판정 — Playwright JSON 결과 파일이 있고 · 시험 수 > 0 · 실패 0 · 건너뜀 0 · 불안정 0 · 전역 오류 0 · 러너 종료 코드 0. '실행 안 됨'은 통과가 아니다.
// 비밀 값(TEST_PASSWORD · DB 주소 비밀번호 등)은 콘솔 · 결과 JSON 에서 가린다 — 값 그대로 가리기 + e2e-db-prepare-lib 의 redactSecrets.
// 종료 코드: 0 통과 · 1 실패 · 2 인자 오류.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { GATE_DB, gitEnv, isWorktree, redactSecrets } from './e2e-db-prepare-lib.mjs';

export const RESULT_FILE = path.join('playwright-report', 'ci-e2e.json');
export const DEFAULT_PORTS = { API_PORT: 4310, WEB_PORT: 5173 }; // playwright.config.ts 의 기본값과 같다
export const USAGE = [
  '사용법: npm run ci:e2e   (빌드된 상태에서 — 먼저 npm run ci 또는 npm run build)',
  '  worktree   : e2e:db:reset(시드 뒤 npm run e2e:db:reset -- --snapshot 한 번 필요) → E2E',
  '  main 체크아웃: e2e:db:prepare(.env 두 주소가 neodb_gate 여야) → E2E',
  `  결과 JSON: ${RESULT_FILE.split(path.sep).join('/')}`,
].join('\n');

export function parseCiArgs(argv) {
  const out = { help: false };
  for (const a of argv) {
    if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return out;
}

const SECRET_KEY = /PASSWORD|SECRET|TOKEN/i;
const MIN_SECRET = 4; // 너무 짧은 값은 일반 글자와 겹쳐 출력을 망친다 — 그런 값은 redactSecrets(낱말 기준)에 맡긴다

/** 가릴 비밀 값 — 이름에 PASSWORD · SECRET · TOKEN 이 든 값 + *_URL 주소의 비밀번호(퍼센트 인코딩 전후 둘 다) */
export function secretValues(env) {
  const vals = new Set();
  for (const [k, v] of Object.entries(env ?? {})) {
    if (typeof v !== 'string' || !v) continue;
    if (SECRET_KEY.test(k)) vals.add(v);
    if (/_URL$/i.test(k)) {
      const m = /^[a-z][a-z0-9+.-]*:\/\/[^:/@\s]*:([^@\s]*)@/i.exec(v);
      if (m?.[1]) {
        vals.add(m[1]);
        try { vals.add(decodeURIComponent(m[1])); } catch { /* 잘못된 인코딩 — 원문만 */ }
      }
    }
  }
  return [...vals].filter((v) => v.length >= MIN_SECRET).sort((a, b) => b.length - a.length);
}

const replaceAll = (text, values, by) => values.reduce((t, v) => t.split(v).join(by), String(text ?? ''));

/** 콘솔 출력 가리기 — 값 그대로 가린 뒤 redactSecrets(주소 비밀번호 · 'password=' 꼴 · 제어 문자 줄) */
export function maskText(text, values) {
  return redactSecrets(replaceAll(text, values, '[가림]'));
}

/** 결과 JSON 가리기 — 값 그대로 + JSON 문자열 안에 이스케이프된 꼴(따옴표 · 역슬래시가 든 값). JSON 구조는 그대로. */
export function maskJson(text, values) {
  const forms = values.flatMap((v) => [v, JSON.stringify(v).slice(1, -1)]);
  return replaceAll(text, [...new Set(forms)].sort((a, b) => b.length - a.length), '[가림]');
}

/** 줄 단위로 가려 내보내는 쓰개 — 줄이 끝나야 내보낸다(값이 조각으로 나뉘어 새지 않게). end() 가 남은 조각을 낸다. */
export function lineMasker(write, values) {
  let buf = '';
  return {
    push(chunk) {
      buf += String(chunk);
      const i = buf.lastIndexOf('\n');
      if (i < 0) return;
      write(maskText(buf.slice(0, i + 1), values));
      buf = buf.slice(i + 1);
    },
    end() { if (buf) write(maskText(buf, values)); buf = ''; },
  };
}

/** .env 글 + 프로세스 환경(우선) */
export function mergedEnv(envText, env) {
  const file = envText == null ? {} : parseEnv(String(envText).replace(/\r\n/g, '\n'));
  return { ...file, ...env };
}

export function dbNameOf(url) {
  try { return decodeURIComponent(new URL(url).pathname.replace(/^\//, '')); } catch { return ''; }
}

/** 이 체크아웃 포트 — 환경 > .env > playwright.config.ts 기본값 */
export function checkoutPorts(env) {
  const out = {};
  for (const [k, d] of Object.entries(DEFAULT_PORTS)) {
    const n = Number(env[k] || d);
    if (!Number.isInteger(n) || n <= 0 || n > 65535) throw new Error(`${k} 값이 포트가 아니다: ${JSON.stringify(env[k])}`);
    out[k] = n;
  }
  return out;
}

/** DB 준비 단계 — worktree 면 시나리오 DB 초기화, 기본 체크아웃이면 관문 DB 준비 */
export function dbStep(worktree) {
  return worktree ? { script: 'e2e:db:reset', title: 'worktree DB 를 TEMPLATE 에서 다시 만든다' } : { script: 'e2e:db:prepare', title: 'main 관문 DB(neodb_gate) 준비' };
}

/** 기본 체크아웃 준비 뒤 확인 — .env 두 주소의 DB 가 관문 DB 여야(계획 §4 ①). 문제 목록 */
export function gateEnvProblems(env) {
  return ['DATABASE_URL', 'DATABASE_OWNER_URL']
    .filter((k) => dbNameOf(env[k]) !== GATE_DB)
    .map((k) => `${k} 의 DB 가 ${GATE_DB} 가 아니다(${dbNameOf(env[k]) || '없음'}) — npm run e2e:db:prepare -- --write-env 로 맞춘 뒤 다시`);
}

/**
 * Playwright JSON 결과 판정. report = 읽어 푼 객체(파일이 없거나 못 풀면 null), code = 러너 종료 코드.
 * 통과 = 러너 0 · 파일 있음 · 시험 수 > 0 · 실패 0 · 불안정 0 · 건너뜀 0 · 전역 오류 0.
 */
export function judgeReport(report, code) {
  const reasons = [];
  if (code !== 0) reasons.push(`Playwright 종료 코드 ${code}`);
  if (!report || typeof report !== 'object') {
    reasons.push('Playwright JSON 결과 파일이 없거나 읽을 수 없다 — 실행되지 않았다');
    return { ok: false, counts: null, reasons };
  }
  const s = report.stats ?? {};
  const n = (k) => (Number.isFinite(s[k]) ? s[k] : 0);
  const counts = { passed: n('expected'), failed: n('unexpected'), flaky: n('flaky'), skipped: n('skipped') };
  counts.total = counts.passed + counts.failed + counts.flaky + counts.skipped;
  if (!report.stats) reasons.push('결과 파일에 stats 가 없다');
  if (counts.total === 0) reasons.push('시험 수 0 — 실행된 시험이 없다');
  if (counts.failed) reasons.push(`실패 ${counts.failed}`);
  if (counts.flaky) reasons.push(`불안정 ${counts.flaky}`);
  if (counts.skipped) reasons.push(`건너뜀 ${counts.skipped} — 건너뛴 시험은 통과가 아니다`);
  const errs = Array.isArray(report.errors) ? report.errors.length : 0;
  if (errs) reasons.push(`전역 오류 ${errs}`);
  return { ok: reasons.length === 0, counts, reasons };
}

/** 포트에 무엇이 듣고 있는지 — 127.0.0.1 · ::1 중 하나라도 연결되면 사용 중 */
export function probePort(port, timeoutMs = 1000) {
  const one = (host) => new Promise((done) => {
    const s = net.connect({ host, port });
    const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(timeoutMs, () => end(false));
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
  return Promise.all([one('127.0.0.1'), one('::1')]).then((r) => r.some(Boolean));
}

/** netstat -ano(Windows) 출력에서 그 포트를 LISTENING 하는 PID */
export function listeningPids(text, port) {
  const pids = new Set();
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 5 || !/^TCP/i.test(c[0]) || !/LISTEN/i.test(c[3])) continue;
    if (c[1].endsWith(`:${port}`) && /^\d+$/.test(c[4]) && c[4] !== '0') pids.add(Number(c[4]));
  }
  return [...pids];
}

/** 실제 Node 연결 */
export function nodeCiDeps(root) {
  const realpath = (p) => { try { return realpathSync.native(p); } catch { return p; } };
  const cwd = realpath(root);
  const win = process.platform === 'win32';
  const exec = (cmd, args, { env } = {}) => {
    const r = spawnSync(cmd, args, { cwd, env: env ?? process.env, encoding: 'utf8' });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr || (r.error ? r.error.message : '') };
  };
  // npm 은 Windows 에서 npm.cmd 라 셸로 부른다(인자는 이 파일의 고정 값뿐). 출력은 줄 단위로 가린 뒤 보인다.
  const runStream = (cmd, args, { env, values }) => new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env, shell: cmd === 'npm' && win, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = lineMasker((s) => process.stdout.write(s), values);
    const err = lineMasker((s) => process.stderr.write(s), values);
    p.stdout.on('data', (c) => out.push(c));
    p.stderr.on('data', (c) => err.push(c));
    p.once('error', (e) => { err.push(`${e.message}\n`); });
    p.once('close', (code) => { out.end(); err.end(); done(code ?? 1); });
  });
  const killPort = (port) => {
    if (win) {
      const pids = listeningPids(exec('netstat', ['-ano', '-p', 'tcp']).stdout, port);
      for (const pid of pids) exec('taskkill', ['/PID', String(pid), '/T', '/F']);
      return pids;
    }
    const pids = exec('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN']).stdout.split(/\s+/).filter(Boolean).map(Number);
    for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* 이미 끝남 */ } }
    return pids;
  };
  return {
    cwd, env: process.env, exec, runStream, probePort, killPort, platform: process.platform,
    readFile: (p) => readFileSync(p, 'utf8'),
    writeFile: (p, s) => writeFileSync(p, s),
    exists: existsSync,
    remove: (p) => rmSync(p, { force: true }),
    sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    log: (s) => console.log(s),
    error: (s) => console.error(s),
  };
}

async function waitPortsFree(deps, ports, { tries = 20, delayMs = 500 } = {}) {
  let busy = ports;
  for (let i = 0; i < tries; i++) {
    busy = [];
    for (const p of ports) if (await deps.probePort(p)) busy.push(p);
    if (!busy.length) return [];
    await deps.sleep(delayMs);
  }
  return busy;
}

/** 서버 정리 확인 — 포트가 닫힐 때까지 기다리고, 남은 포트는 프로세스를 끝낸 뒤 다시 확인. 남은 포트 목록(비면 정리됨) */
export async function cleanupServers(deps, ports, opts) {
  const left = await waitPortsFree(deps, ports, opts);
  if (!left.length) return [];
  for (const p of left) {
    const pids = deps.killPort(p);
    deps.log(`[ci:e2e] 정리: 포트 ${p} 에 남은 서버 프로세스 ${pids.length ? pids.join(', ') : '(못 찾음)'} 를 끝낸다`);
  }
  return waitPortsFree(deps, left, opts);
}

/** 실행. deps = nodeCiDeps 꼴. 종료 코드는 머리말. */
export async function runCiE2e(argv, deps) {
  const { log, error } = deps;
  let args;
  try { args = parseCiArgs(argv); } catch (e) { error(`${e.message}\n${USAGE}`); return 2; }
  if (args.help) { log(USAGE); return 0; }

  let envText = null;
  try { envText = deps.readFile(path.join(deps.cwd, '.env')); } catch { envText = null; }
  if (envText === null) { error('[ci:e2e] .env 가 없다 — worktree 는 scripts/worktree-env.ps1, main 은 npm run e2e:db:prepare 로 먼저 맞춘다'); return 1; }
  const { E2E_REUSE_SERVER: _reuse, ...baseEnv } = deps.env;
  let env = mergedEnv(envText, baseEnv);
  const values = secretValues(env);
  const say = (s) => log(maskText(s, values));
  const fail = (s) => { error(maskText(`[ci:e2e] 실패: ${s}`, values)); return 1; };

  // ① 체크아웃 판정
  const g = deps.exec('git', ['-C', deps.cwd, 'rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], { env: gitEnv(deps.env) });
  const [gitDir, commonDir] = String(g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !gitDir || !commonDir) return fail(`git 판정 실패(rev-parse 종료 코드 ${g.code})`);
  const worktree = isWorktree({ gitDir, commonDir, cwd: deps.cwd, platform: deps.platform });
  const step = dbStep(worktree);

  // ② DB 준비
  say(`[ci:e2e] ① ${worktree ? 'worktree' : '기본 체크아웃'} — ② ${step.title}: npm run ${step.script}`);
  const dbCode = await deps.runStream('npm', ['run', step.script], { env: baseEnv, values });
  if (dbCode !== 0) return fail(`npm run ${step.script} 종료 코드 ${dbCode}${worktree ? ' — TEMPLATE 이 없으면 시드 뒤 npm run e2e:db:reset -- --snapshot 를 한 번' : ''}`);
  if (!worktree) {
    try { envText = deps.readFile(path.join(deps.cwd, '.env')); } catch { return fail('.env 를 다시 읽지 못했다'); }
    env = mergedEnv(envText, baseEnv);
    const p = gateEnvProblems(env);
    if (p.length) return fail(p.join(' / '));
  }
  say(`[ci:e2e] 접속 DB: ${dbNameOf(env.DATABASE_URL) || '(없음)'}`);

  // ③ 포트 비어 있는지
  let ports;
  try { ports = checkoutPorts(env); } catch (e) { return fail(e.message); }
  const portList = [ports.API_PORT, ports.WEB_PORT];
  const busy = [];
  for (const p of portList) if (await deps.probePort(p)) busy.push(p);
  if (busy.length) return fail(`포트 ${busy.join(' · ')} 에 이미 서버가 떠 있다 — 다른 체크아웃 서버를 시험하지 않게 재사용하지 않는다. 그 서버를 끄고 다시`);

  // ④ E2E — 서버는 playwright.config.ts webServer 가 띄운다
  const resultPath = path.join(deps.cwd, RESULT_FILE);
  deps.remove(resultPath); // 지난 결과를 이번 결과로 세지 않게
  say(`[ci:e2e] ③ 포트 API ${ports.API_PORT} · 웹 ${ports.WEB_PORT} 비어 있음 — ④ npm run e2e(webServer 가 서버를 띄움, 재사용 끔)`);
  let code = 1;
  let left = [];
  try {
    code = await deps.runStream('npm', ['run', 'e2e'], { env: { ...baseEnv, PLAYWRIGHT_JSON_OUTPUT_NAME: resultPath }, values });
  } catch (e) {
    error(maskText(`[ci:e2e] npm run e2e 실행 오류: ${e.message}`, values));
    code = 1;
  } finally {
    // ⑤ 정리 확인 — 실패해도
    left = await cleanupServers(deps, portList);
  }

  // ⑥ 판정
  let report = null;
  if (deps.exists(resultPath)) {
    const raw = deps.readFile(resultPath);
    const masked = maskJson(raw, values);
    if (masked !== raw) deps.writeFile(resultPath, masked);
    try { report = JSON.parse(masked); } catch { report = null; }
  }
  const v = judgeReport(report, code);
  if (left.length) v.reasons.push(`서버 정리 실패 — 포트 ${left.join(' · ')} 가 아직 열려 있다`);
  const c = v.counts;
  say(`[ci:e2e] ⑤ 서버 정리 ${left.length ? '실패' : '됨'} — ⑥ 결과 ${resultPath}${c ? ` · 시험 ${c.total}(통과 ${c.passed} · 실패 ${c.failed} · 불안정 ${c.flaky} · 건너뜀 ${c.skipped})` : ''}`);
  if (!v.ok || left.length) return fail(v.reasons.join(' / '));
  say('[ci:e2e] 통과');
  return 0;
}
