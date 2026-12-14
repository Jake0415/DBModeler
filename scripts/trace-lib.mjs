// 추적표 공용 — 입력 파일 목록 · 지문 · 단계 · 작업 ID (trace-extract · trace-check · trace-test 가 함께 쓴다)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const rd = (p, base = root) => readFileSync(join(base, p), 'utf8');
export const PHASES = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
export const pIdx = (p) => PHASES.indexOf(p);

/** 추적표를 만드는 입력 — 이 중 하나라도 바뀌면 requirements.json 을 다시 만들어야 한다 */
export const SOURCE_FILES = [
  'docs/spec/da-feature-spec/20-priority.md',
  'docs/ux/02-flows.md',
  'docs/spec/da-feature-spec/30-metadata-design.md',
  'docs/ux/29-rbac-r2.md',
  'docs/ux/review/resolution-rbac-r2.md',
  'docs/ux/review/claude-r2rbac-agree.md',
  'docs/arch/01-backend-architecture-v1.md',
  'docs/impl/01-task-list.md',
  'docs/impl/screen-manifest.json',
  'docs/impl/trace/assign.json',
];
export const BEHAVIOR_DIR = 'docs/impl/trace/behaviors';

/** 목업(화면 · 동작 기준) — 이 폴더의 파일이 하나라도 바뀌면 추적표 · 관문을 다시 돌린다(시험 계획 §0-5) */
export const MOCKUP_DIR = 'docs/ux/mockups';
/** 글 파일 판단 = 이 확장자 목록(CRLF → LF로 맞춰 해시). 목록에 없는 파일(이미지 · 글꼴 등)은 이진으로 보고 바이트 그대로 해시한다 */
const TEXT_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.ts', '.css', '.svg', '.ps1', '.md', '.json', '.txt', '.xml', '.csv', '.yml', '.yaml']);

/** 목업 폴더 파일 목록(하위 폴더 포함 · / 구분자 · 경로 정렬) — 목록은 git 하나로만 만든다.
 *  `git ls-files -co --exclude-standard` = 추적 중 파일 + 커밋 전 새 파일. git이 무시하는 파일(로컬 임시 · 생성물)은 빼서
 *  지문이 흔들리지 않게 한다. 작업 폴더에서 지운 파일은 빠진다.
 *  git 목록을 못 읽으면(.git 없음 · git 실행 실패) 폴더 순회로 대신하지 않고 실패한다(T-P0-02 수정 1 · TP002-01) — 순회는 무시 파일까지
 *  넣어 trace-extract · trace-check · trace-test의 지문이 정상 경로와 어긋나고, 시험 fixture만 쓰던 대체 경로라 제품 코드에 두지 않는다
 *  (추적 도구는 이미 git이 있어야 돈다 — trace-test의 커밋 · 변경 확인). */
function mockupFiles(base) {
  if (!existsSync(join(base, '.git'))) {
    throw new Error(`추적 입력 지문을 만들 수 없다 — 기준 폴더가 git 저장소 최상위가 아니다(.git 없음): ${base}. 목업 목록은 git 기준(무시 파일 제외)으로만 만든다.`);
  }
  const args = ['-C', base, 'ls-files', '-z', '-co', '--exclude-standard', '--', MOCKUP_DIR];
  let out;
  try {
    out = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(gitFailure(args, e), { cause: e });
  }
  return [...new Set(out.split('\0').filter(Boolean))].filter((p) => existsSync(join(base, p))).sort();
}
/** git 실패 원인 — 명령 · 종료 코드(실행 자체가 안 되면 없음 + 오류 코드) · stderr 앞부분 */
function gitFailure(args, e) {
  const code = typeof e.status === 'number' ? String(e.status) : `없음(실행 실패 — ${e.code ?? e.signal ?? e.message})`;
  const stderr = String(e.stderr ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || '(없음)';
  return `목업 목록을 git으로 읽지 못해 추적 입력 지문을 만들 수 없다 — 명령: git ${args.join(' ')} · 종료 코드: ${code} · stderr: ${stderr}. `
    + '폴더 순회로 대신하지 않는다(git이 무시하는 파일이 지문에 섞이면 관문 판정이 어긋난다) — git 설치 · 저장소 상태를 확인하고 다시 실행한다.';
}

/** 추적표 입력 파일 — 원본 문서 · 행동 목록 · 목업. base = 기준 폴더(기본 저장소 root, 시험은 임시 폴더) */
export function inputFiles(base = root) {
  const files = SOURCE_FILES.filter((p) => existsSync(join(base, p)));
  files.push(...phaseTaskLists(base)); // 단계별 작업 목록 — 작업 ID 근거(F-871)
  if (existsSync(join(base, BEHAVIOR_DIR))) {
    for (const n of readdirSync(join(base, BEHAVIOR_DIR)).filter((x) => x.endsWith('.json')).sort()) files.push(`${BEHAVIOR_DIR}/${n}`);
  }
  files.push(...mockupFiles(base));
  return files;
}

/** 입력 지문 — 글 파일은 줄바꿈 차이(CRLF/LF)를 무시, 이진 파일은 바이트 그대로 */
export function inputsHash(base = root) {
  const h = createHash('sha256');
  for (const f of inputFiles(base)) {
    const buf = readFileSync(join(base, f));
    h.update(f); h.update('\0');
    h.update(TEXT_EXT.has(extname(f).toLowerCase()) ? buf.toString('utf8').replace(/\r\n/g, '\n') : buf);
    h.update('\0');
  }
  return h.digest('hex');
}

/** 단계별 작업 목록(F-871) — docs/impl/p<n>-task-list.md (예: p3-task-list.md). 이름이 정확히 이 형식인 파일만(초안 · 사본 제외), 이름 순 */
const PHASE_TASK_LIST = /^p\d+-task-list\.md$/;
export function phaseTaskLists(base = root) {
  const dir = join(base, 'docs/impl');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => PHASE_TASK_LIST.test(n)).sort().map((n) => `docs/impl/${n}`);
}

/** 작업 표의 ID 칸에 있는 작업 ID만 (설명 문장에만 나오는 ID는 작업이 아니다).
 *  읽는 곳 = 01-task-list('ID' 열) + 단계별 작업 목록 p<n>-task-list('작업 ID' 열 — F-871) */
export function taskIds(base = root) {
  const ids = new Set();
  const files = [['docs/impl/01-task-list.md', 'ID'], ...phaseTaskLists(base).map((f) => [f, '작업 ID'])];
  for (const [f, header] of files) {
    const lines = stripHtmlComments(rd(f, base)).split(/\r?\n/);
    let idCol = -1;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.startsWith('|')) { idCol = -1; continue; }
      const cells = line.split('|').map((c) => c.trim());
      // 표 머리(다음 줄이 |---|) — 01-task-list는 'ID' 열, 단계 작업 목록은 '작업 ID' 열만(TP3035-01)
      if (/^\|\s*:?-{2,}/.test(lines[i + 1] ?? '')) { idCol = cells.indexOf(header); continue; }
      if (/^\|\s*:?-{2,}/.test(line) || idCol < 0) continue;
      const id = cells[idCol];
      if (/^T-P\d-\d+[a-z]?$/.test(id ?? '')) ids.add(id);
    }
  }
  return ids;
}

/** 02-flows 화면 행(F-898) — ‘## 1. 화면 목록’ 절의 표에서 첫 칸에 화면 ID가 있는 정의 행만(첫 칸에 ID 여럿 가능).
 *  다른 절의 표(흐름 · 변경 기록)와 본문 언급은 행을 만들지 않는다 — 변경 기록의 ‘MO-26 변경 창’ 같은 언급이 제목 · 단계 없는 행이 되지 않게.
 *  MD-nn 은 메타 규칙(30 문서)과 구분하려고 UI- 를 붙인다. */
export function flowsScreenRows(md) {
  const out = [];
  const clean = (s) => s.replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const ID = /\b(?:SC|PN|MO|MD)-\d{2}[a-zA-Z]?\b/g;
  // 첫 칸이 화면 ID와 구분 기호(· , /)만으로 된 칸 — ‘설명 SC-97’ 같은 설명 셀은 아니다(TP3035-02)
  const ONLY_IDS = /^[\s*`·,/]*(?:(?:SC|PN|MO|MD)-\d{2}[a-zA-Z]?[\s*`·,/]*)+$/;
  const lines = stripHtmlComments(md).split(/\r?\n/);
  // 표 상태: 'none'(화면 목록 표 전) → 'in'(머리 줄 ~ 표 끝) → 'done'(같은 절의 다른 표는 읽지 않음)
  let inList = false, state = 'none';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s/.test(line)) { inList = /^##\s+1\.\s*화면 목록/.test(line); state = 'none'; continue; }
    if (!inList || state === 'done') continue;
    if (state === 'none') {
      const cells = line.startsWith('|') ? line.split('|').map((c) => c.trim()) : [];
      if (cells[1] === 'ID' && /^\|\s*:?-{2,}/.test(lines[i + 1] ?? '')) { state = 'in'; i++; }
      continue;
    }
    if (!line.startsWith('|')) { state = 'done'; continue; }
    const cells = line.split('|').map((c) => c.trim());
    if (!ONLY_IDS.test(cells[1] ?? '') || !cells[2]) continue;
    for (const id of cells[1].match(ID)) out.push({ id: id.startsWith('MD-') ? `UI-${id}` : id, title: clean(cells[2]) });
  }
  return out;
}

/** HTML 주석(<!-- ... -->, 여러 줄 포함)을 지운다 — 줄 수는 그대로 둔다(주석 안 줄은 빈 줄) */
function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\r\n]/g, ''));
}

/** 사람 결정의 상태 — progress.md '확인 필요'의 Q-n 응답 칸 · decisions/D-nnn 의 '응답:' 줄 · 계획 절 참조 */
export function decisionStatus(decision, base = root) {
  if (!decision) return 'none';
  if (/^계획 §/.test(decision)) return 'approved';
  const q = decision.match(/^Q-\d+$/);
  if (q) {
    const line = rd('docs/impl/progress.md', base).split(/\r?\n/).find((l) => l.startsWith('|') && l.includes(decision));
    if (!line) return 'missing';
    const cells = line.split('|').map((c) => c.trim()).filter((c, i, a) => i > 0 && i < a.length - 1);
    const answer = (cells[cells.length - 1] ?? '').trim();
    return isApproval(answer) ? 'approved' : 'pending';
  }
  const d = decision.match(/^D-\d{3}$/);
  if (d) {
    const dir = join(base, 'docs/impl/decisions');
    const f = existsSync(dir) ? readdirSync(dir).find((n) => n.startsWith(`${decision}-`)) : null;
    if (!f) return 'missing';
    const ans = (rd(`docs/impl/decisions/${f}`, base).match(/-\s*응답:\s*(.+)$/m)?.[1] ?? '').trim();
    return isApproval(ans) ? 'approved' : 'pending';
  }
  return 'missing';
}

/** 사람 응답이 승인인가 — '확인' · '승인' · '제외'로 시작하고 대기 · 미확인 · 보류 · 뒤집기 · 방향 제시가 없을 때만 */
export function isApproval(answer) {
  if (!/^(확인|승인|제외)/.test(answer)) return false;
  return !/대기|미확인|보류|뒤집|방향 제시|\(확인 · 뒤집기/.test(answer);
}

/* ── trace:check 판정 (T-P0-03) — 순수 함수: 입력을 인자로 받고 파일을 읽지 않는다(scanTestFiles 만 시험 파일을 읽는다) ── */

// 행 ID 태그 형식: 대문자로 시작 + '-'로 이은 조각들(영문 · 숫자 · '.' · '_') — 예: ST-R08 · ARCH-13.1 · BH-_shell-001 · MS-dict-grid-2
export const TAG = /\[([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9._]+)+)\]/g;
// 통과로 세지 않는 시험 수식어 → 태그 없는 시험 목록의 상태
const STATIC_NON_PASSING = { skip: 'skipped', todo: 'todo', fixme: 'fixme', fails: 'expected-fail', fail: 'expected-fail' };
export const NON_PASSING = new Set(Object.keys(STATIC_NON_PASSING));

/** 제목에 추적표 행 ID 태그가 하나라도 있는가(추적표에 없는 태그 — 예: 리뷰 ID — 는 세지 않는다) */
const hasRowTag = (title, ids) => [...String(title).matchAll(TAG)].some((m) => ids.has(m[1]));

/* ── 시험 선언 수집 (T-P0-03 수정 1 · TP003-01) — trace-check 가 쓰는 유일한 수집 경로 ── */
// 수정 2: 정적 선언은 ① 연결(어느 파일이 어느 행 ID 를 태그했나) ② 실행 사실이 없는 파일의 보조에만 쓴다. 통과 · 예상된 실패 판정은
// 실행 사실(아래 taskStatus · testOutcomes · untaggedNonPassing)이 한다 — 이 수집이 선언을 놓쳐도 관문이 통과로 바뀌지 않는다.

const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);

/**
 * 소스 가리기 — 길이(오프셋 · 줄)를 그대로 둔 두 사본을 만든다.
 * - text: 주석만 공백으로(문자열은 그대로 — 제목을 읽는다)
 * - code: 주석 + 문자열 · 템플릿 · 정규식 리터럴의 내용까지 공백으로(구분 기호와 템플릿 ${ } 안의 식은 남김) — 이 사본에서만 it/test 를 찾는다
 * - lits: 리터럴 시작 오프셋 → { end: 닫는 구분 기호 오프셋, quote, hasExpr: 템플릿 ${ } 유무 }
 */
function maskSource(s) {
  const n = s.length;
  const text = s.split('');
  const code = s.split('');
  const lits = new Map();
  const blank = (arr, i) => { if (i < n && arr[i] !== '\n' && arr[i] !== '\r') arr[i] = ' '; };
  const isRegexStart = (i) => {
    let j = i - 1;
    while (j >= 0 && /\s/.test(code[j])) j--;
    if (j < 0 || /[(,=:[!&|?{};+\-*%<>~^]/.test(code[j])) return true;
    return REGEX_AFTER_WORD.has(code.slice(Math.max(0, j - 11), j + 1).join('').match(/[A-Za-z_$][\w$]*$/)?.[0]);
  };
  const scanString = (start) => {
    const q = s[start];
    let i = start + 1;
    while (i < n && s[i] !== q && s[i] !== '\n') {
      if (s[i] === '\\') { blank(code, i); blank(code, i + 1); i += 2; continue; }
      blank(code, i++);
    }
    lits.set(start, { end: i, quote: q, hasExpr: false });
    return i + 1;
  };
  const scanRegex = (start) => {
    let i = start + 1;
    let cls = false;
    for (; i < n && s[i] !== '\n'; i++) {
      if (s[i] === '\\') { blank(code, i); blank(code, ++i); continue; }
      if (s[i] === '[') cls = true; else if (s[i] === ']') cls = false; else if (s[i] === '/' && !cls) break;
      blank(code, i);
    }
    return i + 1;
  };
  // 템플릿: 내용은 가리고 ${ } 안의 식은 코드로 읽는다(중첩 템플릿 포함)
  const scanTemplate = (start) => {
    let i = start + 1;
    let hasExpr = false;
    while (i < n && s[i] !== '`') {
      if (s[i] === '\\') { blank(code, i); blank(code, i + 1); i += 2; continue; }
      if (s[i] === '$' && s[i + 1] === '{') { hasExpr = true; i = scanCode(i + 2, true) + 1; continue; }
      blank(code, i++);
    }
    lits.set(start, { end: i, quote: '`', hasExpr });
    return i + 1;
  };
  // 코드: inExpr 이면 짝 없는 '}'(템플릿 식의 끝) 위치를 돌려준다
  function scanCode(i, inExpr) {
    let depth = 0;
    while (i < n) {
      const c = s[i];
      const d = s[i + 1];
      if (inExpr && c === '{') depth++;
      else if (inExpr && c === '}') { if (depth === 0) return i; depth--; }
      if (c === '"' || c === "'") { i = scanString(i); continue; }
      if (c === '`') { i = scanTemplate(i); continue; }
      if (c === '/' && d === '/') { for (; i < n && s[i] !== '\n'; i++) { blank(text, i); blank(code, i); } continue; }
      if (c === '/' && d === '*') {
        const e = s.indexOf('*/', i + 2);
        for (const stop = e < 0 ? n : e + 2; i < stop; i++) { blank(text, i); blank(code, i); }
        continue;
      }
      if (c === '/' && isRegexStart(i)) { i = scanRegex(i); continue; }
      i++;
    }
    return i;
  }
  scanCode(0, false);
  return { text: text.join(''), code: code.join(''), lits };
}

// it/test(앞이 '.' · 식별자가 아님) + 수식어 사슬(.skip · .fails.each · 줄을 넘는 .concurrent …)
const TEST_CHAIN = /(?<![\w$.])(?:it|test)(?![\w$])((?:\s*\.\s*[A-Za-z_$][\w$]*)*)/g;
const EXPECT_FAIL = new Set(['fails', 'fail']);
// 맨 describe(vitest 꼴) — describe 사슬에만 쓴다(선언 목록에는 넣지 않는다)
const DESCRIBE_CHAIN = /(?<![\w$.])describe(?![\w$])((?:\s*\.\s*[A-Za-z_$][\w$]*)*)/g;
const SIMPLE_ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' };
/**
 * JS 문자열 · 템플릿 리터럴 본문(구분 기호 안 소스 글) → 실제 문자열 값(TP111C-08). \n · \uXXXX · \u{…} · \xHH · \0 · 줄 잇기를 푼다.
 * 모듈(엄격 모드)에서 값을 확정할 수 없는 이스케이프(8진 \1 · \8 · 짧은 \u · \x · 범위 밖 \u{…})는 null — 부르는 쪽이 '제목 모름'으로 본다.
 * 템플릿의 날 줄바꿈(CRLF · CR)은 LF 로 센다(템플릿 cooked 값 규칙).
 */
export function unescapeJs(raw, template = false) {
  let bad = false;
  const src = template ? String(raw).replace(/\r\n?/g, '\n') : String(raw);
  const out = src.replace(/\\(?:\r\n|[\n\r\u2028\u2029]|u\{([^}]*)\}|u([0-9A-Fa-f]{4})|x([0-9A-Fa-f]{2})|([0-9])|([\s\S]))/g, (all, brace, u4, x2, digit, ch, at) => {
    if (all.length === 2 && /[\n\r\u2028\u2029]/.test(all[1])) return ''; // 줄 잇기
    if (all === '\\\r\n') return '';
    if (brace !== undefined) {
      if (!/^[0-9A-Fa-f]+$/.test(brace) || parseInt(brace, 16) > 0x10ffff) { bad = true; return ''; }
      return String.fromCodePoint(parseInt(brace, 16));
    }
    if (u4 !== undefined) return String.fromCharCode(parseInt(u4, 16));
    if (x2 !== undefined) return String.fromCharCode(parseInt(x2, 16));
    if (digit !== undefined) {
      if (digit !== '0' || /[0-9]/.test(src[at + 2] ?? '')) { bad = true; return ''; }
      return '\0';
    }
    if (ch === 'u' || ch === 'x') { bad = true; return ''; } // 짧은 \u · \x
    return SIMPLE_ESC[ch] ?? ch;
  });
  return bad ? null : out;
}

/**
 * 시험 파일 글 → it/test 선언 목록. 주석 · 문자열 · 템플릿 · 정규식 안의 글은 선언으로 보지 않는다.
 * 반환: [{ file, line, title, mods, dynamic, head, kind, callLine, callCol, describes }]
 * - kind: 'describe'(test.describe · describe 사슬) | 'test'
 * - callLine · callCol: 호출 위치 — 사슬의 마지막 이름(test.fail 이면 fail, test 면 test)의 줄 · 열(1부터, UTF-16). Playwright 가 시험 위치로
 *   남기는 값과 같다(T-P1-11c 수정 1 실측: test.fail → 'fail' 위치, 여러 줄 사슬은 그 이름의 줄)
 * - describes: 둘러싼 describe 제목(바깥부터). 제목을 정적으로 알 수 없으면 그 자리는 null
 * - title: 첫 인자가 문자열 · 템플릿 리터럴로 시작하면 그 글(이스케이프를 푼 실제 값 — unescapeJs, 템플릿 ${ } 는 소스 글 그대로), 아니면 null.
 *   값을 확정할 수 없는 이스케이프면 null(dynamic)
 * - dynamic: 제목을 정적으로 다 알 수 없다 — 변수 · 식 · 이어 붙이기 · 템플릿 ${ } · 인자 없음 · 호출 아님
 * - head: 선언 머리(it/test 부터 첫 인자 끝까지, 공백 하나로) — 보고용
 * 선언으로 남기는 것: 제목 글이 있는 호출 + 통과하지 않는 수식어(skip · fixme · todo · fail · fails) · .only 사슬 전부(제목을 몰라도 —
 *   runFactFiles 가 호출 위치로 대조하고, 예상된 실패는 끝 관문이 '제목 확인 불가'로 막는다)
 */
/* ── 실행 중 표시 판정(F-1285 · TP4009-01 · TP4009-04, 수정 2) — TypeScript 구문 트리로 test.fixme/skip/fail 호출의 인자 종류를 본다 ──
 * Playwright(testType._modifier)는 (글 제목, 함수 본문) · (글 제목, 세부, 함수 본문)만 시험으로 선언하고 나머지는 실행 중 표시로 다룬다.
 * 표시로 빼는 것(확실한 꼴만):
 *  - 인자 없음
 *  - 인자 하나이고 글 리터럴이 아님(조건 하나 — 둘째 인자 함수가 없으니 선언일 수 없다)
 *  - 첫 인자가 글일 수 없는 식(불리언 · 숫자 · 함수(식 본문이든 블록 본문이든) · ! · 비교식) — 둘째 인자가 무엇이든(이유 변수여도) 제목이 아니다
 *  - 첫 인자가 그 밖의 식(변수 등 — 글일 수 있음)이면 둘째 인자가 함수일 수 없을 때만: 문자열 · 템플릿 리터럴, 또는 이 파일 안 선언이 모두
 *    글로 초기화된 식별자(이유 변수)
 * 선언으로 남기는 것: 첫 인자가 글 리터럴 · 인자 셋 이상 · 펼침 인자 · 둘째 인자가 함수 · 함수가 될 수 있는 식(조건식 · 호출 · 함수로 선언된
 *   식별자 · 이 파일에서 선언을 못 찾은 식별자 — 판단이 안 되면 선언) · 구문 트리에서 호출을 못 찾음 */
let parsedCache = { src: null, file: null, calls: null, binds: null };
function parsedCalls(src, file) {
  if (parsedCache.src === src && parsedCache.file === file) return parsedCache;
  const kind = /\.tsx$/.test(file ?? '') ? ts.ScriptKind.TSX : /\.m?js$/.test(file ?? '') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  // setParentNodes — getCombinedNodeFlags 가 선언 목록(const · let · var)까지 올라가 본다(F-1296)
  const sf = ts.createSourceFile(file || 'x.ts', src, ts.ScriptTarget.Latest, true, kind);
  const calls = new Map(); // 호출을 여는 '(' 오프셋 → CallExpression (인자 목록 pos 는 '(' 바로 뒤)
  const binds = new Map(); // 이름 → 초기값 노드들(값을 모르면 null)
  const bind = (name, init) => { if (!binds.has(name)) binds.set(name, []); binds.get(name).push(init); };
  const visit = (n) => {
    if (ts.isCallExpression(n)) calls.set(n.arguments.pos - 1, n);
    // 초기값을 믿는 것은 재할당할 수 없는 const 만(F-1296 · TP4009-05) — let · var 는 뒤에서 함수로 바뀔 수 있어 값을 모름(null → 선언으로 남김)
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) bind(n.name.text, ts.getCombinedNodeFlags(n) & ts.NodeFlags.Const ? n.initializer ?? null : null);
    else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) && n.name) bind(n.name.text, n);
    else if ((ts.isParameter(n) || ts.isBindingElement(n)) && ts.isIdentifier(n.name)) bind(n.name.text, null);
    else if ((ts.isImportSpecifier(n) || ts.isImportClause(n) || ts.isNamespaceImport(n)) && n.name) bind(n.name.text, null);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return (parsedCache = { src, file, calls, binds });
}
const unwrapExpr = (e) => {
  while (e && (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e) || ts.isTypeAssertionExpression(e))) e = e.expression;
  return e;
};
const isStringLit = (e) => ts.isStringLiteralLike(e) || ts.isTemplateExpression(e);
const COMPARE_OPS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.InstanceOfKeyword, ts.SyntaxKind.InKeyword,
]);
// 글(시험 제목)일 수 없는 식
function cannotBeString(e) {
  e = unwrapExpr(e);
  if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || ts.isNumericLiteral(e)) return true;
  if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return true;
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return true;
  return ts.isBinaryExpression(e) && COMPARE_OPS.has(e.operatorToken.kind);
}
// 함수(시험 본문)일 수 없는 식 — 글 · 글로 이어 붙인 식 · 이 파일 안 선언이 모두 그런 값으로 초기화된 식별자. 판단이 안 되면 false
function cannotBeFunction(e, binds, depth = 0) {
  e = unwrapExpr(e);
  if (!e || depth > 8) return false;
  if (isStringLit(e) || ts.isNumericLiteral(e)) return true;
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return isStringLit(unwrapExpr(e.left)) || isStringLit(unwrapExpr(e.right));
  if (ts.isIdentifier(e)) {
    const inits = binds.get(e.text);
    return !!inits?.length && inits.every((init) => init && ts.isExpression(init) && cannotBeFunction(init, binds, depth + 1));
  }
  return false;
}
/** src 의 open 오프셋('(')에서 열리는 test.fixme/skip/fail 호출이 실행 중 표시인가(아니면 시험 선언) — 위 규칙 */
export function annotationCall(src, file, open) {
  const { calls, binds } = parsedCalls(src, file);
  const call = calls.get(open);
  if (!call) return false;
  const args = call.arguments;
  if (!args.length) return true;
  if (args.some((a) => ts.isSpreadElement(a))) return false;
  if (isStringLit(unwrapExpr(args[0]))) return false; // 제목 글로 시작 — 선언(제목만 있는 todo 포함)
  if (args.length > 2) return false;
  if (args.length === 1 || cannotBeString(args[0])) return true;
  return cannotBeFunction(args[1], binds);
}

export function testDecls(src, file) {
  const { text, code, lits } = maskSource(String(src));
  const ws = (i) => { while (i < code.length && /\s/.test(code[i])) i++; return i; };
  const closeParen = (i) => {
    for (let depth = 0; i < code.length; i++) {
      if (code[i] === '(') depth++;
      else if (code[i] === ')' && --depth === 0) return i;
    }
    return code.length;
  };
  // 첫 인자 끝 — 같은 깊이의 ',' 또는 호출을 닫는 ')'
  const argEnd = (i) => {
    for (let depth = 0; i < code.length; i++) {
      const c = code[i];
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) return i; depth--; }
      else if (c === ',' && depth === 0) return i;
    }
    return code.length;
  };
  // 실행 중 표시(F-1285) — test.fixme(true, '이유') · test.skip(({ browserName }) => …, '이유') · test.fail() 는 선언이 아니라 표시다 —
  // 둘러싼 시험 · describe 의 결과에 남고 그 호출 위치의 결과는 없다.
  // 확실한 꼴만 표시로 뺀다(TP4009-01 — 불확실하면 선언으로 남겨 대조한다. test.fail(title, body) 처럼 본문이 함수(참조)인 선언을 표시로
  // 보면 그 결과가 빠져도 ‘실행 사실 없음’ · ‘제목 확인 불가’가 모두 사라진다). 수정 2: 글자 패턴이 아니라 TypeScript 구문 트리로 인자
  // 종류를 본다(annotationCall). Playwright 는 (글 제목, 함수 본문) · (글 제목, 세부, 함수 본문)만 시험으로 선언한다.
  const isAnnotationCall = (open) => annotationCall(String(src), file, open);
  const lineStarts = [0];
  for (let k = 0; k < code.length; k++) if (code[k] === '\n') lineStarts.push(k + 1);
  const pos = (off) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, col: off - lineStarts[lo] + 1 };
  };
  // describe 범위(호출 '(' ~ 짝 ')') — 시험 선언의 describe 사슬을 만든다. test.describe… 와 맨 describe… 둘 다
  const scopes = [];
  const describeTitle = (i) => {
    const a = ws(i + 1);
    const lit = lits.get(a);
    if (!lit || lit.hasExpr) return null;
    const after = ws(lit.end + 1);
    return code[after] === ',' || code[after] === ')' ? unescapeJs(text.slice(a + 1, lit.end), lit.quote === '`') : null;
  };
  for (const m of [...code.matchAll(TEST_CHAIN), ...code.matchAll(DESCRIBE_CHAIN)]) {
    const mods = m[1].split('.').map((x) => x.trim()).filter(Boolean);
    if (m[0].trimStart().startsWith('describe') ? false : mods[0] !== 'describe') continue;
    const i = ws(m.index + m[0].length);
    if (code[i] === '(') scopes.push({ start: m.index, end: closeParen(i), title: describeTitle(i) });
  }
  scopes.sort((a, b) => a.start - b.start);
  const out = [];
  let line = 1;
  let at = 0;
  for (const m of code.matchAll(TEST_CHAIN)) {
    for (; at < m.index; at++) if (code[at] === '\n') line++;
    const mods = m[1].split('.').map((x) => x.trim()).filter(Boolean);
    const callAt = pos(mods.length ? m.index + m[0].length - mods.at(-1).length : m.index);
    const describes = scopes.filter((sc) => sc.start < m.index && m.index < sc.end).map((sc) => sc.title);
    const expectFail = mods.some((x) => EXPECT_FAIL.has(x));
    let i = ws(m.index + m[0].length);
    if (/^(each|for)$/.test(mods.at(-1) ?? '')) {
      if (code[i] === '`' && lits.has(i)) i = ws(lits.get(i).end + 1);
      else if (code[i] === '(') i = ws(closeParen(i) + 1);
    }
    let title = null;
    let dynamic = true;
    let end = i;
    let annotation = false;
    if (code[i] === '(') {
      annotation = isAnnotationCall(i);
      const a = ws(i + 1);
      const lit = lits.get(a);
      if (lit) {
        title = lit.hasExpr ? text.slice(a + 1, lit.end) : unescapeJs(text.slice(a + 1, lit.end), lit.quote === '`');
        const after = ws(lit.end + 1);
        dynamic = title === null || lit.hasExpr || !(code[after] === ',' || code[after] === ')');
        end = lit.end + 1;
      } else end = argEnd(a);
    } else end = m.index + m[0].length;
    // 제목을 모르는 보통 선언(호출 아님 · 변수 제목)은 실행 결과가 본다. 통과하지 않는 선언(skip · fixme · todo · fail · fails)과 .only 는
    // 제목을 몰라도 남긴다 — 결과와 호출 위치로 대조하고, 대조되지 않으면 그 파일은 실행 사실 없음(정적 보조)으로 떨어진다(TP111C-08)
    if (title === null && !expectFail && !mods.some((x) => NON_PASSING.has(x) || x === 'only')) continue;
    const head = text.slice(m.index, end).replace(/\s+/g, ' ').trim().slice(0, 80);
    const kind = mods[0] === 'describe' ? 'describe' : 'test';
    out.push({ file, line, title, mods, dynamic, head, kind, callLine: callAt.line, callCol: callAt.col, describes, ...(annotation && kind === 'test' && { annotation: true }) });
  }
  return out;
}

const TEST_FILE = /\.(test|spec)\.(ts|tsx|js|mjs)$/;
/* Playwright 가 모으지 않는 e2e 파일(T-P1-24) — playwright.config.ts 의 baseIgnore 와 같은 규칙을 여기에 옮겨 둔다.
 * 설정 파일은 TypeScript(CommonJS 로 읽힘)라 이 .mjs 에서 불러올 수 없어 목록으로 둔다 — 설정의 baseIgnore 를 바꾸면 이 목록도
 * 같이 바꾼다(scripts/test/trace-check.test.ts 가 두 곳의 패턴이 같은지 확인한다).
 * - baseline/** : 목업 기준 스크린샷 폴더(시험 아님)
 * - seed.spec.ts : Playwright Test Agents(planner · generator)의 화면 준비용 — E2E_AGENTS=1 일 때만 모은다
 * 러너가 돌리지 않는 이 파일들을 시험 파일 목록에 넣으면 끝 관문이 ‘실행 사실 없음’으로 잘못 막는다(P1 G6 1차).
 * 패턴은 testDir(e2e) 기준이고, Playwright 처럼 상대 패턴은 어느 깊이에서나 맞는다. */
export const PLAYWRIGHT_IGNORE = ['baseline/**', 'seed.spec.ts'];
export const PLAYWRIGHT_AGENT_IGNORE = ['baseline/**'];
/** base 기준 '/' 경로 rel 이 Playwright 가 모으지 않는 e2e 파일인가 — env.E2E_AGENTS === '1' 이면 설정처럼 seed.spec.ts 를 모은다 */
export function playwrightIgnored(rel, env = process.env) {
  if (!rel.startsWith('e2e/')) return false;
  const segs = rel.slice('e2e/'.length).split('/');
  const name = segs.pop();
  const patterns = env.E2E_AGENTS === '1' ? PLAYWRIGHT_AGENT_IGNORE : PLAYWRIGHT_IGNORE;
  return patterns.some((pat) => (pat.endsWith('/**') ? segs.includes(pat.slice(0, -3)) : name === pat));
}

/** base 아래 dirs 의 시험 파일(node_modules · dist · 점 폴더 · Playwright 가 모으지 않는 e2e 파일 제외)과 선언 — trace-check 가 이 함수로만 수집한다. 파일은 base 기준 '/' 경로 */
export function scanTestFiles(base = root, dirs = ['packages', 'apps', 'e2e', 'scripts'], env = process.env) {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (TEST_FILE.test(name)) {
        const rel = relative(base, p).replace(/\\/g, '/');
        if (!playwrightIgnored(rel, env)) files.push(rel);
      }
    }
  };
  for (const d of dirs) walk(join(base, d));
  return { files, decls: files.flatMap((f) => testDecls(readFileSync(join(base, f), 'utf8'), f)) };
}

/* ── 실행 사실 (T-P0-03 수정 2) — vitest 리포터 기록(scripts/vitest-task-reporter.mjs → vitest-tasks.json)으로 판정한다 ──
 * 예상된 실패(it.fails · { fails: true })는 vitest JSON 에 passed 로 남고 표시가 없다. 시험 파일 글을 읽는 정적 수집은 별칭 import ·
 * 옵션 객체 · 실행 때 정해지는 제목을 놓치므로, 러너가 실제로 돌린 시험의 옵션 · 결과(tasks)를 앞세운다. 정적 선언(decls)은
 * **실행 사실이 없는 파일**에서만 통과하지 않음을 더하는 보조다 — 무엇을 통과로 만드는 데는 쓰지 않는다. */

/** 실행 사실 한 건({ mode, fails, state })의 상태 — 통과면 null. 통과는 state 'passed' 이고 예상된 실패 · todo 가 아닐 때뿐이다 */
export function taskStatus(t) {
  if (t.state === 'failed') return 'failed';
  if (t.fails) return 'expected-fail';
  if (t.mode === 'todo') return 'todo';
  if (t.state === 'passed') return null;
  return t.state ?? 'pending';
}

const relTo = (base) => (p) => relative(base, p).replace(/\\/g, '/');
/** Playwright JSON 의 시험(spec) 훑기 — fn(spec, file, path: 둘러싼 describe 제목 — 파일 단위 맨 바깥 묶음 제외) · onSuite(suite, file, path: 그 describe 바깥 제목) */
export function eachPlaywrightSpec(json, base, fn, onSuite = null) {
  const rel = relTo(base);
  const pwRoot = json.config?.rootDir ?? base;
  const fileOf = (x) => (x.file ? rel(join(pwRoot, x.file)) : '');
  const visit = (suite, path) => {
    for (const sp of suite.specs ?? []) fn(sp, fileOf(sp), path);
    for (const s of suite.suites ?? []) { onSuite?.(s, fileOf(s), path); visit(s, [...path, s.title]); }
  };
  for (const s of json.suites ?? []) visit(s, []);
}

/**
 * 실행 사실이 있는 시험 파일 — vitest 리포터 기록의 모듈(시험 0건인 불러오기 실패 파일 포함) + Playwright 결과의 파일.
 * 리포터 기록이 없으면 vitest JSON 만으로는 실행 사실로 보지 않는다(예상된 실패를 알 수 없다).
 * decls(정적 선언 — testDecls)를 넘기면 Playwright 파일은 결과와 대조한다(F-078): `.only` 선언이 있거나(부분 실행) 통과하지 않는
 * 선언(skip · todo · fixme · fail · fails)이 결과에 없으면 그 파일은 실행 사실로 세지 않는다 — 정적 보조가 판정한다.
 * 대조는 일대일(TP111C-01): 선언 하나에 결과 하나 — 같은 파일 · 같은 호출 위치(줄 · 열) · 같은 제목(정적일 때) · 같은 describe 사슬
 * (정적인 자리만)이어야 하고, 한 결과는 한 선언만 채운다. 다른 describe 의 같은 제목 · 같은 줄의 다른 시험은 채우지 못한다.
 * describe 선언(test.describe.skip 등)은 결과의 describe 묶음(suite)과 같은 방식으로 대조한다.
 * vitest 기록은 대조하지 않는다(리포터가 모든 시험의 mode · fails 를 남긴다).
 */
export function runFactFiles({ results = [], tasks = null, base = root, decls = null } = {}) {
  const files = new Set((tasks?.modules ?? []).map((m) => m.file));
  const pw = new Map(); // 파일 → 결과 항목 [{ kind, line, column, title, path, used }]
  const add = (kind) => (x, file, path) => {
    if (!file) return;
    if (!pw.has(file)) pw.set(file, []);
    pw.get(file).push({ kind, line: x.line, column: x.column, title: x.title, path, used: false });
  };
  for (const { json } of results) eachPlaywrightSpec(json, base, add('test'), add('describe'));
  const fills = (d, e) => !e.used && e.kind === (d.kind ?? 'test') && e.line === d.callLine && e.column === d.callCol
    && (d.dynamic || d.title == null || e.title === d.title)
    && Array.isArray(d.describes) && e.path.length === d.describes.length && d.describes.every((t, k) => t == null || t === e.path[k]);
  const partial = new Set();
  for (const d of decls ?? []) {
    const seen = pw.get(d.file);
    if (!seen || files.has(d.file)) continue;
    const mods = d.mods ?? [];
    if (mods.includes('only')) { partial.add(d.file); continue; }
    if (d.annotation) continue; // 실행 중 표시(F-1285) — 둘러싼 시험의 결과가 판정한다(호출 위치의 결과는 없다)
    if (!mods.some((x) => NON_PASSING.has(x))) continue;
    const hit = seen.find((e) => fills(d, e));
    if (hit) hit.used = true; else partial.add(d.file);
  }
  for (const f of pw.keys()) if (!partial.has(f)) files.add(f);
  return files;
}

/**
 * 러너 결과 → 시험별 판정 [{ runner, file, title(시험 제목 자체), outcome: 'pass' | 'fail' | 'skip' }] — 행 판정(trace-check)이 쓴다.
 * - vitest: 실행 사실(tasks)이 있으면 그것으로 — 예상된 실패 · 건너뜀 · todo 는 'skip'(통과 아님). 없으면 vitest JSON 상태로(보조 —
 *   그 실행은 runFactProblems 가 끝 관문에서 막는다)
 * - Playwright: 마지막 결과가 passed 이고 예상 상태(expectedStatus)가 passed 일 때만 통과
 */
export function testOutcomes({ results = [], tasks = null, base = root } = {}) {
  const rel = relTo(base);
  const out = [];
  for (const t of tasks?.tests ?? []) {
    const st = taskStatus(t);
    out.push({ runner: 'vitest', file: t.file, title: t.name, outcome: st === null ? 'pass' : st === 'failed' ? 'fail' : 'skip' });
  }
  for (const { name, json } of results) {
    const runner = String(name).replace(/\.json$/, '');
    if (!tasks) {
      for (const tr of json.testResults ?? []) {
        for (const a of tr.assertionResults ?? []) {
          out.push({ runner, file: rel(tr.name ?? ''), title: a.title, outcome: a.status === 'passed' ? 'pass' : a.status === 'failed' ? 'fail' : 'skip' });
        }
      }
    }
    eachPlaywrightSpec(json, base, (sp, file) => {
      for (const t of sp.tests ?? []) {
        const last = (t.results ?? []).slice(-1)[0];
        const outcome = !last || last.status === 'skipped' || t.expectedStatus === 'skipped' ? 'skip'
          : last.status === 'passed' && t.expectedStatus === 'passed' ? 'pass' : 'fail';
        out.push({ runner, file, title: sp.title, outcome });
      }
    });
  }
  return out;
}

/**
 * 끝 관문 — 실행 사실 기록을 판정에 쓸 수 있는가. 쓸 수 없으면 통과가 아니다(시험 계획 §0-2).
 * - tasks 없음(파일 없음 · 읽을 수 없음 — taskProblem 이 이유) → 실패
 * - vitest JSON 과 파일별 시험 수가 다름(일부만 남은 기록) → 실패
 * 반환: 문제 문구 목록(없으면 [])
 */
export function runFactProblems({ tasks = null, taskProblem = null, results = [], base = root } = {}) {
  if (!tasks) return [`vitest 실행 사실 기록(vitest-tasks.json) ${taskProblem || '없음'} — 예상된 실패(fails)를 판정할 수 없다(통과 아님). npm run trace:test 를 다시 실행`];
  const rel = relTo(base);
  const inJson = new Map();
  let hasVitest = false;
  for (const { json } of results) {
    if (!Array.isArray(json.testResults)) continue;
    hasVitest = true;
    for (const tr of json.testResults) {
      const f = rel(tr.name ?? '');
      inJson.set(f, (inJson.get(f) ?? 0) + (tr.assertionResults ?? []).length);
    }
  }
  if (!hasVitest) return [];
  const inTasks = new Map(tasks.modules.map((m) => [m.file, 0]));
  for (const t of tasks.tests) inTasks.set(t.file, (inTasks.get(t.file) ?? 0) + 1);
  const diff = [...new Set([...inJson.keys(), ...inTasks.keys()])].sort()
    .filter((f) => inJson.get(f) !== inTasks.get(f))
    .map((f) => `${f}: 기록 ${inTasks.has(f) ? `${inTasks.get(f)}건` : '없음'} ≠ 결과 ${inJson.has(f) ? `${inJson.get(f)}건` : '없음'}`);
  if (!diff.length) return [];
  return [`vitest 실행 사실 기록(vitest-tasks.json)이 vitest 결과와 맞지 않는다 — 파일 ${diff.length}개(${diff.slice(0, 3).join(' · ')}${diff.length > 3 ? ' …' : ''}). 판정할 수 없다(통과 아님) — npm run trace:test 를 다시 실행`];
}

/**
 * 태그 없는 시험 중 통과하지 않은 것 — 행 판정이 보지 않는 시험의 실패 · 건너뜀 · 예상된 실패를 끝 관문이 잡게 한다.
 * - tasks: vitest 리포터 기록(parseTaskFile 결과 · 없으면 null). 있으면 vitest 시험은 **이 기록만으로** 판정한다 — 시험마다 한 건
 *   (같은 파일 · 다른 describe 의 같은 제목도 따로 · 줄 포함 · 제목은 describe 를 붙인 fullName). 행 태그는 시험 제목 자체(name)에서만 본다
 * - results: [{ name, json }] — 최근 실행의 러너 결과. vitest JSON(testResults)은 파일 실패(file-failed)에 쓰고, tasks 가 없을 때만
 *   시험 상태에도 쓴다(보조). Playwright JSON(suites)은 그대로 — expectedStatus · 마지막 결과 · fixme
 * - decls: 테스트 파일의 정적 선언(testDecls · scanTestFiles) — **실행 사실이 없는 파일**(runFactFiles 밖)에서만 본다. skip · todo · fixme ·
 *   fails · fail 선언, 제목을 정적으로 알 수 없는 fails · fail 은 'unknown-title'. 같은 시험(파일 · 제목)이 결과에 있으면 한 번만
 * - files: 시험 파일 목록(scanTestFiles) — tasks 가 있을 때, 실행 사실이 없는 파일은 'no-run-facts'(정적 수집이 선언을 놓쳐도
 *   통과가 되지 않게 파일 단위로 막는다). 끝난 실행이 있을 때만 넘긴다
 * - ids: 추적표 행 ID 집합 — 이 ID 를 태그한 시험은 행 판정 대상이라 빠진다(배정 단계가 뒤인 MS fixme 포함)
 * 반환: [{ runner, file, line?, title, status }] — status: failed · skipped · todo · fixme · pending · timedOut · interrupted
 *   · expected-fail · unknown-title · file-failed · no-run-facts
 */
export function untaggedNonPassing({ results = [], tasks = null, decls = [], files = null, ids, base = root }) {
  const out = [];
  const seen = new Set();
  const add = (runner, file, title, status, line, pos = '') => {
    const key = `${file}\0${pos}\0${title}`;
    if (hasRowTag(title, ids) || seen.has(key)) return;
    seen.add(key);
    out.push({ runner, file, ...(line != null && { line }), title, status });
  };
  const rel = relTo(base);
  const covered = runFactFiles({ results, tasks, base, decls });
  for (const t of tasks?.tests ?? []) {
    const status = taskStatus(t);
    if (!status || hasRowTag(t.name, ids)) continue;
    out.push({ runner: 'vitest', file: t.file, ...(t.line != null && { line: t.line }), title: t.fullName || t.name, status });
  }
  for (const { name, json } of results) {
    const runner = String(name).replace(/\.json$/, '');
    for (const tr of json.testResults ?? []) {
      const file = rel(tr.name ?? '');
      const tests = tr.assertionResults ?? [];
      if (!tasks) for (const a of tests) if (a.status !== 'passed') add(runner, file, a.title, a.status);
      if (tr.status === 'failed' && !tests.some((a) => a.status === 'failed')) add(runner, file, `(파일 실패) ${tr.message ?? ''}`.trim(), 'file-failed');
    }
    eachPlaywrightSpec(json, base, (sp, file) => {
      // 같은 시험의 프로젝트별 결과는 한 건, 같은 제목이어도 줄이 다르면 다른 시험(F-068)
      const pos = sp.line != null ? `${sp.line}:${sp.column ?? ''}` : '';
      for (const t of sp.tests ?? []) {
        const status = playwrightStatus(t);
        if (status) add(runner, file, sp.title, status, sp.line, pos);
      }
    });
  }
  for (const d of decls) {
    if (covered.has(d.file)) continue; // 실행 사실 우선 — 러너가 돌린 파일은 위에서 판정했다
    const mods = d.mods ?? [];
    // 제목을 정적으로 알 수 없는 예상된 실패(it.fails(t, …) · test.fail(name, …)) — 실행 사실이 없으면 태그 여부를 확인할 수 없으므로
    // 보이는 글에 행 태그가 없으면 실패로 센다(TP003-01)
    if (d.dynamic && mods.some((x) => EXPECT_FAIL.has(x))) {
      const key = `${d.file}\0@${d.line}`;
      if (hasRowTag(d.title ?? '', ids) || seen.has(key)) continue;
      seen.add(key);
      out.push({ runner: 'static', file: d.file, line: d.line, title: `(제목 확인 불가) ${d.head ?? ''}`.trim(), status: 'unknown-title' });
      continue;
    }
    const m = mods.find((x) => NON_PASSING.has(x));
    if (m && d.title != null) add('static', d.file, d.title, STATIC_NON_PASSING[m], d.line);
  }
  if (tasks) {
    for (const f of files ?? []) {
      if (!covered.has(f)) out.push({ runner: 'static', file: f, title: '(실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다', status: 'no-run-facts' });
    }
  }
  return out;
}

/**
 * Playwright 시험 하나(spec.tests[])의 통과하지 않는 상태 — 통과면 null. 끝 관문(untaggedNonPassing)과 ci:e2e 판정이 같이 쓴다.
 * 예상된 실패(test.fail) → 'expected-fail' · fixme 표시 → 'fixme' · 결과 없음 → 'skipped' · 마지막 결과가 passed 이고 예상 상태가 passed 일 때만 통과
 */
export function playwrightStatus(t) {
  const last = (t?.results ?? []).slice(-1)[0];
  return t?.expectedStatus === 'failed' ? 'expected-fail'
    : (t?.annotations ?? []).some((a) => a.type === 'fixme') ? 'fixme'
    : !last ? 'skipped'
    : last.status === 'passed' && t.expectedStatus === 'passed' ? null : last.status;
}

/** 배정된 행인가 — 단계(P1 ~ P6)와 실제 작업 ID(tasks)가 모두 있어야 한다. 끝 관문(trace-check statusOf 'unassigned')과 ci:e2e MS fixme 예외가 같이 쓴다 */
export const isAssignedRow = (r) => !!r?.phase && pIdx(r.phase) >= 1 && Array.isArray(r.tasks) && r.tasks.length > 0;

/** 목업 장치 제외 —화면 동작(BH) · 결정 ID 없음 · 사유에 '목업'. 계획 §15 · 시험 계획 §0-7: 사유로 충분, 사람 확인(Q-4) 뒤 결정 ID 가 붙는다 */
export const isMockupDeviceExempt = (r) => r.kind === 'BH' && r.verify === 'exempt' && !r.decision && /목업/.test(r.exemptReason ?? '');
export const mockupExemptRows = (rows) => rows.filter(isMockupDeviceExempt);

/** 제외 행의 상태 — 결정이 붙으면(목업 장치 행 포함) 그 결정 상태로: approved → exempt · pending → exempt-pending · 그 밖 → exempt-no-decision */
export function exemptStatus(r, decisionOf = decisionStatus) {
  if (r.verify === 'exempt-no-decision') return 'exempt-no-decision';
  if (!r.decision) return isMockupDeviceExempt(r) ? 'exempt' : 'exempt-no-decision';
  const d = decisionOf(r.decision);
  return d === 'approved' ? 'exempt' : d === 'pending' ? 'exempt-pending' : 'exempt-no-decision';
}

const GATE_OK = new Set(['passed', 'exempt']);
/**
 * 관문 판정 — 상태가 붙은 행({ id, phase, status, problem })에서 범위(scope)와 관문을 막는 행(bad)을 고른다.
 * trace-check 는 이 결과만 쓴다 — 같은 규칙을 두 곳에 두지 않는다(T-P0-03 수정 1 · TP003-02).
 * - 어느 관문 · 단계든 실패: 미배정 · 근거 없는 제외(exempt-no-decision — 결정 ID 없는 제외는 목업 장치 말고는 허용 안 됨, 시험 계획 §0-7)
 *   · 없는 작업 ID
 * - start Pn: 범위 = Pn 행. + 범위의 작업 ID 문제(bad-task). 승인 대기는 막지 않는다
 * - end Pn: 범위 = P1 ~ Pn 행. + 범위의 통과 · 승인된 제외가 아닌 행 전부. 승인 대기(exempt-pending)는 범위 판정만 —
 *   단계가 P1 ~ Pn 안이면 실패 · 밖이면 무시 · 단계 없는 행은 P6 로 본다
 * 관문이 없으면 범위만(--phase Pn 이면 P1 ~ Pn, 없으면 전체). bad 는 행 순서 그대로.
 */
export function gateVerdict(rows, { gate, phase } = {}) {
  const n = pIdx(phase);
  const inRange = (p) => pIdx(p) >= 1 && pIdx(p) <= n;
  const upTo = (r) => !!r.phase && inRange(r.phase);
  if (!gate) return { scope: phase ? rows.filter(upTo) : rows, bad: [] };
  const always = (r) => r.status === 'unassigned' || r.status === 'exempt-no-decision' || (r.status === 'bad-task' && /없는 작업 ID/.test(r.problem ?? ''));
  if (gate === 'start') {
    const inPhase = (r) => r.phase === phase;
    return { scope: rows.filter(inPhase), bad: rows.filter((r) => always(r) || (inPhase(r) && r.status === 'bad-task')) };
  }
  const pendingInRange = (r) => r.status === 'exempt-pending' && inRange(r.phase || PHASES[PHASES.length - 1]);
  return { scope: rows.filter(upTo), bad: rows.filter((r) => always(r) || pendingInRange(r) || (upTo(r) && !GATE_OK.has(r.status))) };
}
