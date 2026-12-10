// 요구사항 완전성 검사 — docs/impl/00-orchestration-plan.md §15
//   node scripts/trace-check.mjs [--phase Pn] [--gate start|end] [--report]
//
// - 행: docs/impl/trace/requirements.json — 입력(출처 · assign · behaviors · 목업)의 지문이 다르면 '추적표가 오래됨'(관문 실패)
// - 연결: **테스트 이름(it/test 제목 자체)**의 [ID]만 센다. describe 제목 · 주석의 ID는 세지 않는다.
//   예: it('[ST-R08][BH-model-041] 준수율 …'). 한 테스트가 여러 ID를 가질 수 있다.
// - 결과: 가장 최근 실행 .trace/runs/<시각>/(npm run trace:test). 화면 · API 행은 **e2e/ 파일의 테스트가 통과**해야 통과
//   (verify 'unit' 행 · ARCH 는 어느 테스트든). 건너뜀 · fixme · todo · 예상된 실패(test.fail)는 미충족.
// - 실행 사실: vitest 시험의 통과 · 실패 · 건너뜀 · todo · 예상된 실패(it.fails · { fails: true })는 그 실행의 리포터 기록
//   vitest-tasks.json(scripts/vitest-task-reporter.mjs — 시험마다 mode · fails · state · 파일 · 줄)으로 판정한다. vitest JSON 은 예상대로
//   실패한 it.fails 를 passed 로 남기고 표시가 없다. 시험 파일 글의 정적 선언은 연결(어느 파일이 어느 ID 를 태그했나)과,
//   실행 사실이 없는 파일의 보조(통과하지 않음을 더할 뿐 — 통과로 만드는 데 쓰지 않는다)에만 쓴다.
// - 상태: passed · failed · skipped · not-run · no-e2e · no-test · unassigned · bad-task · exempt · exempt-pending · exempt-no-decision
//   제외: 결정 ID 가 있으면 그 결정 상태(승인 → exempt · 대기 → exempt-pending · 없음 → exempt-no-decision).
//   결정 ID 없는 목업 장치(BH · 사유 '목업')만 exempt — 보고서에 '목업 장치 제외' 목록과 수(사람 확인 Q-4 대상)
// - 관문(행 판정 = trace-lib gateVerdict 한 곳 — 이 파일은 그 결과만 쓴다):
//   어느 관문 · 단계든 : 미배정 · 근거 없는 제외(exempt-no-decision) · 없는 작업 ID 는 실패
//   --gate start --phase Pn : 추적표 최신 · Pn 행의 작업이 01-task-list 의 실제 ID(묶음 이름 'Pn:…' 금지). 승인 대기는 막지 않는다
//   --gate end   --phase Pn : 위 + P1~Pn 행이 모두 passed/exempt(승인 대기는 범위 P1~Pn 안이면 실패 · 밖이면 무시 · 단계 없는 행은 P6)
//                             · 최근 실행의 커밋 = HEAD · 변경 없음 · 지문 일치 · 필수 러너 결과 · 러너 종료 코드 모두 0(runnersOk)
//                             · 필수 러너 = vitest(단위) · integration(통합 — T-P1-F083, trace-runner REQUIRED_RUNNERS)
//                             · 실행 사실 기록(vitest-tasks.json · 통합 vitest-integration-tasks.json — 합쳐서 판정)이 있고 · 읽히고 · vitest 결과와 파일별 시험 수가 같다(없으면 판정할 수 없음 = 실패)
//                             · 태그 없는 시험(추적표 행 ID 태그가 없는 시험)의 실패 · 건너뜀(skip · todo · fixme) · 예상된 실패(fails · test.fail) 0
//                               — vitest 는 실행 사실 기록, Playwright 는 playwright.json(expectedStatus)
//                             · 시험 파일인데 최근 실행에 결과가 없는 파일(실행 사실 없음) 0 — 그 파일의 정적 선언(skip · fails …)은 보조로 함께 보인다
//   종료 코드: 통과 0, 실패 1, 인수 오류 2. --report 는 docs/impl/trace/coverage.md 를 쓴다.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { exemptStatus, gateVerdict, inputsHash, isAssignedRow, mockupExemptRows, NON_PASSING, PHASES, pIdx, root, runFactFiles, runFactProblems, scanTestFiles, TAG, taskIds, testOutcomes, untaggedNonPassing } from './trace-lib.mjs';
import { metaRunnerProblems, RUN_FACT_FILES } from './trace-runner.mjs';
import { metaGitProblems, metaVitestLimitProblems } from './trace-test.mjs';
import { mergeTaskFiles, TASK_FILE } from './vitest-task-reporter.mjs';

/* 인수 */
const args = process.argv.slice(2);
const known = new Set(['--phase', '--gate', '--report']);
for (const a of args) if (a.startsWith('--') && !known.has(a)) { console.error(`알 수 없는 인수: ${a}`); process.exit(2); }
const val = (k) => {
  const i = args.indexOf(k);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith('--')) { console.error(`${k} 에 값이 없습니다`); process.exit(2); }
  return v;
};
const phase = val('--phase');
const gate = val('--gate');
const writeReport = args.includes('--report');
if (phase && pIdx(phase) < 1) { console.error(`알 수 없는 단계: ${phase} (P1~P6)`); process.exit(2); }
if (gate && !['start', 'end'].includes(gate)) { console.error('--gate 는 start | end'); process.exit(2); }
if (gate && !phase) { console.error('--gate 에는 --phase 가 필요합니다'); process.exit(2); }

/* 추적표 · 최신 여부 */
const reqPath = join(root, 'docs/impl/trace/requirements.json');
if (!existsSync(reqPath)) { console.error('requirements.json 이 없습니다 — npm run trace:extract 먼저'); process.exit(2); }
const req = JSON.parse(readFileSync(reqPath, 'utf8'));
const rows = req.rows;
const ids = new Set(rows.map((r) => r.id));
const currentHash = inputsHash();
const tableStale = req.inputsHash !== currentHash;

/* 1) 정적: 테스트 파일에서 it/test 제목의 [ID] (파일별) */
// 수집은 trace-lib scanTestFiles 하나로 — 주석 · 문자열 · 템플릿 · 정규식 안의 글은 선언이 아니고, 수식어 사슬(.skip · .fails.each ·
// 줄을 넘는 .concurrent …)을 모두 잡는다. ID 형식(TAG)도 trace-lib — 예: ST-R08 · ARCH-13.1 · BH-_shell-001 · MS-dict-grid-2
// skipIf · runIf · 예상된 실패는 정적 검사가 아니라 러너 결과(실행 사실)로 판정한다 — NON_PASSING(skip · todo · fixme · fails · fail)은 trace-lib,
// 정적 수식어는 실행 사실이 없는 파일에서만 쓴다(아래 2 뒤)
const TEST_DIRS = ['packages', 'apps', 'e2e'];
// scripts/ 의 도구 시험(vitest 가 함께 돌린다)은 태그 없는 시험 검사에만 쓴다(행 태그를 달지 않는다)
const { files: testFiles, decls } = scanTestFiles(root, [...TEST_DIRS, 'scripts']);
const e2eFileCount = testFiles.filter((f) => f.startsWith('e2e/')).length;
// 상태 전수 E2E(T-P1-16)가 남기는 기대 역할: e2e/states/expected-roles.json = { "MS-…": ["tadm", "tda", …] }
// 테스트 제목에 '@<계정>'을 넣는다 — 예: test('[MS-approvals-1] @tda 대기함', …). 기대 역할이 모두 통과해야 그 행이 통과.
const expectedRolesPath = join(root, 'e2e/states/expected-roles.json');
const expectedRoles = existsSync(expectedRolesPath) ? JSON.parse(readFileSync(expectedRolesPath, 'utf8')) : {};

/* 2) 실행 결과: 가장 최근 실행만 */
const runsDir = join(root, '.trace/runs');
let runDir = null;
let meta = null;
if (existsSync(runsDir)) {
  // 가장 최근 실행 폴더 하나만 — 그 실행이 끝나지 않았으면(meta 없음 · state ≠ done) 이전 실행으로 내려가지 않는다
  const runs = readdirSync(runsDir).filter((n) => statSync(join(runsDir, n)).isDirectory()).sort();
  if (runs.length) {
    runDir = join(runsDir, runs[runs.length - 1]);
    const mp = join(runDir, 'meta.json');
    meta = existsSync(mp) ? JSON.parse(readFileSync(mp, 'utf8')) : { state: 'missing' };
  }
}
const runComplete = meta?.state === 'done';
// id -> { pass, fail, skip, passFiles:Set(통과한 테스트의 파일), roles:Set(e2e 통과 역할) }
const run = new Map();
const note = (title, file, outcome) => {
  const rel = String(file ?? '').replace(/\\/g, '/');
  const roles = [...String(title).matchAll(/@([a-z][a-z0-9_-]*)/g)].map((m) => m[1]);
  for (const m of String(title).matchAll(TAG)) {
    const s = run.get(m[1]) ?? { pass: 0, fail: 0, skip: 0, passFiles: new Set(), roles: new Map() };
    if (outcome === 'pass') { s.pass++; s.passFiles.add(rel); if (rel.startsWith('e2e/')) roles.forEach((r) => s.roles.set(r, (s.roles.get(r) ?? new Set()).add(rel))); }
    else if (outcome === 'fail') s.fail++; else s.skip++;
    run.set(m[1], s);
  }
};
// 러너 결과 파일(vitest.json · playwright.json) — 실행 사실 기록(vitest-tasks.json)은 러너 결과가 아니라 따로 읽는다
const FACT_NAMES = new Set(Object.values(RUN_FACT_FILES));
const runnerFiles = runDir && runComplete ? readdirSync(runDir).filter((n) => n.endsWith('.json') && n !== 'meta.json' && !FACT_NAMES.has(n)) : [];
const runnerResults = runnerFiles.map((n) => ({ name: n, json: JSON.parse(readFileSync(join(runDir, n), 'utf8')) }));
// 실행 사실 기록 — 없거나 읽을 수 없으면 tasks = null(끝 관문 실패 · 그동안은 vitest JSON · 정적 선언으로 보조 표시만)
// 단위(vitest-tasks.json)는 언제나, 통합(vitest-integration-tasks.json)은 그 러너가 돈 실행에서 — 두 기록을 합쳐 판정한다(통합 시험 제목의 [ID] 도 행 판정에 잡힌다)
const factText = (f) => (existsSync(join(runDir, f)) ? readFileSync(join(runDir, f), 'utf8') : null);
const factParts = runDir && runComplete
  ? Object.entries(RUN_FACT_FILES).filter(([k, f]) => f === TASK_FILE || k in (meta.runners ?? {})).map(([, f]) => ({ file: f, text: factText(f) }))
  : null;
const { tasks, problem: factProblem } = factParts ? mergeTaskFiles(factParts) : { tasks: null, problem: '없음' };
// 시험별 판정(trace-lib testOutcomes): vitest 는 실행 사실(예상된 실패 · 건너뜀 · todo = 통과 아님), Playwright 는 마지막 결과 + 예상 상태
for (const o of testOutcomes({ results: runnerResults, tasks, base: root })) note(o.title, o.file, o.outcome);

/* 2-1) 정적 연결: 테스트 제목의 [ID] → 그 ID 를 태그한 파일. 정적 수식어(skip · fails …)는 실행 사실이 없는 파일에서만 센다(실행 사실 우선) */
const factFiles = runFactFiles({ results: runnerResults, tasks, base: root, decls });
const staticTags = new Map(); // id -> Set(파일)
const nonPassingTags = new Set(); // 실행 사실이 없는 파일에서 skip · todo · fixme · 예상 실패(fails/fail)로 선언된 테스트의 ID
const unknownTags = new Map();
for (const d of decls) {
  if (d.file.startsWith('scripts/') || d.title == null) continue;
  for (const m of d.title.matchAll(TAG)) {
    if (!factFiles.has(d.file) && d.mods.some((x) => NON_PASSING.has(x))) nonPassingTags.add(m[1]);
    const target = ids.has(m[1]) ? staticTags : unknownTags;
    if (!target.has(m[1])) target.set(m[1], new Set());
    target.get(m[1]).add(d.file);
  }
}

/* 3) 행 상태 */
const TASKS = taskIds();
const needsE2e = (r) => r.verify !== 'unit' && r.kind !== 'ARCH';
// 작업 ID 검사 — 없는 ID는 언제나 문제. 관문 단계(Pn)의 행은 묶음 이름('Pk:…')이 남아 있거나 더 늦은 단계 작업(T-P(k>n)-…)을 가리키면 문제
const taskProblem = (r) => {
  for (const t of r.tasks ?? []) {
    const bundle = t.match(/^(P\d):/);
    const inGatePhase = gate && r.phase === phase;
    if (bundle) { if (inGatePhase || (gate === 'end' && pIdx(r.phase) <= pIdx(phase))) return `묶음 미분해(${t})`; continue; }
    if (!TASKS.has(t)) return `없는 작업 ID(${t})`;
    const tp = t.match(/^T-(P\d)-/)?.[1];
    if (inGatePhase && tp && pIdx(tp) > pIdx(phase)) return `더 늦은 단계 작업(${t})`;
  }
  return null;
};
// 제외 상태(exemptStatus)는 trace-lib — 결정 ID 가 있으면 그 결정 상태, 없으면 목업 장치만 제외
const statusOf = (r) => {
  if (r.phase && taskProblem(r)) return 'bad-task'; // 제외 행도 단계 · 작업이 있으면 검사
  if (r.phase && !(r.tasks?.length)) return 'unassigned'; // 단계가 있으면 제외 행도 실제 작업 ID 가 있어야 한다
  if (r.verify === 'exempt' || r.verify === 'exempt-no-decision') return exemptStatus(r);
  if (!isAssignedRow(r)) return 'unassigned';
  if (!staticTags.has(r.id)) return 'no-test';
  const tagged = [...staticTags.get(r.id)];
  const taggedE2e = tagged.filter((f) => f.startsWith('e2e/'));
  if (needsE2e(r) && !taggedE2e.length) return 'no-e2e';
  if (nonPassingTags.has(r.id)) return 'skipped';
  const s = run.get(r.id);
  if (!s) return 'not-run';
  if (s.fail > 0) return 'failed';
  if (s.skip > 0) return 'skipped';
  // 통과 결과는 그 ID를 태그한 파일(화면 · API 행은 e2e 파일)에서 나와야 한다
  const okFiles = needsE2e(r) ? taggedE2e : tagged;
  if (!okFiles.some((f) => s.passFiles.has(f))) return 'not-run';
  if (r.kind === 'MS') {
    const want = expectedRoles[r.id];
    // 역할마다 그 ID를 태그한 e2e 파일에서 통과해야 한다
    if (!Array.isArray(want) || !want.length || want.some((role) => !taggedE2e.some((f) => s.roles.get(role)?.has(f)))) return 'missing-role';
  }
  return 'passed';
};
const all = rows.map((r) => ({ ...r, status: statusOf(r), problem: taskProblem(r) }));
const LABEL = {
  passed: '통과', failed: '실패', skipped: '건너뜀 · fixme', 'not-run': '실행 결과 없음', 'no-e2e': '단위 테스트만(E2E 없음)',
  'missing-role': '역할 일부 미검증', 'no-test': '테스트 없음', unassigned: '미배정', 'bad-task': '작업 ID 문제',
  exempt: '제외', 'exempt-pending': '제외(사람 결정 대기)', 'exempt-no-decision': '제외(근거 없음)',
};
// 태그 없는 시험 중 통과하지 않은 것(실행 사실 · 러너 결과 + 실행 사실이 없는 파일의 정적 선언) · 목업 장치 제외(결정 ID 없음 + 사유 '목업')
// 끝난 실행이 있으면 시험 파일 목록도 넘겨, 그 실행에 결과가 없는 시험 파일을 '실행 사실 없음'으로 잡는다
const untagged = untaggedNonPassing({ results: runnerResults, tasks, decls, files: runComplete ? testFiles : null, ids, base: root });
const UNTAGGED_LABEL = { failed: '실패', skipped: '건너뜀', todo: 'todo', fixme: 'fixme', pending: '미완료', timedOut: '시간 초과', interrupted: '중단', 'expected-fail': '예상된 실패', 'unknown-title': '제목 확인 불가(예상된 실패 선언)', 'file-failed': '파일 실패', 'no-run-facts': '실행 사실 없음' };
const where = (x) => (x.line ? `${x.file}:${x.line}` : x.file);
const untaggedSummary = Object.entries(Object.groupBy(untagged, (x) => x.status)).map(([k, v]) => `${UNTAGGED_LABEL[k] ?? k} ${v.length}`).join(' · ');
const mockupExempt = mockupExemptRows(all);

// 범위 · 관문을 막는 행은 trace-lib gateVerdict 하나로(근거 없는 제외는 단계 무관 실패 · 승인 대기는 end 범위 판정) — 시험 계획 §0-7
const { scope, bad: uniq } = gateVerdict(all, { gate, phase });
const runProblems = [];
if (gate) {
  if (tableStale) runProblems.push('추적표가 오래됨 — 입력(출처 · assign · behaviors · 목업)이 바뀌었다. npm run trace:extract 를 다시 실행');
  if (gate === 'end') {
    // 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패 · 실행 사실 없는 시험 파일 — 시험 계획 §0-2 · §2 G6 ⑤
    if (untagged.length) runProblems.push(`태그 없는 시험 ${untagged.length}개가 통과하지 않음(${untaggedSummary}) — 아래 목록 · --report`);
    if (!meta) runProblems.push('실행 결과 없음 — npm run trace:test');
    else if (!runComplete) runProblems.push(`최근 실행(${relative(root, runDir)})이 끝나지 않았다(meta ${meta.state}) — 다시 실행`);
    else {
      if (meta.changedDuringRun) runProblems.push('최근 실행 중에 커밋 · 작업 트리 · 입력이 바뀌었다');
      const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
      if (meta.commit !== head) runProblems.push(`최근 실행의 커밋(${String(meta.commit).slice(0, 8)})이 HEAD(${head.slice(0, 8)})와 다르다`);
      if (meta.dirty) runProblems.push('최근 실행 때 작업 트리에 커밋하지 않은 변경이 있었다');
      runProblems.push(...metaGitProblems(meta)); // git 명령 실패를 ‘깨끗함 · 바뀐 것 없음’으로 믿지 않는다(TP3025-03)
      runProblems.push(...metaVitestLimitProblems(meta)); // G6 · G7 — 느린 시험이 빠진 실행은 통과 아님(T-P3-020)
      if (meta.inputsHash !== currentHash) runProblems.push('최근 실행 뒤 추적표 입력이 바뀌었다');
      runProblems.push(...metaRunnerProblems(meta)); // 러너 종료 코드 ≠ 0 · runnersOk = false(예전 meta 는 runners 값으로)
      if (!runnerFiles.includes('vitest.json')) runProblems.push('vitest 결과 없음');
      if (!runnerFiles.includes('integration.json')) runProblems.push('통합 시험 결과 없음(integration.json) — npm run trace:test');
      // 실행 사실 기록이 없거나 · 읽을 수 없거나 · vitest 결과와 수가 다르면 예상된 실패를 판정할 수 없다 = 통과 아님(시험 계획 §0-2)
      runProblems.push(...runFactProblems({ tasks, taskProblem: factProblem, results: runnerResults, base: root }));
      if (e2eFileCount > 0 && !runnerFiles.includes('playwright.json')) {
        if (!meta.playwrightConfig) runProblems.push('e2e/ 테스트가 있는데 Playwright 설정이 없다(T-P1-11)');
        else runProblems.push('Playwright 결과 없음');
      }
    }
  }
}

const tally = (list) => Object.fromEntries(Object.keys(LABEL).map((k) => [k, list.filter((r) => r.status === k).length]));
const t = tally(scope);
console.log(`추적표 ${all.length}행${phase ? ` · 범위 ${gate === 'start' ? phase : `P1~${phase}`} ${scope.length}행` : ''} — ` + Object.entries(t).filter(([, n]) => n).map(([k, n]) => `${LABEL[k]} ${n}`).join(' · '));
if (tableStale) console.log('경고: 추적표가 오래됨 — npm run trace:extract');
if (!meta) console.log('실행 결과 없음(.trace/runs) — npm run trace:test');
else console.log(`최근 실행: ${relative(root, runDir)} · ${runComplete ? '' : `미완료(${meta.state}) · `}커밋 ${String(meta.commit ?? '?').slice(0, 8)}${meta.dirty ? ' (변경 있음)' : ''} · 러너 ${runnerFiles.map((f) => f.replace('.json', '')).join(', ') || '없음'}${runComplete ? ` · 실행 사실 ${tasks ? `${tasks.tests.length}건(예상된 실패 ${tasks.tests.filter((x) => x.fails).length})` : `기록 ${factProblem}`}` : ''}`);
// 단위 테스트(verify unit)로 둔 행 중 화면 표현이 있는 것 — 리뷰 · 조정자가 e2e 로 바꿀지 본다
const unitScreen = all.filter((r) => r.verify === 'unit' && r.kind === 'BH' && /표시|보인다|보임|화면|버튼|이동|포커스|문구|토스트|띄운다|열린다/.test(r.title ?? ''));
if (unitScreen.length) console.log(`참고: 'unit' 으로 둔 화면 동작 중 화면 표현이 있는 행 ${unitScreen.length}개 — e2e 가 맞는지 확인(--report 에 목록)`);
if (mockupExempt.length) console.log(`목업 장치 제외 ${mockupExempt.length}행(결정 ID 없음 · 사유 '목업' — 사람 확인 대상, --report 에 목록)`);
if (untagged.length) console.log(`태그 없는 시험 중 통과하지 않음 ${untagged.length}개(${untaggedSummary})`);
if (unknownTags.size) console.log(`추적표에 없는 테스트 태그 ${unknownTags.size}개: ${[...unknownTags.keys()].slice(0, 20).join(', ')}${unknownTags.size > 20 ? ' …' : ''}`);
if (gate) {
  if (uniq.length || runProblems.length) {
    console.log(`관문(${gate} ${phase}) 실패`);
    for (const p of runProblems) console.log(`  - ${p}`);
    if (gate === 'end') {
      for (const x of untagged.slice(0, 20)) console.log(`    · [${UNTAGGED_LABEL[x.status] ?? x.status}] ${where(x)} — ${String(x.title).slice(0, 70)} (${x.runner})`);
      if (untagged.length > 20) console.log(`    … 외 ${untagged.length - 20}개 (--report 로 전체)`);
    }
    for (const r of uniq.slice(0, 40)) console.log(`  ${r.id} [${LABEL[r.status]}${r.problem ? ` · ${r.problem}` : ''}] ${r.title?.slice(0, 70) ?? ''}`);
    if (uniq.length > 40) console.log(`  … 외 ${uniq.length - 40}행 (--report 로 전체)`);
    process.exitCode = 1;
  } else console.log(`관문(${gate} ${phase}) 통과`);
}

if (writeReport) {
  const kinds = ['REQ', 'UIR', 'UI', 'META', 'RBAC', 'ARCH', 'SCN', 'MS', 'BH'];
  const lines = [
    '# 요구사항 추적 현황 (자동 생성 — node scripts/trace-check.mjs --report)',
    '',
    `> 행 원본: requirements.json${tableStale ? ' **(오래됨)**' : ''} · 태그: 테스트 이름의 [ID] · 결과: ${meta ? `${relative(root, runDir).replace(/\\/g, '/')} (커밋 ${String(meta.commit ?? '?').slice(0, 8)})` : '없음'}`,
    '',
    '| 종류 | 전체 | ' + Object.values(LABEL).join(' | ') + ' |',
    '|---|---|' + Object.keys(LABEL).map(() => '---').join('|') + '|',
  ];
  for (const k of kinds) {
    const list = all.filter((r) => r.kind === k);
    const tk = tally(list);
    lines.push(`| ${k} | ${list.length} | ` + Object.keys(LABEL).map((s) => tk[s] || '').join(' | ') + ' |');
  }
  lines.push('', '## 단계별', '', '| 단계 | 행 | 통과 · 제외 | 남음 |', '|---|---|---|---|');
  for (const p of PHASES.slice(1)) {
    const list = all.filter((r) => r.phase === p);
    if (!list.length) continue;
    const ok = list.filter((r) => ['passed', 'exempt'].includes(r.status)).length;
    lines.push(`| ${p} | ${list.length} | ${ok} | ${list.length - ok} |`);
  }
  if (unitScreen.length) {
    lines.push('', `## 참고: 'unit'으로 둔 화면 동작 중 화면 표현이 있는 행 (${unitScreen.length})`, '', '> e2e 로 검증해야 하면 assign.json 행에 verify: e2e 를 적는다.', '');
    for (const r of unitScreen) lines.push(`- ${r.id} — ${(r.title ?? '').slice(0, 100)}`);
  }
  lines.push('', `## 태그 없는 시험 중 통과하지 않은 것 (${untagged.length})`, '', `> 추적표 행 ID 태그가 없는 시험의 실패 · 건너뜀 · 예상된 실패 — 끝 관문 실패. vitest 시험은 그 실행의 리포터 기록(${TASK_FILE} — 시험마다 mode · fails · state · 파일:줄${tasks ? '' : ` · **이번 실행은 기록 ${factProblem}** — vitest 결과와 정적 선언으로만 보임`}), Playwright 는 결과의 예상 상태로 판정한다. 최근 실행에 결과가 없는 시험 파일은 ‘실행 사실 없음’, 그 파일의 정적 선언(static)은 보조로 함께 보인다.`, '');
  if (untagged.length) {
    lines.push(`수: ${untaggedSummary}`, '', '| 상태 | 파일 | 제목 | 러너 |', '|---|---|---|---|');
    for (const x of untagged) lines.push(`| ${UNTAGGED_LABEL[x.status] ?? x.status} | ${where(x)} | ${String(x.title).replace(/\|/g, '/').slice(0, 90)} | ${x.runner} |`);
  } else lines.push('없음');
  lines.push('', `## 목업 장치 제외 ${mockupExempt.length}행`, '', "> 결정 ID 없이 사유('목업')로 제외한 화면 동작 — 계획 §15 · 시험 계획 §0-7. 사람 확인(Q-4)을 받으면 assign.json 에 decision 이 붙고 그 결정 상태로 판정한다.", '');
  if (mockupExempt.length) {
    lines.push('| ID | 단계 | 화면 | 상태 | 사유 | 내용 |', '|---|---|---|---|---|---|');
    for (const r of mockupExempt) lines.push(`| ${r.id} | ${r.phase ?? '—'} | ${r.screen ?? '—'} | ${LABEL[r.status]} | ${String(r.exemptReason ?? '').replace(/\|/g, '/')} | ${(r.title ?? '').replace(/\|/g, '/').slice(0, 70)} |`);
  } else lines.push('없음');
  lines.push('', '## 통과하지 않은 행', '', '| ID | 종류 | 단계 | 작업 | 상태 | 내용 |', '|---|---|---|---|---|---|');
  for (const r of all.filter((x) => !['passed', 'exempt'].includes(x.status))) {
    lines.push(`| ${r.id} | ${r.kind} | ${r.phase ?? '—'} | ${(r.tasks ?? []).join(', ') || '—'} | ${LABEL[r.status]}${r.problem ? ` · ${r.problem}` : ''} | ${(r.title ?? '').replace(/\|/g, '/').slice(0, 90)} |`);
  }
  writeFileSync(join(root, 'docs/impl/trace/coverage.md'), lines.join('\n') + '\n');
  console.log('보고서: docs/impl/trace/coverage.md');
}
