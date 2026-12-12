// T-P1-20 — test:record 판정: 뒤 단계 배정 fixme 를 건너뜀에서 떼어 ‘보류’로 센다(D-022 · F-251)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { linkDeps, removeRepo } from './temp-repo-deps';
import {
  assignBasisOf,
  buildSummary,
  currentPhaseOf,
  deferredFixme,
  playwrightOutcome,
  recordLatestRun,
  renderSummaryMd,
  rowPhasesOf,
  // @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
} from '../test-record-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { inputsHash } from '../trace-lib.mjs';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');

const ROOT = 'C:/repo';
const req = {
  rows: [
    { id: 'MS-a-1', kind: 'MS', phase: 'P2', tasks: ['T-P2-205'] },
    { id: 'MS-a-2', kind: 'MS', phase: 'P4', tasks: ['P4:위임'] },
    { id: 'MS-now-1', kind: 'MS', phase: 'P1', tasks: ['T-P1-16'] },
    { id: 'S-09', kind: 'S', phase: 'P3', tasks: ['P3:묶음'] },
    { id: 'MS-none-1', kind: 'MS', phase: 'P2', tasks: [] }, // 작업 없음 = 미배정
    { id: 'MS-ghost-1', kind: 'MS', phase: 'P3', tasks: ['T-P3-999'] }, // 작업 목록에 없는 작업 ID
    { id: 'MS-bundle-1', kind: 'MS', phase: 'P3', tasks: ['P3:묶음'] },
    { id: 'MS-early-1', kind: 'MS', phase: 'P3', tasks: ['P1:앞 묶음'] }, // 묶음 단계가 현재 이하 — 확인 불가
  ],
};
const TASKS = new Set(['T-P2-205', 'T-P1-16']);
const fixme = { expectedStatus: 'skipped', status: 'skipped', annotations: [{ type: 'fixme', description: 'P2 배정' }], results: [{ status: 'skipped', annotations: [{ type: 'fixme' }] }] };
const skipped = { expectedStatus: 'skipped', status: 'skipped', annotations: [{ type: 'skip' }], results: [] };
const passed = { expectedStatus: 'passed', status: 'expected', results: [{ status: 'passed' }] };
const spec = (title: string, test: object) => ({ title, file: 'e2e/states/mockup-states.spec.ts', line: 1, tests: [test] });
const pwJson = (specs: object[]) => ({ suites: [{ title: 'mockup-states.spec.ts', file: 'e2e/states/mockup-states.spec.ts', specs }] });
const pw = pwJson([
  spec('[MS-a-1] 뒤 단계 fixme', fixme),
  spec('[MS-a-1][MS-a-2] 뒤 단계 둘', fixme),
  spec('[MS-now-1] 현재 단계 fixme', fixme),
  spec('[MS-a-1][MS-now-1] 섞임', fixme),
  spec('ID 없는 fixme', fixme),
  spec('[MS-zz-9] 배정 없는 ID', fixme),
  spec('[MS-none-1] 작업 없는 행', fixme),
  spec('[MS-a-2] 뒤 단계 skip', skipped),
  spec('[S-09] 통과', passed),
]);

describe('[T-P1-20][F-251][D-022] 뒤 단계 배정 fixme 판정', () => {
  const rp = rowPhasesOf(req, TASKS);

  it('[T-P1-20][TP120-02][TP120-04] rowPhasesOf — 배정된 행(종류 무관, TPG6F31-01) · 작업 ID 가 작업 목록에 있어야(묶음 이름은 허용)', () => {
    expect([...rp.keys()]).toEqual(['MS-a-1', 'MS-a-2', 'MS-now-1', 'S-09', 'MS-bundle-1', 'MS-early-1']);
    expect(rp.get('MS-a-1')).toEqual({ phase: 'P2', tasks: ['T-P2-205'] });
    expect(rowPhasesOf(null, TASKS).size).toBe(0);
    expect(rowPhasesOf(req, null).size).toBe(0); // 작업 목록을 못 읽으면 보류 없음
  });

  it('[T-P1-20][F-251][D-022] deferredFixme — ID 가 모두 현재 단계보다 뒤일 때만', () => {
    expect(deferredFixme('[MS-a-1][MS-a-2] x', 'P1', rp)).toEqual({ ids: ['MS-a-1', 'MS-a-2'], phases: ['P2', 'P4'] });
    expect(deferredFixme('[MS-now-1] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-a-1][MS-now-1] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('ID 없음', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-zz-9] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-a-1] x', 'P2', rp)).toBeNull(); // 현재 단계와 같으면 보류 아님
    expect(deferredFixme('[S-09] 뒤 단계 S 행', 'P1', rp)).toEqual({ ids: ['S-09'], phases: ['P3'] }); // TPG6F31-01 — 종류 무관(ci:e2e futureRowFixme 와 같다)
    expect(deferredFixme('[S-09][MS-now-1] 뒤 S + 현재 MS', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-ghost-1] 없는 작업', 'P1', rp)).toBeNull(); // TP120-02
    expect(deferredFixme('[MS-bundle-1] 뒤 묶음', 'P1', rp)).toEqual({ ids: ['MS-bundle-1'], phases: ['P3'] });
    expect(deferredFixme('[MS-early-1] 앞 묶음', 'P1', rp)).toBeNull();
  });

  it('[T-P1-20][TP120-03] 실제 skipped 이고 이유가 fixme 인 시도만 보류 — 실패 · 중단 · 시간 초과 · skip 주석 섞임은 아니다', () => {
    const mixed = pwJson([
      spec('[MS-a-1] 정상 fixme', fixme),
      spec('[MS-a-1] fixme 인데 실패', { ...fixme, status: 'unexpected', results: [{ status: 'failed', error: { message: 'boom' } }] }),
      spec('[MS-a-1] fixme 인데 중단', { ...fixme, status: 'unexpected', results: [{ status: 'interrupted' }] }),
      spec('[MS-a-1] fixme 인데 시간 초과', { ...fixme, status: 'skipped', results: [{ status: 'timedOut' }] }),
      spec('[MS-a-1] fixme + skip 주석', { ...fixme, annotations: [{ type: 'fixme' }, { type: 'skip' }] }),
      spec('[MS-a-1] 결과 skip 주석', { ...fixme, results: [{ status: 'skipped', annotations: [{ type: 'skip' }] }] }),
      spec('[MS-a-1] 결과 없음', { ...fixme, results: [] }),
      spec('[MS-a-1] 예상 상태 passed', { ...fixme, expectedStatus: 'passed' }),
      spec('[MS-a-1] fixme + fail 주석', { ...fixme, annotations: [{ type: 'fixme' }, { type: 'fail' }] }),
      spec('[MS-a-1] fixme + fails 주석', { ...fixme, annotations: [{ type: 'fixme' }, { type: 'fails' }] }),
      spec('[MS-a-1] fixme + todo 주석', { ...fixme, annotations: [{ type: 'fixme' }, { type: 'todo' }] }),
      spec('[MS-a-1] 시도에 fail 주석', { ...fixme, results: [{ status: 'skipped', annotations: [{ type: 'fixme' }, { type: 'fail' }] }] }),
      spec('[MS-a-1] 시도에 todo 주석', { ...fixme, results: [{ status: 'skipped', annotations: [{ type: 'todo' }] }] }),
    ]);
    const o = playwrightOutcome(mixed, { phase: 'P1', rowPhases: rp });
    expect(o.deferred).toBe(1);
    expect(o.deferredItems.map((d: { title: string }) => d.title)).toEqual(['[MS-a-1] 정상 fixme']);
    expect(o.failed + o.notRun + o.skipped).toBe(12);
    expect(o.failed).toBeGreaterThanOrEqual(1);
    expect(o.notRun).toBe(1);
  });

  it('[T-P1-20][F-251][D-022] playwrightOutcome — 뒤 단계 fixme = 보류, 현재 단계 · ID 없음 · 배정 없음 fixme · skip = 건너뜀', () => {
    const o = playwrightOutcome(pw, { phase: 'P1', rowPhases: rp });
    expect(o).toMatchObject({ passed: 1, skipped: 6, deferred: 2, failed: 0 });
    expect(o.deferredItems).toEqual([
      { title: '[MS-a-1] 뒤 단계 fixme', ids: ['MS-a-1'], file: 'e2e/states/mockup-states.spec.ts', phases: ['P2'] },
      { title: '[MS-a-1][MS-a-2] 뒤 단계 둘', ids: ['MS-a-1', 'MS-a-2'], file: 'e2e/states/mockup-states.spec.ts', phases: ['P2', 'P4'] },
    ]);
  });

  it('[T-P1-20][F-251][D-022] 엄격 스위치(strict) · 배정 정보 없음 → 예전 판정(모든 fixme = 건너뜀)', () => {
    expect(playwrightOutcome(pw, { phase: 'P1', rowPhases: rp, strict: true })).toMatchObject({ skipped: 8, deferred: 0 });
    expect(playwrightOutcome(pw)).toMatchObject({ skipped: 8, deferred: 0 });
  });

  it('[T-P1-20][TP120-01] currentPhaseOf — --phase > progress 작업 표 ‘단계’ 열(ID 정확히 일치) > P1, 작업 ID 에서 추정하지 않는다', () => {
    const progress = '| ID | 제목 | 단계 · 묶음 | 담당 |\n|---|---|---|---|\n| T-P1-20 | 판정 | P1 기반 | 계약 |\n| T-P3-01 | x | P3 묶음 | BE |\n| T-P2-50 | P4 언급 | 미정 | BE |\n';
    expect(currentPhaseOf({ phase: 'P4', task: null }, progress)).toBe('P4');
    expect(currentPhaseOf({ phase: null, task: 'T-P3-01' }, progress)).toBe('P3');
    expect(currentPhaseOf({ phase: null, task: 'T-P2-99' }, progress)).toBe('P1'); // 행 없음
    expect(currentPhaseOf({ phase: null, task: 'T-P0-99' }, progress)).toBe('P1');
    expect(currentPhaseOf({ phase: null, task: 'T-P2-50' }, progress)).toBe('P1'); // 단계 열 해석 불가(다른 열의 P4 를 쓰지 않음)
    expect(currentPhaseOf({ phase: null, task: 'T-P3-0' }, progress)).toBe('P1'); // 정확히 일치만
    expect(currentPhaseOf({ phase: null, task: 'T-X-01' }, null)).toBe('P1');
  });
});

const meta = {
  state: 'done', at: '2026-12-06T06:30:00.000Z', finishedAt: '2026-12-06T06:31:00.000Z', commit: 'abc1234', dirty: false, inputsHash: 'h', changedDuringRun: false,
  runners: { vitest: 0, integration: 0, playwright: 0 }, runnerResults: { vitest: true, integration: true, playwright: true }, runnersOk: true,
};
const okVitest = { testResults: [{ name: `${ROOT}/a.test.ts`, status: 'passed', assertionResults: [{ ancestorTitles: [], title: '가', status: 'passed' }] }] };
const factText = JSON.stringify({ version: 1, runner: 'vitest', reason: 'passed', modules: [{ file: 'a.test.ts', state: 'passed', errors: 0, tests: 1 }], tests: [{ file: 'a.test.ts', line: 1, column: 3, name: '가', fullName: '가', mode: 'run', fails: false, state: 'passed' }] });
const facts = { vitest: factText, integration: factText };
const args = { task: 'T-P1-20', phase: null, gate: 'G1', round: '처음', model: 'm' };
const deferredOnly = pwJson([spec('[MS-a-1] 뒤 단계', fixme), spec('[MS-a-2] 뒤 단계 2', fixme), spec('[S-09] 통과', passed)]);

describe('[T-P1-20][F-251][D-022] buildSummary — 보류 칸 · 목록', () => {
  const build = (over: Record<string, unknown> = {}) => buildSummary({
    runId: 'r', meta, results: { vitest: okVitest, integration: okVitest, playwright: deferredOnly }, facts, args, secrets: [], root: ROOT,
    currentPhase: 'P1', rowPhases: rowPhasesOf(req, TASKS), ...over,
  });

  it('[T-P1-20][F-251][D-022] 보류만 있으면 통과 · 보류 칸과 목록(파일 · 제목 · ID · 배정 단계)', () => {
    const s = build();
    expect(s.verdict).toBe('통과');
    expect(s.totals).toMatchObject({ skipped: 0, deferred: 2 });
    expect(s.currentPhase).toBe('P1');
    expect(s.deferred.count).toBe(2);
    expect(s.deferred.items[1]).toEqual({ runner: 'playwright', title: '[MS-a-2] 뒤 단계 2', ids: ['MS-a-2'], file: 'e2e/states/mockup-states.spec.ts', phases: ['P4'] });
    const md = renderSummaryMd(s);
    expect(md).toContain('| 합계 | | | 3 | 0 | 0 | 0 | 0 | 2 |');
    expect(md).toContain('## 보류 (뒤 단계 배정 fixme');
    expect(md).toContain('| playwright | e2e/states/mockup-states.spec.ts | [MS-a-2] 뒤 단계 2 | MS-a-2 | P4 |');
  });

  it('[T-P1-20][F-251][D-022] 목록은 상위 20건 + 건수', () => {
    const many = pwJson(Array.from({ length: 25 }, (_, i) => spec(`[MS-a-1] 뒤 ${i}`, fixme)).concat([spec('[S-09] 통과', passed)]));
    const s = build({ results: { vitest: okVitest, integration: okVitest, playwright: many } });
    expect(s.deferred.count).toBe(25);
    expect(s.deferred.items).toHaveLength(20);
    expect(renderSummaryMd(s)).toContain('보류 25건 중 20건');
  });

  it('[T-P1-20][F-251][D-022] 현재 단계 fixme 가 섞이면 여전히 실패(건너뜀)', () => {
    const mixed = pwJson([spec('[MS-a-1] 뒤', fixme), spec('[MS-now-1] 지금', fixme), spec('[S-09] 통과', passed)]);
    const s = build({ results: { vitest: okVitest, integration: okVitest, playwright: mixed } });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toContain('건너뛴 시험 1');
    expect(s.totals.deferred).toBe(1);
  });

  it('[T-P1-20][F-251][D-022] 엄격 스위치면 보류 없이 모두 건너뜀(실패)', () => {
    const s = build({ strict: true });
    expect(s.verdict).toBe('실패');
    expect(s.totals).toMatchObject({ skipped: 2, deferred: 0 });
    expect(s.strictSkip).toBe(true);
  });
});

describe('[T-P1-20][F-251][D-022][TP120-02] recordLatestRun — 추적표(지문 확인) · 작업 목록 · progress · NEODB_RECORD_STRICT_SKIP 를 읽는다', () => {
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
  const ASSIGN = JSON.stringify({ note: 'n', screens: { a: { phase: 'P2', tasks: ['T-P2-205'] } }, rows: { 'MS-a-1': { phase: 'P2', tasks: ['T-P2-205'] }, 'MS-a-2': { phase: 'P4', tasks: ['T-P2-205'] } } });
  const repo = ({ stale = false, metaStale = false, assign = ASSIGN as string | null, rows = [] as object[], play = deferredOnly as object } = {}) => {
    const root = mkdtempSync(join(tmpdir(), 'neodb-rec-def-'));
    roots.push(root);
    spawnSync('git', ['init', '-q'], { cwd: root });
    const dir = join(root, '.trace', 'runs', '2026-12-06T06-30-00-000Z');
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, 'docs', 'impl', 'trace'), { recursive: true });
    writeFileSync(join(root, 'docs', 'impl', '01-task-list.md'), '| 화면 | ID | 메뉴 |\n|---|---|---|\n| a | T-P2-205 | x |\n| b | T-P1-16 | y |\n');
    writeFileSync(join(root, 'docs', 'impl', 'progress.md'), '| ID | 제목 | 단계 · 묶음 |\n|---|---|---|\n| T-P1-20 | 판정 | P1 기반 |\n');
    if (assign !== null) writeFileSync(join(root, 'docs', 'impl', 'trace', 'assign.json'), assign);
    const hash = inputsHash(root);
    writeFileSync(join(root, 'docs', 'impl', 'trace', 'requirements.json'), JSON.stringify({ rows: [...req.rows, ...rows], inputsHash: stale ? 'old' : hash }));
    const files: Record<string, string> = { 'meta.json': JSON.stringify({ ...meta, inputsHash: metaStale ? 'other' : hash }), 'vitest.json': JSON.stringify(okVitest), 'integration.json': JSON.stringify(okVitest), 'playwright.json': JSON.stringify(play), 'vitest-tasks.json': factText, 'vitest-integration-tasks.json': factText };
    for (const [f, t] of Object.entries(files)) writeFileSync(join(dir, f), t);
    return root;
  };
  it('[T-P1-20][F-251][D-022] 기본 → 보류 2 · 통과, json 에도 보류 목록', () => {
    const root = repo();
    const { summary } = recordLatestRun({ root, args, env: {}, homes: [] });
    expect(summary.verdict).toBe('통과');
    const json = JSON.parse(readFileSync(join(root, 'docs', 'impl', 'test-runs', `${summary.file}.json`), 'utf8'));
    expect(json.deferred.count).toBe(2);
    expect(json.currentPhase).toBe('P1');
    expect(json.deferredOff).toBeNull();
  });
  it('[T-P1-20][TP120-02] 추적표 지문이 지금 입력과 다르면(오래됨) 보류 없음 → 건너뜀 2 · 실패 · 이유 기록', () => {
    const { summary } = recordLatestRun({ root: repo({ stale: true }), args, env: {}, homes: [] });
    expect(summary.verdict).toBe('실패');
    expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
    expect(summary.deferredOff).toMatch(/오래됨/);
  });
  it('[T-P1-20][TP120-02] 배정 원본(assign.json)이 없으면 지문이 맞아도 보류 없음 → 건너뜀 2', () => {
    const { summary } = recordLatestRun({ root: repo({ assign: null }), args, env: {}, homes: [] });
    expect(summary.verdict).toBe('실패');
    expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
    expect(summary.deferredOff).toMatch(/assign\.json/);
  });
  it.each([['JSON 아님', '{'], ['배열', '[]'], ['rows 없음', '{"screens":{}}'], ['rows 가 배열', '{"screens":{},"rows":[]}'], ['screens 가 문자열', '{"screens":"x","rows":{}}']])(
    '[T-P1-20][TP120-02] 배정 원본 형식 오류(%s) → 보류 없음', (_n, text) => {
      const { summary } = recordLatestRun({ root: repo({ assign: text }), args, env: {}, homes: [] });
      expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
      expect(summary.deferredOff).toMatch(/assign\.json/);
    });
  it('[T-P1-20][TP120-02] 실행(meta)의 입력 지문이 추적표와 다르면 보류 없음', () => {
    const { summary } = recordLatestRun({ root: repo({ metaStale: true }), args, env: {}, homes: [] });
    expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
    expect(summary.deferredOff).toMatch(/실행/);
  });
  it('[T-P1-20][F-251][D-022] NEODB_RECORD_STRICT_SKIP=1 → 예전 판정(건너뜀 2 · 실패)', () => {
    const { summary } = recordLatestRun({ root: repo(), args, env: { NEODB_RECORD_STRICT_SKIP: '1' }, homes: [] });
    expect(summary.verdict).toBe('실패');
    expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
  });

  // TPG6F31-01 — 보류 판정은 종류 무관(ci:e2e futureRowFixme 와 같다). 근거는 그대로 원본 assign.json(행 항목 · 없으면 화면 항목)
  const KINDS_ASSIGN = JSON.stringify({
    note: 'n',
    screens: { 'import.html': { phase: 'P5', tasks: ['P5:DDL 가져오기'] } },
    rows: { 'MS-a-1': { phase: 'P2', tasks: ['T-P2-205'] }, 'MD-07': { phase: 'P3', tasks: ['P3:용어'] }, 'R-20': { phase: 'P6', tasks: ['P6:운영 준비'] }, 'BH-now-1': { phase: 'P1', tasks: ['T-P1-16'] } },
  });
  const KINDS_ROWS = [
    { id: 'BH-import-001', kind: 'BH', phase: 'P5', tasks: ['P5:DDL 가져오기'], screen: 'import.html' },
    { id: 'MD-07', kind: 'META', phase: 'P3', tasks: ['P3:용어'] },
    { id: 'R-20', kind: 'RBAC', phase: 'P6', tasks: ['P6:운영 준비'] },
    { id: 'BH-now-1', kind: 'BH', phase: 'P1', tasks: ['T-P1-16'] },
    { id: 'BH-none-1', kind: 'BH', phase: 'P5', tasks: [] }, // 미배정
  ];
  const kindsRun = (specs: object[]) => recordLatestRun({ root: repo({ assign: KINDS_ASSIGN, rows: KINDS_ROWS, play: pwJson(specs) }), args, env: {}, homes: [] }).summary;
  it('[T-P2-G6F31][TPG6F31-01] 뒤 단계 BH · META · RBAC 행 fixme = 보류(화면 항목 근거 포함) · MS 기존 동작 유지 → 통과', () => {
    const s = kindsRun([spec('[BH-import-001] 뒤 단계 BH', fixme), spec('[MD-07][R-20] 뒤 단계 META · RBAC', fixme), spec('[MS-a-1] 뒤 단계 MS', fixme)]);
    expect(s.totals).toMatchObject({ skipped: 0, deferred: 3 });
    expect(s.verdict).toBe('통과');
    expect(s.deferred.items.map((d: { ids: string[] }) => d.ids)).toEqual([['BH-import-001'], ['MD-07', 'R-20'], ['MS-a-1']]);
    expect(s.deferred.items[0].phases).toEqual(['P5']);
  });
  it.each([
    ['지금 단계 BH 행', '[BH-now-1] 지금 단계 BH'],
    ['뒤 단계 + 지금 단계 섞임', '[BH-import-001][BH-now-1] 섞임'],
    ['뒤 단계 + 지금 단계 MS 섞임', '[R-20][MS-now-1] 섞임'],
    ['미배정 BH 행', '[BH-none-1] 미배정'],
    ['추적표 밖 태그 섞임', '[MD-07][BH-zz-9] 추적표 밖'],
  ])('[T-P2-G6F31][TPG6F31-01] %s fixme → 보류 아님(건너뜀 = 실패)', (_n, title) => {
    const s = kindsRun([spec(title, fixme), spec('[MS-a-1] 뒤 단계 MS', fixme)]);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 1 });
    expect(s.verdict).toBe('실패');
  });
});

// TP120-02 수정 3 — 배정 원본 항목이 무효면(행 값 · 화면 값) 지문이 맞아도 보류하지 않는다. 추적표는 실제 생성기(trace-extract)로 다시 만든다.
describe('[T-P1-20][TP120-02] 배정 원본 항목 무효 → 보류 안 함(추적표 실제 재생성 · 지문 일치)', () => {
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) removeRepo(r); });
  const SCREEN_OK = { phase: 'P2', tasks: ['T-P2-205'] };
  const ROW_OK = { phase: 'P2', tasks: ['T-P2-205'] };
  /** 임시 저장소 — scripts(trace-lib · trace-extract)를 복사해 그 폴더에서 추적표를 실제로 만든다 */
  type Assign = { screens: Record<string, unknown>; rows: Record<string, unknown> };
  /** 임시 저장소 내용 — 생성기 scripts(script(f) 가 준 글) · 빈 출처 · 작업 목록 · 화면 목록 · 배정 원본 */
  const seed = (root: string, assign: Assign, script: (f: string) => string) => {
    spawnSync('git', ['init', '-q'], { cwd: root });
    const w = (p: string, t: string) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), t); };
    for (const f of ['trace-lib.mjs', 'trace-extract.mjs']) w(`scripts/${f}`, script(f));
    linkDeps(root); // trace-lib 가 불러오는 typescript(T-P4-009a)
    for (const f of ['docs/spec/da-feature-spec/20-priority.md', 'docs/ux/02-flows.md', 'docs/spec/da-feature-spec/30-metadata-design.md', 'docs/ux/29-rbac-r2.md', 'docs/arch/01-backend-architecture-v1.md']) w(f, '# 빈 출처\n');
    w('docs/impl/01-task-list.md', '| 화면 | ID | 메뉴 |\n|---|---|---|\n| a | T-P2-205 | x |\n| b | T-P1-16 | y |\n');
    w('docs/impl/progress.md', '| ID | 제목 | 단계 · 묶음 |\n|---|---|---|\n| T-P1-20 | 판정 | P1 기반 |\n');
    w('docs/impl/screen-manifest.json', JSON.stringify({ screens: [{ file: 'approvals.html', name: '결재함', ids: '', states: [{ label: '기본', url: 'approvals.html' }] }] }));
    w('docs/impl/trace/assign.json', JSON.stringify({ note: 'n', ...assign }));
  };
  /** main 과의 갈림점(merge-base) 의 파일 글 — 생성기 동작 비교(TP120-06)의 기준 */
  const gitShow = (path: string) => {
    const git = (a: string[]) => spawnSync('git', a, { cwd: SCRIPTS, encoding: 'utf8' });
    const ref = ['origin/main', 'main'].find((r) => git(['rev-parse', '--verify', '--quiet', r]).status === 0);
    if (!ref) throw new Error('main 참조(origin/main · main)를 찾지 못했다 — 생성기 회귀 비교 불가');
    const base = git(['merge-base', 'HEAD', ref]).stdout.trim();
    const r = git(['show', `${base}:${path}`]);
    if (r.status !== 0) throw new Error(`git show ${base}:${path} 실패: ${r.stderr}`);
    return r.stdout;
  };
  const extracted = (assign: Assign) => {
    const root = mkdtempSync(join(tmpdir(), 'neodb-rec-assign-'));
    roots.push(root);
    seed(root, assign, (f) => readFileSync(join(SCRIPTS, f), 'utf8'));
    const ex = spawnSync(process.execPath, ['scripts/trace-extract.mjs'], { cwd: root, encoding: 'utf8' });
    expect(ex.status, ex.stderr).toBe(0);
    const hash = inputsHash(root);
    const reqOut = JSON.parse(readFileSync(join(root, 'docs', 'impl', 'trace', 'requirements.json'), 'utf8'));
    expect(reqOut.inputsHash).toBe(hash); // 지문 일치 — 오래된 추적표가 아니다
    const dir = join(root, '.trace', 'runs', '2026-12-06T06-30-00-000Z');
    mkdirSync(dir, { recursive: true });
    const files: Record<string, string> = { 'meta.json': JSON.stringify({ ...meta, inputsHash: hash }), 'vitest.json': JSON.stringify(okVitest), 'integration.json': JSON.stringify(okVitest), 'playwright.json': JSON.stringify(pwJson([spec('[MS-approvals-1] 뒤 단계 fixme', fixme), spec('[S-09] 통과', passed)])), 'vitest-tasks.json': factText, 'vitest-integration-tasks.json': factText };
    for (const [f, t] of Object.entries(files)) writeFileSync(join(dir, f), t);
    return { root, row: reqOut.rows.find((r: { id: string }) => r.id === 'MS-approvals-1') };
  };
  const record = (root: string) => recordLatestRun({ root, args, env: {}, homes: [] }).summary;

  it('[T-P1-20][TP120-02] 대조 — 행 · 화면 값이 유효하면 보류 1 · 통과', () => {
    const { root, row } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': ROW_OK } });
    expect(row).toMatchObject({ phase: 'P2' });
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 0, deferred: 1 });
    expect(s.verdict).toBe('통과');
    expect(s.deferredOff).toBeNull();
  });
  it.each([['숫자 1', 1], ['빈 문자열', ''], ['문자열 P9', 'P9'], ['배열', []], ['null', null], ['phase 가 객체', { phase: { p: 'P2' }, tasks: ['T-P2-205'] }], ['phase 가 P9', { phase: 'P9', tasks: ['T-P2-205'] }], ['phase 가 P0', { phase: 'P0', tasks: ['T-P2-205'] }], ['tasks 가 문자열', { phase: 'P2', tasks: 'T-P2-205' }], ['tasks 가 빈 배열', { phase: 'P2', tasks: [] }]])(
    '[T-P1-20][TP120-02] ① 무효 행 값(%s) — 생성기가 화면 기본값으로 넘어가 지문이 맞아도 보류 안 함 → 건너뜀 1 · 실패 · 이유', (_n, value) => {
      const { root } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': value } });
      const s = record(root);
      expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
      expect(s.verdict).toBe('실패');
      expect(s.deferredOff).toMatch(/MS-approvals-1/);
      expect(s.deferredOff).toMatch(/rows\.MS-approvals-1/);
    });
  it('[T-P1-20][TP120-02] ① 함정 확인 — 숫자 행 값은 추적표에 화면 기본값 P2 로 들어간다(예전엔 그대로 보류되던 경로)', () => {
    const { row } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': 1 } });
    expect(row).toMatchObject({ phase: 'P2', tasks: ['T-P2-205', 'T-P1-16'] });
  });
  it.each([['문자열 P2', 'P2'], ['숫자', 1], ['null', null], ['phase 가 P9', { phase: 'P9', tasks: ['T-P2-205'] }], ['tasks 에 빈 문자열', { phase: 'P2', tasks: ['T-P2-205', ''] }]])(
    '[T-P1-20][TP120-02] ② 무효 화면 값(%s · 행 값 없음) → 보류 안 함 · 이유', (_n, value) => {
      const { root } = extracted({ screens: { 'approvals.html': value }, rows: {} });
      const s = record(root);
      expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
      expect(s.deferredOff).toMatch(/screens\.approvals\.html/);
    });
  it('[T-P1-20][TP120-02] ② 행 항목이 있으면 행 항목만 — 단계 · 작업이 없으면 화면 값으로 메우지 않고 보류 안 함(D-022 덧붙임 1)', () => {
    const { root } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': { note: '화면 값 사용' } } });
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.deferredOff).toMatch(/rows\.MS-approvals-1/);
  });
  it.each([['문자열 P9', 'P9'], ['숫자', 1], ['phase 가 객체', { phase: {}, tasks: ['T-P2-205'] }]])(
    '[T-P1-20][TP120-02] ③ 유효 행 값이 무효 화면 값(%s)보다 우선 → 보류 1 · 통과', (_n, value) => {
      const { root } = extracted({ screens: { 'approvals.html': value }, rows: { 'MS-approvals-1': ROW_OK } });
      const s = record(root);
      expect(s.totals).toMatchObject({ skipped: 0, deferred: 1 });
      expect(s.verdict).toBe('통과');
      expect(s.deferredOff).toBeNull();
    });
  // 수정 4 — D-022 덧붙임 1: 원본 assign.json 의 행 항목(없으면 화면 항목 하나)에 phase(뒤 단계)와 tasks(작업 목록의 ID 1개 이상)가 둘 다 명시돼야 보류
  it('[T-P1-20][TP120-02] 수정4-1 화면 phase 만 · tasks 없음 → 생성기가 작업을 자동 추가해도 보류 안 함', () => {
    const { root, row } = extracted({ screens: { 'approvals.html': { phase: 'P2' } }, rows: {} });
    expect(row).toMatchObject({ phase: 'P2', tasks: ['T-P1-16'] }); // 함정 — 추적표만 보면 배정된 행
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.verdict).toBe('실패');
    expect(s.deferredOff).toMatch(/screens\.approvals\.html/);
  });
  it('[T-P1-20][TP120-02] 수정4-2 행 phase 만 · tasks 없음(화면에 tasks 있어도) → 행 · 화면 섞지 않음 → 보류 안 함', () => {
    const { root, row } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': { phase: 'P2' } } });
    expect(row).toMatchObject({ phase: 'P2' });
    expect(row.tasks).toContain('T-P2-205'); // 함정 — 생성기는 화면 tasks 로 메운다
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.deferredOff).toMatch(/rows\.MS-approvals-1/);
  });
  it.each([
    ['행', { screens: {}, rows: { 'MS-approvals-1': { phase: 'P2', tasks: ['T-P2-999'] } } }],
    ['화면', { screens: { 'approvals.html': { phase: 'P2', tasks: ['T-P2-205', 'T-P9-01'] } }, rows: {} }],
    ['묶음 이름 단계 다름', { screens: {}, rows: { 'MS-approvals-1': { phase: 'P2', tasks: ['P3:묶음'] } } }],
  ])('[T-P1-20][TP120-02] 수정4-3 작업 목록에 없는 작업 ID(%s) → 보류 안 함', (_n, assign) => {
    const { root } = extracted(assign);
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.deferredOff).toMatch(/MS-approvals-1/);
  });
  it.each([
    ['묶음 이름만', { phase: 'P2', tasks: ['P2:묶음'] }],
    ['작업 ID + 묶음 이름', { phase: 'P2', tasks: ['T-P2-205', 'P2:묶음'] }],
  ])('[T-P1-20][TP120-02] 수정5 D-022 덧붙임 2 — %s(k = phase) → 보류 1 · 통과', (_n, row) => {
    const { root } = extracted({ screens: {}, rows: { 'MS-approvals-1': row } });
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 0, deferred: 1 });
    expect(s.verdict).toBe('통과');
    expect(s.deferredOff).toBeNull();
  });
  it.each([
    ['k 가 phase 와 다름', { phase: 'P2', tasks: ['P3:묶음'] }],
    ['이름 빈 묶음', { phase: 'P2', tasks: ['P2:'] }],
    ['유효 + 무효', { phase: 'P2', tasks: ['P2:묶음', 'T-P2-999'] }],
  ])('[T-P1-20][TP120-02] 수정5 D-022 덧붙임 2 — %s → 보류 안 함', (_n, row) => {
    const { root } = extracted({ screens: {}, rows: { 'MS-approvals-1': row } });
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.deferredOff).toMatch(/rows.MS-approvals-1/);
  });
  it('[T-P1-20][TP120-02] 수정4 대조 — 행 항목 없이 화면 항목 하나에 phase · tasks 둘 다 → 보류 1 · 통과', () => {
    const { root } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: {} });
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 0, deferred: 1 });
    expect(s.verdict).toBe('통과');
    expect(s.deferredOff).toBeNull();
  });
  /** 생성기만 실행 — 'cur' 는 지금 scripts, 'main' 은 main 과의 갈림점 scripts. 종료 코드 · 출력은 그대로 돌려준다 */
  const extractIn = (assign: Assign, which: 'cur' | 'main') => {
    const root = mkdtempSync(join(tmpdir(), `neodb-ext-${which}-`));
    roots.push(root);
    seed(root, assign, (f) => (which === 'cur' ? readFileSync(join(SCRIPTS, f), 'utf8') : gitShow(`scripts/${f}`)));
    return { root, res: spawnSync(process.execPath, ['scripts/trace-extract.mjs'], { cwd: root, encoding: 'utf8' }) };
  };
  /** 오류 출력에서 오류 이름 · 메시지 줄(경로가 든 스택 줄은 임시 폴더마다 달라 비교하지 않는다) */
  const errorLine = (stderr: string) => stderr.split(/\r?\n/).find((l) => /^\w*Error\b/.test(l)) ?? '';
  it.each([['숫자', 5], ['객체', { a: 'T-P2-205' }]])('[T-P1-20][TP120-06] 수정4-4 tasks 가 %s → trace:extract 는 main 과 같은 오류(종료 코드 · 메시지) · 추적표를 쓰지 않음', (_n, tasks) => {
    const assign = { screens: {}, rows: { 'MS-approvals-1': { phase: 'P2', tasks } } };
    const cur = extractIn(assign, 'cur');
    const base = extractIn(assign, 'main');
    expect(cur.res.status).not.toBe(0);
    expect(cur.res.status).toBe(base.res.status);
    expect(errorLine(cur.res.stderr)).toMatch(/not iterable/);
    expect(errorLine(cur.res.stderr)).toBe(errorLine(base.res.stderr));
    expect(cur.res.stdout).toBe(base.res.stdout);
    expect(existsSync(join(cur.root, 'docs', 'impl', 'trace', 'requirements.json'))).toBe(false);
  });
  it.each([['숫자', 5], ['객체', { a: 'T-P2-205' }]])('[T-P1-20][TP120-06] 수정4-4 tasks 가 %s → test:record 는 지문이 맞아도 보류 안 함(건너뜀 · 이유)', (_n, tasks) => {
    const { root } = extracted({ screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': ROW_OK } });
    // 원본만 무효로 바꾸고 추적표 · 실행 지문을 새 원본에 맞춘다(생성기는 이 입력에서 멈추므로 지문이 맞는 추적표는 손으로 만든 것뿐)
    writeFileSync(join(root, 'docs', 'impl', 'trace', 'assign.json'), JSON.stringify({ note: 'n', screens: { 'approvals.html': SCREEN_OK }, rows: { 'MS-approvals-1': { phase: 'P2', tasks } } }));
    const hash = inputsHash(root);
    const rq = join(root, 'docs', 'impl', 'trace', 'requirements.json');
    writeFileSync(rq, JSON.stringify({ ...JSON.parse(readFileSync(rq, 'utf8')), inputsHash: hash }));
    const mf = join(root, '.trace', 'runs', '2026-12-06T06-30-00-000Z', 'meta.json');
    writeFileSync(mf, JSON.stringify({ ...JSON.parse(readFileSync(mf, 'utf8')), inputsHash: hash }));
    const s = record(root);
    expect(s.totals).toMatchObject({ skipped: 1, deferred: 0 });
    expect(s.verdict).toBe('실패');
    expect(s.deferredOff).toMatch(/rows\.MS-approvals-1/);
  });
  it.each([
    ['행 · 화면 둘 다', { screens: { 'approvals.html': { phase: 'P2' } }, rows: { 'MS-approvals-1': { phase: 'P2', tasks: ['T-P2-205'], note: 'x' } } }],
    ['화면만', { screens: { 'approvals.html': SCREEN_OK }, rows: {} }],
    ['tasks 가 문자열', { screens: {}, rows: { 'MS-approvals-1': { phase: 'P3', tasks: 'T-P2-205' } } }],
  ])('[T-P1-20][TP120-06] 수정4-5 같은 정상 입력(%s)에서 main 과 수정본의 requirements.json · 출력 · 종료 코드가 같다(회귀)', (_n, assign) => {
    const cur = extractIn(assign, 'cur');
    const base = extractIn(assign, 'main');
    expect(cur.res.status, cur.res.stderr).toBe(0);
    expect(cur.res.status).toBe(base.res.status);
    expect(cur.res.stdout).toBe(base.res.stdout);
    expect(cur.res.stderr).toBe(base.res.stderr);
    const out = (r: string) => readFileSync(join(r, 'docs', 'impl', 'trace', 'requirements.json'));
    expect(out(cur.root).equals(out(base.root))).toBe(true);
  });
  it('[T-P1-20][TP120-02] assignBasisOf — 행 항목 우선(섞지 않음) · phase · tasks 둘 다 명시 · 작업 목록의 ID 만 · 상속 속성은 항목이 아니다', () => {
    const T = new Set(['T-P2-205', 'T-P1-16']);
    const a = { screens: { s: SCREEN_OK, p: { phase: 'P2' } }, rows: { ok: ROW_OK, num: 1, note: { note: 'x' }, half: { phase: 'P2' }, ghost: { phase: 'P2', tasks: ['T-X-1'] }, sp: { phase: 'P2', tasks: [' T-P2-205'] } } };
    expect(assignBasisOf(a, 'ok', 'p', T)).toEqual({ phase: 'P2', tasks: ['T-P2-205'] });
    expect(assignBasisOf(a, 'none', 's', T)).toEqual({ phase: 'P2', tasks: ['T-P2-205'] });
    for (const [id, sc] of [['num', 's'], ['note', 's'], ['half', 's'], ['ghost', 's'], ['sp', 's'], ['none', 'p'], ['none', undefined], ['toString', undefined], ['none', 'toString']]) {
      const b = assignBasisOf(a, id, sc, T);
      expect(b.problem, `${id}/${sc}`).toBeTruthy();
      expect(b.tasks, `${id}/${sc}`).toEqual([]);
    }
    expect(assignBasisOf(a, 'ok', undefined, null).problem).toBeTruthy(); // 작업 목록을 못 읽으면 근거 없음
  });
  it('[T-P1-20][TP120-02] 수정5 assignBasisOf — D-022 덧붙임 2: tasks 각 항목은 작업 ID 또는 묶음 이름 Pk:<이름>(k = phase, 이름 비어 있지 않음) · 무효 섞이면 근거 없음', () => {
    const T = new Set(['T-P2-205', 'T-P3-01']);
    const ok = (row: unknown) => assignBasisOf({ rows: { r: row } }, 'r', undefined, T);
    expect(ok({ phase: 'P3', tasks: ['P3:모델 비교'] })).toEqual({ phase: 'P3', tasks: ['P3:모델 비교'] }); // 1. 묶음 이름만
    expect(ok({ phase: 'P3', tasks: ['T-P3-01', 'P3:모델 비교'] })).toEqual({ phase: 'P3', tasks: ['T-P3-01', 'P3:모델 비교'] }); // 4. 섞임(모두 유효)
    expect(ok({ phase: 'P3', tasks: ['T-P2-205', 'P3:a', 'P3:b'] })).toEqual({ phase: 'P3', tasks: ['T-P2-205', 'P3:a', 'P3:b'] });
    expect(assignBasisOf({ screens: { s: { phase: 'P4', tasks: ['P4:위임'] } } }, 'x', 's', T)).toEqual({ phase: 'P4', tasks: ['P4:위임'] }); // 화면 항목도 같은 규칙
    for (const row of [
      { phase: 'P3', tasks: ['P4:모델 비교'] }, // 2. k ≠ phase
      { phase: 'P3', tasks: ['P3:'] }, // 3. 이름 빈 것
      { phase: 'P3', tasks: ['P3:   '] }, // 이름이 공백뿐
      { phase: 'P3', tasks: ['P3:a', 'P4:b'] }, // 5. 유효 + 무효(단계 다른 묶음)
      { phase: 'P3', tasks: ['T-P3-01', 'T-P9-99'] }, // 5. 유효 + 무효(없는 ID)
      { phase: 'P3', tasks: ['P3:a', ''] },
      { phase: 'P3', tasks: [' P3:a'] },
      { phase: 'P3', tasks: ['p3:a'] },
      { phase: 'P3', tasks: ['P03:a'] },
      { phase: 'P3', tasks: ['P3묶음'] },
      { phase: 'P3', tasks: [] },
      { tasks: ['P3:a'] },
    ]) {
      const b = ok(row);
      expect(b.problem, JSON.stringify(row)).toBeTruthy();
      expect(b.tasks, JSON.stringify(row)).toEqual([]);
    }
  });
});
