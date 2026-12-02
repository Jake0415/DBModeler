// T-P1-01 수정 1 [TP101-01] — 통합 시험 판정(scripts/integration-verdict.mjs): 건너뜀 · todo · 실행 안 함 · 시험 0건 = 실패
// T-P1-01 수정 2 [TP101-04] — 예상된 실패(it.fails · { fails: true })는 vitest 가 passed 로 보고해도 통과로 세지 않는다 = 실패
// 시험 안에서 vitest 를 다시 띄우지 않는다(재귀 실행 금지) — 리포터가 받는 TestModule · TestSuite · TestCase 와 같은 모양의 객체로
// 변환 · 판정 · 리포터를 시험한다. 모양의 근거: node_modules/vitest/dist/chunks/plugin.d.*.d.ts 의 TestModule(moduleId · state() ·
// errors() · children.allTests() · children.allSuites()) · TestCase(fullName · options.mode · result().state · errors · note) ·
// TaskOptions(fails — 러너가 it.fails · { fails: true } · describe(…, { fails: true }) 로 넣은 값. scripts/vitest-task-reporter.mjs 와 같은 근거).
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import IntegrationVerdictReporter, { collectRun, formatVerdict, judgeIntegrationRun } from '../integration-verdict.mjs';

type T = { fullName: string; mode?: string; fails?: boolean; state?: string; errors?: string[]; note?: string };
type M = { file: string; state?: string; errors?: string[]; tests: T[] };
type Run = { reason?: string | null; unhandledErrors?: string[]; modules: M[] };
const judge = (run: Run) => judgeIntegrationRun({ reason: 'passed', unhandledErrors: [], ...run }) as { ok: boolean; problems: string[]; counts: Record<string, number> };
const mod = (tests: T[], extra: Partial<M> = {}): M => ({ file: 'apps/api/test/integration/a.test.ts', state: 'passed', errors: [], ...extra, tests });
const passed = (fullName: string): T => ({ fullName, mode: 'run', fails: false, state: 'passed', errors: [] });
// it.fails 가 예상대로 실패 — vitest 는 state 'passed' 로 보고하고 options.fails 만 참이다
const expectedFail = (fullName: string): T => ({ fullName, mode: 'run', fails: true, state: 'passed', errors: [] });
const FILE = 'apps/api/test/integration/a.test.ts';

describe('judgeIntegrationRun — 통합 시험 실행 판정(시험 계획 §0-2: 건너뜀 · 실행 안 함 = 통과 아님)', () => {
  it('모두 통과하면 성공 — 문제 없음 · 통과 수', () => {
    const v = judge({ modules: [mod([passed('a > 1'), passed('a > 2')])] });
    expect(v.ok).toBe(true);
    expect(v.problems).toEqual([]);
    expect(v.counts).toEqual({ files: 1, tests: 2, passed: 2, failed: 0, expectedFail: 0, skipped: 0, todo: 0 });
  });

  it('실패 시험 1건 → 실패 — 시험 제목 · 파일 · 원래 오류', () => {
    const v = judge({ modules: [mod([passed('a > 1'), { fullName: 'a > 2', state: 'failed', errors: ['expected 1 to be 2'] }], { state: 'failed' })] });
    expect(v.ok).toBe(false);
    expect(v.problems.join('\n')).toContain('실패: a > 2 (apps/api/test/integration/a.test.ts) — expected 1 to be 2');
  });

  it('건너뜀(it.skip · skipIf) 1건 → 실패 — 다른 시험이 모두 통과해도', () => {
    const v = judge({ modules: [mod([passed('a > 1'), { fullName: 'a > 2', mode: 'skip', state: 'skipped' }])] });
    expect(v.ok).toBe(false);
    expect(v.counts.skipped).toBe(1);
    expect(v.problems.join('\n')).toContain('건너뜀: a > 2 (apps/api/test/integration/a.test.ts)');
  });

  it('실행 중 ctx.skip(note) 으로 건너뛰면 이유(note)도 보인다', () => {
    const v = judge({ modules: [mod([{ fullName: 'a > 1', mode: 'run', state: 'skipped', note: 'Docker 없음' }])] });
    expect(v.ok).toBe(false);
    expect(v.problems.join('\n')).toContain('건너뜀: a > 1 (apps/api/test/integration/a.test.ts) — Docker 없음');
  });

  it('todo 1건 → 실패(todo 로 따로 센다)', () => {
    const v = judge({ modules: [mod([passed('a > 1'), { fullName: 'a > 할 일', mode: 'todo', state: 'skipped' }])] });
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ skipped: 0, todo: 1 });
    expect(v.problems.join('\n')).toContain('todo: a > 할 일 (apps/api/test/integration/a.test.ts)');
  });

  it('실행되지 않은 시험(pending) → 실패', () => {
    const v = judge({ modules: [mod([passed('a > 1'), { fullName: 'a > 2', mode: 'run', state: 'pending' }])] });
    expect(v.ok).toBe(false);
    expect(v.problems.join('\n')).toContain('실행 안 함: a > 2');
  });

  it('시험 파일은 있는데 시험 0건 → 실패', () => {
    const v = judge({ modules: [mod([])] });
    expect(v.ok).toBe(false);
    expect(v.problems.join('\n')).toContain('실행한 통합 시험이 0건');
  });

  it('시험 파일 0개 → 실패', () => {
    const v = judge({ modules: [] });
    expect(v.ok).toBe(false);
    expect(v.problems.join('\n')).toContain('통합 시험 파일이 0개');
  });

  it('파일 오류(beforeAll 실패 — 컨테이너 시작 실패) → 실패 — 원래 오류가 건너뜀보다 먼저 보인다', () => {
    const v = judge({
      modules: [mod(
        [{ fullName: 'a > 1', mode: 'run', state: 'skipped' }, { fullName: 'a > 2', mode: 'run', state: 'skipped' }],
        { state: 'failed', errors: ['Could not find a working container runtime strategy'] },
      )],
    });
    expect(v.ok).toBe(false);
    const text = v.problems.join('\n');
    expect(text).toContain('파일 오류: apps/api/test/integration/a.test.ts — Could not find a working container runtime strategy');
    expect(text).toContain('건너뜀: a > 1');
    expect(text.indexOf('파일 오류')).toBeLessThan(text.indexOf('건너뜀'));
  });

  it('처리되지 않은 오류 · 중단된 실행 → 실패', () => {
    expect(judge({ unhandledErrors: ['boom'], modules: [mod([passed('a')])] }).problems).toEqual(['처리되지 않은 오류: boom']);
    expect(judge({ reason: 'interrupted', modules: [mod([passed('a')])] }).problems).toEqual(['실행이 중단되었다(interrupted)']);
  });
});

describe('judgeIntegrationRun — 예상된 실패(it.fails)는 통과가 아니다 [TP101-04]', () => {
  it('it.fails 시험이 예상대로 실패(passed + fails) 1건뿐 → 실패 — 통과 0 · 예상된 실패 1 · 제목 · 파일', () => {
    const v = judge({ modules: [mod([expectedFail('a > 아직 안 됨')])] });
    expect(v.ok).toBe(false);
    expect(v.counts).toEqual({ files: 1, tests: 1, passed: 0, failed: 0, expectedFail: 1, skipped: 0, todo: 0 });
    expect(v.problems).toEqual([`예상된 실패(it.fails): a > 아직 안 됨 (${FILE})`]);
  });

  it('일반 통과와 섞여 있어도 예상된 실패 1건이면 실패 — 통과 수에 넣지 않는다', () => {
    const v = judge({ modules: [mod([passed('a > 1'), expectedFail('a > 2'), passed('a > 3')])] });
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ tests: 3, passed: 2, failed: 0, expectedFail: 1 });
    expect(v.problems).toEqual([`예상된 실패(it.fails): a > 2 (${FILE})`]);
  });

  it('it.fails 시험이 뜻밖에 통과(vitest 가 failed 로 보고) → 실패로 센다 — fails 표시와 원래 오류가 보인다', () => {
    const v = judge({ modules: [mod([passed('a > 1'), { fullName: 'a > 2', mode: 'run', fails: true, state: 'failed', errors: ['Expect test to fail'] }], { state: 'failed' })] });
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ passed: 1, failed: 1, expectedFail: 0 });
    expect(v.problems).toEqual([`실패(it.fails 표시): a > 2 (${FILE}) — Expect test to fail`]);
  });

  it('describe 단위 fails(묶음 옵션이 시험마다 내려옴) — 묶음의 시험 전부가 예상된 실패 → 실패 · 통과 0', () => {
    const v = judge({ modules: [mod([expectedFail('묶음 > 1'), expectedFail('묶음 > 2')])] });
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ tests: 2, passed: 0, expectedFail: 2 });
    expect(v.problems).toEqual([`예상된 실패(it.fails): 묶음 > 1 (${FILE})`, `예상된 실패(it.fails): 묶음 > 2 (${FILE})`]);
  });

  it('fails 표시 시험이 건너뜀이면 건너뜀으로 한 번만 센다(예상된 실패로 겹쳐 세지 않음)', () => {
    const v = judge({ modules: [mod([{ fullName: 'a > 1', mode: 'skip', fails: true, state: 'skipped' }])] });
    expect(v.ok).toBe(false);
    expect(v.counts).toMatchObject({ passed: 0, expectedFail: 0, skipped: 1 });
    expect(v.problems).toEqual([`건너뜀: a > 1 (${FILE})`]);
  });

  it('원래 오류(실패 시험)가 예상된 실패 · 건너뜀보다 먼저 보인다', () => {
    const v = judge({
      modules: [mod([
        expectedFail('a > 1'),
        { fullName: 'a > 2', mode: 'skip', fails: false, state: 'skipped' },
        { fullName: 'a > 3', mode: 'run', fails: false, state: 'failed', errors: ['x'] },
      ], { state: 'failed' })],
    });
    expect(v.problems).toEqual([`실패: a > 3 (${FILE}) — x`, `예상된 실패(it.fails): a > 1 (${FILE})`, `건너뜀: a > 2 (${FILE})`]);
  });
});

// ---- 리포터가 받는 객체와 같은 모양 ----
const root = 'C:/repo';
type FakeCase = { fullName: string; mode?: string; fails?: boolean; state?: string; errors?: { message: string }[]; note?: string };
const fakeModule = (file: string, cases: FakeCase[], o: { state?: string; errors?: { message?: string; name?: string }[]; suiteErrors?: { message: string }[] } = {}) => {
  const m: Record<string, unknown> = { moduleId: `${root}/${file}`, state: () => o.state ?? 'passed', errors: () => o.errors ?? [] };
  const tests = cases.map((c) => ({
    fullName: c.fullName, module: m, options: c.fails === undefined ? { mode: c.mode ?? 'run' } : { mode: c.mode ?? 'run', fails: c.fails },
    result: () => ({ state: c.state ?? 'passed', errors: c.errors, note: c.note }),
  }));
  const suites = [{ fullName: '묶음', errors: () => o.suiteErrors ?? [] }];
  m.children = { allTests: function* allTests() { yield* tests; }, allSuites: function* allSuites() { yield* suites; } };
  return m;
};

describe('collectRun — vitest 리포터 객체 → 판정 입력', () => {
  it('파일 경로 · 묶음(beforeAll) 오류 · 시험 결과 · 모드 · note · 처리되지 않은 오류를 옮긴다', () => {
    const m = fakeModule('apps/api/test/integration/a.test.ts', [
      { fullName: '묶음 > 1', state: 'failed', errors: [{ message: 'x' }] },
      { fullName: '묶음 > 2', mode: 'skip', state: 'skipped', note: '왜' },
    ], { state: 'failed', errors: [{ name: 'SyntaxError' }], suiteErrors: [{ message: 'Docker 없음' }] });
    expect(collectRun([m], [{ message: 'u' }], 'failed', root)).toEqual({
      reason: 'failed',
      unhandledErrors: ['u'],
      modules: [{
        file: 'apps/api/test/integration/a.test.ts', state: 'failed', errors: ['SyntaxError', 'Docker 없음'],
        tests: [
          { fullName: '묶음 > 1', mode: 'run', fails: false, state: 'failed', errors: ['x'], note: null },
          { fullName: '묶음 > 2', mode: 'skip', fails: false, state: 'skipped', errors: [], note: '왜' },
        ],
      }],
    });
  });

  it('[TP101-04] 시험마다 fails 표시(options.fails)를 옮긴다 — 참 · 거짓 · 없음(거짓)', () => {
    const m = fakeModule('apps/api/test/integration/a.test.ts', [
      { fullName: '묶음 > 예상된 실패', fails: true, state: 'passed' },
      { fullName: '묶음 > 일반', fails: false, state: 'passed' },
      { fullName: '묶음 > 옵션에 fails 없음', state: 'passed' },
    ]);
    const tests = (collectRun([m], [], 'passed', root) as { modules: { tests: { fullName: string; fails: boolean }[] }[] }).modules[0].tests;
    expect(tests.map((t) => [t.fullName, t.fails])).toEqual([['묶음 > 예상된 실패', true], ['묶음 > 일반', false], ['묶음 > 옵션에 fails 없음', false]]);
  });
});

describe('formatVerdict — 한국어 요약', () => {
  it('성공은 한 줄 · 실패는 이유를 줄마다', () => {
    expect(formatVerdict({ ok: true, problems: [], counts: { files: 1, tests: 3, passed: 3, failed: 0, skipped: 0, todo: 0 } }))
      .toBe('통합 시험 판정: 통과 — 파일 1 · 시험 3 · 통과 3');
    const text = formatVerdict({ ok: false, problems: ['건너뜀: a'], counts: { files: 1, tests: 1, passed: 0, failed: 0, expectedFail: 0, skipped: 1, todo: 0 } });
    expect(text).toContain('통합 시험 판정: 실패');
    expect(text).toContain('건너뜀 1');
    expect(text).toContain('  - 건너뜀: a');
  });

  it('[TP101-04] 실패 요약 첫 줄에 예상된 실패 수 · 기준(§0-2)이 보인다', () => {
    const text = formatVerdict({ ok: false, problems: ['예상된 실패(it.fails): a (f)'], counts: { files: 1, tests: 2, passed: 1, failed: 0, expectedFail: 1, skipped: 0, todo: 0 } });
    expect(text.split('\n')[0]).toBe('통합 시험 판정: 실패 — 파일 1 · 시험 2 · 통과 1 · 실패 0 · 예상된 실패 1 · 건너뜀 0 · todo 0'
      + ' (시험 계획 §0-2: 건너뜀 · 예상된 실패 · 실행 안 함은 통과가 아니다)');
    expect(text).toContain('  - 예상된 실패(it.fails): a (f)');
  });
});

describe('IntegrationVerdictReporter — 실행 끝에 종료 코드를 정한다', () => {
  const saved = process.exitCode;
  afterEach(() => { process.exitCode = saved; });
  const run = (modules: unknown[]) => {
    const lines: string[] = [];
    const r = new IntegrationVerdictReporter({ log: (s: string) => lines.push(s) });
    r.onInit({ config: { root } });
    process.exitCode = undefined;
    r.onTestRunEnd(modules, [], 'passed');
    const code = process.exitCode;
    process.exitCode = saved;
    return { code, text: lines.join('\n') };
  };

  it('건너뜀이 있으면 종료 코드 1 · 이유 출력', () => {
    const { code, text } = run([fakeModule('apps/api/test/integration/a.test.ts', [{ fullName: 'a' }, { fullName: 'b', mode: 'skip', state: 'skipped' }])]);
    expect(code).toBe(1);
    expect(text).toContain('건너뜀: b (apps/api/test/integration/a.test.ts)');
  });

  it('[TP101-04] 예상된 실패(passed + options.fails)가 일반 통과와 섞여 있으면 종료 코드 1 · 이유(제목 · 파일) 출력', () => {
    const { code, text } = run([fakeModule('apps/api/test/integration/a.test.ts', [{ fullName: 'a' }, { fullName: 'b', fails: true, state: 'passed' }])]);
    expect(code).toBe(1);
    expect(text).toContain('통과 1 · 실패 0 · 예상된 실패 1');
    expect(text).toContain('예상된 실패(it.fails): b (apps/api/test/integration/a.test.ts)');
  });

  it('[TP101-04] it.fails 시험이 뜻밖에 통과(failed + options.fails)면 종료 코드 1 · 실패로 출력', () => {
    const { code, text } = run([fakeModule('apps/api/test/integration/a.test.ts', [{ fullName: 'a' }, { fullName: 'b', fails: true, state: 'failed', errors: [{ message: 'Expect test to fail' }] }], { state: 'failed' })]);
    expect(code).toBe(1);
    expect(text).toContain('실패(it.fails 표시): b (apps/api/test/integration/a.test.ts) — Expect test to fail');
  });

  it('vitest 처럼 옵션 객체({})로 만들어도 동작한다 — 기본 출력은 표준 오류', () => {
    const errs: string[] = [];
    const orig = console.error;
    console.error = (s: string) => { errs.push(s); };
    try {
      const r = new IntegrationVerdictReporter({});
      process.exitCode = undefined;
      r.onTestRunEnd([], [], 'passed');
      expect(process.exitCode).toBe(1);
    } finally {
      console.error = orig;
      process.exitCode = saved;
    }
    expect(errs.join('\n')).toContain('통합 시험 파일이 0개다');
  });

  it('모두 통과면 종료 코드를 건드리지 않는다', () => {
    const { code, text } = run([fakeModule('apps/api/test/integration/a.test.ts', [{ fullName: 'a' }])]);
    expect(code).toBeUndefined();
    expect(text).toContain('통합 시험 판정: 통과');
  });
});
