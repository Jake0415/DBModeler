// npm run ci:e2e — 한 번 실행으로 E2E 까지 (T-P1-01b, docs/impl/03-test-plan.md §2 G3 · G6 · §4). 진입점은 scripts/ci-e2e.mjs.
// 흐름: ① 체크아웃 판정(worktree / 기본 체크아웃 — e2e-db-prepare-lib 의 isWorktree 재사용) + DB 대상 검사(시작 전, TP101B-04):
//          기대 DB = worktree 면 배정 기록(neodb-worktrees.json — e2e-db-reset-lib 재사용)의 이 worktree DB, 기본 체크아웃이면 neodb_gate.
//          .env 파일의 두 주소와 E2E 자식에 실제로 넘길 환경 변수의 두 주소를 **각각** 검사 — 하나라도 다르면 아무것도 하지 않고 실패.
//       ② DB 준비 — worktree = npm run e2e:db:reset(TEMPLATE 이 없으면 그 스크립트가 --snapshot 안내 후 실패) · 기본 체크아웃 = npm run e2e:db:prepare
//          (main · main 브랜치 판정은 그 스크립트가 한다). 준비 뒤 .env 를 다시 읽어 같은 검사 + 실제 접속 DB 확인(두 주소로 current_database()).
//       ③ 이 체크아웃 포트(.env API_PORT · WEB_PORT)가 비어 있는지 확인 — 이미 떠 있으면 실패(다른 체크아웃 서버를 시험하지 않게).
//       ④ npm run e2e — 서버 수명은 playwright.config.ts 의 webServer 가 맡는다. 자식 환경에 E2E_REUSE_SERVER=0 을 명시(.env 의 1 을 덮는다 —
//          process.loadEnvFile 은 있는 값을 덮지 않는다, TP101B-02) · NEODB_CI_RUN=<실행 ID> — playwright.config 가 서버마다 고유 접속 이름
//          PGAPPNAME '<ID>-api' · '<ID>-web' 을 준다. 주소에 application_name 이 있으면 시작 전 거부(고유 이름을 덮는다, TP101B-04).
//          도는 동안 몇 초마다 이번 자식의 프로세스 트리(PID + 시작 시각)를 기록하고, API 에 /readyz(DB 조회)를 보낸 **뒤** '<ID>-api' 세션의 DB 를 본다.
//       ⑤ 정리 확인(실패해도) — 두 포트가 닫히길 기다리고, 남았으면 그 포트를 듣는 프로세스가 **이번 실행의 자손으로 확인된 것만** 끝낸다.
//          소유를 확인 못 한 점유(남의 개발 서버 · PID 재사용)는 끄지 않고 실패로 보고한다(TP101B-01). 끄기 직전 핸들을 열고 시작 시각 · 부모를
//          다시 읽어 기록과 같을 때만 끈다(다르거나 못 읽으면 끄지 않고 실패).
//       ⑥ 판정(TP101B-03) — 시험마다(trace-lib playwrightStatus 재사용 — 끝 관문과 같은 규칙): 통과만 통과. test.fail(예상된 실패) · 실패 ·
//          skip · fixme 는 실패, 예외는 test:record 보류와 같은 판정(원본 assign.json 배정 단계가 --phase 보다 뒤 · fixme 단독, TPG6F31-01) fixme 뿐(목록을 보고). 시험 0건 · suites 빈 결과 · 설정의
//          필수 프로젝트 중 실행된 시험 0건 · 전역 오류 · 러너 종료 코드 ≠ 0 · 서버 실제 접속 DB 불일치 · 미확인 → 실패.
// 비밀 값(TEST_PASSWORD · DB 주소 비밀번호 등 — .env 파일 값과 프로세스 값 모두, 길이 제한 없음)은 콘솔 · 결과 JSON 에서 가린다(TP101B-05).
// 결과: Playwright 원본은 임시 폴더에 쓰고(JSON 출력 변수 _FILE · _DIR · _NAME 을 모두 임시 경로로 명시 — TP101B-05), 원본으로 판정한 뒤
// 구조를 보존한 채 문자열 값만 가린 결과만 playwright-report/ci-e2e.json 에 게시(TP101B-06 · 폴더가 없으면 만든다 TP101B-07).
// 짧은 비밀(4자 미만)이 결과 글에 있으면 가림이 과할 수 있어 판정 실패로 보고한다.
// 종료 코드: 0 통과 · 1 실패 · 2 인자 오류.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { GATE_DB, gitEnv, isWorktree, redactSecrets } from './e2e-db-prepare-lib.mjs';
import { REGISTRY_FILE, registryDb, registryKey } from './e2e-db-reset-lib.mjs';
import { eachPlaywrightSpec, pIdx, playwrightStatus, taskIds } from './trace-lib.mjs';
import { deferralRowPhases, deferredFixme, fixmeSkipped } from './test-record-lib.mjs';

export const RESULT_FILE = path.join('playwright-report', 'ci-e2e.json');
export const DEFAULT_PORTS = { API_PORT: 4310, WEB_PORT: 5173 }; // playwright.config.ts 의 기본값과 같다
export const DEFAULT_PHASE = 'P1';
export const REQUIREMENTS_FILE = path.join('docs', 'impl', 'trace', 'requirements.json');
export const ASSIGN_FILE = path.join('docs', 'impl', 'trace', 'assign.json');
const URL_KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL'];
const TICK_MS = 3000;
export const USAGE = [
  '사용법: npm run ci:e2e [-- --phase Pn]   (빌드된 상태에서 — 먼저 npm run ci 또는 npm run build)',
  '  worktree   : e2e:db:reset(시드 뒤 npm run e2e:db:reset -- --snapshot 한 번 필요) → E2E',
  '  main 체크아웃: e2e:db:prepare(.env 두 주소가 neodb_gate 여야) → E2E',
  `  --phase Pn : 지금 단계(기본 ${DEFAULT_PHASE}) — 원본 assign.json 배정 단계가 이보다 뒤인 행(종류 무관 — test:record 보류와 같은 판정)의 fixme 단독만 허용(목록을 보고)`,
  `  결과 JSON: ${RESULT_FILE.split(path.sep).join('/')}`,
].join('\n');

export function parseCiArgs(argv) {
  const out = { help: false, phase: DEFAULT_PHASE };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--phase') {
      const p = argv[++i];
      if (pIdx(p) < 1) throw new Error(`알 수 없는 단계: ${p ?? '(없음)'} (P1 ~ P6)`);
      out.phase = p;
    } else throw new Error(`모르는 인자: ${a}`);
  }
  return out;
}

const SECRET_KEY = /PASSWORD|SECRET|TOKEN/i;
export const SHORT_SECRET = 4; // 이보다 짧은 비밀도 가린다 — 다만 일반 글자와 겹칠 수 있어, 결과에 있으면 판정 실패로 보고

/** 가릴 비밀 값 — 여러 환경(.env 파일 값 · 프로세스 값)에서 이름에 PASSWORD · SECRET · TOKEN 이 든 값 + *_URL 주소의 비밀번호(인코딩 전후). 길이 제한 없음 */
export function secretValues(...envs) {
  const vals = new Set();
  for (const env of envs) {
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
  }
  return [...vals].sort((a, b) => b.length - a.length);
}

const replaceAll = (text, values, by) => values.reduce((t, v) => t.split(v).join(by), String(text ?? ''));

/** 콘솔 출력 가리기 — 값 그대로 가린 뒤 redactSecrets(주소 비밀번호 · 'password=' 꼴 · 제어 문자 줄) */
export function maskText(text, values) {
  return redactSecrets(replaceAll(text, values, '[가림]'));
}

/** 결과 JSON 가리기 — 구조를 보존한 채 문자열 값만(키 · 숫자 · 불리언 · null 은 그대로). 원본은 바꾸지 않고 새 값을 돌려준다 */
export function maskJsonValue(value, values) {
  if (typeof value === 'string') return replaceAll(value, values, '[가림]');
  if (Array.isArray(value)) return value.map((v) => maskJsonValue(v, values));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskJsonValue(v, values)]));
  return value;
}

/** 결과의 문자열 값에 들어 있는 짧은 비밀 값(SHORT_SECRET 미만) */
export function shortSecretHits(value, values) {
  const short = values.filter((v) => v.length < SHORT_SECRET);
  if (!short.length) return [];
  const hits = new Set();
  const walk = (x) => {
    if (typeof x === 'string') { for (const s of short) if (x.includes(s)) hits.add(s); } else if (x && typeof x === 'object') for (const v of Object.values(x)) walk(v);
  };
  walk(value);
  return [...hits];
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
  return { ...parseEnvText(envText), ...env };
}
const parseEnvText = (envText) => (envText == null ? {} : parseEnv(String(envText).replace(/\r\n/g, '\n')));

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

/**
 * DB 대상 검사(TP101B-04) — .env 파일의 두 주소와 E2E 자식에 넘길 환경 변수의 두 주소(있을 때)를 각각 기대 DB 와 비교. 문제 목록.
 * expected = null 이면 기대 DB 를 정할 수 없음(worktree 배정 기록 없음).
 */
export function dbTargetProblems({ fileEnv, childEnv, expected }) {
  if (!expected) return ['배정 기록(neodb-worktrees.json)에 이 worktree DB 가 없다 — scripts/worktree-env.ps1 을 먼저 실행한다'];
  const hint = expected === GATE_DB ? ' — npm run e2e:db:prepare -- --write-env 로 맞춘 뒤 다시' : ' — scripts/worktree-env.ps1 로 맞춘 뒤 다시';
  const out = [];
  for (const k of URL_KEYS) {
    const f = dbNameOf(fileEnv?.[k]);
    if (f !== expected) out.push(`.env 의 ${k} 의 DB 가 ${expected} 가 아니다(${f || '없음'})${hint}`);
    if (childEnv?.[k] != null) {
      const c = dbNameOf(childEnv[k]);
      if (c !== expected) out.push(`E2E 에 넘길 환경 변수 ${k} 의 DB 가 ${expected} 가 아니다(${c || '없음'}) — 그 환경 변수를 지우거나 맞춘다`);
    }
  }
  return out;
}

/** 주소에 application_name 이 있으면 문제(TP101B-04) — 서버마다 주는 고유 접속 이름(PGAPPNAME)을 덮어 실제 접속 DB 를 확인할 수 없다 */
export function urlAppNameProblems(env) {
  const out = [];
  for (const k of URL_KEYS) {
    if (!env?.[k]) continue;
    let has = false;
    try { has = [...new URL(env[k]).searchParams.keys()].some((q) => q.toLowerCase() === 'application_name'); } catch { has = /[?&]application_name=/i.test(env[k]); }
    if (has) out.push(`${k} 주소에 application_name 이 있다 — ci:e2e 가 서버마다 주는 고유 접속 이름을 덮는다. 주소에서 빼고 다시`);
  }
  return out;
}

/**
 * E2E 자식(npm run e2e) 환경 — TP101B-02 · 04 · 05.
 * - E2E_REUSE_SERVER=0(.env 의 1 을 덮는다) · NEODB_CI_RUN=실행 ID(playwright.config 가 서버마다 PGAPPNAME '<ID>-api' · '<ID>-web' 을 준다).
 *   부모의 PGAPPNAME 은 넘기지 않는다.
 * - Playwright JSON 리포터가 읽는 출력 변수(1.65 runner resolveOutputFile — PLAYWRIGHT_JSON_OUTPUT_FILE 이 설정 outputFile 보다 우선,
 *   다음 _DIR · _NAME)를 모두 임시 경로로 명시해 덮는다. 같은 접두의 다른 대소문자 키는 지운다(Windows 환경 이름은 대소문자 무시).
 *   process.loadEnvFile 은 있는 값을 덮지 않아 .env 의 값도 쓰이지 않는다.
 */
export function e2eChildEnv(baseEnv, { rawPath, runId }) {
  const env = {};
  for (const [k, v] of Object.entries(baseEnv ?? {})) {
    if (/^PLAYWRIGHT_JSON_OUTPUT_/i.test(k) || /^PGAPPNAME$/i.test(k) || /^E2E_REUSE_SERVER$/i.test(k) || /^NEODB_CI_RUN$/i.test(k)) continue;
    env[k] = v;
  }
  return {
    ...env, E2E_REUSE_SERVER: '0', NEODB_CI_RUN: runId,
    PLAYWRIGHT_JSON_OUTPUT_FILE: rawPath, PLAYWRIGHT_JSON_OUTPUT_DIR: path.dirname(rawPath), PLAYWRIGHT_JSON_OUTPUT_NAME: rawPath,
  };
}

/** API 서버의 고유 접속 이름(playwright-reporters ciServerEnv 와 같은 꼴) */
export const apiAppName = (runId) => `${runId}-api`;

/** 가린 결과 게시(TP101B-06 · 07) — 구조 보존 가림 뒤 상위 폴더를 만들고 쓴다(깨끗한 체크아웃엔 playwright-report/ 가 없다) */
export function publishResult(deps, p, report, values) {
  deps.makeDir(path.dirname(p));
  deps.writeFile(p, `${JSON.stringify(maskJsonValue(report, values), null, 2)}\n`);
}

/**
 * 보류 근거 행 표 — test:record 와 같은 판정(TPG6F31-01 · D-022 덧붙임 1): 원본 assign.json 의 행 · 화면 항목(assignBasisOf)에 사람이 적은 단계 · 작업만.
 * 추적표(requirements.json)는 ‘배정된 행’으로 좁히는 데만 쓴다(참조 행을 따라 올린 생성 단계는 근거가 아니다). 작업 목록 = 01-task-list(trace-lib taskIds).
 * 셋 중 하나라도 읽지 못하면 빈 Map(뒤 단계 fixme 허용 없음). Map(id → { phase, tasks } | { problem }).
 */
export function deferralRowsOf(readFile, cwd) {
  try {
    const assign = JSON.parse(readFile(path.join(cwd, ASSIGN_FILE)));
    const req = JSON.parse(readFile(path.join(cwd, REQUIREMENTS_FILE)));
    return deferralRowPhases(assign, req, taskIds(cwd));
  } catch { return new Map(); }
}

/**
 * 허용하는 fixme 인가 — test:record 보류와 같은 판정(TPG6F31-01): 시도가 fixme 단독으로 건너뛰어졌고(fixmeSkipped — skip 등 다른 주석이 섞이면 아니다),
 * 제목의 행 태그가 모두 원본 배정 근거(deferralRowsOf)에 있고 그 단계 · 묶음 이름 단계가 지금 단계보다 뒤(deferredFixme). 허용이면 { ids, phases }, 아니면 null
 */
function futureRowFixme(t, title, phase, rowPhases) {
  return fixmeSkipped(t) ? deferredFixme(title, phase, rowPhases) : null;
}

/**
 * Playwright JSON 결과 판정(TP101B-03) — 시험마다 본다(stats 를 쓰지 않는다).
 * report = 읽어 푼 원본 객체(없거나 못 풀면 null), code = 러너 종료 코드, phase = 지금 단계, rowPhases = deferralRowsOf 결과.
 * 통과 = 러너 0 · 시험 > 0 · 설정 프로젝트마다 실행된 시험 > 0 · 실패 · 예상된 실패 · 건너뜀(허용 뒤 단계 fixme 밖) · 불안정 · 전역 오류 0.
 */
export function judgeReport(report, code, { phase = DEFAULT_PHASE, rowPhases = new Map() } = {}) {
  const reasons = [];
  if (code !== 0) reasons.push(`Playwright 종료 코드 ${code}`);
  if (!report || typeof report !== 'object' || !Array.isArray(report.suites)) {
    reasons.push('Playwright JSON 결과 파일이 없거나 읽을 수 없다 — 실행되지 않았다');
    return { ok: false, counts: null, projects: {}, allowedFixme: [], problems: [], reasons };
  }
  const counts = { total: 0, passed: 0, failed: 0, expectedFail: 0, skipped: 0, allowedFixme: 0 };
  const required = (Array.isArray(report.config?.projects) ? report.config.projects : []).map((p) => p?.name).filter((n) => typeof n === 'string');
  const projects = Object.fromEntries(required.map((n) => [n, 0]));
  const allowedFixme = [];
  const problems = [];
  const base = report.config?.rootDir ?? process.cwd();
  eachPlaywrightSpec(report, base, (sp, file) => {
    for (const t of sp.tests ?? []) {
      counts.total++;
      const name = String(t.projectName ?? '');
      if ((t.results ?? []).some((r) => r.status !== 'skipped')) projects[name] = (projects[name] ?? 0) + 1;
      let st = playwrightStatus(t);
      if (st === null && t.status === 'flaky') st = 'flaky';
      if (st === null) { counts.passed++; continue; }
      if (st === 'fixme') {
        const ok = futureRowFixme(t, sp.title, phase, rowPhases);
        if (ok) { counts.allowedFixme++; allowedFixme.push({ file, line: sp.line, title: sp.title, ...ok }); continue; }
      }
      if (st === 'expected-fail') counts.expectedFail++;
      else if (st === 'fixme' || st === 'skipped') counts.skipped++;
      else counts.failed++;
      problems.push({ file, line: sp.line, title: sp.title, project: name, status: st });
    }
  });
  if (counts.total === 0) reasons.push('시험 수 0 — 실행된 시험이 없다');
  if (counts.failed) reasons.push(`실패 ${counts.failed}`);
  if (counts.expectedFail) reasons.push(`예상된 실패(test.fail) ${counts.expectedFail} — 통과가 아니다`);
  if (counts.skipped) reasons.push(`건너뜀(skip · fixme) ${counts.skipped} — 배정 단계가 ${phase} 보다 뒤인 배정 행 fixme 말고는 통과가 아니다`);
  if (!required.length) reasons.push('결과에 Playwright 설정 프로젝트 목록(config.projects)이 없다 — 필수 프로젝트를 확인할 수 없다');
  for (const n of required) if (!projects[n]) reasons.push(`프로젝트 ${n} 에서 실행된 시험 0`);
  const errs = Array.isArray(report.errors) ? report.errors.length : 0;
  if (errs) reasons.push(`전역 오류 ${errs}`);
  return { ok: reasons.length === 0, counts, projects, allowedFixme, problems, reasons };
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

/**
 * 프로세스 표 글 → [{ pid, ppid, start }]. Windows = 'pid ppid 생성시각(FILETIME)' 줄 · posix = ps -o pid=,ppid=,lstart= 줄(start = ms).
 * Windows FILETIME(약 1.3e17)은 Number 정밀도(2^53)를 넘어 가까운 시각이 같은 값으로 뭉개진다 — BigInt 로 둔다(TP101B-01).
 */
export function parseProcessTable(text, platform = process.platform) {
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    let start;
    if (platform === 'win32') { if (!/^\d+$/.test(m[3])) continue; start = BigInt(m[3]); } else { start = Date.parse(m[3]); if (!Number.isFinite(start)) continue; }
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), start });
  }
  return out;
}

/** 같은 프로세스인가(TP101B-01) — PID · 시작 시각 · 부모가 모두 같을 때만. 어느 쪽이든 못 읽었으면(null) 아니다 */
export function sameProcess(want, now) {
  return !!want && !!now && want.pid === now.pid && want.start === now.start && want.ppid === now.ppid;
}

/**
 * 이번 실행이 띄운 프로세스 기록(TP101B-01) — 소유 = 자식(PID + 시작 시각)과 그 자손. 자손은 부모가 살아 있을 때 본 것(기록)이거나,
 * 살아 있는 소유 프로세스의 자식이면서 부모보다 늦게 시작한 것(PID 재사용 막음). 키는 'PID@시작 시각'이라 재사용된 PID 는 소유가 아니다.
 */
export function processOwner() {
  const owned = new Set();
  const key = (e) => `${e.pid}@${e.start}`;
  const snap = (table) => {
    let frontier = table.filter((e) => owned.has(key(e)));
    while (frontier.length) {
      const next = [];
      for (const p of frontier) {
        for (const c of table) {
          if (c.ppid === p.pid && c.pid !== p.pid && c.start >= p.start && !owned.has(key(c))) { owned.add(key(c)); next.push(c); }
        }
      }
      frontier = next;
    }
  };
  return {
    setRoot(pid, table) {
      const e = table.find((x) => x.pid === pid);
      if (e) owned.add(key(e));
      snap(table);
    },
    snap,
    owns(pid, table) {
      snap(table);
      const e = table.find((x) => x.pid === pid);
      return !!e && owned.has(key(e));
    },
    get size() { return owned.size; },
  };
}

/** 실제 Node 연결 */
export function nodeCiDeps(root) {
  const realpath = (p) => { try { return realpathSync.native(p); } catch { return p; } };
  const cwd = realpath(root);
  const win = process.platform === 'win32';
  const exec = (cmd, args, { env } = {}) => {
    const r = spawnSync(cmd, args, { cwd, env: env ?? process.env, encoding: 'utf8', windowsHide: true });
    return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr || (r.error ? r.error.message : '') };
  };
  const execAsync = (cmd, args) => new Promise((done) => {
    execFile(cmd, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => done(err && !stdout ? '' : String(stdout ?? '')));
  });
  // npm 은 Windows 에서 npm.cmd 라 셸로 부른다(인자는 이 파일의 고정 값뿐). 출력은 줄 단위로 가린 뒤 보인다.
  const runStream = (cmd, args, { env, values, onSpawn }) => new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env, shell: cmd === 'npm' && win, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    if (p.pid) onSpawn?.(p.pid);
    const out = lineMasker((s) => process.stdout.write(s), values);
    const err = lineMasker((s) => process.stderr.write(s), values);
    p.stdout.on('data', (c) => out.push(c));
    p.stderr.on('data', (c) => err.push(c));
    p.once('error', (e) => { err.push(`${e.message}\n`); });
    p.once('close', (code) => { out.end(); err.end(); done(code ?? 1); });
  });
  const processTable = async () => {
    if (win) {
      const ps = "Get-CimInstance Win32_Process | ForEach-Object { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.CreationDate.ToFileTimeUtc() } }";
      return parseProcessTable(await execAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]), 'win32');
    }
    return parseProcessTable(await execAsync('ps', ['-A', '-o', 'pid=,ppid=,lstart=']), process.platform);
  };
  const listeners = async (port) => {
    if (win) return listeningPids(await execAsync('netstat', ['-ano', '-p', 'tcp']), port);
    return (await execAsync('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN'])).split(/\s+/).filter(Boolean).map(Number);
  };
  // 끄기 직전 다시 확인(TP101B-01) — Windows: 프로세스 핸들을 먼저 열어(열린 핸들이 있는 동안 PID 는 재사용되지 않는다) 그 상태에서
  // 시작 시각(CIM CreationDate — 표와 같은 정밀도) · 부모를 다시 읽고, 기록과 같을 때만 핸들을 쥔 채 트리째 끝낸다.
  // posix: 다시 읽고(ps) 같을 때만 SIGKILL(핸들이 없어 읽기와 끄기 사이 아주 짧은 틈은 남는다). 못 읽으면 끄지 않는다.
  // 돌려줌: { killed, now: 다시 읽은 { pid, ppid, start } | null }
  const killIfSame = async (pid, want) => {
    if (!Number.isInteger(pid) || pid <= 0) return { killed: false, now: null };
    if (win) {
      const ps = [
        '$ErrorActionPreference = "Stop"',
        `try { $p = [System.Diagnostics.Process]::GetProcessById(${pid}); $null = $p.Handle } catch { 'GONE'; exit 0 }`,
        'try {',
        `  $c = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"`,
        "  if (-not $c -or -not $c.CreationDate) { 'GONE'; exit 0 }",
        "  $now = '{0} {1} {2}' -f $c.ProcessId, $c.ParentProcessId, $c.CreationDate.ToFileTimeUtc()",
        '  $now',
        `  if ($now -eq '${pid} ${Number(want?.ppid)} ${String(want?.start)}') { & taskkill.exe /PID ${pid} /T /F | Out-Null; 'KILLED' }`,
        '} finally { $p.Dispose() }',
      ].join('\n');
      const out = await execAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
      const now = parseProcessTable(out, 'win32')[0] ?? null;
      const killed = /^KILLED\s*$/m.test(out) && sameProcess(want, now);
      return { killed, now };
    }
    const now = parseProcessTable((await execAsync('ps', ['-o', 'pid=,ppid=,lstart=', '-p', String(pid)])), process.platform)[0] ?? null;
    if (!sameProcess(want, now)) return { killed: false, now };
    try { process.kill(pid, 'SIGKILL'); return { killed: true, now }; } catch { return { killed: false, now }; }
  };
  const httpGet = async (url) => {
    try { return (await fetch(url, { signal: AbortSignal.timeout(5000) })).status; } catch { return 0; }
  };
  // pg 는 이 체크아웃의 node_modules 에서(루트 의존성). 실행 이름을 붙여 서버 접속 관찰에서 이 확인 접속을 뺀다.
  const pg = () => createRequire(path.join(cwd, 'package.json'))('pg');
  const query = async (url, sql, params) => {
    const { Client } = pg();
    const c = new Client({ connectionString: url, application_name: 'neodb-ci-e2e-check', connectionTimeoutMillis: 5000 });
    await c.connect();
    try { return (await c.query(sql, params)).rows; } finally { await c.end().catch(() => {}); }
  };
  return {
    cwd, env: process.env, exec, runStream, probePort, processTable, listeners, killIfSame, httpGet, platform: process.platform,
    currentDb: async (url) => (await query(url, 'select current_database() as db'))[0]?.db ?? '',
    sessionDbs: async (url, appName) => (await query(url, 'select distinct datname from pg_stat_activity where application_name = $1 and datname is not null', [appName])).map((r) => r.datname),
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
    runId: () => `neodb-ci-e2e-${process.pid}-${Date.now()}`,
    tempDir: () => mkdtempSync(path.join(tmpdir(), 'ci-e2e-')),
    removeDir: (p) => rmSync(p, { recursive: true, force: true }),
    readFile: (p) => readFileSync(p, 'utf8'),
    makeDir: (p) => mkdirSync(p, { recursive: true }),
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

/**
 * 서버 정리 확인(TP101B-01) — 포트가 닫힐 때까지 기다리고(webServer 가 내린다), 남은 포트는 듣는 프로세스가 이번 실행 소유(owner)일 때만
 * 트리째 끝낸 뒤 다시 확인. 소유를 확인 못 한 프로세스는 끄지 않는다. { left: 남은 포트, foreign: [{ port, pid }] }
 */
export async function cleanupServers(deps, ports, owner, opts) {
  const left = await waitPortsFree(deps, ports, opts);
  if (!left.length) return { left: [], foreign: [] };
  const table = await deps.processTable();
  const foreign = [];
  for (const p of left) {
    const pids = await deps.listeners(p);
    if (!pids.length) deps.log(`[ci:e2e] 정리: 포트 ${p} 를 듣는 프로세스를 찾지 못했다`);
    for (const pid of pids) {
      if (owner.owns(pid, table)) {
        const want = table.find((x) => x.pid === pid);
        const r = await deps.killIfSame(pid, want);
        if (r.killed) deps.log(`[ci:e2e] 정리: 포트 ${p} 에 남은 이번 실행의 서버 프로세스 ${pid} 를 끝냈다(끄기 직전 시작 시각 · 부모 재확인)`);
        else {
          foreign.push({ port: p, pid, changed: true });
          deps.log(`[ci:e2e] 정리: 포트 ${p} 의 프로세스 ${pid} — 끄기 직전 다시 읽은 값(${r.now ? `부모 ${r.now.ppid} · 시작 ${r.now.start}` : '읽지 못함'})이 기록(부모 ${want.ppid} · 시작 ${want.start})과 달라 끄지 않는다`);
        }
      } else {
        foreign.push({ port: p, pid });
        deps.log(`[ci:e2e] 정리: 포트 ${p} 의 프로세스 ${pid} 는 이번 실행이 띄운 것으로 확인되지 않아 끄지 않는다`);
      }
    }
  }
  return { left: await waitPortsFree(deps, left, opts), foreign };
}

/** 실행. deps = nodeCiDeps 꼴. 종료 코드는 머리말. */
export async function runCiE2e(argv, deps) {
  const { log, error } = deps;
  let args;
  try { args = parseCiArgs(argv); } catch (e) { error(`${e.message}\n${USAGE}`); return 2; }
  if (args.help) { log(USAGE); return 0; }

  const readEnvFile = () => { try { return deps.readFile(path.join(deps.cwd, '.env')); } catch { return null; } };
  let envText = readEnvFile();
  if (envText === null) { error('[ci:e2e] .env 가 없다 — worktree 는 scripts/worktree-env.ps1, main 은 npm run e2e:db:prepare 로 먼저 맞춘다'); return 1; }
  const { E2E_REUSE_SERVER: _reuse, ...baseEnv } = deps.env;
  let fileEnv = parseEnvText(envText);
  // 가림 목록 — 파일 값과 프로세스 값 모두(로그인 fixture 는 .env 의 TEST_PASSWORD 를 직접 읽는다)
  let values = secretValues(fileEnv, deps.env);
  const say = (s) => log(maskText(s, values));
  const fail = (s) => { error(maskText(`[ci:e2e] 실패: ${s}`, values)); return 1; };

  // ① 체크아웃 판정 + 기대 DB
  const g = deps.exec('git', ['-C', deps.cwd, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'], { env: gitEnv(deps.env) });
  const [top, gitDir, commonDir] = String(g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !top || !gitDir || !commonDir) return fail(`git 판정 실패(rev-parse 종료 코드 ${g.code})`);
  const worktree = isWorktree({ gitDir, commonDir, cwd: deps.cwd, platform: deps.platform });
  let expected = GATE_DB;
  if (worktree) {
    let regText = null;
    try { regText = deps.readFile(path.join(commonDir, REGISTRY_FILE)); } catch { regText = null; }
    expected = registryDb(regText, registryKey(top, deps.platform));
  }
  const childDbEnv = Object.fromEntries(URL_KEYS.filter((k) => baseEnv[k] != null).map((k) => [k, baseEnv[k]]));
  let p = [...dbTargetProblems({ fileEnv, childEnv: childDbEnv, expected }), ...urlAppNameProblems(fileEnv), ...urlAppNameProblems(childDbEnv)];
  if (p.length) return fail(p.join(' / '));
  const step = dbStep(worktree);

  // ② DB 준비
  say(`[ci:e2e] ① ${worktree ? 'worktree' : '기본 체크아웃'}(기대 DB ${expected}) — ② ${step.title}: npm run ${step.script}`);
  const dbCode = await deps.runStream('npm', ['run', step.script], { env: baseEnv, values });
  if (dbCode !== 0) return fail(`npm run ${step.script} 종료 코드 ${dbCode}${worktree ? ' — TEMPLATE 이 없으면 시드 뒤 npm run e2e:db:reset -- --snapshot 를 한 번' : ''}`);
  envText = readEnvFile();
  if (envText === null) return fail('.env 를 다시 읽지 못했다');
  fileEnv = parseEnvText(envText);
  values = secretValues(fileEnv, deps.env);
  p = [...dbTargetProblems({ fileEnv, childEnv: childDbEnv, expected }), ...urlAppNameProblems(fileEnv)];
  if (p.length) return fail(p.join(' / '));
  const env = { ...fileEnv, ...baseEnv }; // 서버(node --env-file) · 설정(loadEnvFile)과 같은 우선순위 — 환경 변수 > .env
  // 실제 접속 DB — 자식이 쓸 두 주소로 붙어 current_database()
  const actual = {};
  for (const k of URL_KEYS) {
    try { actual[k] = await deps.currentDb(env[k]); } catch (e) { return fail(`${k} 로 DB 에 접속하지 못했다: ${e.message}`); }
    if (actual[k] !== expected) return fail(`${k} 로 실제 접속한 DB 가 ${actual[k] || '(없음)'} — 기대 ${expected}`);
  }
  say(`[ci:e2e] 접속 DB(current_database): ${URL_KEYS.map((k) => `${k} → ${actual[k]}`).join(' · ')}`);

  // ③ 포트 비어 있는지
  let ports;
  try { ports = checkoutPorts(env); } catch (e) { return fail(e.message); }
  const portList = [ports.API_PORT, ports.WEB_PORT];
  const busy = [];
  for (const port of portList) if (await deps.probePort(port)) busy.push(port);
  if (busy.length) return fail(`포트 ${busy.join(' · ')} 에 이미 서버가 떠 있다 — 다른 체크아웃 서버를 시험하지 않게 재사용하지 않는다. 그 서버를 끄고 다시`);

  // ④ E2E — 서버는 playwright.config.ts webServer 가 띄운다. 원본 결과는 임시 폴더에.
  const rowPhases = deferralRowsOf(deps.readFile, deps.cwd); // 원본 배정 근거 — 못 읽으면 뒤 단계 fixme 허용 없음
  const resultPath = path.join(deps.cwd, RESULT_FILE);
  deps.remove(resultPath); // 지난 결과를 이번 결과로 세지 않게
  const tmp = deps.tempDir();
  const rawPath = path.join(tmp, 'playwright.json');
  const runId = deps.runId();
  const appName = apiAppName(runId);
  const readyUrl = `http://localhost:${ports.API_PORT}/readyz`;
  const owner = processOwner();
  const serverDbs = new Set();
  let apiConfirmed = false;
  let sessionErr = '';
  const pending = new Set();
  const track = (fn) => { const pr = (async () => fn())().catch(() => {}); pending.add(pr); pr.finally(() => pending.delete(pr)); };
  const tick = async () => {
    try { owner.snap(await deps.processTable()); } catch { /* 다음 틱 */ }
    // TP101B-04: API 에 DB 를 쓰는 요청(/readyz — select 1)을 보낸 **뒤** 그 서버의 고유 이름 세션의 DB 를 본다(풀이 늦게 붙어도 이 순서면 보인다)
    if ((await deps.httpGet(readyUrl)) !== 200) return;
    try {
      const dbs = await deps.sessionDbs(env.DATABASE_OWNER_URL, appName);
      for (const d of dbs) serverDbs.add(d);
      if (dbs.includes(expected)) apiConfirmed = true;
      sessionErr = '';
    } catch (e) { sessionErr = e.message; }
  };
  say(`[ci:e2e] ③ 포트 API ${ports.API_PORT} · 웹 ${ports.WEB_PORT} 비어 있음 — ④ npm run e2e(webServer 가 서버를 띄움, E2E_REUSE_SERVER=0 · API 접속 이름 ${appName})`);
  let code = 1;
  let cleanup = { left: [], foreign: [] };
  let v;
  try {
    let stop = () => {};
    try {
      const childEnv = e2eChildEnv(baseEnv, { rawPath, runId });
      code = await deps.runStream('npm', ['run', 'e2e'], {
        env: childEnv, values,
        onSpawn: (pid) => {
          track(async () => owner.setRoot(pid, await deps.processTable()));
          stop = deps.every(TICK_MS, () => track(tick));
        },
      });
    } catch (e) {
      error(maskText(`[ci:e2e] npm run e2e 실행 오류: ${e.message}`, values));
      code = 1;
    } finally {
      stop();
      await Promise.all([...pending]);
      // ⑤ 정리 확인 — 실패해도. 이번 실행 소유로 확인된 프로세스만 끝낸다.
      cleanup = await cleanupServers(deps, portList, owner);
    }

    // ⑥ 판정 — 원본으로 판정한 뒤, 가린 결과만 게시
    let report = null;
    if (deps.exists(rawPath)) { try { report = JSON.parse(deps.readFile(rawPath)); } catch { report = null; } }
    v = judgeReport(report, code, { phase: args.phase, rowPhases });
    if (report) {
      publishResult(deps, resultPath, report, values);
      const short = shortSecretHits(report, values);
      if (short.length) v.reasons.push(`짧은 비밀 값(${short.map((s) => `${s.length}자`).join(' · ')})이 결과 글에 있다 — 가림이 과할 수 있어 판정 실패. 비밀 값을 ${SHORT_SECRET}자 이상으로`);
    }
  } finally {
    deps.removeDir(tmp);
  }
  for (const f of cleanup.foreign) {
    v.reasons.push(f.changed ? `포트 ${f.port} 의 프로세스 ${f.pid} 가 끄기 직전 다시 읽은 시작 시각 · 부모가 기록과 달라(PID 재사용 · 이미 끝남) 끄지 않았다. 확인 뒤 직접 정리`
      : `포트 ${f.port} 를 이번 실행이 띄우지 않은 프로세스 ${f.pid} 이 잡고 있다 — 끄지 않았다. 확인 뒤 직접 정리`);
  }
  if (cleanup.left.length) v.reasons.push(`서버 정리 실패 — 포트 ${cleanup.left.join(' · ')} 가 아직 열려 있다`);
  const others = [...serverDbs].filter((d) => d !== expected);
  if (others.length) v.reasons.push(`서버가 기대 DB(${expected}) 밖의 DB ${others.join(' · ')} 에 접속했다`);
  else if (!apiConfirmed) v.reasons.push(`API 서버(${appName})의 실제 접속 DB 를 확인하지 못했다(/readyz 뒤 pg_stat_activity application_name=${appName}${sessionErr ? ` · 조회 오류: ${sessionErr}` : ''})`);
  const c = v.counts;
  say(`[ci:e2e] 서버 접속 DB(/readyz 뒤 pg_stat_activity ${appName}): ${serverDbs.size ? [...serverDbs].join(' · ') : '(확인 못함)'}`);
  say(`[ci:e2e] ⑤ 서버 정리 ${cleanup.left.length || cleanup.foreign.length ? '실패' : '됨'} — ⑥ 결과 ${resultPath}${c ? ` · 시험 ${c.total}(통과 ${c.passed} · 실패 ${c.failed} · 예상된 실패 ${c.expectedFail} · 건너뜀 ${c.skipped} · 허용한 뒤 단계 fixme ${c.allowedFixme})` : ''}`);
  if (c) say(`[ci:e2e] 프로젝트별 실행: ${Object.entries(v.projects).map(([n, k]) => `${n} ${k}`).join(' · ') || '(없음)'}`);
  for (const a of v.allowedFixme) say(`[ci:e2e] 허용한 뒤 단계 fixme(배정 ${a.phases.join(' · ')} > ${args.phase}): ${a.file}:${a.line ?? '?'} ${a.title}`);
  for (const pr of v.problems.slice(0, 30)) say(`[ci:e2e] 통과 아님(${pr.status}): ${pr.file}:${pr.line ?? '?'} [${pr.project}] ${pr.title}`);
  if (v.reasons.length) return fail(v.reasons.join(' / '));
  say('[ci:e2e] 통과');
  return 0;
}

