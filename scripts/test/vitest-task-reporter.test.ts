// T-P0-03 수정 2 — vitest 실행 사실 리포터(scripts/vitest-task-reporter.mjs): 변환 함수 · 기록 파일 형식 · 읽기 검증
// 시험 안에서 vitest 를 다시 띄우지 않는다(재귀 실행 금지) — 리포터가 받는 TestModule · TestCase 와 같은 모양의 객체로 변환 함수와
// 기록 파일을 시험한다. 모양의 근거: node_modules/vitest/dist/chunks/plugin.d.*.d.ts 의 TestCase(name · fullName · options · location ·
// module · result()) · TaskOptions(fails · mode) · TestModule(moduleId · state() · errors() · children.allTests()) — 실제 실행 확인은 완료 보고.
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import NeodbTaskReporter, { buildTaskFile, parseTaskFile, TASK_FILE, taskRecord } from '../vitest-task-reporter.mjs';

const root = 'C:/repo';
type FakeTest = { name: string; fullName?: string; mode?: string; fails?: boolean; state?: string; line?: number; column?: number };
/** vitest 가 리포터에 넘기는 TestModule 과 같은 모양 — moduleId 는 '/' 절대 경로 */
const fakeModule = (file: string, tests: FakeTest[], state = 'passed', errors: unknown[] = []) => {
  const mod: Record<string, unknown> = { moduleId: `${root}/${file}`, state: () => state, errors: () => errors };
  const cases = tests.map((t) => ({
    name: t.name,
    fullName: t.fullName ?? t.name,
    module: mod,
    // fails 가 아닌 시험의 options.fails 는 undefined(실제 실행에서 확인)
    options: { mode: t.mode ?? 'run', fails: t.fails, each: undefined },
    location: t.line ? { line: t.line, column: t.column ?? 1 } : undefined,
    result: () => ({ state: t.state ?? 'passed' }),
  }));
  mod.children = { allTests: function* allTests() { yield* cases; } };
  return mod;
};
const firstCase = (mod: Record<string, unknown>) => [...(mod.children as { allTests: () => Iterable<unknown> }).allTests()][0];

describe('taskRecord — vitest TestCase → 실행 사실 한 건', () => {
  it('예상된 실패(fails) · 모드 · 결과 · 위치(파일 · 줄 · 칸) · 제목을 남긴다 — 파일은 기준 폴더 기준 / 경로', () => {
    const mod = fakeModule('scripts/test/a.test.ts', [{ name: '별칭 예상 실패', fails: true, line: 3, column: 7 }]);
    expect(taskRecord(firstCase(mod), root)).toEqual({
      file: 'scripts/test/a.test.ts', line: 3, column: 7, name: '별칭 예상 실패', fullName: '별칭 예상 실패', mode: 'run', fails: true, state: 'passed',
    });
  });
  it('fails 가 아닌 시험은 fails false(undefined 를 그대로 두지 않는다) · 위치가 없으면 null', () => {
    const mod = fakeModule('packages/a/test/b.test.ts', [{ name: '보통', fullName: '묶음 > 보통' }]);
    expect(taskRecord(firstCase(mod), root)).toEqual({
      file: 'packages/a/test/b.test.ts', line: null, column: null, name: '보통', fullName: '묶음 > 보통', mode: 'run', fails: false, state: 'passed',
    });
  });
  it('건너뜀 · todo 는 모드와 결과(skipped)로 남는다', () => {
    const mod = fakeModule('a.test.ts', [{ name: '건너뜀', mode: 'skip', state: 'skipped' }, { name: '할 일', mode: 'todo', state: 'skipped' }]);
    const cases = [...(mod.children as { allTests: () => Iterable<unknown> }).allTests()];
    expect(cases.map((c) => taskRecord(c, root)).map((r: { mode: string; state: string }) => `${r.mode}:${r.state}`)).toEqual(['skip:skipped', 'todo:skipped']);
  });
  it('Windows 역슬래시 경로도 / 경로로 맞춘다', () => {
    const mod = fakeModule('x', [{ name: 'a' }]);
    mod.moduleId = 'C:\\repo\\scripts\\test\\win.test.ts';
    expect(taskRecord(firstCase(mod), 'C:\\repo').file).toBe('scripts/test/win.test.ts');
  });
});

describe('buildTaskFile — 실행 전체 → 기록 파일 내용', () => {
  const mods = [
    fakeModule('scripts/test/a.test.ts', [{ name: '하나', line: 2 }, { name: '둘', fails: true, line: 5 }]),
    fakeModule('apps/api/test/broken.test.ts', [], 'failed', [{ message: 'Cannot find module x' }]),
  ];
  it('형식: version · runner · reason · modules(file · state · errors · tests) · tests(시험마다 한 건)', () => {
    const out = buildTaskFile(mods, { root, reason: 'passed' });
    expect(out).toEqual({
      version: 1,
      runner: 'vitest',
      reason: 'passed',
      modules: [
        { file: 'scripts/test/a.test.ts', state: 'passed', errors: 0, tests: 2 },
        { file: 'apps/api/test/broken.test.ts', state: 'failed', errors: 1, tests: 0 },
      ],
      tests: [
        { file: 'scripts/test/a.test.ts', line: 2, column: 1, name: '하나', fullName: '하나', mode: 'run', fails: false, state: 'passed' },
        { file: 'scripts/test/a.test.ts', line: 5, column: 1, name: '둘', fullName: '둘', mode: 'run', fails: true, state: 'passed' },
      ],
    });
  });
  it('같은 파일 · 다른 describe 의 같은 제목도 시험마다 따로 남는다(F-068)', () => {
    const m = fakeModule('a.test.ts', [{ name: '같은 제목', fullName: '묶음 A > 같은 제목', line: 10 }, { name: '같은 제목', fullName: '묶음 B > 같은 제목', line: 11 }]);
    expect(buildTaskFile([m], { root }).tests.map((t: { fullName: string; line: number }) => `${t.fullName}@${t.line}`)).toEqual(['묶음 A > 같은 제목@10', '묶음 B > 같은 제목@11']);
  });
});

describe('parseTaskFile — 기록 파일 읽기 · 형식 검증(읽을 수 없으면 판정할 수 없다)', () => {
  const good = () => buildTaskFile([fakeModule('a.test.ts', [{ name: '하나', fails: true }])], { root, reason: 'passed' });
  const problemOf = (o: unknown) => parseTaskFile(typeof o === 'string' ? o : JSON.stringify(o));

  it('리포터가 쓴 내용은 그대로 읽힌다', () => {
    const data = good();
    expect(parseTaskFile(JSON.stringify(data))).toEqual({ tasks: data, problem: null });
  });
  it('JSON 이 아니면 문제', () => {
    const r = problemOf('{ 깨진');
    expect(r.tasks).toBeNull();
    expect(r.problem).toContain('JSON');
  });
  it('판 번호가 다르면 문제', () => {
    expect(problemOf({ ...good(), version: 2 })).toMatchObject({ tasks: null, problem: expect.stringContaining('version') });
  });
  it('tests · modules 가 배열이 아니면 문제', () => {
    expect(problemOf({ ...good(), tests: {} }).tasks).toBeNull();
    expect(problemOf({ ...good(), modules: undefined }).tasks).toBeNull();
    expect(problemOf(null).tasks).toBeNull();
  });
  it('시험 기록에 fails(참 · 거짓) · 파일 · 제목 · 결과 · 모드가 빠지면 문제 — 모르는 값을 통과로 읽지 않는다', () => {
    const base = good();
    const withTest = (patch: Record<string, unknown>) => problemOf({ ...base, tests: [{ ...base.tests[0], ...patch }] });
    expect(withTest({ fails: undefined }).tasks).toBeNull();
    expect(withTest({ fails: 'true' }).tasks).toBeNull();
    expect(withTest({ file: 3 }).tasks).toBeNull();
    expect(withTest({ name: undefined }).tasks).toBeNull();
    expect(withTest({ state: undefined }).tasks).toBeNull();
    expect(withTest({ mode: undefined }).tasks).toBeNull();
    expect(withTest({ fails: undefined }).problem).toContain('tests[0]');
  });
  it('모듈 기록에 파일이 빠지면 문제', () => {
    const base = good();
    expect(problemOf({ ...base, modules: [{ state: 'passed' }] })).toMatchObject({ tasks: null, problem: expect.stringContaining('modules[0]') });
  });
});

describe('NeodbTaskReporter — 실행이 끝나면 기록 파일을 쓴다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'task-reporter-'));
  const saved = process.env.NEODB_VITEST_TASKS;
  afterAll(() => {
    if (saved === undefined) delete process.env.NEODB_VITEST_TASKS; else process.env.NEODB_VITEST_TASKS = saved;
    rmSync(dir, { recursive: true, force: true });
  });

  it('기록 파일 이름은 vitest-tasks.json', () => {
    expect(TASK_FILE).toBe('vitest-tasks.json');
  });
  it('NEODB_VITEST_TASKS 가 없으면 만들 때 실패한다(trace:test 전용)', () => {
    delete process.env.NEODB_VITEST_TASKS;
    expect(() => new NeodbTaskReporter()).toThrow('NEODB_VITEST_TASKS');
  });
  it('onInit 의 기준 폴더로 경로를 맞추고, onTestRunEnd 에서 한 번에 쓴다(없는 폴더는 만들고 임시 파일은 남기지 않는다)', () => {
    const out = join(dir, 'run-1', TASK_FILE);
    process.env.NEODB_VITEST_TASKS = out;
    const reporter = new NeodbTaskReporter();
    reporter.onInit({ config: { root } });
    expect(existsSync(out)).toBe(false);
    reporter.onTestRunEnd([fakeModule('scripts/test/a.test.ts', [{ name: '변수 제목', fails: true, line: 6, column: 23 }])], [], 'passed');
    const { tasks, problem } = parseTaskFile(readFileSync(out, 'utf8'));
    expect(problem).toBeNull();
    expect(tasks.reason).toBe('passed');
    expect(tasks.tests).toEqual([{ file: 'scripts/test/a.test.ts', line: 6, column: 23, name: '변수 제목', fullName: '변수 제목', mode: 'run', fails: true, state: 'passed' }]);
    expect(readdirSync(join(dir, 'run-1'))).toEqual([TASK_FILE]);
  });
  it('onInit 이 없었으면 현재 폴더를 기준으로 한다', () => {
    const out = join(dir, 'run-2', TASK_FILE);
    process.env.NEODB_VITEST_TASKS = out;
    const mod = fakeModule('x', [{ name: 'a' }]);
    mod.moduleId = join(process.cwd(), 'scripts/test/cwd.test.ts');
    new NeodbTaskReporter().onTestRunEnd([mod], [], 'passed');
    expect(parseTaskFile(readFileSync(out, 'utf8')).tasks.tests[0].file).toBe('scripts/test/cwd.test.ts');
  });
});
