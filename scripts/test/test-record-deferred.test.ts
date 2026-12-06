// T-P1-20 — test:record 판정: 뒤 단계 배정 fixme 를 건너뜀에서 떼어 ‘보류’로 센다(D-022 · F-251)
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildSummary,
  currentPhaseOf,
  deferredFixme,
  playwrightOutcome,
  recordLatestRun,
  renderSummaryMd,
  rowPhasesOf,
  // @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
} from '../test-record-lib.mjs';

const ROOT = 'C:/repo';
const req = {
  rows: [
    { id: 'MS-a-1', kind: 'MS', phase: 'P2', tasks: ['T-P2-205'] },
    { id: 'MS-a-2', kind: 'MS', phase: 'P4', tasks: ['P4:위임'] },
    { id: 'MS-now-1', kind: 'MS', phase: 'P1', tasks: ['T-P1-16'] },
    { id: 'S-09', kind: 'S', phase: 'P3', tasks: ['P3:묶음'] },
    { id: 'MS-none-1', kind: 'MS', phase: 'P2', tasks: [] }, // 작업 없음 = 미배정
  ],
};
const fixme = { expectedStatus: 'skipped', status: 'skipped', annotations: [{ type: 'fixme', description: 'P2 배정' }], results: [] };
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
  const rp = rowPhasesOf(req);

  it('[T-P1-20][F-251][D-022] rowPhasesOf — 배정된 행만(단계 + 작업), 종류는 가리지 않는다', () => {
    expect([...rp.entries()]).toEqual([['MS-a-1', 'P2'], ['MS-a-2', 'P4'], ['MS-now-1', 'P1'], ['S-09', 'P3']]);
    expect(rowPhasesOf(null).size).toBe(0);
  });

  it('[T-P1-20][F-251][D-022] deferredFixme — ID 가 모두 현재 단계보다 뒤일 때만', () => {
    expect(deferredFixme('[MS-a-1][MS-a-2] x', 'P1', rp)).toEqual({ ids: ['MS-a-1', 'MS-a-2'], phases: ['P2', 'P4'] });
    expect(deferredFixme('[MS-now-1] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-a-1][MS-now-1] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('ID 없음', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-zz-9] x', 'P1', rp)).toBeNull();
    expect(deferredFixme('[MS-a-1] x', 'P2', rp)).toBeNull(); // 현재 단계와 같으면 보류 아님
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

  it('[T-P1-20][F-251][D-022] currentPhaseOf — --phase > progress 작업 행 단계 > 작업 ID 모양 > P1', () => {
    const progress = '| ID | 작업 | 단계 |\n|---|---|---|\n| T-P1-20 | 판정 | P1 기반 |\n| T-P3-01 | x | P3 묶음 |\n';
    expect(currentPhaseOf({ phase: 'P4', task: null }, progress)).toBe('P4');
    expect(currentPhaseOf({ phase: null, task: 'T-P3-01' }, progress)).toBe('P3');
    expect(currentPhaseOf({ phase: null, task: 'T-P2-99' }, progress)).toBe('P2');
    expect(currentPhaseOf({ phase: null, task: 'T-X-01' }, progress)).toBe('P1');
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
    currentPhase: 'P1', rowPhases: rowPhasesOf(req), ...over,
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

describe('[T-P1-20][F-251][D-022] recordLatestRun — 추적표 · progress · NEODB_RECORD_STRICT_SKIP 를 읽는다', () => {
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
  const repo = () => {
    const root = mkdtempSync(join(tmpdir(), 'neodb-rec-def-'));
    roots.push(root);
    const dir = join(root, '.trace', 'runs', '2026-12-06T06-30-00-000Z');
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, 'docs', 'impl', 'trace'), { recursive: true });
    writeFileSync(join(root, 'docs', 'impl', 'trace', 'requirements.json'), JSON.stringify(req));
    writeFileSync(join(root, 'docs', 'impl', 'progress.md'), '| ID | 작업 | 단계 |\n|---|---|---|\n| T-P1-20 | 판정 | P1 기반 |\n');
    const files: Record<string, string> = { 'meta.json': JSON.stringify(meta), 'vitest.json': JSON.stringify(okVitest), 'integration.json': JSON.stringify(okVitest), 'playwright.json': JSON.stringify(deferredOnly), 'vitest-tasks.json': factText, 'vitest-integration-tasks.json': factText };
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
  });
  it('[T-P1-20][F-251][D-022] NEODB_RECORD_STRICT_SKIP=1 → 예전 판정(건너뜀 2 · 실패)', () => {
    const { summary } = recordLatestRun({ root: repo(), args, env: { NEODB_RECORD_STRICT_SKIP: '1' }, homes: [] });
    expect(summary.verdict).toBe('실패');
    expect(summary.totals).toMatchObject({ skipped: 2, deferred: 0 });
  });
});
