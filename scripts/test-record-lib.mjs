// 시험 결과 기록 — 순수 함수(test:record · test:report 가 쓴다). 기준: docs/impl/03-test-plan.md §6-1
//
// 실행 요약 파일(docs/impl/test-runs/<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json · .md)은 실행마다 새 파일이다.
// 요약에는 비밀번호 · 토큰 · 쿠키 · 개인정보를 넣지 않는다(redact) — 시험 계정 이름(tadm 등)은 남긴다. 첨부 · 스택은 넣지 않는다.
// 파일은 저장소 기준 상대 경로만(repoFile), 메시지의 홈 · 절대 경로는 가린다(scrubPaths) — 요약은 커밋된다.
// 가릴 값은 secretValues 한 곳에서 정한다(.env + 프로세스 환경 변수) — 제목 · [ID] · 메시지 · 문제 · 파일 이름 모두에 적용(buildSummary).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseEnv } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { metaRunnerProblems, REQUIRED_RUNNERS, RUN_FACT_FILES, runFactContentProblems } from './trace-runner.mjs';
import { inputsHash, isAssignedRow, pIdx, taskIds } from './trace-lib.mjs';

export const GATES = ['G1', 'G5', 'G6'];
const FLAGS = ['--task', '--phase', '--gate', '--round', '--model'];
const TASK_ID = /^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/;
const PHASE = /^P[0-6]$/;
const RUN_DIR = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
// trace-check.mjs 의 TAG 와 같은 모양 — 시험 제목 자체의 [ID]
const TAG = /\[([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9._]+)+)\]/g;
const MESSAGE_MAX = 300;

/**
 * test:record 인자. `--index` 면 목록 만들기, 아니면 작업(--task) 또는 단계(--phase) · 관문 · 회차 · 모델.
 * @param {string[]} argv
 */
export function parseRecordArgs(argv) {
  if (argv.includes('--index')) return { index: true };
  const v = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!FLAGS.includes(a)) throw new Error(`모르는 인자: ${a}`);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) throw new Error(`${a} 값이 없다`);
    v[a.slice(2)] = val;
    i++;
  }
  if (v.task && v.phase) throw new Error('--task 와 --phase 는 함께 쓸 수 없다');
  if (!v.task && !v.phase) throw new Error('--task <작업 ID> 또는 --phase <단계> 중 하나가 필요하다');
  if (v.task && !TASK_ID.test(v.task)) throw new Error(`작업 ID 형식이 아니다: ${v.task}`);
  if (v.phase && !PHASE.test(v.phase)) throw new Error(`단계는 P0 ~ P6: ${v.phase}`);
  if (!GATES.includes(v.gate)) throw new Error(`관문은 ${GATES.join(' · ')} 중 하나: ${v.gate ?? '(없음)'}`);
  const round = String(v.round ?? '').replace(/^수정\s*/, '');
  if (round !== '처음' && !/^[1-9]\d*$/.test(round)) throw new Error(`회차는 처음 또는 수정 번호(1 이상): ${v.round ?? '(없음)'}`);
  return { index: false, task: v.task ?? null, phase: v.phase ?? null, gate: v.gate, round, model: v.model ?? '' };
}

const pad = (n) => String(n).padStart(2, '0');
/** 로컬 시각 YYYYMMDD-HHmm */
export const formatStamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const roundName = (r) => (r === '처음' ? '처음' : `수정${r}`);
const label = ({ task, phase, gate }) => task ?? `${phase}-${gate}`;

/** <YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차> (확장자 없음) */
export const summaryBaseName = ({ date, task, phase, gate, round }) => `${formatStamp(date)}_${label({ task, phase, gate })}_${roundName(round)}`;

/** 새 파일로만 쓴다 — 같은 이름이 있으면 덮어쓰지 않고 실패. */
export function writeNewFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, content, { flag: 'wx' });
  } catch (e) {
    if (e?.code === 'EEXIST') throw new Error(`이미 있다 — 덮어쓰지 않는다: ${path}`);
    throw e;
  }
}

/** 시험 제목의 [ID] 추적 태그(순서대로 · 중복 없이). */
export const traceIds = (title) => [...new Set([...String(title).matchAll(TAG)].map((m) => m[1]))];

// 비밀 이름 규칙(대소문자 무시) — 이 조각이 이름에 든 변수의 값은 가린다. .env · 프로세스 환경 변수 모두(수정 2 보안 판정).
const SECRET_NAME = /PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|PRIVATE[_-]?KEY|COOKIE|SESSION/i;
// .env 는 이 저장소가 정한 파일이라 수정 1 의 넓은 조각(DB_PASS · SIGNING_KEY 등)도 그대로 가린다.
// 프로세스 환경 변수에는 쓰지 않는다 — PWD(현재 폴더) · SSH_ASKPASS 같은 값으로 글을 지우지 않게.
const ENV_FILE_NAME = /PASS|PWD|KEY|CREDENTIAL|PRIVATE/i;
const URL_PASSWORD = /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]*:([^\s/@]+)@/gi;
const SECRET_MIN = 4;

/** 가릴 값 모으기 — 4자 이상만(짧은 값으로 글 전체를 지우지 않게). 여러 줄 값은 줄마다도(실패 메시지는 첫 줄만 남기므로). */
const collector = (out = new Set()) => {
  const add = (v) => {
    const val = String(v ?? '');
    if (val.length >= SECRET_MIN) out.add(val);
    if (val.includes('\n')) for (const l of val.split(/\r?\n/)) if (l.trim().length >= SECRET_MIN) out.add(l.trim());
  };
  const addUrlPasswords = (v) => {
    for (const m of String(v ?? '').matchAll(URL_PASSWORD)) {
      add(m[1]);
      try { add(decodeURIComponent(m[1])); } catch { /* 잘못된 % 인코딩 — 원래 값만 */ }
    }
  };
  return { out, add, addUrlPasswords };
};

/**
 * .env 글에서 가릴 값(4자 이상) — 비밀 이름(SECRET_NAME + .env 전용 넓은 조각) 변수의 값 + 모든 값 안 URL 의 비밀번호.
 * 값은 Node 가 읽는 그대로(util.parseEnv = node --env-file — apps/api · packages/db 가 .env 를 이렇게 읽는다: 인라인 주석 · 따옴표 · 공백 · CRLF · 여러 줄).
 * 다른 도구가 줄을 글자 그대로 읽는 경우까지 줄의 원래 값(따옴표만 벗김)도 더한다 — 더 가리는 것은 안전하다.
 */
export function secretValuesFromEnv(text) {
  const src = String(text ?? '');
  const { out, add, addUrlPasswords } = collector();
  const secretName = (k) => SECRET_NAME.test(k) || ENV_FILE_NAME.test(k);
  let parsed = {};
  try { parsed = parseEnv(src); } catch { /* 해석 실패 — 아래 줄 단위 값만 */ }
  for (const [k, v] of Object.entries(parsed)) {
    if (secretName(k)) add(v);
    addUrlPasswords(v);
  }
  for (const line of src.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*)$/.exec(line);
    if (m && secretName(m[1])) add(m[2].trim().replace(/^(['"`])(.*)\1$/, '$2'));
  }
  return [...out];
}

/**
 * 요약에서 가릴 값 — 한 곳에서 정한다(test:record 가 이 목록을 buildSummary 에 넘긴다).
 *  ① .env 값(secretValuesFromEnv) ② 프로세스 환경 변수 중 이름이 비밀 규칙(SECRET_NAME)인 변수의 값 — CI · 셸에서만 준 TEST_PASSWORD 등
 *  ③ 두 출처의 URL 형식 값(DATABASE_URL 등)의 비밀번호 부분. 4자 미만은 뺀다.
 * @param {{ envText?: string, env?: Record<string, string | undefined> }} [p]
 */
export function secretValues({ envText = '', env = {} } = {}) {
  const { out, add, addUrlPasswords } = collector(new Set(secretValuesFromEnv(envText)));
  for (const [k, v] of Object.entries(env ?? {})) {
    if (typeof v !== 'string') continue;
    if (SECRET_NAME.test(k)) add(v);
    addUrlPasswords(v);
  }
  return [...out];
}

/**
 * 비밀 값 가리기 — .env 비밀 값(글자 그대로) · Cookie/Set-Cookie 헤더 · Bearer · password=/: · URL 계정:비밀번호 · 이메일.
 * @param {string} text
 * @param {string[]} secrets
 */
export function redact(text, secrets) {
  let s = String(text);
  for (const sec of [...secrets].filter(Boolean).sort((a, b) => b.length - a.length)) s = s.split(sec).join('***');
  return s
    .replace(/(\b(?:Set-Cookie|Cookie)\s*:\s*)[^\r\n]*/gi, '$1***')
    .replace(/(\bBearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi, '$1***')
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1***@')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[이메일]');
}

// eslint-disable-next-line no-control-regex
const firstLine = (m) => String(m ?? '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
const norm = (p) => String(p ?? '').replace(/\\/g, '/');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OUTSIDE = '<저장소 밖>';

/**
 * 요약에 쓰는 시험 파일 경로 — 저장소 기준 상대 경로만. 저장소 밖(절대 경로 · 위로 나가는 상대 경로)이면 '<저장소 밖>/<이름>'.
 * 구분자(\\ · /) · 드라이브 대소문자 · file:// 는 가리지 않는다.
 */
export function repoFile(name, root) {
  let n = norm(name).trim();
  if (!n) return '';
  const base = n.split('/').filter(Boolean).at(-1) ?? '';
  const outside = () => (base ? `${OUTSIDE}/${base}` : OUTSIDE);
  // file: 주소(file:/ · file:// · file:/// · file://localhost/ · file://<서버>/) → 경로. 드라이브가 아니면 뿌리(/)부터.
  const url = /^file:\/*(?:localhost\/+)?/i.exec(n);
  if (url) n = `/${n.slice(url[0].length)}`;
  n = n.replace(/^\/+([A-Za-z]:\/)/, '$1');
  const r = norm(root).replace(/\/+$/, '');
  if (r && n.toLowerCase().startsWith(`${r.toLowerCase()}/`)) n = n.slice(r.length + 1);
  else if (/^(?:[A-Za-z]:|\/)/.test(n)) return outside();
  const parts = [];
  for (const seg of n.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg !== '..') parts.push(seg);
    else if (!parts.length) return outside();
    else parts.pop();
  }
  // 드라이브 · 주소 형식(webpack: · vscode-remote: · '(C:' 등)이 마디로 남으면 저장소 상대 경로가 아니다
  if (parts.some((seg) => seg.endsWith(':'))) return outside();
  return parts.join('/');
}

/** 경로를 글자 그대로(구분자 \\ · / 무관 · 대소문자 무시) 찾는 식 — 마디가 둘 이상일 때만(빈 값 · '/' · 'C:\\' 로 글 전체를 지우지 않게). */
const literalPath = (p) => {
  const segs = norm(p).split('/').filter(Boolean);
  if (segs.length < 2) return null;
  return new RegExp(`${norm(p).startsWith('/') ? '[\\\\/]+' : ''}${segs.map(escapeRe).join('[\\\\/]+')}(?![\\w.-])`, 'gi');
};
const ABS = '<절대 경로>';
const WIN_HOME = /\b[A-Za-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+[^\\/\r\n'"`<>|]+/gi;
const POSIX_HOME = /\/(?:home|Users)\/[^/\s'"`<>|)\],;]+/g;
// Windows 경로의 뒷부분 — 공백 · 따옴표 · <>|*? 가 아닌 글자. 공백은 그 뒤 낱말 셋 안에 구분자(\\ · /)가 이어질 때만 경로로 본다:
// 'D:\Client Work\Acme Corp\a.ts failed' 는 a.ts 까지, 'C:\Program Files (x86)\x' 는 끝까지. 바로 뒤 낱말이 확장자로 끝나면(‘my report.xlsx’) 그것도 경로다.
// 따옴표 안이면 닫는 따옴표까지(WIN_QUOTED).
const WIN_WORD = '[^\\s\'"`<>|*?\\\\/]';
const WIN_TAIL = `(?:[^\\s'"\`<>|*?]|[ ](?=(?:${WIN_WORD}+[ ]){0,2}${WIN_WORD}*[\\\\/])|[ ](?=${WIN_WORD}+\\.[A-Za-z0-9]{1,8}(?![\\w.-])))*`;
const WIN_QUOTED = /(['"`])[A-Za-z]:[\\/][^'"`\r\n]*?\1/g;
const UNC_PATH = new RegExp(`(?<![\\w\\\\])\\\\\\\\[^\\s\\\\'"\`<>|]+\\\\${WIN_TAIL}`, 'g');
const UNC_SLASH = /(?<![\w:/\\.])\/\/[^\s/'"`<>|]+\/[^\s'"`<>|*?]*/g;
const WIN_ABS = new RegExp(`(?<![A-Za-z0-9])[A-Za-z]:[\\\\/]${WIN_TAIL}`, 'g');
// file:// 주소의 POSIX 경로는 뿌리 이름과 상관없이 절대 경로다. 드라이브 경로는 WIN_ABS 가 바꾼 뒤 앞의 file:/// 만 뗀다(FILE_PREFIX).
const FILE_URL_POSIX = /file:\/\/(?:localhost)?\/(?![A-Za-z]:[\\/])[^\s'"`<>|)\],;]+/gi;
const FILE_PREFIX = /file:\/\/(?:localhost)?\/+(?=<절대 경로>)/gi;
// POSIX 는 파일 시스템 뿌리(FHS · macOS · CI 작업 폴더 · Git Bash/cygwin 드라이브 /c/…)로 시작하는 것 — /api/v1/models 같은 주소 경로 · /정규식/ 은 남긴다.
// 뿌리 이름 뒤는 마디 경계여야 한다(/variable · /system 을 /var · /sys 로 자르지 않게).
const POSIX_ROOTS = '(?:tmp|var|private|opt|usr|root|mnt|media|srv|etc|bin|sbin|boot|dev|lib|lib32|lib64|libexec|proc|run|sys|nix|snap|Volumes|cygdrive|workspaces?|builds|runner|github|__w|__e|__t|[A-Za-z](?=\\/[^\\s/]))(?![\\w.-])';
const POSIX_QUOTED = new RegExp(`(['"\`])\\/${POSIX_ROOTS}(?:\\/[^'"\`\\r\\n]*?)?\\1`, 'g');
const POSIX_ABS = new RegExp(`(?<![\\w.~/<>@*-])\\/${POSIX_ROOTS}(?:\\/[^\\s'"\`<>|)\\],;]*)?`, 'g');
// 그 밖의 뿌리(/data/… 등)는 주소 경로와 구분할 수 없으므로 파일 모양(마디 둘 이상 + 확장자, 뒤의 :줄:칸 포함)일 때만 가린다. /api/… 는 남긴다.
const POSIX_SEG = '[^\\s/\'"`<>|()\\[\\],;:*?=&#%]+';
const POSIX_FILE = new RegExp(`(?<![\\w.~:/<>@*-])\\/(?!api\\/)${POSIX_SEG}(?:\\/${POSIX_SEG})+\\.[A-Za-z0-9]{1,8}(?::\\d+){0,2}(?![\\w/.-])`, 'g');

/**
 * 메시지의 경로 가리기 — 저장소 경로 → '<저장소>', 홈(주어진 값 · C:\\Users\\<이름> · /home/<이름> · /Users/<이름>) → '<홈>',
 * 그 밖의 절대 경로(다른 드라이브 · 공백 든 경로 · UNC(\\\\ · //) · file:// · /tmp 등 POSIX 뿌리 · 파일 모양 POSIX 경로) → '<절대 경로>'.
 * 저장소가 홈 아래일 수 있으므로 저장소를 먼저 바꾼다.
 * @param {string} text
 * @param {{ root?: string, homes?: string[] }} ctx
 */
export function scrubPaths(text, { root = '', homes = [] } = {}) {
  let s = String(text);
  const lit = (p, to) => { const re = literalPath(p); if (re) s = s.replace(re, to); };
  lit(root, '<저장소>');
  for (const h of [...homes].filter(Boolean).sort((a, b) => b.length - a.length)) lit(h, '<홈>');
  return s
    .replace(WIN_HOME, '<홈>').replace(POSIX_HOME, '<홈>')
    .replace(FILE_URL_POSIX, ABS)
    .replace(WIN_QUOTED, `$1${ABS}$1`).replace(UNC_PATH, ABS).replace(UNC_SLASH, ABS).replace(WIN_ABS, ABS)
    .replace(FILE_PREFIX, '')
    .replace(POSIX_QUOTED, `$1${ABS}$1`).replace(POSIX_ABS, ABS).replace(POSIX_FILE, ABS);
}

/** 보류 목록에 남길 최대 건수(요약 json · md) — 나머지는 건수만 */
export const DEFERRED_MAX = 20;
/**
 * 보류 근거 — 추적표(requirements.json — assign.json 을 trace-extract 가 해석한 결과)에서 배정된 행 — 종류 무관(MS · META · RBAC · BH …, TPG6F31-01 — ci:e2e futureRowFixme 와 같다) — Map(id → { phase, tasks }).
 * 배정 = trace-lib isAssignedRow. 작업 ID 는 trace:check 와 같은 근거(01-task-list 작업 표 — trace-lib taskIds)로 확인한다: 목록에 없는 작업 ID 가
 * 하나라도 있으면 그 행은 빠진다(TP120-02). 묶음 이름('Pk:…')은 deferredFixme 가 현재 단계와 대조한다. 작업 목록이 없으면(null) 빈 Map = 보류 없음.
 * \param {any} req requirements.json
 * \param {Set<string>|null} tasks 작업 ID 목록
 */
export function rowPhasesOf(req, tasks) {
  const m = new Map();
  if (!(tasks instanceof Set)) return m;
  for (const r of req?.rows ?? []) {
    if (typeof r?.id !== 'string' || !isAssignedRow(r)) continue;
    if (!r.tasks.every((t) => typeof t === 'string' && (BUNDLE.test(t) || tasks.has(t)))) continue;
    m.set(r.id, { phase: r.phase, tasks: [...r.tasks] });
  }
  return m;
}
const BUNDLE = /^(P[0-6]):/;
/**
 * 뒤 단계 배정 fixme 인가(D-022) — 제목의 추적 ID 가 1개 이상이고, 모두 rowPhasesOf 근거에 있고, 배정 단계가 현재 단계보다 뒤이며,
 * 묶음 이름('Pk:…')의 단계도 현재 단계보다 뒤. 맞으면 { ids, phases }, 아니면 null(여전히 건너뜀 = 실패). 확인할 수 없으면 보류가 아니다.
 */
export function deferredFixme(title, phase, rowPhases) {
  const ids = traceIds(title);
  if (!ids.length || !(rowPhases instanceof Map) || pIdx(phase) < 0 || !ids.every((id) => rowPhases.has(id))) return null;
  const rows = ids.map((id) => rowPhases.get(id));
  if (rows.some((r) => r.problem)) return null; // 배정 원본 항목 무효(TP120-02) — deferralBasis 가 표시
  const later = (p) => pIdx(p) > pIdx(phase);
  const ok = rows.every((r) => later(r.phase) && r.tasks.every((t) => { const b = BUNDLE.exec(t); return !b || later(b[1]); }));
  return ok ? { ids, phases: rows.map((r) => r.phase) } : null;
}
/**
 * 현재 단계(D-022 · TP120-01) — --phase 가 있으면 그 값. --task 면 progress.md 작업 표에서 ID 열이 정확히 같은 행의 ‘단계’ 열(머리 칸이 ‘단계’로 시작 —
 * ‘P1 기반’ 등)을 읽는다. 행이 없거나 그 열을 해석할 수 없으면 P1. 작업 ID 글자에서 단계를 추정하지 않는다.
 * \param {{ phase?: string|null, task?: string|null }} args
 * \param {string|null} progressText progress.md 글(없으면 null)
 */
export function currentPhaseOf({ phase = null, task = null } = {}, progressText = null) {
  if (phase && PHASE.test(phase)) return phase;
  if (!task || !progressText) return 'P1';
  const lines = String(progressText).split(/\r?\n/);
  const sep = (l) => /^\|\s*:?-{2,}/.test(l ?? '');
  let idCol = -1;
  let phaseCol = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('|')) { idCol = -1; phaseCol = -1; continue; }
    const cells = line.split('|').map((c) => c.trim());
    if (sep(lines[i + 1])) { idCol = cells.indexOf('ID'); phaseCol = cells.findIndex((c) => c.startsWith('단계')); continue; }
    if (sep(line) || idCol < 0 || phaseCol < 0 || cells[idCol] !== task) continue;
    return /^(P[0-6])(?![0-9])/.exec(cells[phaseCol] ?? '')?.[1] ?? 'P1';
  }
  return 'P1';
}

/**
 * vitest --reporter=json 결과를 센다. 통과 · 실패 · 건너뜀(skip · pending · disabled) · 미실행(todo).
 * 불러오지 못한 시험 파일(파일 실패인데 실패 시험 없음)은 실패 1 로 센다.
 */
export function vitestOutcome(json, root) {
  if (!Array.isArray(json?.testResults)) throw new Error('vitest 결과 JSON 모양이 아니다(testResults 없음)');
  const o = { passed: 0, failed: 0, skipped: 0, notRun: 0, flaky: 0, failures: [], flakyAttempts: [] };
  for (const f of json.testResults) {
    const file = repoFile(f.name, root);
    const tests = Array.isArray(f.assertionResults) ? f.assertionResults : [];
    for (const t of tests) {
      if (t.status === 'passed') o.passed++;
      else if (t.status === 'failed') {
        o.failed++;
        o.failures.push({ title: [...(t.ancestorTitles ?? []), t.title].join(' › '), ids: traceIds(t.title), file, message: firstLine(t.failureMessages?.[0]) });
      } else if (t.status === 'todo') o.notRun++;
      else o.skipped++;
    }
    if (f.status === 'failed' && !tests.some((t) => t.status === 'failed')) {
      o.failed++;
      o.failures.push({ title: `(시험 파일 실패) ${file}`, ids: [], file, message: firstLine(f.message) });
    }
  }
  return o;
}

/**
 * Playwright --reporter=json 결과를 센다(T-P1-11 이후). expected = 통과, flaky(재시도 뒤 통과) = 불안정 — 통과로 세지 않고
 * 실패했던 시도마다 제목 · [ID] · 시도 번호 · 상태 · 메시지를 남긴다(시험 계획 §2 G6 ⑤ · §5). unexpected = 실패(마지막 결과가 interrupted 면 미실행),
 * skipped · test.fail(expectedStatus = failed) = 건너뜀. 맨 위 suite(파일)의 제목은 제목 경로에서 뺀다.
 */
export function playwrightOutcome(json, { phase = 'P1', rowPhases = null, strict = false } = {}) {
  if (!Array.isArray(json?.suites)) throw new Error('Playwright 결과 JSON 모양이 아니다(suites 없음)');
  const o = { passed: 0, failed: 0, skipped: 0, notRun: 0, flaky: 0, deferred: 0, failures: [], flakyAttempts: [], deferredItems: [], deferralBlocked: [] };
  const errorLine = (r) => firstLine(r?.error?.message ?? r?.errors?.[0]?.message);
  const walk = (suite, path, file) => {
    for (const spec of suite.specs ?? []) {
      const title = [...path, spec.title].join(' › ');
      const ids = traceIds(spec.title);
      const specFile = spec.file ?? file ?? '';
      for (const t of spec.tests ?? []) {
        const results = t.results ?? [];
        // D-022 — 뒤 단계 배정 fixme 는 건너뜀이 아니라 보류(엄격 스위치 · 배정 정보 없음이면 예전처럼 건너뜀)
        if (!strict && rowPhases && fixmeSkipped(t)) {
          const d = deferredFixme(spec.title, phase, rowPhases);
          if (d) { o.deferred++; o.deferredItems.push({ title, ids: d.ids, file: specFile, phases: d.phases }); continue; }
          const bad = ids.filter((id) => rowPhases.get(id)?.problem);
          if (bad.length) o.deferralBlocked.push({ title, ids: bad, reasons: bad.map((id) => rowPhases.get(id).problem) });
        }
        if (t.expectedStatus === 'failed' || t.status === 'skipped') o.skipped++;
        else if (t.status === 'expected') o.passed++;
        else if (t.status === 'flaky') {
          o.flaky++;
          results.forEach((r, i) => {
            if (r.status === 'passed' || r.status === 'skipped') return;
            o.flakyAttempts.push({ title, ids, file: specFile, attempt: (Number.isInteger(r.retry) ? r.retry : i) + 1, status: String(r.status ?? '(없음)'), message: errorLine(r) });
          });
        } else if (results.at(-1)?.status === 'interrupted') o.notRun++;
        else {
          o.failed++;
          o.failures.push({ title, ids, file: specFile, message: errorLine(results.filter((r) => r.error || r.errors?.length).at(-1)) });
        }
      }
    }
    for (const s of suite.suites ?? []) walk(s, [...path, s.title], s.file ?? file);
  };
  for (const s of json.suites) walk(s, [], s.file);
  return o;
}

/**
 * 보류 대상 시도인가(TP120-03) — 예상 · 결과 상태가 실제 skipped 이고, 결과가 1건 이상 모두 skipped, 시험과 모든 시도의 주석이 fixme 단독
 * (fail · fails · todo · skip 등 다른 주석이 하나라도 있으면 아니다 — 수정 2).
 * 실패 · 중단 · 시간 초과 결과가 하나라도 있으면 보류가 아니다(그 결과대로 센다).
 */
export function fixmeSkipped(t) {
  const results = Array.isArray(t?.results) ? t.results : [];
  if (t?.expectedStatus !== 'skipped' || t?.status !== 'skipped' || !results.length || !results.every((r) => r?.status === 'skipped')) return false;
  const types = [...(t.annotations ?? []), ...results.flatMap((r) => r?.annotations ?? [])].map((a) => a?.type);
  return types.length > 0 && types.every((x) => x === 'fixme');
}

/** .trace/runs 아래 실행 폴더 이름 중 가장 최근(ISO 시각 이름만), 없으면 null. */
export const pickLatestRun = (names) => names.filter((n) => RUN_DIR.test(n)).sort().at(-1) ?? null;

const OUTCOME = { vitest: (j, root) => vitestOutcome(j, root), playwright: (j, _root, ctx) => playwrightOutcome(j, ctx) };
const KEYS = ['passed', 'failed', 'skipped', 'notRun', 'flaky'];
export const VERDICT = { pass: '통과', fail: '실패', flaky: '불안정 — 확인 필요' };

/**
 * 실행 요약. results[러너] = 읽은 JSON | null(결과 파일 없음) | Error(읽기 실패).
 * facts[러너] = 실행 사실 기록 글(vitest-tasks.json · vitest-integration-tasks.json) | null(없음). 주지 않으면 없음으로 본다.
 * 필수 러너(vitest · integration)마다 실행 사실 있음 · 시험 1건 이상 · 건너뜀 · todo · 실행 안 함 0 을 직접 확인한다
 * (runFactContentProblems — trace:test · trace:check 와 같은 규칙, T-P1-F083 수정 1 [TPF083-01]). 결과 JSON 의 시험 0건도 문제다.
 * 러너 실패 · 결과 없음이어도 기록은 한다(판정 = 실패). meta 가 없거나 끝나지 않은 실행은 거부.
 * 판정: 문제가 있으면 '실패', 문제 없이 불안정(flaky)만 있으면 '불안정 — 확인 필요', 둘 다 없을 때만 '통과'.
 * 커밋되는 글(제목 · 메시지 · 문제)은 비밀 값을 가리고(redact) 홈 · 절대 경로를 가린다(scrubPaths) — 파일은 저장소 상대 경로만(repoFile).
 * @param {{ runId: string, meta: any, results: Record<string, any>, facts?: Record<string, string|null>, args: { task: string|null, phase: string|null, gate: string, round: string, model: string }, secrets: string[], root: string, homes?: string[] }} p
 */
export function buildSummary({ runId, meta, results, facts = {}, args, secrets, root, homes = [], currentPhase = 'P1', rowPhases = null, strict = false, deferredOff = null }) {
  if (!meta || typeof meta !== 'object') throw new Error('meta.json 이 없다 — npm run trace:test 를 먼저 실행한다');
  if (meta.state !== 'done') throw new Error(`실행이 끝나지 않았다(state = ${meta.state}) — 끝난 trace:test 실행만 기록한다`);
  const problems = metaRunnerProblems(meta);
  if (meta.runners && typeof meta.runners === 'object') problems.push(...runFactContentProblems(meta.runners, facts));
  const names = [...new Set([...Object.keys(meta.runners ?? {}), ...Object.keys(results).filter((k) => results[k] !== undefined)])];
  const runners = {};
  const failures = [];
  const flakyAttempts = [];
  const deferred = [];
  const blocked = [];
  const totals = { passed: 0, failed: 0, skipped: 0, notRun: 0, flaky: 0, deferred: 0 };
  // 커밋되는 글은 모두 이 두 함수를 거친다 — 글(제목 · 메시지 · 문제 · 상태)은 clean, 파일은 저장소 상대 경로로 줄인 뒤 이름에 든 값까지 가린다.
  // [ID] 는 시험 제목에서 뽑은 글이라 가릴 값이 들었으면 뺀다(제목에는 [***] 로 남는다).
  const clean = (s) => scrubPaths(redact(s, secrets), { root, homes });
  const safeFile = (f) => redact(repoFile(f, root), secrets);
  const safe = (f) => ({ title: clean(f.title), ids: (f.ids ?? []).filter((id) => redact(id, secrets) === id), file: safeFile(f.file) });
  for (const name of names) {
    const val = results[name];
    const exitCode = meta.runners?.[name] ?? null;
    const result = meta.runnerResults?.[name] ?? (val != null);
    let o = null;
    if (val == null) problems.push(`${name} 결과 없음 — 미실행`);
    else if (val instanceof Error) problems.push(`${name} 결과 읽기 실패: ${clean(firstLine(val.message))}`);
    else {
      try { o = (OUTCOME[name] ?? OUTCOME.vitest)(val, root, { phase: currentPhase, rowPhases, strict }); } catch (e) { problems.push(`${name} 결과 읽기 실패: ${clean(firstLine(e.message))}`); }
    }
    runners[name] = { exitCode, result, ...Object.fromEntries(KEYS.map((k) => [k, o ? o[k] : null])), ...(o && 'deferred' in o && { deferred: o.deferred }) };
    if (!o) continue;
    if (REQUIRED_RUNNERS.includes(name) && KEYS.every((k) => o[k] === 0)) problems.push(`${name} 결과에 시험이 0건이다 — 실행하지 않은 시험은 통과가 아니다`);
    for (const k of KEYS) totals[k] += o[k];
    totals.deferred += o.deferred ?? 0;
    for (const f of o.deferredItems ?? []) deferred.push({ runner: name, ...safe(f), phases: f.phases });
    for (const f of o.deferralBlocked ?? []) for (const [i, id] of f.ids.entries()) blocked.push(`${id}(${f.reasons[i]})`);
    for (const f of o.failures) failures.push({ runner: name, ...safe(f), message: clean(f.message).slice(0, MESSAGE_MAX) });
    for (const f of o.flakyAttempts ?? []) flakyAttempts.push({ runner: name, ...safe(f), attempt: f.attempt, status: clean(f.status), message: clean(f.message).slice(0, MESSAGE_MAX) });
  }
  if (totals.failed) problems.push(`실패 시험 ${totals.failed}`);
  if (totals.skipped) problems.push(`건너뛴 시험 ${totals.skipped}`);
  if (totals.notRun) problems.push(`미실행 시험 ${totals.notRun}`);
  if (meta.dirty) problems.push('작업 트리에 커밋하지 않은 변경(dirty)');
  if (meta.changedDuringRun) problems.push('실행 중 입력 · 커밋 변경(changedDuringRun)');
  const verdict = problems.length ? VERDICT.fail : totals.flaky ? VERDICT.flaky : VERDICT.pass;
  if (totals.flaky) problems.push(`불안정 시험 ${totals.flaky} — 재시도 뒤 통과, 통과로 세지 않음(실패했던 시도 ${flakyAttempts.length} — ‘불안정 시험’ 절)`);
  const ms = Date.parse(meta.finishedAt) - Date.parse(meta.at);
  return {
    schema: 2,
    file: summaryBaseName({ date: new Date(meta.at), ...args }),
    run: runId,
    at: meta.at,
    finishedAt: meta.finishedAt ?? null,
    durationSec: Number.isFinite(ms) ? Math.round(ms / 100) / 10 : null,
    commit: meta.commit ?? null,
    dirty: meta.dirty ?? null,
    changedDuringRun: meta.changedDuringRun ?? null,
    inputsHash: meta.inputsHash ?? null,
    gate: args.gate,
    task: args.task,
    phase: args.phase,
    round: args.round,
    model: args.model,
    currentPhase,
    strictSkip: !!strict,
    // 보류 안 함 이유 — 근거 전체를 못 쓰면 그 이유, 아니면 배정 원본 항목이 무효라 보류하지 않은 후보(TP120-02 수정 3)
    deferredOff: deferredOff ? clean(deferredOff) : blocked.length ? clean(blockedText(blocked)) : null,
    verdict,
    totals,
    runners,
    failures,
    flakyAttempts,
    deferred: { count: totals.deferred, items: deferred.slice(0, DEFERRED_MAX) },
    problems: problems.map(clean),
  };
}

const cell = (v) => String(v ?? '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const num = (v) => (v === null || v === undefined ? '—' : String(v));
const yesNo = (v) => (v === null || v === undefined ? '—' : v ? '있음' : '없음');
const roundText = (r) => (r === '처음' ? '처음' : `수정 ${r}`);
const localTime = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * test:record 본체 — <root>/.trace/runs/ 의 가장 최근 실행(meta.json · 러너 결과 JSON · 실행 사실 기록)을 읽어
 * <root>/docs/impl/test-runs/<이름>.json · .md 를 새 파일로 만든다. 판정이 실패여도 요약은 저장한다(이력 · 증거) —
 * 종료 코드는 부르는 쪽(test-record.mjs)이 summary.verdict 로 정한다(통과일 때만 0).
 * 실행 없음 · meta 읽기 실패 · 같은 이름 있음 · 끝나지 않은 실행은 던진다(파일을 만들지 않는다).
 * @param {{ root: string, args: object, env?: Record<string, string|undefined>, homes?: string[] }} p
 * @returns {{ runId: string, summary: ReturnType<typeof buildSummary> }}
 */
export function recordLatestRun({ root, args, env = {}, homes = [] }) {
  const runsDir = join(root, '.trace', 'runs');
  const runId = pickLatestRun(existsSync(runsDir) ? readdirSync(runsDir) : []);
  if (!runId) throw new Error('.trace/runs/ 에 실행이 없다 — npm run trace:test 를 먼저 실행한다');
  const runDir = join(runsDir, runId);
  const readText = (f) => (existsSync(join(runDir, f)) ? readFileSync(join(runDir, f), 'utf8') : null);
  const readJson = (f) => { const t = readText(f); if (t === null) return null; try { return JSON.parse(t); } catch (e) { return e; } };
  const meta = readJson('meta.json');
  if (meta instanceof Error) throw new Error(`meta.json 을 읽지 못했다: ${meta.message}`);
  const names = Object.keys(meta?.runners ?? { vitest: 0 });
  const results = Object.fromEntries(names.map((k) => [k, readJson(`${k}.json`)]));
  const facts = Object.fromEntries(Object.entries(RUN_FACT_FILES).map(([k, f]) => [k, readText(f)]));
  const envPath = join(root, '.env');
  // 가릴 값 — .env 와 이 프로세스의 환경 변수(CI · 셸에서만 준 TEST_PASSWORD 등) 둘 다에서(규칙은 secretValues 한 곳)
  const secrets = secretValues({ envText: existsSync(envPath) ? readFileSync(envPath, 'utf8') : '', env });
  // D-022 — 현재 단계 · 배정(추적표) · 엄격 스위치. 근거를 확인할 수 없으면 보류 없음(예전 판정 — 건너뜀 = 실패, TP120-02)
  const readRoot = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : null);
  const strict = env.NEODB_RECORD_STRICT_SKIP === '1';
  const { rowPhases, off: deferredOff } = strict ? { rowPhases: null, off: null } : deferralBasis({ root, meta, readRoot });
  const currentPhase = currentPhaseOf(args, readRoot('docs/impl/progress.md'));
  const summary = buildSummary({ runId, meta, results, facts, args, secrets, root, homes, currentPhase, rowPhases, strict, deferredOff });
  const base = join(root, 'docs', 'impl', 'test-runs', summary.file);
  for (const ext of ['.json', '.md']) if (existsSync(base + ext)) throw new Error(`이미 있다 — 덮어쓰지 않는다: docs/impl/test-runs/${summary.file}${ext}`);
  writeNewFile(`${base}.json`, `${JSON.stringify(summary, null, 1)}\n`);
  writeNewFile(`${base}.md`, renderSummaryMd(summary));
  return { runId, summary };
}

/**
 * 보류 근거(TP120-02) — 배정 원본 assign.json 이 있고 형식(screens · rows 객체)이 맞을 것, 그리고 trace:check 와 같은 근거: requirements.json 의 입력 지문 = 지금 입력 지문(trace-lib inputsHash — assign.json · 출처 · 목업)
 * = 이 실행(meta)의 입력 지문, 그리고 작업 목록(trace-lib taskIds). 하나라도 확인할 수 없으면 { rowPhases: null, off: 이유 } — 보류 없음.
 */
export function deferralBasis({ root, meta, readRoot }) {
  // 배정 원본(assign.json) — inputsHash 는 없는 파일을 빼고 계산하므로 지문 일치만으로는 원본이 있다는 근거가 못 된다(TP120-02 수정 2)
  let assign;
  try { const t = readRoot('docs/impl/trace/assign.json'); if (t === null) return { rowPhases: null, off: '배정 원본(assign.json) 없음' }; assign = JSON.parse(t); } catch (e) { return { rowPhases: null, off: `배정 원본(assign.json) 읽기 실패: ${firstLine(e.message)}` }; }
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(assign) || !isObj(assign.screens) || !isObj(assign.rows)) return { rowPhases: null, off: '배정 원본(assign.json) 형식 오류(screens · rows 객체 필요)' };
  let req;
  try { const t = readRoot('docs/impl/trace/requirements.json'); if (t === null) return { rowPhases: null, off: '추적표(requirements.json) 없음' }; req = JSON.parse(t); } catch (e) { return { rowPhases: null, off: `추적표 읽기 실패: ${firstLine(e.message)}` }; }
  let now;
  try { now = inputsHash(root); } catch (e) { return { rowPhases: null, off: `입력 지문 계산 실패: ${firstLine(e.message)}` }; }
  if (typeof req?.inputsHash !== 'string' || req.inputsHash !== now) return { rowPhases: null, off: '추적표가 오래됨(입력 지문 불일치 — npm run trace:extract)' };
  if (meta?.inputsHash !== now) return { rowPhases: null, off: '실행(meta)의 입력 지문이 추적표 · 지금 입력과 다름' };
  let tasks;
  try { tasks = taskIds(root); } catch (e) { return { rowPhases: null, off: `작업 목록 읽기 실패: ${firstLine(e.message)}` }; }
  return { rowPhases: deferralRowPhases(assign, req, tasks), off: null };
}

/**
 * 보류 근거 행 표(순수 함수) — test:record(deferralBasis)와 ci:e2e(judgeReport)가 같이 쓴다(TPG6F31-01 — 두 관문 판정을 한 곳에서).
 * 보류 근거 = 원본 assign.json 에 사람이 적은 값만(D-022 덧붙임 1 · TP120-02 수정 4). 추적표(생성기가 채운 기본 단계 · 참조 행을 따라 올린 단계 ·
 * 자동 추가 작업 · 정규화 결과)는 ‘trace:check 에서도 배정된 행’(rowPhasesOf — 좁히기만 한다) 확인에만 쓰고, 단계 · 작업 값은 원본 항목(assignBasisOf)에서 가져온다.
 * 원본 항목이 무효인 행은 { problem } 으로 남긴다(deferredFixme 가 거부). 종류 무관(TPG6F31-01).
 * \param {any} assign assign.json 내용
 * \param {any} req requirements.json
 * \param {Set<string>|null} tasks 작업 ID 목록
 */
export function deferralRowPhases(assign, req, tasks) {
  const assigned = rowPhasesOf(req, tasks);
  const rowPhases = new Map();
  for (const r of req?.rows ?? []) {
    if (typeof r?.id !== 'string') continue;
    const b = assignBasisOf(assign, r.id, typeof r.screen === 'string' ? r.screen : undefined, tasks);
    if (b.problem) rowPhases.set(r.id, b);
    else if (assigned.has(r.id)) rowPhases.set(r.id, b);
  }
  return rowPhases;
}

const PHASE_ONLY = /^P[1-6]$/;
const BUNDLE_NAME = /^(P[1-6]):([^]*)$/;
const shortJson = (v) => { const s = v === undefined ? '없음' : JSON.stringify(v) ?? String(v); return s.length > 40 ? `${s.slice(0, 40)}…` : s; };
/**
 * 보류 근거 원본 항목 판정(D-022 덧붙임 1) — 순수 함수, test:record · ci:e2e(deferralRowPhases)가 쓴다(생성기 trace-extract · trace-check 경로는 바꾸지 않는다, TP120-06).
 * 그 행의 행 항목(assign.rows[id])이 있으면 행 항목, 없으면 화면 항목(assign.screens[screen]) 하나만 본다 — 두 항목의 값을 섞지 않는다.
 * 그 항목에 ① phase 가 'P1' ~ 'P6' 문자열 ② tasks 가 문자열 1개 이상의 배열이고 각 항목이 ⓐ 작업 목록(01-task-list, trace-lib taskIds)의 ID
 * 또는 ⓑ 묶음 이름 'Pk:<이름>'(k 는 그 항목의 phase 와 같고 이름이 비어 있지 않음 — D-022 덧붙임 2, trace-check 묶음 해석과 같은 모양) — 둘 다 명시돼야 근거.
 * 무효 항목이 하나라도 섞이면 근거 없음.
 * 현재 단계보다 뒤인지는 deferredFixme 가 본다. 상속 속성(toString 등)은 항목이 아니다.
 * @param {any} assign assign.json 내용
 * @param {string} id 행 ID
 * @param {string|undefined} screen 행의 화면 파일(추적표의 출처 값)
 * @param {Set<string>|null} tasks 작업 ID 목록
 * @returns {{ phase: string, tasks: string[] } | { phase: null, tasks: [], problem: string }}
 */
export function assignBasisOf(assign, id, screen, tasks) {
  const no = (problem) => ({ phase: null, tasks: [], problem: `${id}: ${problem}` });
  if (!(tasks instanceof Set)) return no('작업 목록 없음');
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => isObj(o) && typeof k === 'string' && Object.hasOwn(o, k);
  let where;
  let v;
  if (own(assign?.rows, id)) { where = `rows.${id}`; v = assign.rows[id]; }
  else if (screen && own(assign?.screens, screen)) { where = `screens.${screen}`; v = assign.screens[screen]; }
  else return no(`배정 항목 없음(rows.${id}${screen ? ` · screens.${screen}` : ''})`);
  if (!isObj(v)) return no(`${where} 값이 객체가 아님(${shortJson(v)})`);
  if (!(typeof v.phase === 'string' && PHASE_ONLY.test(v.phase))) return no(`${where}.phase 가 P1~P6 이 아님(${shortJson(v.phase)})`);
  if (!(Array.isArray(v.tasks) && v.tasks.length > 0 && v.tasks.every((t) => typeof t === 'string'))) return no(`${where}.tasks 가 작업 ID 문자열 목록이 아님(${shortJson(v.tasks)})`);
  const bundleOk = (t) => { const m = BUNDLE_NAME.exec(t); return !!m && m[1] === v.phase && m[2].trim() !== ''; };
  const unknown = v.tasks.filter((t) => !tasks.has(t) && !bundleOk(t));
  if (unknown.length) return no(`${where}.tasks 에 작업 목록(01-task-list)의 ID 도 같은 단계 묶음 이름(${v.phase}:<이름>)도 아닌 값(${shortJson(unknown)})`);
  return { phase: v.phase, tasks: [...v.tasks] };
}
const BLOCKED_SHOW = 10;
/** 배정 원본 항목 무효로 보류하지 않은 후보 — 'id(이유)' 목록(앞 10개 + 건수) */
function blockedText(list) {
  const u = [...new Set(list)];
  return `배정 원본 항목 무효 — 보류 안 함 ${u.length}건: ${u.slice(0, BLOCKED_SHOW).join(' ; ')}${u.length > BLOCKED_SHOW ? ` 외 ${u.length - BLOCKED_SHOW}건` : ''}`;
}

/** 요약 .md(같은 이름). */
export function renderSummaryMd(s) {
  const L = [
    `# 시험 실행 요약 — ${s.task ?? s.phase} · ${s.gate} · ${roundText(s.round)}`,
    '',
    `> \`npm run test:record\`가 \`.trace/runs/${s.run}/\`에서 만든 파일이다. 손으로 고치지 않는다. 기준: [시험 계획 §6-1](../03-test-plan.md)`,
    '',
    `- 판정: **${s.verdict}**`,
    `- 실행: \`${s.run}\` · 시작 ${localTime(s.at)} · 소요 ${s.durationSec ?? '—'}초`,
    `- 커밋: \`${s.commit ?? '—'}\` · 작업 트리 변경(dirty): ${yesNo(s.dirty)} · 실행 중 변경(changedDuringRun): ${yesNo(s.changedDuringRun)}`,
    `- 입력 지문: \`${s.inputsHash ?? '—'}\``,
    `- 현재 단계: ${s.currentPhase ?? '—'} · 보류(뒤 단계 배정 fixme, D-022): ${s.deferred?.count ?? 0}${s.strictSkip ? ' · 엄격 판정(NEODB_RECORD_STRICT_SKIP=1 — 보류 없이 모두 건너뜀)' : ''}${s.deferredOff ? ` · 보류 안 함(${s.deferredOff})` : ''}`,
    `- ${s.task ? `작업: ${s.task}` : `단계: ${s.phase}`} · 관문: ${s.gate} · 회차: ${roundText(s.round)} · 모델: ${s.model || '(없음)'}`,
    '',
    '## 러너별 결과',
    '',
    '| 러너 | 종료 코드 | 결과 파일 | 통과 | 실패 | 건너뜀 | 미실행 | 불안정 | 보류 |',
    '|---|---|---|---|---|---|---|---|---|',
    ...Object.entries(s.runners).map(([k, r]) => `| ${k} | ${r.exitCode ?? '없음'} | ${yesNo(r.result)} | ${num(r.passed)} | ${num(r.failed)} | ${num(r.skipped)} | ${num(r.notRun)} | ${num(r.flaky)} | ${num(r.deferred)} |`),
    `| 합계 | | | ${s.totals.passed} | ${s.totals.failed} | ${s.totals.skipped} | ${s.totals.notRun} | ${num(s.totals.flaky)} | ${num(s.totals.deferred)} |`,
    '',
    '## 실패 시험',
    '',
  ];
  if (!s.failures.length) L.push('실패 시험: 없음');
  else {
    L.push('| 러너 | 제목 | 추적 ID | 파일 | 메시지 |', '|---|---|---|---|---|');
    for (const f of s.failures) L.push(`| ${f.runner} | ${cell(f.title)} | ${cell(f.ids.join(' · ') || '—')} | ${cell(f.file)} | ${cell(f.message)} |`);
  }
  L.push('', '## 불안정 시험 (재시도 뒤 통과 — 통과로 세지 않음, 실패했던 시도)', '');
  if (!s.flakyAttempts?.length) L.push('불안정 시험: 없음');
  else {
    L.push('| 러너 | 제목 | 추적 ID | 파일 | 시도 | 상태 | 메시지 |', '|---|---|---|---|---|---|---|');
    for (const f of s.flakyAttempts) L.push(`| ${f.runner} | ${cell(f.title)} | ${cell(f.ids.join(' · ') || '—')} | ${cell(f.file)} | ${f.attempt} | ${cell(f.status)} | ${cell(f.message)} |`);
  }
  L.push('', '## 보류 (뒤 단계 배정 fixme — 건너뜀으로 세지 않음, D-022)', '');
  const dc = s.deferred?.count ?? 0;
  if (!dc) L.push('보류: 없음');
  else {
    L.push(`보류 ${dc}건 중 ${s.deferred.items.length}건(추적 ID 가 모두 현재 단계 ${s.currentPhase ?? '—'} 보다 뒤에 배정 — 끝 관문은 trace:check 가 판정)`, '');
    L.push('| 러너 | 파일 | 제목 | 추적 ID | 배정 단계 |', '|---|---|---|---|---|');
    for (const f of s.deferred.items) L.push(`| ${f.runner} | ${cell(f.file)} | ${cell(f.title)} | ${cell(f.ids.join(' · '))} | ${cell(f.phases.join(' · '))} |`);
  }
  L.push('', '## 문제', '');
  if (!s.problems.length) L.push('문제: 없음');
  else for (const p of s.problems) L.push(`- ${p}`);
  return `${L.join('\n')}\n`;
}

/** 목록 README.md — 요약 파일들에서 다시 만든다(시각 역순, 같은 시각이면 이름 역순). */
export function renderIndex(list) {
  const rows = [...list].sort((a, b) => String(b.at).localeCompare(String(a.at)) || String(b.file).localeCompare(String(a.file)));
  const L = [
    '# 시험 실행 요약 목록',
    '',
    '> `npm run test:record -- --index`가 이 폴더의 요약 JSON에서 만든 파일이다. 손으로 고치지 않는다. 기준: [시험 계획 §6-1](../03-test-plan.md)',
    '> 요약 파일은 실행마다 새 파일(`<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json` · `.md`)이다. 관문 판정은 `trace:check`가 한다 — 이 목록은 이력 · 증거용.',
    '',
  ];
  if (!rows.length) L.push('기록 없음');
  else {
    L.push(`기록 ${rows.length}건 (최근 것이 위)`, '', '| 시각 | 작업 · 단계 | 관문 | 회차 | 모델 | 커밋 | 통과 | 실패 | 건너뜀 | 미실행 | 불안정 | 판정 | 요약 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const s of rows) {
      const t = s.totals ?? {};
      L.push(`| ${localTime(s.at)} | ${cell(s.task ?? s.phase)} | ${cell(s.gate)} | ${roundText(s.round)} | ${cell(s.model || '—')} | ${String(s.commit ?? '—').slice(0, 7)} | ${num(t.passed)} | ${num(t.failed)} | ${num(t.skipped)} | ${num(t.notRun)} | ${num(t.flaky)} | ${cell(s.verdict)} | [md](${s.file}.md) · [json](${s.file}.json) |`);
    }
  }
  return `${L.join('\n')}\n`;
}

/** test:report 의 Allure 3 설정 — 이력 파일에 더하고 awesome 보고서를 한 파일(singleFile)로. 외부 전송 플러그인은 넣지 않는다. */
export const allureConfig = ({ historyPath, name }) => ({
  name,
  historyPath,
  appendHistory: true,
  plugins: { awesome: { options: { singleFile: true, reportLanguage: 'ko', reportName: name } } },
});

/**
 * Allure awesome 보고서가 고정으로 넣는 Google 분석(gtag) 로더 · 설정 스크립트를 지운다 — 보고서를 열 때 외부 전송이 없게(시험 계획 §6-1).
 * 설정으로 끌 수 없다(@allurereport/plugin-awesome generators.js 의 analyticsEnable: true). 나머지 스크립트는 그대로 둔다.
 */
export const stripAnalytics = (html) => String(html)
  .replace(/[ \t]*<script\b[^>]*\bsrc=["']https?:\/\/www\.googletagmanager\.com\/[^"']*["'][^>]*>\s*<\/script>[ \t]*\r?\n?/gi, '')
  .replace(/[ \t]*<script>\s*window\.dataLayer\s*=\s*window\.dataLayer\s*\|\|\s*\[\];(?:(?!<\/script>)[\s\S])*<\/script>[ \t]*\r?\n?/g, '');

/* ── TP111C-S01 — 보고서 화면의 외부 링크(하단 'Powered by' → https://allurereport.org) ──
 * Allure Awesome 3.33.0 은 하단에 새 창으로 allurereport.org 를 여는 링크를 그린다(app-*.js 의 { href:"https://allurereport.org",
 * target:"_blank", rel:"noreferrer" }). 끄는 설정이 없고(plugin-awesome model.d.ts 옵션에 없음), 한 파일 보고서(singleFile)는 스크립트를
 * gzip + base64 로 <script id="allure-single-file-assets" type="application/json"> 안에 넣어(@allurereport/plugin-api singleFileAssets.js)
 * HTML 글 검사(externalRefs)로는 보이지 않는다. 그래서 게시 전에 그 스크립트들을 풀어 링크 속성(href · target · rel)을 지우고(글만 남아 누를 수 없음)
 * 다시 넣은 뒤, 풀어 본 스크립트에 allurereport.org · 객체 꼴 외부 링크(href:"http…")가 남으면 게시하지 않는다 — 판이 바뀌어 지우기가 빗나가도 막힌다.
 * TP111C-10: 자산 요소는 속성 순서 · 따옴표와 상관없이 찾고(정확히 하나), 부트 스크립트가 부르는 앱 스크립트(mainScript.src)가 자산에 있고
 * 모든 자산이 base64 · gzip · UTF-8 로 풀려야 한다 — 못 찾거나 못 풀면 던진다(빈 목록으로 '외부 링크 0' 통과 금지 · 게시 안 함). */
const ASSETS_ID = 'allure-single-file-assets';
const POWERED_BY = /href:"https:\/\/allurereport\.org\/?",(?:target:"_blank",)?(?:rel:"[^"]*",)?/g;
const SCRIPT_LINK = /href\s*:\s*["'`](https?:\/\/[^"'`]+)["'`]/g;
const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
// 부트 스크립트(createSingleFileScripts)가 묻힌 앱 스크립트를 부르는 줄 — mainScript.src = "app-….js";
const MAIN_SRC = /mainScript\.src\s*=\s*(["'])([^"'\s]+)\1/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const tagAttrs = (raw) => Object.fromEntries([...String(raw).matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)]
  .map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']));
// stringifyForInlineScript(@allurereport/core-api static.js)와 같은 가림 — 스크립트 요소 안에서 끝나지 않게
const inlineJson = (v) => JSON.stringify(v).replaceAll('<', '\\u003C').replaceAll('>', '\\u003E').replaceAll('&', '\\u0026')
  .replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
const utf8 = new TextDecoder('utf-8', { fatal: true });
/** 자산 하나(base64 → gzip 이면 풀기 → UTF-8) — 못 풀면 던진다. 반환 { text, gz } */
const decodeAsset = (name, b64) => {
  if (typeof b64 !== 'string' || !b64 || !BASE64.test(b64)) throw new Error(`묻힌 자산 ${name} 이 base64 가 아니다`);
  const raw = Buffer.from(b64, 'base64');
  const gz = raw[0] === 0x1f && raw[1] === 0x8b;
  let bytes = raw;
  if (gz) {
    try { bytes = gunzipSync(raw); } catch (e) { throw new Error(`묻힌 자산 ${name} 의 gzip 을 풀지 못했다(${e.code ?? e.message})`); }
  }
  try { return { text: utf8.decode(bytes), gz }; } catch { throw new Error(`묻힌 자산 ${name} 이 UTF-8 글이 아니다`); }
};
/**
 * 한 파일 보고서의 묻힌 자산 — 찾고 모두 풀어 확인한다(TP111C-10). 못 찾거나 못 풀면 던진다(게시하지 않는다).
 * 반환: { start, end: 자산 요소 본문의 위치, assets: 이름 → base64, scripts: 이름 → { text, gz }, main: 앱 스크립트 이름 }
 */
export function singleFileAssets(html) {
  const s = String(html);
  const found = [...s.matchAll(SCRIPT_TAG)].filter((m) => tagAttrs(m[1]).id === ASSETS_ID);
  if (found.length !== 1) throw new Error(`한 파일 보고서의 묻힌 자산 요소(script#${ASSETS_ID})가 ${found.length}개다(1개여야 한다 — Allure 판이 바뀌었는지 확인)`);
  const [m] = found;
  if (String(tagAttrs(m[1]).type).toLowerCase() !== 'application/json') throw new Error(`묻힌 자산 요소의 type 이 application/json 이 아니다`);
  let assets;
  try { assets = JSON.parse(m[2]); } catch { throw new Error('묻힌 자산 요소의 JSON 을 읽지 못했다'); }
  if (!assets || typeof assets !== 'object' || Array.isArray(assets) || !Object.keys(assets).length) throw new Error('묻힌 자산이 비었다');
  const boot = [...s.matchAll(SCRIPT_TAG)].map((x) => MAIN_SRC.exec(x[2])).filter(Boolean);
  if (boot.length !== 1) throw new Error(`묻힌 앱 스크립트를 부르는 부트 스크립트(mainScript.src)가 ${boot.length}개다(1개여야 한다 — Allure 판이 바뀌었는지 확인)`);
  const main = boot[0][2];
  if (!Object.hasOwn(assets, main)) throw new Error(`묻힌 앱 스크립트 ${main} 이 자산에 없다`);
  const scripts = Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, decodeAsset(k, v)]));
  if (!scripts[main].text.trim()) throw new Error(`묻힌 앱 스크립트 ${main} 이 비었다`);
  const start = m.index + m[0].indexOf('>') + 1;
  return { start, end: start + m[2].length, assets, scripts, main };
}
/** 한 파일 보고서에 묻힌 스크립트(파일 이름 → 글) — 못 찾거나 못 풀면 던진다 */
export function embeddedScripts(html) {
  return Object.fromEntries(Object.entries(singleFileAssets(html).scripts).map(([k, v]) => [k, v.text]));
}
/** 'Powered by' 외부 링크 속성을 지운 HTML 과 지운 수 — 묻힌 자산을 못 찾거나 못 풀면 던진다 */
export function stripPoweredBy(html) {
  const s = String(html);
  const { start, end, assets, scripts } = singleFileAssets(s);
  let removed = 0;
  const out = { ...assets };
  for (const [k, { text, gz }] of Object.entries(scripts)) {
    const n = (text.match(POWERED_BY) ?? []).length;
    if (!n) continue;
    removed += n;
    const buf = Buffer.from(text.replace(POWERED_BY, ''), 'utf8');
    out[k] = (gz ? gzipSync(buf, { level: 9 }) : buf).toString('base64');
  }
  if (!removed) return { html: s, removed: 0 };
  return { html: s.slice(0, start) + inlineJson(out) + s.slice(end), removed };
}
/** 묻힌 스크립트 안의 외부 링크 — allurereport.org 언급 전부 + 객체 꼴 링크(href:"http…"). 묻힌 자산을 못 찾거나 못 풀면 던진다 */
export function scriptExternalLinks(html) {
  const out = [];
  for (const [name, text] of Object.entries(embeddedScripts(html))) {
    for (const m of text.matchAll(SCRIPT_LINK)) out.push(`${name}: ${m[1]}`);
    if (/allurereport\.org/i.test(text) && !out.some((x) => x.startsWith(`${name}: `) && /allurereport\.org/i.test(x))) out.push(`${name}: allurereport.org`);
  }
  return out;
}

/** 태그 속성(src · href)에 든 http(s) 주소 — 보고서를 열 때 자동으로 불러올 수 있는 외부 자원. 글(JSON · 스크립트 본문) 안의 주소는 세지 않는다. */
export const externalRefs = (html) => [...String(html).matchAll(/<[a-z][^>]*?\s(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);

/**
 * 새 이력 행 확인 — 이전 행은 그대로이고 정확히 한 행이 늘었으며, 그 행이 JSON 이고 이 실행의 이름이어야 한다. 문제가 없으면 null.
 * @param {string} before
 * @param {string} after
 * @param {string} name
 */
export function historyAppendProblem(before, after, name) {
  const b = String(before ?? '').split(/\r?\n/).filter(Boolean);
  const a = String(after ?? '').split(/\r?\n/).filter(Boolean);
  if (b.some((l, i) => a[i] !== l)) return '이전 이력 행이 바뀌었다';
  if (a.length !== b.length + 1) return `이력 행이 ${a.length - b.length}개 늘었다(이 실행의 한 행이어야 한다 — Allure 가 이력 추가에 실패했을 수 있다)`;
  let e;
  try { e = JSON.parse(a.at(-1)); } catch { return '새 이력 행이 JSON 이 아니다'; }
  if (e?.name !== name) return `새 이력 행이 이 실행의 것이 아니다(name = ${e?.name ?? '없음'})`;
  return null;
}

/**
 * test:report 게시 — 보고서와 이력을 임시 폴더(.test-history/.tmp-<실행>-*)에서 만든 뒤 검증하고 최종 위치로 옮긴다.
 * 검증: generate 종료 코드 0 · index.html 있음 · 묻힌 앱 스크립트 찾고 풂(TP111C-10) · gtag 지운 뒤 외부 주소 0 · 'Powered by' 링크 지운 뒤 묻힌 스크립트의 외부 링크 0(TP111C-S01) ·
 * 이 실행의 이력 한 행 추가(historyAppendProblem).
 * 하나라도 실패하면 reports/<실행> · history.jsonl 을 건드리지 않고(이력 옮기기가 실패하면 옮긴 보고서를 되돌림) 임시 폴더를 지운다 — 같은 실행을 다시 처리할 수 있다.
 * 되돌리기까지 실패하면 남은 폴더를 알리는 오류(leftover = true)를 던진다.
 * 게시에 필요한 조회(크기 · 줄 수 · 외부 주소)는 옮기기 전에 끝낸다. 두 산출물을 옮긴 뒤(게시 완료)의 임시 폴더 정리 실패는 게시 실패가 아니다 —
 * 던지지 않고 warnings 로 돌려준다(남은 .tmp-* 폴더는 다음 실행을 막지 않는다). 게시 전 실패 때의 정리 실패는 원래 실패 이유에 덧붙인다.
 * @param {{ hist: string, runId: string, name: string, generate: (p: { config: string, output: string }) => number | null,
 *   fsOps?: { rename?: (from: string, to: string) => void, remove?: (path: string, opt: object) => void } }} p
 *   generate = Allure 3 generate 실행(설정 파일 · 출력 폴더를 받아 종료 코드를 돌려준다)
 *   fsOps = 최종 이동 · 지우기 함수(기본 renameSync · rmSync) — 이동 · 정리 실패 경로를 시험하려고 주입한다
 * @returns {{ out: string, index: string, size: number, before: number, after: number, warnings: string[] }}
 */
export function publishReport({ hist, runId, name, generate, fsOps = {} }) {
  const rename = fsOps.rename ?? renameSync;
  const remove = fsOps.remove ?? rmSync;
  const out = join(hist, 'reports', runId);
  if (existsSync(out)) throw new Error(`이미 보고서가 있다(같은 실행을 두 번 이력에 넣지 않는다): .test-history/reports/${runId}`);
  const historyPath = join(hist, 'history.jsonl');
  const before = existsSync(historyPath) ? readFileSync(historyPath, 'utf8') : '';
  mkdirSync(join(hist, 'reports'), { recursive: true });
  const tmp = mkdtempSync(join(hist, `.tmp-${runId}-`));
  const reason = (e) => String(e?.message ?? e).split(hist).join('.test-history');
  // 임시 폴더 정리 — 던지지 않는다. 못 지웠으면 알릴 글을 돌려준다.
  const cleanup = () => {
    try { remove(tmp, { recursive: true, force: true }); return null; } catch (e) { return `임시 폴더를 지우지 못했다(.test-history/${basename(tmp)} — 직접 지워도 된다): ${reason(e)}`; }
  };
  let result;
  try {
    const tmpHistory = join(tmp, 'history.jsonl');
    if (before) writeFileSync(tmpHistory, before);
    const config = join(tmp, 'allurerc.json');
    writeFileSync(config, `${JSON.stringify(allureConfig({ historyPath: tmpHistory, name }), null, 1)}\n`);
    const output = join(tmp, 'report');
    const status = generate({ config, output });
    if (status !== 0) throw new Error(`allure generate 종료 코드 ${status}`);
    const index = join(output, 'index.html');
    if (!existsSync(index)) throw new Error('보고서가 생기지 않았다(index.html 없음)');
    // TP111C-10: 묻힌 앱 스크립트를 찾고 풀었음을 확인해야 게시한다 — 못 찾거나 못 풀면 여기서 멈춘다(판이 바뀌면 실패)
    let html;
    try { html = stripPoweredBy(stripAnalytics(readFileSync(index, 'utf8'))).html; } catch (e) { throw new Error(`보고서의 묻힌 앱 스크립트를 확인하지 못해 게시하지 않는다 — ${e.message}`); }
    writeFileSync(index, html);
    const ext = externalRefs(html);
    if (ext.length) throw new Error(`보고서에 외부 주소가 남았다(열 때 외부 전송): ${ext.join(' · ')}`);
    // TP111C-S01: 묻힌 스크립트가 그리는 외부 링크(누르면 외부 이동)도 남으면 게시하지 않는다
    const links = scriptExternalLinks(html);
    if (links.length) throw new Error(`보고서 스크립트에 외부 링크가 남았다(누르면 외부 이동 — Allure 판이 바뀌었으면 stripPoweredBy 를 다시 맞춘다): ${links.slice(0, 5).join(' · ')}`);
    const after = existsSync(tmpHistory) ? readFileSync(tmpHistory, 'utf8') : '';
    const problem = historyAppendProblem(before, after, name);
    if (problem) throw new Error(`이력 확인 실패 — ${problem}`);
    const count = (t) => t.split(/\r?\n/).filter(Boolean).length;
    result = { out, index: join(out, 'index.html'), size: Buffer.byteLength(html), before: count(before), after: count(after) };
    // 게시 — 보고서 폴더, 이력 차례로 옮긴다. 이력을 못 옮기면 옮긴 보고서를 되돌린다(임시 폴더로 다시 옮기고, 그것도 안 되면 지운다).
    rename(output, out);
    try { rename(tmpHistory, historyPath); } catch (e) {
      let undone = true;
      try { rename(out, output); } catch {
        try { remove(out, { recursive: true, force: true }); } catch { undone = false; }
      }
      // leftover = 보고서 폴더가 남았다(이력에는 없다) — 부르는 쪽이 ‘남기지 않았다’고 알리지 않게
      if (!undone) throw Object.assign(new Error(`이력을 옮기지 못했고(${reason(e)}) 옮긴 보고서도 되돌리지 못했다 — .test-history/reports/${runId} 를 지운 뒤 다시 실행한다`, { cause: e }), { leftover: true });
      throw e;
    }
  } catch (e) {
    const left = cleanup();
    if (left && e instanceof Error) e.message = `${e.message} (${left})`;
    throw e;
  }
  const left = cleanup();
  return { ...result, warnings: left ? [left] : [] };
}
