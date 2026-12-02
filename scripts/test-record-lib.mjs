// 시험 결과 기록 — 순수 함수(test:record · test:report 가 쓴다). 기준: docs/impl/03-test-plan.md §6-1
//
// 실행 요약 파일(docs/impl/test-runs/<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json · .md)은 실행마다 새 파일이다.
// 요약에는 비밀번호 · 토큰 · 쿠키 · 개인정보를 넣지 않는다(redact) — 시험 계정 이름(tadm 등)은 남긴다. 첨부 · 스택은 넣지 않는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { metaRunnerProblems } from './trace-runner.mjs';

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

/** .env 글에서 가릴 값 — 이름에 PASSWORD · SECRET · TOKEN · KEY 가 든 변수의 값(4자 이상). */
export function secretValuesFromEnv(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m || !/PASSWORD|SECRET|TOKEN|KEY/i.test(m[1])) continue;
    const val = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (val.length >= 4) out.push(val);
  }
  return out;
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
const relPath = (name, root) => {
  const n = String(name).replace(/\\/g, '/');
  const r = String(root).replace(/\\/g, '/').replace(/\/$/, '');
  return n.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? n.slice(r.length + 1) : n;
};

/**
 * vitest --reporter=json 결과를 센다. 통과 · 실패 · 건너뜀(skip · pending · disabled) · 미실행(todo).
 * 불러오지 못한 시험 파일(파일 실패인데 실패 시험 없음)은 실패 1 로 센다.
 */
export function vitestOutcome(json, root) {
  if (!Array.isArray(json?.testResults)) throw new Error('vitest 결과 JSON 모양이 아니다(testResults 없음)');
  const o = { passed: 0, failed: 0, skipped: 0, notRun: 0, failures: [] };
  for (const f of json.testResults) {
    const file = relPath(f.name, root);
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
 * Playwright --reporter=json 결과를 센다(T-P1-11 이후). expected · flaky = 통과, unexpected = 실패(마지막 결과가 interrupted 면 미실행),
 * skipped · test.fail(expectedStatus = failed) = 건너뜀. 맨 위 suite(파일)의 제목은 제목 경로에서 뺀다.
 */
export function playwrightOutcome(json) {
  if (!Array.isArray(json?.suites)) throw new Error('Playwright 결과 JSON 모양이 아니다(suites 없음)');
  const o = { passed: 0, failed: 0, skipped: 0, notRun: 0, failures: [] };
  const walk = (suite, path, file) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const results = t.results ?? [];
        if (t.expectedStatus === 'failed' || t.status === 'skipped') o.skipped++;
        else if (t.status === 'expected' || t.status === 'flaky') o.passed++;
        else if (results.at(-1)?.status === 'interrupted') o.notRun++;
        else {
          o.failed++;
          o.failures.push({
            title: [...path, spec.title].join(' › '), ids: traceIds(spec.title), file: spec.file ?? file ?? '',
            message: firstLine(results.filter((r) => r.error).at(-1)?.error?.message),
          });
        }
      }
    }
    for (const s of suite.suites ?? []) walk(s, [...path, s.title], s.file ?? file);
  };
  for (const s of json.suites) walk(s, [], s.file);
  return o;
}

/** .trace/runs 아래 실행 폴더 이름 중 가장 최근(ISO 시각 이름만), 없으면 null. */
export const pickLatestRun = (names) => names.filter((n) => RUN_DIR.test(n)).sort().at(-1) ?? null;

const OUTCOME = { vitest: (j, root) => vitestOutcome(j, root), playwright: (j) => playwrightOutcome(j) };
const KEYS = ['passed', 'failed', 'skipped', 'notRun'];

/**
 * 실행 요약. results[러너] = 읽은 JSON | null(결과 파일 없음) | Error(읽기 실패).
 * 러너 실패 · 결과 없음이어도 기록은 한다(판정 = 실패). meta 가 없거나 끝나지 않은 실행은 거부.
 * @param {{ runId: string, meta: any, results: Record<string, any>, args: { task: string|null, phase: string|null, gate: string, round: string, model: string }, secrets: string[], root: string }} p
 */
export function buildSummary({ runId, meta, results, args, secrets, root }) {
  if (!meta || typeof meta !== 'object') throw new Error('meta.json 이 없다 — npm run trace:test 를 먼저 실행한다');
  if (meta.state !== 'done') throw new Error(`실행이 끝나지 않았다(state = ${meta.state}) — 끝난 trace:test 실행만 기록한다`);
  const problems = metaRunnerProblems(meta);
  const names = [...new Set([...Object.keys(meta.runners ?? {}), ...Object.keys(results).filter((k) => results[k] !== undefined)])];
  const runners = {};
  const failures = [];
  const totals = { passed: 0, failed: 0, skipped: 0, notRun: 0 };
  const clean = (s) => redact(s, secrets);
  for (const name of names) {
    const val = results[name];
    const exitCode = meta.runners?.[name] ?? null;
    const result = meta.runnerResults?.[name] ?? (val != null);
    let o = null;
    if (val == null) problems.push(`${name} 결과 없음 — 미실행`);
    else if (val instanceof Error) problems.push(`${name} 결과 읽기 실패: ${clean(firstLine(val.message))}`);
    else {
      try { o = (OUTCOME[name] ?? OUTCOME.vitest)(val, root); } catch (e) { problems.push(`${name} 결과 읽기 실패: ${clean(firstLine(e.message))}`); }
    }
    runners[name] = { exitCode, result, ...Object.fromEntries(KEYS.map((k) => [k, o ? o[k] : null])) };
    if (!o) continue;
    for (const k of KEYS) totals[k] += o[k];
    for (const f of o.failures) failures.push({ runner: name, title: clean(f.title), ids: f.ids, file: f.file, message: clean(f.message).slice(0, MESSAGE_MAX) });
  }
  if (totals.failed) problems.push(`실패 시험 ${totals.failed}`);
  if (totals.skipped) problems.push(`건너뛴 시험 ${totals.skipped}`);
  if (totals.notRun) problems.push(`미실행 시험 ${totals.notRun}`);
  if (meta.dirty) problems.push('작업 트리에 커밋하지 않은 변경(dirty)');
  if (meta.changedDuringRun) problems.push('실행 중 입력 · 커밋 변경(changedDuringRun)');
  const ms = Date.parse(meta.finishedAt) - Date.parse(meta.at);
  return {
    schema: 1,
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
    verdict: problems.length ? '실패' : '통과',
    totals,
    runners,
    failures,
    problems,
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
    `- ${s.task ? `작업: ${s.task}` : `단계: ${s.phase}`} · 관문: ${s.gate} · 회차: ${roundText(s.round)} · 모델: ${s.model || '(없음)'}`,
    '',
    '## 러너별 결과',
    '',
    '| 러너 | 종료 코드 | 결과 파일 | 통과 | 실패 | 건너뜀 | 미실행 |',
    '|---|---|---|---|---|---|---|',
    ...Object.entries(s.runners).map(([k, r]) => `| ${k} | ${r.exitCode ?? '없음'} | ${yesNo(r.result)} | ${num(r.passed)} | ${num(r.failed)} | ${num(r.skipped)} | ${num(r.notRun)} |`),
    `| 합계 | | | ${s.totals.passed} | ${s.totals.failed} | ${s.totals.skipped} | ${s.totals.notRun} |`,
    '',
    '## 실패 시험',
    '',
  ];
  if (!s.failures.length) L.push('실패 시험: 없음');
  else {
    L.push('| 러너 | 제목 | 추적 ID | 파일 | 메시지 |', '|---|---|---|---|---|');
    for (const f of s.failures) L.push(`| ${f.runner} | ${cell(f.title)} | ${cell(f.ids.join(' · ') || '—')} | ${cell(f.file)} | ${cell(f.message)} |`);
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
    L.push(`기록 ${rows.length}건 (최근 것이 위)`, '', '| 시각 | 작업 · 단계 | 관문 | 회차 | 모델 | 커밋 | 통과 | 실패 | 건너뜀 | 미실행 | 판정 | 요약 |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const s of rows) {
      const t = s.totals ?? {};
      L.push(`| ${localTime(s.at)} | ${cell(s.task ?? s.phase)} | ${cell(s.gate)} | ${roundText(s.round)} | ${cell(s.model || '—')} | ${String(s.commit ?? '—').slice(0, 7)} | ${num(t.passed)} | ${num(t.failed)} | ${num(t.skipped)} | ${num(t.notRun)} | ${cell(s.verdict)} | [md](${s.file}.md) · [json](${s.file}.json) |`);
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

/** 태그 속성(src · href)에 든 http(s) 주소 — 보고서를 열 때 자동으로 불러올 수 있는 외부 자원. 글(JSON · 스크립트 본문) 안의 주소는 세지 않는다. */
export const externalRefs = (html) => [...String(html).matchAll(/<[a-z][^>]*?\s(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
