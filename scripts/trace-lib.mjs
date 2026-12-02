// 추적표 공용 — 입력 파일 목록 · 지문 · 단계 · 작업 ID (trace-extract · trace-check · trace-test 가 함께 쓴다)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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

/** 01-task-list 작업 표의 ID 칸에 있는 작업 ID만 (설명 문장에만 나오는 ID는 작업이 아니다) */
export function taskIds(base = root) {
  const ids = new Set();
  const lines = rd('docs/impl/01-task-list.md', base).split(/\r?\n/);
  let idCol = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('|')) { idCol = -1; continue; }
    const cells = line.split('|').map((c) => c.trim());
    // 표 머리(다음 줄이 |---|) — 'ID' 열 위치를 기억
    if (/^\|\s*:?-{2,}/.test(lines[i + 1] ?? '')) { idCol = cells.indexOf('ID'); continue; }
    if (/^\|\s*:?-{2,}/.test(line) || idCol < 0) continue;
    const id = cells[idCol];
    if (/^T-P\d-\d+[a-z]?$/.test(id ?? '')) ids.add(id);
  }
  return ids;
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

/* ── trace:check 판정 (T-P0-03) — 순수 함수: 입력을 인자로 받고 파일을 읽지 않는다 ── */

// 행 ID 태그 형식: 대문자로 시작 + '-'로 이은 조각들(영문 · 숫자 · '.' · '_') — 예: ST-R08 · ARCH-13.1 · BH-_shell-001 · MS-dict-grid-2
export const TAG = /\[([A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9._]+)+)\]/g;
// 통과로 세지 않는 시험 수식어 → 태그 없는 시험 목록의 상태
const STATIC_NON_PASSING = { skip: 'skipped', todo: 'todo', fixme: 'fixme', fails: 'expected-fail', fail: 'expected-fail' };
export const NON_PASSING = new Set(Object.keys(STATIC_NON_PASSING));

/** 제목에 추적표 행 ID 태그가 하나라도 있는가(추적표에 없는 태그 — 예: 리뷰 ID — 는 세지 않는다) */
const hasRowTag = (title, ids) => [...String(title).matchAll(TAG)].some((m) => ids.has(m[1]));

/**
 * 태그 없는 시험 중 통과하지 않은 것 — 행 판정이 보지 않는 시험의 실패 · 건너뜀 · 예상된 실패를 끝 관문이 잡게 한다.
 * - results: [{ name, json }] — 최근 실행의 러너 결과(vitest JSON: testResults · Playwright JSON: suites)
 * - decls: [{ file, title, mods }] — 테스트 파일의 정적 선언(it/test 수식어). vitest JSON 은 it.fails 가 예상대로 실패하면
 *   'passed' 로 남기므로 fails · fail 은 정적 선언으로만 잡힌다. 같은 시험(파일 · 제목)은 실행 결과를 앞세워 한 번만 센다.
 * - ids: 추적표 행 ID 집합 — 이 ID 를 태그한 시험은 행 판정 대상이라 빠진다(배정 단계가 뒤인 MS fixme 포함)
 * 반환: [{ runner, file, title, status }] — status: failed · skipped · todo · fixme · pending · timedOut · interrupted · expected-fail · file-failed
 */
export function untaggedNonPassing({ results = [], decls = [], ids, base = root }) {
  const out = [];
  const seen = new Set();
  const add = (runner, file, title, status) => {
    const key = `${file}\0${title}`;
    if (hasRowTag(title, ids) || seen.has(key)) return;
    seen.add(key);
    out.push({ runner, file, title, status });
  };
  const rel = (p) => relative(base, p).replace(/\\/g, '/');
  for (const { name, json } of results) {
    const runner = String(name).replace(/\.json$/, '');
    for (const tr of json.testResults ?? []) {
      const file = rel(tr.name ?? '');
      const tests = tr.assertionResults ?? [];
      for (const a of tests) if (a.status !== 'passed') add(runner, file, a.title, a.status);
      if (tr.status === 'failed' && !tests.some((a) => a.status === 'failed')) add(runner, file, `(파일 실패) ${tr.message ?? ''}`.trim(), 'file-failed');
    }
    const pwRoot = json.config?.rootDir ?? base;
    const visit = (suite) => {
      for (const sp of suite.specs ?? []) {
        const file = sp.file ? rel(join(pwRoot, sp.file)) : '';
        for (const t of sp.tests ?? []) {
          const last = (t.results ?? []).slice(-1)[0];
          const status = t.expectedStatus === 'failed' ? 'expected-fail'
            : (t.annotations ?? []).some((a) => a.type === 'fixme') ? 'fixme'
            : !last ? 'skipped'
            : last.status === 'passed' && t.expectedStatus === 'passed' ? null : last.status;
          if (status) add(runner, file, sp.title, status);
        }
      }
      for (const s of suite.suites ?? []) visit(s);
    };
    for (const s of json.suites ?? []) visit(s);
  }
  for (const d of decls) {
    const m = (d.mods ?? []).find((x) => NON_PASSING.has(x));
    if (m) add('static', d.file, d.title, STATIC_NON_PASSING[m]);
  }
  return out;
}

/** 목업 장치 제외 — 화면 동작(BH) · 결정 ID 없음 · 사유에 '목업'. 계획 §15 · 시험 계획 §0-7: 사유로 충분, 사람 확인(Q-4) 뒤 결정 ID 가 붙는다 */
export const isMockupDeviceExempt = (r) => r.kind === 'BH' && r.verify === 'exempt' && !r.decision && /목업/.test(r.exemptReason ?? '');
export const mockupExemptRows = (rows) => rows.filter(isMockupDeviceExempt);

/** 제외 행의 상태 — 결정이 붙으면(목업 장치 행 포함) 그 결정 상태로: approved → exempt · pending → exempt-pending · 그 밖 → exempt-no-decision */
export function exemptStatus(r, decisionOf = decisionStatus) {
  if (r.verify === 'exempt-no-decision') return 'exempt-no-decision';
  if (!r.decision) return isMockupDeviceExempt(r) ? 'exempt' : 'exempt-no-decision';
  const d = decisionOf(r.decision);
  return d === 'approved' ? 'exempt' : d === 'pending' ? 'exempt-pending' : 'exempt-no-decision';
}

/** 끝 관문(--phase Pn)에서 막는 제외 — 범위(P1 ~ Pn) 행의 승인 대기 · 근거 없음. 단계 없는 행은 마지막 단계(P6) 끝에서 */
export function exemptEndGateRows(rows, phase) {
  const n = pIdx(phase);
  return rows.filter((r) => ['exempt-pending', 'exempt-no-decision'].includes(r.status)
    && (r.phase ? pIdx(r.phase) >= 1 && pIdx(r.phase) <= n : n === PHASES.length - 1));
}
