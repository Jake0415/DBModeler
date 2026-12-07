// T-P0-03 — trace:check 판정: 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패 · 관문의 승인 대기 · 근거 없는 제외 · 목업 장치 제외 목록
// 수정 1: 제목을 정적으로 알 수 없는 예상된 실패 선언(TP003-01) · 관문 판정 한 함수(TP003-02)
// 수정 2: 예상된 실패를 실행 사실(vitest 리포터 기록 vitest-tasks.json)로 판정 — 정적 수집은 실행 사실이 없는 파일의 보조(TP003-01 · 04 · 05 · 06)
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { exemptStatus, gateVerdict, mockupExemptRows, PLAYWRIGHT_AGENT_IGNORE, PLAYWRIGHT_IGNORE, playwrightIgnored, runFactFiles, runFactProblems, scanTestFiles, taskStatus, testDecls, testOutcomes, untaggedNonPassing } from '../trace-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { buildTaskFile, parseTaskFile } from '../vitest-task-reporter.mjs';

const base = join(process.cwd(), '__repo__');
const ids = new Set(['BH-home-001', 'MS-home-1']);

/** vitest JSON 보고 형식 — testResults[].name(절대 경로) · assertionResults[].title · status */
const vitest = (file: string, tests: Array<[string, string]>, fileStatus = 'passed', message = '') => ({
  name: 'vitest.json',
  json: { testResults: [{ name: join(base, file), status: fileStatus, message, assertionResults: tests.map(([title, status]) => ({ title, status })) }] },
});
type PwTest = { title: string; line?: number; projects?: number; expectedStatus?: string; results?: Array<{ status: string }>; annotations?: Array<{ type: string }> };
/** Playwright JSON 보고 형식 — suites[].specs[](title · file: rootDir 기준) · tests[](expectedStatus · results · annotations) */
const playwright = (file: string, tests: PwTest[]) => ({
  name: 'playwright.json',
  json: {
    config: { rootDir: join(base, 'e2e') },
    suites: [{ title: file, suites: [{ title: '묶음', specs: tests.map((t) => ({ title: t.title, file, ...(t.line && { line: t.line, column: 3 }), tests: Array.from({ length: t.projects ?? 1 }, () => ({ expectedStatus: t.expectedStatus ?? 'passed', results: t.results ?? [], annotations: t.annotations ?? [] })) })) }] }],
  },
});
const statuses = (list: Array<{ status: string }>) => list.map((x) => x.status);

describe('untaggedNonPassing — 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패', () => {
  it('태그 없는 시험이 모두 통과면 문제 없음', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['더하기', 'passed'], ['빼기', 'passed']]), playwright('home.spec.ts', [{ title: '홈 열기', results: [{ status: 'passed' }] }])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('vitest 태그 없는 실패 · 건너뜀 · todo 는 제목 · 파일 · 상태로 나온다', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['깨짐', 'failed'], ['건너뜀', 'skipped'], ['할 일', 'todo'], ['통과', 'passed']])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '깨짐', status: 'failed' },
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '건너뜀', status: 'skipped' },
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '할 일', status: 'todo' },
    ]);
  });

  it('추적표 행 ID 태그가 있는 시험은 대상이 아니다(행 판정이 본다) — 실패여도 목록에 없다', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['[BH-home-001] 태그 있음 실패', 'failed'], ['[MS-home-1] fixme', 'skipped']])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('추적표에 없는 태그만 단 시험(예: 리뷰 ID)은 태그 없는 시험으로 본다', () => {
    const results = [vitest('scripts/test/x.test.ts', [['[TP002-01] 리뷰 재현', 'failed']])];
    expect(statuses(untaggedNonPassing({ results, ids, base }))).toEqual(['failed']);
  });

  it('vitest 파일 자체가 실패(불러오기 오류 — 시험 결과 없음)면 파일 실패로 나온다', () => {
    const results = [vitest('apps/api/test/b.test.ts', [], 'failed', 'Cannot find module x')];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([
      { runner: 'vitest', file: 'apps/api/test/b.test.ts', title: '(파일 실패) Cannot find module x', status: 'file-failed' },
    ]);
  });

  it('실행 사실 기록이 없을 때(보조): vitest JSON 은 it.fails 를 passed 로 남기므로 정적 선언(fails · fail)으로 예상된 실패를 잡는다', () => {
    const decls = [
      { file: 'packages/a/test/a.test.ts', title: '예상 실패', mods: ['fails'] },
      { file: 'e2e/home.spec.ts', title: '표시 실패', mods: ['fail'] },
      { file: 'packages/a/test/a.test.ts', title: '보통', mods: [] },
      { file: 'packages/a/test/a.test.ts', title: '동시', mods: ['concurrent'] },
      { file: 'packages/a/test/a.test.ts', title: '[BH-home-001] 태그 있음', mods: ['fails'] },
    ];
    expect(untaggedNonPassing({ decls, ids, base })).toEqual([
      { runner: 'static', file: 'packages/a/test/a.test.ts', title: '예상 실패', status: 'expected-fail' },
      { runner: 'static', file: 'e2e/home.spec.ts', title: '표시 실패', status: 'expected-fail' },
    ]);
  });

  it('정적 skip · todo · fixme 선언도 잡고, 실행 결과와 같은 시험(파일 · 제목)은 한 번만 센다', () => {
    const decls = [
      { file: 'packages/a/test/a.test.ts', title: '건너뜀', mods: ['skip'] },
      { file: 'packages/a/test/a.test.ts', title: '할 일', mods: ['todo'] },
      { file: 'e2e/home.spec.ts', title: '고칠 것', mods: ['fixme'] },
    ];
    const results = [vitest('packages/a/test/a.test.ts', [['건너뜀', 'skipped']])];
    expect(untaggedNonPassing({ results, decls, ids, base })).toEqual([
      { runner: 'vitest', file: 'packages/a/test/a.test.ts', title: '건너뜀', status: 'skipped' },
      { runner: 'static', file: 'packages/a/test/a.test.ts', title: '할 일', status: 'todo' },
      { runner: 'static', file: 'e2e/home.spec.ts', title: '고칠 것', status: 'fixme' },
    ]);
  });

  it('Playwright: 실패 · timedOut · interrupted · skipped · fixme · 결과 없음 · expectedStatus failed', () => {
    const results = [playwright('home.spec.ts', [
      { title: '실패', results: [{ status: 'failed' }] },
      { title: '시간 초과', results: [{ status: 'timedOut' }] },
      { title: '중단', results: [{ status: 'interrupted' }] },
      { title: '건너뜀', expectedStatus: 'skipped', results: [{ status: 'skipped' }] },
      { title: '고칠 것', expectedStatus: 'skipped', results: [{ status: 'skipped' }], annotations: [{ type: 'fixme' }] },
      { title: '결과 없음', results: [] },
      { title: '예상 실패', expectedStatus: 'failed', results: [{ status: 'failed' }] },
      { title: '재시도 통과', results: [{ status: 'failed' }, { status: 'passed' }] },
    ])];
    const out = untaggedNonPassing({ results, ids, base });
    expect(out.map((x: { title: string; status: string }) => `${x.title}:${x.status}`)).toEqual([
      '실패:failed', '시간 초과:timedOut', '중단:interrupted', '건너뜀:skipped', '고칠 것:fixme', '결과 없음:skipped', '예상 실패:expected-fail',
    ]);
    expect(out[0]).toMatchObject({ runner: 'playwright', file: 'e2e/home.spec.ts' });
  });

  it('Playwright 태그 있는 fixme(배정 단계가 뒤인 MS)는 대상이 아니다', () => {
    const results = [playwright('states.spec.ts', [{ title: '[MS-home-1] @tda 상태', expectedStatus: 'skipped', results: [{ status: 'skipped' }], annotations: [{ type: 'fixme' }] }])];
    expect(untaggedNonPassing({ results, ids, base })).toEqual([]);
  });

  it('입력이 없으면 빈 목록', () => {
    expect(untaggedNonPassing({ ids, base })).toEqual([]);
  });
});

describe('exemptStatus — 제외 행의 근거', () => {
  const row = (o: Record<string, unknown>) => ({ id: 'BH-home-009', kind: 'BH', verify: 'exempt', ...o });
  const never = () => { throw new Error('결정이 없으면 결정 상태를 묻지 않는다'); };

  it('결정 ID 없는 목업 장치(BH · 사유 목업)는 제외', () => {
    expect(exemptStatus(row({ exemptReason: '목업 전용 데모 기능' }), never)).toBe('exempt');
  });
  it('결정 ID 없는 그 밖의 제외는 근거 없음 — 화면 동작이라도 사유가 목업이 아니면', () => {
    expect(exemptStatus(row({ exemptReason: 'W3 기능' }), never)).toBe('exempt-no-decision');
    expect(exemptStatus(row({ kind: 'REQ', exemptReason: '목업 전용' }), never)).toBe('exempt-no-decision');
  });
  it('verify exempt-no-decision 은 그대로 근거 없음', () => {
    expect(exemptStatus(row({ verify: 'exempt-no-decision', decision: 'Q-2' }), () => 'approved')).toBe('exempt-no-decision');
  });
  it('결정이 붙은 목업 장치 행은 그 결정 상태로 — 승인 · 대기 · 없음', () => {
    const r = row({ exemptReason: '목업 전용 데모 기능', decision: 'Q-4' });
    expect(exemptStatus(r, () => 'approved')).toBe('exempt');
    expect(exemptStatus(r, () => 'pending')).toBe('exempt-pending');
    expect(exemptStatus(r, () => 'missing')).toBe('exempt-no-decision');
  });
  it('결정 상태 함수는 행의 결정 ID 로 부른다', () => {
    const seen: string[] = [];
    exemptStatus(row({ decision: 'D-007' }), (d: string) => { seen.push(d); return 'approved'; });
    expect(seen).toEqual(['D-007']);
  });
});

describe('gateVerdict — 관문 판정 한 곳(CLI 는 이 결과만 쓴다) · TP003-02', () => {
  // 뒤 단계 행 · 단계 없는 행을 섞는다 — 근거 없는 제외는 어느 단계든 start · end 모두 실패, 승인 대기는 범위(P1 ~ Pn · 단계 없으면 P6) 안에서만 end 실패
  const rows = [
    { id: 'P1-pend', phase: 'P1', status: 'exempt-pending' },
    { id: 'P2-pend', phase: 'P2', status: 'exempt-pending' },
    { id: 'P1-nodec', phase: 'P1', status: 'exempt-no-decision' },
    { id: 'P6-nodec', phase: 'P6', status: 'exempt-no-decision' },
    { id: 'X-nodec', status: 'exempt-no-decision' },
    { id: 'X-pend', status: 'exempt-pending' },
    { id: 'P1-ok', phase: 'P1', status: 'passed' },
    { id: 'P1-ex', phase: 'P1', status: 'exempt' },
    { id: 'P1-notest', phase: 'P1', status: 'no-test' },
    { id: 'P2-fail', phase: 'P2', status: 'failed' },
    { id: 'X-unas', status: 'unassigned' },
    { id: 'P3-badid', phase: 'P3', status: 'bad-task', problem: '없는 작업 ID(T-P3-99)' },
    { id: 'P2-bundle', phase: 'P2', status: 'bad-task', problem: '묶음 미분해(P2:x)' },
    { id: 'P1-bundle', phase: 'P1', status: 'bad-task', problem: '묶음 미분해(P1:x)' },
  ];
  const idsOf = (list: Array<{ id: string }>) => list.map((r) => r.id);
  const bad = (gate: string, phase: string) => idsOf(gateVerdict(rows, { gate, phase }).bad);

  it('P1 start: 근거 없는 제외는 단계와 무관하게(P1 · P6 · 단계 없음) 실패, 승인 대기 · 테스트 없음은 start 에서 막지 않는다', () => {
    expect(bad('start', 'P1')).toEqual(['P1-nodec', 'P6-nodec', 'X-nodec', 'X-unas', 'P3-badid', 'P1-bundle']);
    expect(idsOf(gateVerdict(rows, { gate: 'start', phase: 'P1' }).scope)).toEqual(['P1-pend', 'P1-nodec', 'P1-ok', 'P1-ex', 'P1-notest', 'P1-bundle']);
  });
  it('P1 end: 뒤 단계(P6) · 단계 없는 근거 없는 제외도 실패 — 뒤 단계(P2) · 단계 없는 승인 대기는 무시', () => {
    expect(bad('end', 'P1')).toEqual(['P1-pend', 'P1-nodec', 'P6-nodec', 'X-nodec', 'P1-notest', 'X-unas', 'P3-badid', 'P1-bundle']);
  });
  it('P2 end: 그 단계(P2)의 승인 대기 · 실패 · 작업 ID 문제가 더해진다', () => {
    expect(bad('end', 'P2')).toEqual(['P1-pend', 'P2-pend', 'P1-nodec', 'P6-nodec', 'X-nodec', 'P1-notest', 'P2-fail', 'X-unas', 'P3-badid', 'P2-bundle', 'P1-bundle']);
  });
  it('P6 end: 단계 없는 승인 대기는 P6 로 보아 마지막 끝 관문에서 실패', () => {
    expect(bad('end', 'P6')).toContain('X-pend');
    expect(bad('end', 'P5')).not.toContain('X-pend');
  });
  it('관문 없이: 범위만(--phase Pn 이면 P1 ~ Pn, 없으면 전체) · 막는 행 없음', () => {
    expect(gateVerdict(rows, { phase: 'P1' })).toEqual({ scope: rows.filter((r) => r.phase === 'P1'), bad: [] });
    expect(gateVerdict(rows, {}).scope).toHaveLength(rows.length);
  });
});

describe('mockupExemptRows — 목업 장치 제외 목록(결정 ID 없음 + 사유 목업)', () => {
  it('BH · verify exempt · 결정 없음 · 사유에 목업인 행만', () => {
    const rows = [
      { id: 'BH-a-1', kind: 'BH', verify: 'exempt', exemptReason: '목업 전용 데모 기능', screen: 'a' },
      { id: 'BH-a-2', kind: 'BH', verify: 'exempt', exemptReason: '목업 안내', decision: 'Q-4', screen: 'a' },
      { id: 'BH-a-3', kind: 'BH', verify: 'exempt', exemptReason: 'W3 기능', screen: 'a' },
      { id: 'BH-a-4', kind: 'BH', verify: 'e2e', screen: 'a' },
      { id: 'REQ-1', kind: 'REQ', verify: 'exempt', exemptReason: '목업' },
      { id: 'BH-a-5', kind: 'BH', verify: 'exempt-no-decision', exemptReason: '목업' },
    ];
    expect(mockupExemptRows(rows).map((r: { id: string }) => r.id)).toEqual(['BH-a-1']);
  });
});

describe('testDecls — 시험 파일 글에서 it/test 선언 수집(TP003-01)', () => {
  type Decl = { line: number; title: string | null; mods: string[]; dynamic: boolean };
  const one = (src: string): Decl[] => testDecls(src, 'packages/a/test/a.test.ts');

  it('제목이 문자열 리터럴이면 제목 · 수식어 · 줄', () => {
    expect(one("import x from 'y';\nit('[BH-home-001] 제목', () => {});\ntest.skip(\"건너뜀\", () => {});")).toEqual([
      { file: 'packages/a/test/a.test.ts', line: 2, title: '[BH-home-001] 제목', mods: [], dynamic: false, head: "it('[BH-home-001] 제목'", kind: 'test', callLine: 2, callCol: 1, describes: [] },
      { file: 'packages/a/test/a.test.ts', line: 3, title: '건너뜀', mods: ['skip'], dynamic: false, head: 'test.skip("건너뜀"', kind: 'test', callLine: 3, callCol: 6, describes: [] },
    ]);
  });
  it('제목을 변수 · 식 · 치환 템플릿으로 넘기면 제목을 정적으로 알 수 없다(dynamic)', () => {
    const src = [
      "const t = '...'; it.fails(t, () => { throw new Error() })",
      'test.fail(name, async () => {})',
      "it.concurrent.fails('a' + x, () => {})",
      'it.fails(`[${id}] 템플릿`, () => {})',
      'it.fails.each([[1, (2)]])(row, () => {})',
      'test.fail()',
    ].join('\n');
    expect(one(src).map((d) => [d.line, d.mods.join('.'), d.dynamic, d.title])).toEqual([
      [1, 'fails', true, null],
      [2, 'fail', true, null],
      [3, 'concurrent.fails', true, 'a'],
      [4, 'fails', true, '[${id}] 템플릿'],
      [5, 'fails.each', true, null],
      [6, 'fail', true, null],
    ]);
  });
  it('수식어 사슬이 줄을 넘어도 · each 표(괄호 · 태그 템플릿) 뒤의 제목도 잡는다 — 줄은 it/test 가 있는 줄', () => {
    const src = "describe('묶음', () => {\n  it\n    .fails('여러 줄', () => {});\n  it.each([[1, (2, (3))]])('표 %s', () => {});\n  test.each`\n  a\n  ${1}\n  `('태그 템플릿 $a', () => {});\n});";
    expect(one(src).map((d) => [d.line, d.mods.join('.'), d.title])).toEqual([
      [2, 'fails', '여러 줄'], [4, 'each', '표 %s'], [5, 'each', '태그 템플릿 $a'],
    ]);
  });
  it('주석 · 문자열 · 템플릿 · 정규식 리터럴 안의 it/test 는 선언이 아니다 · .test( 메서드 · items( 도 아니다', () => {
    const src = [
      '// it.fails(t, () => {})',
      '/* test.fail(t) */',
      "const a = 'it.fails(t, () => {})';",
      'const b = `test.fail(${t})`;',
      'const c = /it.fails(t)/.test(s);',
      "const d = re.test('문자열'); items('x'); const e = 6 / 2 / it;",
      String.raw`it('이스케이프 \' 따옴표 // 주석 아님', () => {});`,
    ].join('\n');
    expect(one(src).map((d) => [d.line, d.title])).toEqual([[7, "이스케이프 ' 따옴표 // 주석 아님"]]);
  });
});

describe('실행 사실 기록이 없을 때의 보조 수집 경로 — 시험 파일 → scanTestFiles → untaggedNonPassing (TP003-01 회귀)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trace-check-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  put('packages/a/test/dyn.test.ts', "import { it } from 'vitest';\nconst t = '...'; it.fails(t, () => { throw new Error() })\nit.fails('정적 예상 실패', () => { throw new Error() });\nit.fails('[BH-home-001] ' + t, () => { throw new Error() });\nit('보통', () => {});\n");
  put('e2e/home.spec.ts', 'test.fail(title, async () => {});\n');
  put('packages/a/node_modules/x/skip.test.ts', 'it.fails(t, () => {})\n');
  put('packages/a/test/readme.md', 'it.fails(t)\n');
  type Item = { file: string; line?: number; title: string; status: string };

  it('제목을 알 수 없는 it.fails · test.fail 은 파일 · 줄 · 제목 확인 불가로 나오고, 태그가 보이는 선언은 빠진다', () => {
    const { files, decls } = scanTestFiles(dir, ['packages', 'e2e', 'apps']);
    expect(files).toEqual(['packages/a/test/dyn.test.ts', 'e2e/home.spec.ts']);
    const out: Item[] = untaggedNonPassing({ decls, ids, base: dir });
    expect(out.map((x) => [x.file, x.line, x.status])).toEqual([
      ['packages/a/test/dyn.test.ts', 2, 'unknown-title'],
      ['packages/a/test/dyn.test.ts', 3, 'expected-fail'],
      ['e2e/home.spec.ts', 1, 'unknown-title'],
    ]);
    expect(out[0].title).toContain('제목 확인 불가');
    expect(out[0].title).toContain('it.fails(t');
  });
  it('vitest JSON 이 같은 시험을 passed 로 남겨도(예상대로 실패) 제목 확인 불가 항목은 그대로 남는다', () => {
    const { decls } = scanTestFiles(dir, ['packages']);
    const results = [vitest('packages/a/test/dyn.test.ts', [['...', 'passed'], ['정적 예상 실패', 'passed'], ['보통', 'passed']])];
    expect(statuses(untaggedNonPassing({ results, decls, ids, base: dir }))).toEqual(['unknown-title', 'expected-fail']);
  });
});

/* ── 수정 2: 예상된 실패를 실행 사실로 판정 ── */

type Fact = { name: string; fullName?: string; mode?: string; fails?: boolean; state?: string; line?: number; column?: number };
type Item = { runner: string; file: string; line?: number; title: string; status: string };
/** vitest 가 리포터에 넘기는 TestModule 모양(시험 vitest-task-reporter.test.ts 와 같음) → buildTaskFile → JSON → parseTaskFile — 기록 파일 형식 그대로 */
const facts = (dir: string, files: Record<string, Fact[]>, moduleState: Record<string, string> = {}) => {
  const mods = Object.entries(files).map(([file, tests]) => {
    const mod: Record<string, unknown> = { moduleId: join(dir, file), state: () => moduleState[file] ?? 'passed', errors: () => [] };
    const cases = tests.map((t) => ({
      name: t.name, fullName: t.fullName ?? t.name, module: mod, options: { mode: t.mode ?? 'run', fails: t.fails },
      location: t.line ? { line: t.line, column: t.column ?? 1 } : undefined, result: () => ({ state: t.state ?? 'passed' }),
    }));
    mod.children = { allTests: function* allTests() { yield* cases; } };
    return mod;
  });
  const { tasks, problem } = parseTaskFile(JSON.stringify(buildTaskFile(mods, { root: dir, reason: 'passed' })));
  if (problem) throw new Error(problem);
  return tasks;
};
const brief = (list: Item[]) => list.map((x) => [x.runner, x.file, x.line, x.title, x.status]);

describe('taskStatus — 실행 사실 한 건의 상태(통과면 null)', () => {
  const st = (o: Record<string, unknown>) => taskStatus({ mode: 'run', fails: false, state: 'passed', ...o });
  it('통과만 null — 예상된 실패(fails)는 결과가 passed 여도 통과가 아니다', () => {
    expect(st({})).toBeNull();
    expect(st({ fails: true })).toBe('expected-fail');
  });
  it('실패 · todo · 건너뜀 · 미완료', () => {
    expect(st({ state: 'failed' })).toBe('failed');
    expect(st({ fails: true, state: 'failed' })).toBe('failed');
    expect(st({ mode: 'todo', state: 'skipped' })).toBe('todo');
    expect(st({ mode: 'skip', state: 'skipped' })).toBe('skipped');
    expect(st({ state: 'pending' })).toBe('pending');
  });
  it('모르는 결과 값은 통과로 읽지 않는다', () => {
    expect(st({ state: 'weird' })).toBe('weird');
    expect(st({ state: undefined })).toBe('pending');
  });
});

describe('실행 사실로 판정 — 재리뷰가 든 놓침 사례 · 변수 제목 (TP003-01 · 04 · 05 · 06 회귀)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trace-facts-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  const f = 'packages/a/test/facts.test.ts';
  // 시험 파일 글 — 정적 수집이 놓치던 모양: 별칭 import(TP003-04) · 같은 줄 나눗셈(TP003-05) · 보간식 안의 행 ID(TP003-06) · 변수 제목(TP003-01)
  put(f, [
    "import { it as check, it } from 'vitest';",
    'let n = 4;',
    "check.fails('별칭 예상 실패', () => { throw new Error('x'); });",
    "const q = n++ / 2; it.fails('같은 줄 나눗셈', () => { throw new Error('x'); });",
    "it.fails(`${'[BH-home-001]'.length} 보간 ID`, () => { throw new Error('x'); });",
    "const t = '변수 제목'; it.fails(t, () => { throw new Error('x'); });",
    "check.fails('[BH-home-001] 별칭 · 태그 있는 예상 실패', () => { throw new Error('x'); });",
    "it('옵션 객체', { fails: true }, () => { throw new Error('x'); });",
    "it('보통', () => { void q; });",
    '',
  ].join('\n'));
  // 위 파일을 vitest 5.1.2 가 실제로 돌렸을 때 리포터가 받는 값(직접 확인 — 완료 보고): 모두 fails = true · 결과 passed · 제목은 실행 때의 글
  const tasks = () => facts(dir, { [f]: [
    { name: '별칭 예상 실패', fails: true, line: 3, column: 7 },
    { name: '같은 줄 나눗셈', fails: true, line: 4, column: 23 },
    { name: '13 보간 ID', fails: true, line: 5, column: 4 },
    { name: '변수 제목', fails: true, line: 6, column: 23 },
    { name: '[BH-home-001] 별칭 · 태그 있는 예상 실패', fails: true, line: 7, column: 7 },
    { name: '옵션 객체', fails: true, line: 8, column: 1 },
    { name: '보통', line: 9, column: 1 },
  ] });
  // vitest JSON 은 예상대로 실패한 it.fails 를 passed 로 남긴다
  const json = () => [vitest(f, [['별칭 예상 실패', 'passed'], ['같은 줄 나눗셈', 'passed'], ['13 보간 ID', 'passed'], ['변수 제목', 'passed'], ['[BH-home-001] 별칭 · 태그 있는 예상 실패', 'passed'], ['옵션 객체', 'passed'], ['보통', 'passed']])];

  it('별칭 · 같은 줄 나눗셈 · 보간 ID · 변수 제목 · 옵션 객체 fails 가 모두 예상된 실패로 나온다(파일 · 줄 · 실행 때의 제목)', () => {
    const { files, decls } = scanTestFiles(dir, ['packages']);
    const out: Item[] = untaggedNonPassing({ results: json(), tasks: tasks(), decls, files, ids, base: dir });
    expect(brief(out)).toEqual([
      ['vitest', f, 3, '별칭 예상 실패', 'expected-fail'],
      ['vitest', f, 4, '같은 줄 나눗셈', 'expected-fail'],
      ['vitest', f, 5, '13 보간 ID', 'expected-fail'],
      ['vitest', f, 6, '변수 제목', 'expected-fail'],
      ['vitest', f, 8, '옵션 객체', 'expected-fail'],
    ]);
  });
  it('태그 있는 fails(별칭)는 행 판정에서 통과가 아니다 — vitest JSON 이 passed 여도 실행 사실이 앞선다', () => {
    const outcomes: Array<{ title: string; file: string; outcome: string }> = testOutcomes({ results: json(), tasks: tasks(), base: dir });
    expect(outcomes.find((o) => o.title.startsWith('[BH-home-001]'))).toMatchObject({ file: f, outcome: 'skip' });
    expect(outcomes.find((o) => o.title === '보통')).toMatchObject({ file: f, outcome: 'pass' });
    expect(outcomes).toHaveLength(7);
  });
  it('실행 사실 기록이 없으면 vitest JSON 상태로 행을 본다(보조) — 그 실행은 끝 관문에서 실패한다(runFactProblems)', () => {
    const outcomes: Array<{ title: string; outcome: string }> = testOutcomes({ results: json(), tasks: null, base: dir });
    expect(outcomes.find((o) => o.title.startsWith('[BH-home-001]'))?.outcome).toBe('pass');
    expect(runFactProblems({ tasks: null, taskProblem: '없음', results: json(), base: dir })).toHaveLength(1);
  });
});

describe('untaggedNonPassing — 실행 사실(vitest 리포터 기록)이 있을 때', () => {
  const a = 'packages/a/test/a.test.ts';
  it('실패 · 건너뜀 · todo · 미완료가 시험마다 줄과 함께 나오고, 통과 · 행 태그 있는 시험은 빠진다', () => {
    const tasks = facts(base, { [a]: [
      { name: '깨짐', state: 'failed', line: 3 },
      { name: '건너뜀', mode: 'skip', state: 'skipped', line: 4 },
      { name: '할 일', mode: 'todo', state: 'skipped', line: 5 },
      { name: '끝나지 않음', state: 'pending', line: 6 },
      { name: '통과', line: 7 },
      { name: '[BH-home-001] 태그 있는 실패', state: 'failed', line: 8 },
      { name: '[MS-home-1] 태그 있는 건너뜀', mode: 'skip', state: 'skipped', line: 9 },
      { name: '[TP003-04] 추적표에 없는 태그', fails: true, line: 10 },
    ] });
    expect(brief(untaggedNonPassing({ tasks, ids, base }))).toEqual([
      ['vitest', a, 3, '깨짐', 'failed'],
      ['vitest', a, 4, '건너뜀', 'skipped'],
      ['vitest', a, 5, '할 일', 'todo'],
      ['vitest', a, 6, '끝나지 않음', 'pending'],
      ['vitest', a, 10, '[TP003-04] 추적표에 없는 태그', 'expected-fail'],
    ]);
  });
  it('같은 파일 · 다른 describe 의 같은 제목은 따로 센다(F-068) — 묶음 이름까지 보인다', () => {
    const tasks = facts(base, { [a]: [
      { name: '같은 제목', fullName: '묶음 A > 같은 제목', state: 'failed', line: 10 },
      { name: '같은 제목', fullName: '묶음 B > 같은 제목', state: 'failed', line: 20 },
    ] });
    expect(brief(untaggedNonPassing({ tasks, ids, base }))).toEqual([
      ['vitest', a, 10, '묶음 A > 같은 제목', 'failed'],
      ['vitest', a, 20, '묶음 B > 같은 제목', 'failed'],
    ]);
  });
  it('행 태그는 시험 제목 자체에서만 본다 — describe 제목의 ID 는 세지 않는다', () => {
    const tasks = facts(base, { [a]: [{ name: '예상 실패', fullName: '[BH-home-001] 묶음 > 예상 실패', fails: true, line: 2 }] });
    expect(statuses(untaggedNonPassing({ tasks, ids, base }))).toEqual(['expected-fail']);
  });
  it('실행 사실이 있는 파일의 정적 선언은 다시 세지 않는다(실행 사실 우선) — 실행 사실이 없는 파일만 정적 선언으로 본다', () => {
    const tasks = facts(base, { [a]: [{ name: '통과', line: 2 }] });
    const decls = [
      { file: a, line: 9, title: '정적으로만 보이는 건너뜀', mods: ['skip'], dynamic: false },
      { file: a, line: 12, title: null, mods: ['fails'], dynamic: true, head: 'it.fails(t' },
      { file: 'packages/b/test/unrun.test.ts', line: 4, title: null, mods: ['fails'], dynamic: true, head: 'it.fails(t' },
      { file: 'packages/b/test/unrun.test.ts', line: 7, title: '돌지 않은 건너뜀', mods: ['skip'], dynamic: false },
    ];
    expect(brief(untaggedNonPassing({ tasks, decls, ids, base }))).toEqual([
      ['static', 'packages/b/test/unrun.test.ts', 4, '(제목 확인 불가) it.fails(t', 'unknown-title'],
      ['static', 'packages/b/test/unrun.test.ts', 7, '돌지 않은 건너뜀', 'skipped'],
    ]);
  });
  it('최근 실행에 결과가 없는 시험 파일은 실행 사실 없음으로 나온다 — 정적 수집이 놓쳐도 통과가 되지 않게 파일 단위로', () => {
    const tasks = facts(base, { [a]: [{ name: '통과', line: 2 }] });
    const results = [playwright('home.spec.ts', [{ title: '홈 열기', results: [{ status: 'passed' }] }])];
    const files = [a, 'e2e/home.spec.ts', 'packages/b/test/unrun.test.ts', 'e2e/states.spec.ts'];
    expect(brief(untaggedNonPassing({ results, tasks, files, ids, base }))).toEqual([
      ['static', 'packages/b/test/unrun.test.ts', undefined, '(실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다', 'no-run-facts'],
      ['static', 'e2e/states.spec.ts', undefined, '(실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다', 'no-run-facts'],
    ]);
  });
  it('불러오기에 실패한 파일(시험 0건)은 실행 사실이 있는 파일이다 — vitest JSON 의 파일 실패로 나온다', () => {
    const b = 'apps/api/test/b.test.ts';
    const tasks = facts(base, { [b]: [] }, { [b]: 'failed' });
    const results = [vitest(b, [], 'failed', 'Cannot find module x')];
    expect(brief(untaggedNonPassing({ results, tasks, files: [b], ids, base }))).toEqual([['vitest', b, undefined, '(파일 실패) Cannot find module x', 'file-failed']]);
  });
  it('실행 사실이 있으면 vitest JSON 의 시험 상태는 다시 세지 않는다(한 시험 한 건)', () => {
    const tasks = facts(base, { [a]: [{ name: '깨짐', state: 'failed', line: 3 }] });
    const results = [vitest(a, [['깨짐', 'failed']], 'failed')];
    expect(brief(untaggedNonPassing({ results, tasks, ids, base }))).toEqual([['vitest', a, 3, '깨짐', 'failed']]);
  });
  it('Playwright: 같은 파일 · 같은 제목이어도 줄이 다르면 따로, 같은 시험의 프로젝트별 결과는 한 건(F-068)', () => {
    const results = [playwright('home.spec.ts', [
      { title: '같은 제목', line: 5, projects: 2, results: [{ status: 'failed' }] },
      { title: '같은 제목', line: 15, results: [{ status: 'failed' }] },
    ])];
    expect(brief(untaggedNonPassing({ results, ids, base }))).toEqual([
      ['playwright', 'e2e/home.spec.ts', 5, '같은 제목', 'failed'],
      ['playwright', 'e2e/home.spec.ts', 15, '같은 제목', 'failed'],
    ]);
  });
});

describe('runFactFiles — 실행 사실이 있는 시험 파일', () => {
  it('vitest 리포터 기록의 모듈 + Playwright 결과의 파일', () => {
    const tasks = facts(base, { 'packages/a/test/a.test.ts': [{ name: '통과' }], 'apps/api/test/b.test.ts': [] });
    const results = [vitest('scripts/test/only-json.test.ts', [['통과', 'passed']]), playwright('home.spec.ts', [{ title: '홈', results: [{ status: 'passed' }] }])];
    expect([...runFactFiles({ results, tasks, base })].sort()).toEqual(['apps/api/test/b.test.ts', 'e2e/home.spec.ts', 'packages/a/test/a.test.ts']);
  });
  it('리포터 기록이 없으면 vitest JSON 만으로는 실행 사실로 보지 않는다(fails 를 알 수 없다)', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['통과', 'passed']])];
    expect([...runFactFiles({ results, tasks: null, base })]).toEqual([]);
    expect([...runFactFiles({ base })]).toEqual([]);
  });
});

describe('testOutcomes — 러너 결과 → 시험별 판정(행 판정이 쓴다)', () => {
  it('vitest 실행 사실: 통과 pass · 실패 fail · 건너뜀 · todo · 예상된 실패 skip — 제목은 시험 제목 자체', () => {
    const a = 'packages/a/test/a.test.ts';
    const tasks = facts(base, { [a]: [
      { name: '[BH-home-001] 통과', fullName: '묶음 > [BH-home-001] 통과' },
      { name: '실패', state: 'failed' },
      { name: '건너뜀', mode: 'skip', state: 'skipped' },
      { name: '할 일', mode: 'todo', state: 'skipped' },
      { name: '예상 실패', fails: true },
    ] });
    expect(testOutcomes({ tasks, base })).toEqual([
      { runner: 'vitest', file: a, title: '[BH-home-001] 통과', outcome: 'pass' },
      { runner: 'vitest', file: a, title: '실패', outcome: 'fail' },
      { runner: 'vitest', file: a, title: '건너뜀', outcome: 'skip' },
      { runner: 'vitest', file: a, title: '할 일', outcome: 'skip' },
      { runner: 'vitest', file: a, title: '예상 실패', outcome: 'skip' },
    ]);
  });
  it('실행 사실 기록이 없을 때(보조)는 vitest JSON 상태로', () => {
    const results = [vitest('packages/a/test/a.test.ts', [['통과', 'passed'], ['실패', 'failed'], ['할 일', 'todo']])];
    expect(testOutcomes({ results, base }).map((o: { outcome: string }) => o.outcome)).toEqual(['pass', 'fail', 'skip']);
  });
  it('Playwright: 마지막 결과가 passed 이고 예상 상태가 passed 일 때만 통과 — test.fail(예상 상태 failed)은 실패 · 건너뜀 · 결과 없음은 skip', () => {
    const results = [playwright('home.spec.ts', [
      { title: '통과', results: [{ status: 'passed' }] },
      { title: '재시도 통과', results: [{ status: 'failed' }, { status: 'passed' }] },
      { title: '실패', results: [{ status: 'failed' }] },
      { title: '예상 실패', expectedStatus: 'failed', results: [{ status: 'failed' }] },
      { title: '예상 실패인데 통과', expectedStatus: 'failed', results: [{ status: 'passed' }] },
      { title: '건너뜀', expectedStatus: 'skipped', results: [{ status: 'skipped' }] },
      { title: '결과 없음', results: [] },
    ])];
    expect(testOutcomes({ results, base }).map((o: { title: string; file: string; outcome: string }) => `${o.file}:${o.title}:${o.outcome}`)).toEqual([
      'e2e/home.spec.ts:통과:pass', 'e2e/home.spec.ts:재시도 통과:pass', 'e2e/home.spec.ts:실패:fail', 'e2e/home.spec.ts:예상 실패:fail',
      'e2e/home.spec.ts:예상 실패인데 통과:fail', 'e2e/home.spec.ts:건너뜀:skip', 'e2e/home.spec.ts:결과 없음:skip',
    ]);
  });
  it('입력이 없으면 빈 목록', () => {
    expect(testOutcomes({ base })).toEqual([]);
  });
});

describe('runFactProblems — 끝 관문: 실행 사실 기록을 판정에 쓸 수 있는가(쓸 수 없으면 통과가 아니다)', () => {
  const a = 'packages/a/test/a.test.ts';
  const b = 'packages/a/test/b.test.ts';
  it('리포터 결과가 없으면 실패 — 파일 이름과 이유를 알린다', () => {
    const p: string[] = runFactProblems({ tasks: null, taskProblem: '없음', results: [vitest(a, [['통과', 'passed']])], base });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('vitest-tasks.json');
    expect(p[0]).toContain('없음');
    expect(p[0]).toContain('판정할 수 없다');
  });
  it('리포터 결과를 읽을 수 없어도 실패(읽기 문제를 그대로 알린다) · 이유가 비어 있어도 기록이 없으면 실패', () => {
    expect(runFactProblems({ tasks: null, taskProblem: 'JSON 으로 읽을 수 없다', results: [], base })[0]).toContain('JSON 으로 읽을 수 없다');
    expect(runFactProblems({ tasks: null, results: [], base })).toHaveLength(1);
  });
  it('기록과 vitest 결과의 파일 · 시험 수가 같으면 문제 없음', () => {
    const tasks = facts(base, { [a]: [{ name: '하나' }, { name: '둘', fails: true }], [b]: [] });
    const results = [vitest(a, [['하나', 'passed'], ['둘', 'passed']]), vitest(b, [], 'failed', '불러오기 실패')];
    expect(runFactProblems({ tasks, taskProblem: null, results, base })).toEqual([]);
  });
  it('기록의 시험 수가 vitest 결과와 다르면 실패 — 일부만 남은 기록으로 판정하지 않는다', () => {
    const tasks = facts(base, { [a]: [{ name: '하나' }] });
    const results = [vitest(a, [['하나', 'passed'], ['둘', 'passed']])];
    const p: string[] = runFactProblems({ tasks, taskProblem: null, results, base });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain(a);
    expect(p[0]).toContain('기록 1건');
    expect(p[0]).toContain('결과 2건');
  });
  it('vitest 결과에 있는 파일이 기록에 없거나, 기록에만 있는 파일이 있어도 실패', () => {
    const tasks = facts(base, { [a]: [{ name: '하나' }] });
    expect(runFactProblems({ tasks, results: [vitest(a, [['하나', 'passed']]), vitest(b, [['둘', 'passed']])], base })[0]).toContain(b);
    expect(runFactProblems({ tasks: facts(base, { [a]: [{ name: '하나' }], [b]: [{ name: '둘' }] }), results: [vitest(a, [['하나', 'passed']])], base })[0]).toContain(b);
  });
  it('vitest 결과 파일이 없으면 수는 견주지 않는다(vitest 결과 없음은 다른 판정이 알린다)', () => {
    const tasks = facts(base, { [a]: [{ name: '하나' }] });
    expect(runFactProblems({ tasks, results: [playwright('home.spec.ts', [])], base })).toEqual([]);
  });
});

describe('Playwright 가 모으지 않는 e2e 파일 — seed.spec.ts · baseline 은 시험 파일 목록에서 빠진다(T-P1-24, P1 G6 1차 ‘실행 사실 없음’)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trace-pw-ignore-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const put = (rel: string, text = "test('보통', async () => {});\n") => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  put('e2e/seed.spec.ts', "test('seed', async () => {});\n");
  put('e2e/agents/seed.spec.ts');
  put('e2e/baseline/mockups.spec.ts');
  put('e2e/smoke/login.spec.ts', "test('연기: /login 이 열린다', async () => {});\n");
  put('e2e/seeds.spec.ts');
  put('e2e/baseline-notes.spec.ts');
  put('e2e/states/seed.spec.helper.spec.ts');
  put('packages/a/test/seed.spec.ts');
  put('scripts/test/baseline/x.test.ts');

  it('playwright.config.ts 의 baseIgnore(일반 · E2E_AGENTS=1)와 같은 패턴이다 — 설정을 바꾸면 이 시험이 알린다', () => {
    const config = readFileSync(join(process.cwd(), 'playwright.config.ts'), 'utf8');
    const m = config.match(/const baseIgnore = process\.env\.E2E_AGENTS === '1' \? (\[[^\]]*\]) : (\[[^\]]*\]);/);
    expect(m, 'playwright.config.ts 에 baseIgnore 정의가 있어야 한다').not.toBeNull();
    const list = (s: string) => JSON.parse(s.replace(/'/g, '"'));
    expect(list(m![1])).toEqual(PLAYWRIGHT_AGENT_IGNORE);
    expect(list(m![2])).toEqual(PLAYWRIGHT_IGNORE);
  });

  it('seed.spec.ts(어느 깊이든) · baseline 폴더 아래만 빠지고, 비슷한 이름 · e2e 밖 파일은 남는다', () => {
    const { files, decls } = scanTestFiles(dir, ['packages', 'e2e', 'scripts'], {});
    expect([...files].sort()).toEqual([
      'e2e/baseline-notes.spec.ts',
      'e2e/seeds.spec.ts',
      'e2e/smoke/login.spec.ts',
      'e2e/states/seed.spec.helper.spec.ts',
      'packages/a/test/seed.spec.ts',
      'scripts/test/baseline/x.test.ts',
    ]);
    expect(decls.some((d: { file: string }) => d.file === 'e2e/seed.spec.ts')).toBe(false);
    expect(playwrightIgnored('e2e/seed.spec.ts', {})).toBe(true);
    expect(playwrightIgnored('e2e/baseline/a/b.spec.ts', {})).toBe(true);
    expect(playwrightIgnored('e2e/smoke/login.spec.ts', {})).toBe(false);
  });

  it('E2E_AGENTS=1 이면 설정처럼 seed.spec.ts 를 모은다(baseline 은 여전히 뺀다)', () => {
    const { files } = scanTestFiles(dir, ['e2e'], { E2E_AGENTS: '1' });
    expect(files).toContain('e2e/seed.spec.ts');
    expect(files).toContain('e2e/agents/seed.spec.ts');
    expect(files).not.toContain('e2e/baseline/mockups.spec.ts');
  });

  it('끝난 실행에서 seed.spec.ts 는 실행 사실 없음으로 나오지 않고, 결과가 없는 다른 태그 없는 시험 파일은 그대로 나온다', () => {
    const { files } = scanTestFiles(dir, ['packages', 'e2e', 'scripts'], {});
    const tasks = facts(dir, Object.fromEntries(files.filter((f: string) => !f.startsWith('e2e/')).map((f: string) => [f, [{ name: '통과', line: 1 }]])));
    const pw = playwright('smoke/login.spec.ts', [{ title: '연기: /login 이 열린다', results: [{ status: 'passed' }] }]);
    const results = [{ ...pw, json: { ...pw.json, config: { rootDir: join(dir, 'e2e') } } }];
    const out = untaggedNonPassing({ results, tasks, files, ids, base: dir });
    expect(out.filter((x: Item) => x.status === 'no-run-facts').map((x: Item) => x.file).sort()).toEqual([
      'e2e/baseline-notes.spec.ts',
      'e2e/seeds.spec.ts',
      'e2e/states/seed.spec.helper.spec.ts',
    ]);
  });
});
