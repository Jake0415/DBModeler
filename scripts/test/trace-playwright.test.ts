// T-P1-11c — trace:test 의 Playwright 실행(F-078 · F-069 · Allure Playwright 보고기)
// F-078: `.only` 거짓 통과 막기 — ① 명령에서도 --forbid-only ② 결과 JSON 이 있어도 러너 종료 코드 ≠ 0 이면 실패(T-P0-01 규칙)
//        ③ 같은 파일의 test.fail 이 결과에서 빠지면 그 파일을 '실행 사실 있음'으로 세지 않는다(정적 보조가 실패로 잡는다)
// F-069: Allure Awesome 이 Playwright trace 첨부(형식 application/vnd.allure.playwright-trace)에만 trace.playwright.dev 열기 버튼을 단다 —
//        결과의 trace 첨부 형식을 일반 zip 으로 바꿔 버튼을 없애고 내려받기(로컬)는 남긴다.
// 실제 Playwright 를 띄우지 않는다(재귀 실행 금지) — 판정 · 변환 함수만 직접 부른다. 실제 확인은 작업 보고의 실행 발췌.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { playwrightRun, runnerVerdict } from '../trace-runner.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { runFactFiles, testDecls, unescapeJs, untaggedNonPassing } from '../trace-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { allureFileKind, neutralizeTraceDir, neutralizeTraceTypes, PW_TRACE_TYPE, traceGate, traceTypeCount } from '../allure-trace-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { playwrightReporters } from '../playwright-reporters.mjs';

const base = 'C:/repo';
type Spec = { title: string; line: number; column?: number; path?: string[]; expectedStatus?: string; status?: string };
type Suite = { title: string; line: number; column: number; path: string[] };
const specOf = (file: string) => (s: Spec) => ({ title: s.title, file, line: s.line, column: s.column ?? 1, tests: [{ expectedStatus: s.expectedStatus ?? 'passed', results: [{ status: s.status ?? 'passed' }], annotations: [] }] });
const pw = (file: string, specs: Spec[]) => ({
  name: 'playwright.json',
  json: {
    config: { rootDir: join(base, 'e2e') },
    suites: [{ title: file, file, line: 0, column: 0, specs: specs.map(specOf(file)) }],
  },
});
// describe 사슬(path)대로 묶음(suite)을 중첩해 만든다 — Playwright JSON 과 같은 꼴(맨 바깥 = 파일 묶음)
type Node = { title: string; file: string; line: number; column: number; specs: unknown[]; suites: Node[] };
const pwTree = (file: string, specs: Spec[], suites: Suite[] = []) => {
  const root: Node = { title: file, file, line: 0, column: 0, specs: [], suites: [] };
  const nodeAt = (path: string[]) => path.reduce((n, t, k) => {
    let c = n.suites.find((x) => x.title === t);
    if (!c) {
      const meta = suites.find((x) => x.title === t && x.path.join('>') === path.slice(0, k).join('>'));
      c = { title: t, file, line: meta?.line ?? 0, column: meta?.column ?? 0, specs: [], suites: [] };
      n.suites.push(c);
    }
    return c;
  }, root);
  for (const s of suites) nodeAt([...s.path, s.title]);
  for (const s of specs) nodeAt(s.path ?? []).specs.push(specOf(file)(s));
  return { name: 'playwright.json', json: { config: { rootDir: join(base, 'e2e') }, suites: [root] } };
};
// 글에서 needle 이 처음 나오는 곳의 줄 · 열(1부터) — 호출 위치(사슬의 마지막 이름)를 needle 첫 글자로 준다
const at = (src: string, needle: string) => {
  const i = src.indexOf(needle);
  if (i < 0) throw new Error(`없음: ${needle}`);
  const before = src.slice(0, i).split('\n');
  return { line: before.length, column: before.at(-1)!.length + 1 };
};
const F = 'e2e/only.spec.ts';
// F-078 원문 사례 — .only 하나와 같은 파일의 test.fail. .only 가 돌면 결과 JSON 에는 .only 시험만 남는다.
const SRC = [
  "import { test } from '@playwright/test';",
  "test.only('하나만', async () => {});",
  "test.fail('알려진 버그', async () => {});",
  "test('보통', async () => {});",
].join('\n');

describe('F-078 ① ② — trace:test 의 Playwright 실행 · 판정', () => {
  it('명령에 --forbid-only 를 넣는다(설정 forbidOnly 와 별개) · 보고기는 설정이 정한다(--reporter 로 덮지 않음)', () => {
    const r = playwrightRun('/runs/x', { PATH: 'p' });
    expect(r.args).toEqual(['playwright', 'test', '--forbid-only']);
    expect(r.args.some((a: string) => a.startsWith('--reporter'))).toBe(false);
  });
  it('결과 파일 · Allure 결과 폴더를 실행 폴더로 넘긴다 — 부모 환경은 그대로', () => {
    const r = playwrightRun('/runs/x', { PATH: 'p' });
    expect(r.env.PATH).toBe('p');
    expect(r.env.PLAYWRIGHT_JSON_OUTPUT_NAME.replace(/\\/g, '/')).toBe('/runs/x/playwright.json');
    expect(r.env.NEODB_ALLURE_RESULTS.replace(/\\/g, '/')).toBe('/runs/x/allure-results');
  });
  it.each([
    ['.only 가 있어 러너가 거부(종료 1) · 결과 JSON 있음', { playwright: 1 }, { playwright: true }, false, 'playwright 종료 코드 1'],
    ['.only 가 있어 러너가 거부(종료 1) · 결과 JSON 없음', { playwright: 1 }, { playwright: false }, false, 'playwright 결과 파일 없음'],
    ['시험 실패(종료 1)인데 결과 JSON 은 있음 — 결과가 있어도 실패(T-P0-01)', { playwright: 1 }, { playwright: true }, false, 'playwright 종료 코드 1'],
    ['정상(종료 0 · 결과 있음)', { playwright: 0 }, { playwright: true }, true, null],
  ])('%s', (_t, pwCode, pwResult, ok, problem) => {
    const v = runnerVerdict({ vitest: 0, integration: 0, ...pwCode }, { vitest: true, integration: true, ...pwResult });
    expect(v.ok).toBe(ok);
    if (problem) expect(v.problems.join(' · ')).toContain(problem);
  });
});

describe('F-078 ③ — 결과에서 빠진 test.fail · .only 파일은 실행 사실로 세지 않는다', () => {
  const decls = testDecls(SRC, F);
  const ids = new Set<string>();

  it('.only 만 결과에 남은 파일(test.fail 빠짐)은 실행 사실 없음 → 정적 보조가 예상된 실패를 잡는다', () => {
    const results = [pw('only.spec.ts', [{ title: '하나만', ...at(SRC, "only('하나만'") }])];
    expect([...runFactFiles({ results, base, decls })]).toEqual([]);
    const out = untaggedNonPassing({ results, decls, ids, base });
    expect(out.map((x: { title: string; status: string }) => [x.title, x.status])).toContainEqual(['알려진 버그', 'expected-fail']);
  });

  const S1 = "test.fail('알려진 버그', async () => {});\ntest('보통', async () => {});";
  const S2 = 'test.fail(name, async () => {});';
  const S3 = "test.fail(name, async () => {});\ntest('보통', async () => {});";
  const S4 = "test.only('하나만', async () => {});\ntest('보통', async () => {});";
  it.each([
    ['test.fail 이 결과에 있으면(호출 위치 · 제목 일치) 실행 사실 있음', S1, [{ title: '알려진 버그', ...at(S1, "fail('알려진"), expectedStatus: 'failed', status: 'failed' }, { title: '보통', ...at(S1, "test('보통'") }], [F]],
    ['보통 시험만 있는 파일은 그대로 실행 사실 있음', "test('보통', async () => {});", [{ title: '보통', line: 1, column: 1 }], [F]],
    ['test.fail 이 빠지면 실행 사실 없음(정적 선언과 결과 대조)', S1, [{ title: '보통', ...at(S1, "test('보통'") }], []],
    ['.only 가 있는 파일은 결과가 모두 있어도 실행 사실 없음(부분 실행)', S4, [{ title: '하나만', ...at(S4, "only('하나만'") }, { title: '보통', ...at(S4, "test('보통'") }], []],
    ['제목을 정적으로 알 수 없는 test.fail 은 호출 위치로 대조 — 있으면 실행 사실 있음', S2, [{ title: '동적', ...at(S2, 'fail(name'), expectedStatus: 'failed', status: 'failed' }], [F]],
    ['제목을 정적으로 알 수 없는 test.fail 이 빠지면 실행 사실 없음', S3, [{ title: '보통', ...at(S3, "test('보통'") }], []],
  ])('%s', (_t, src, specs, want) => {
    const results = [pw('only.spec.ts', specs as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src as string, F) })]).toEqual(want);
  });

  it('선언을 넘기지 않으면 예전과 같다(결과의 파일 = 실행 사실)', () => {
    const results = [pw('only.spec.ts', [{ title: '하나만', line: 2, column: 6 }])];
    expect([...runFactFiles({ results, base })]).toEqual([F]);
  });

  it('vitest 실행 사실(리포터 기록)은 선언과 대조하지 않는다 — 기록에 모든 시험의 mode · fails 가 있다', () => {
    const tasks = { modules: [{ file: 'packages/a/test/a.test.ts' }], tests: [] };
    const d = testDecls("it.fails('x', () => {});", 'packages/a/test/a.test.ts');
    expect([...runFactFiles({ tasks, base, decls: d })]).toEqual(['packages/a/test/a.test.ts']);
  });
});

describe('[TP111C-01] 선언 ↔ 결과 일대일 대조 — 파일 · 호출 위치(줄 · 열) · 제목 경로', () => {
  // 다른 describe 에 같은 제목 — B 의 '같은'(보통)이 A 의 test.fail '같은'을 대신 채우면 안 된다
  const DUP = [
    "import { test } from '@playwright/test';",
    "test.describe('A', () => { test.fail('같은', async () => {}); });",
    "test.describe('B', () => { test('같은', async () => {}); });",
  ].join('\n');
  // 한 줄에 시험 두 개 — 같은 줄의 보통 시험이 test.fail 을 대신 채우면 안 된다
  const LINE = "test('보통', async () => {}); test.fail('버그', async () => {});";
  // 제목을 모르는 test.fail 두 개가 한 줄 — 결과 하나가 둘을 채우면 안 된다
  const TWO = 'test.fail(a, async () => {}); test.fail(b, async () => {});';
  // 중첩 describe — 사슬이 다르면(A > x) A > B > x 를 채우지 못한다
  const NEST = [
    "test.describe('A', () => {",
    "  test.describe('B', () => {",
    "    test.fail('x', async () => {});",
    '  });',
    '});',
  ].join('\n');

  it.each([
    ['다른 describe 에 같은 제목만 결과에 있음', DUP, [{ title: '같은', ...at(DUP, "test('같은'"), path: ['B'] }], []],
    ['다른 describe 의 같은 제목 + test.fail 자체도 결과에 있음', DUP, [{ title: '같은', ...at(DUP, "test('같은'"), path: ['B'] }, { title: '같은', ...at(DUP, "fail('같은'"), path: ['A'] }], [F]],
    ['한 줄에 시험 두 개 — 보통 시험만 결과에 있음', LINE, [{ title: '보통', line: 1, column: 1 }], []],
    ['한 줄에 시험 두 개 — 둘 다 결과에 있음', LINE, [{ title: '보통', line: 1, column: 1 }, { title: '버그', ...at(LINE, "fail('버그'") }], [F]],
    ['제목 모르는 test.fail 두 개가 한 줄 — 결과는 하나', TWO, [{ title: 'a', ...at(TWO, 'fail(a') }], []],
    ['제목 모르는 test.fail 두 개가 한 줄 — 결과 둘', TWO, [{ title: 'a', ...at(TWO, 'fail(a') }, { title: 'b', ...at(TWO, 'fail(b') }], [F]],
    ['중첩 describe — 같은 줄 · 열 · 제목이지만 사슬이 다름(A > x)', NEST, [{ title: 'x', ...at(NEST, "fail('x'"), path: ['A'] }], []],
    ['중첩 describe — 사슬까지 같음(A > B > x)', NEST, [{ title: 'x', ...at(NEST, "fail('x'"), path: ['A', 'B'] }], [F]],
  ])('%s', (_t, src, specs, want) => {
    const results = [pwTree('only.spec.ts', specs as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src as string, F) })]).toEqual(want);
  });

  it('testDecls: 호출 위치는 사슬의 마지막 이름(Playwright 실측과 같음) · describe 사슬(바깥부터, 동적 제목은 null)', () => {
    const src = [
      "test.describe('A', () => {",
      "  test.describe(`B ${n}`, () => { test('같은', async () => {}); test.skip('둘째', async () => {}); });",
      '});',
      '  test',
      "    .fixme('여러 줄', async () => {});",
      "describe('V', () => { it.fails('v', () => {}); });",
    ].join('\n');
    const d = testDecls(src, F).map((x: { title: string; kind: string; callLine: number; callCol: number; describes: (string | null)[] }) => [x.title, x.kind, x.callLine, x.callCol, x.describes]);
    expect(d).toEqual([
      ['A', 'describe', 1, 6, []],
      ['B ${n}', 'describe', 2, 8, ['A']],
      ['같은', 'test', 2, 35, ['A', null]],
      ['둘째', 'test', 2, 68, ['A', null]],
      ['여러 줄', 'test', 5, 6, []],
      ['v', 'test', 6, 26, ['V']],
    ]);
  });

  it('실측 대조 — Playwright --list JSON(1.57, 수정 1 확인)의 위치를 그대로 넣으면 모든 선언이 결과와 일대일로 맞는다', () => {
    // e2e 아래 임시 파일로 `npx playwright test <파일> --list --reporter=json` 한 결과(줄:열 · describe 사슬) — 파일은 지웠다
    const PROBE = [
      "import { test } from '@playwright/test';",
      "test.describe('A', () => {",
      "  test.fail('같은', async () => {});",
      "  test.describe('B', () => { test('같은', async () => {}); test.skip('둘째', async () => {}); });",
      '});',
      '  test',
      "    .fixme('여러 줄', async () => {});",
      "test.describe.skip('C', () => { test('안', async () => {}); });",
      "for (const n of ['x', 'y']) test(`동적 ${n}`, async () => {});",
    ].join('\n');
    const measured = [
      { title: '여러 줄', line: 7, column: 6 },
      { title: '동적 x', line: 9, column: 29 },
      { title: '동적 y', line: 9, column: 29 },
      { title: '같은', line: 3, column: 8, path: ['A'] },
      { title: '같은', line: 4, column: 30, path: ['A', 'B'] },
      { title: '둘째', line: 4, column: 63, path: ['A', 'B'] },
      { title: '안', line: 8, column: 33, path: ['C'] },
    ];
    const suites = [{ title: 'A', line: 2, column: 6, path: [] }, { title: 'B', line: 4, column: 8, path: ['A'] }, { title: 'C', line: 8, column: 15, path: [] }];
    const results = [pwTree('only.spec.ts', measured as Spec[], suites)];
    expect([...runFactFiles({ results, base, decls: testDecls(PROBE, F) })]).toEqual([F]);
    // 대조: describe.skip 묶음(C)이 결과에 없으면 실행 사실 없음
    const noC = [pwTree('only.spec.ts', measured.filter((m) => m.title !== '안') as Spec[], suites.filter((s) => s.title !== 'C'))];
    expect([...runFactFiles({ results: noC, base, decls: testDecls(PROBE, F) })]).toEqual([]);
  });
});

describe('[TP111C-08] 동적 제목 비통과 선언은 호출 위치로 · 정적 제목은 이스케이프를 푼 값으로 대조', () => {
  // 변수 제목 skip · fixme — 대조 전에 빠지면 결과에 없어도 '실행 사실 있음'이 된다
  const VAR_SKIP = "const t = '숨김'; test('보통', async () => {}); test.skip(t, async () => {});";
  const VAR_FIXME = "const t = '숨김'; test('보통', async () => {}); test.fixme(t, async () => {});";
  const VAR_ONLY = "const t = '하나'; test.only(t, async () => {}); test('보통', async () => {});";
  // 소스 글은 이스케이프, Playwright 가 남기는 제목은 푼 값
  const UNI = String.raw`test.fail('A\u{1F600}', async () => {});`;
  const HEX = String.raw`test.fail('\x41b', async () => {});`;
  const TPL = String.raw`test.fail(` + '`' + String.raw`aB` + '`' + ', async () => {});';
  const TPL_EXPR = 'const n = 1; test.fail(`버그 ${n}`, async () => {});';
  const BAD = String.raw`test.fail('\u00', async () => {});`; // 값을 확정할 수 없는 이스케이프 — 제목 모름(위치로만)
  const normal = (src: string) => ({ title: '보통', ...at(src, "test('보통'") });

  it.each([
    ['변수 제목 skip — 결과에 없음', VAR_SKIP, [normal(VAR_SKIP)], []],
    ['변수 제목 skip — 같은 위치 결과 있음', VAR_SKIP, [normal(VAR_SKIP), { title: '숨김', ...at(VAR_SKIP, 'skip(t') }], [F]],
    ['변수 제목 fixme — 결과에 없음', VAR_FIXME, [normal(VAR_FIXME)], []],
    ['변수 제목 fixme — 같은 위치 결과 있음', VAR_FIXME, [normal(VAR_FIXME), { title: '숨김', ...at(VAR_FIXME, 'fixme(t') }], [F]],
    ['변수 제목 .only — 부분 실행', VAR_ONLY, [{ title: '하나', ...at(VAR_ONLY, 'only(t') }], []],
    ['\\u · \\u{} 이스케이프 제목 — 푼 값(A😀)과 맞음', UNI, [{ title: 'A\u{1F600}', ...at(UNI, 'fail(') }], [F]],
    ['\\u 이스케이프 제목 — 소스 글 그대로(\\u0041…)는 다른 제목', UNI, [{ title: String.raw`A\u{1F600}`, ...at(UNI, 'fail(') }], []],
    ['\\x 이스케이프 제목 — 푼 값(Ab)과 맞음', HEX, [{ title: 'Ab', ...at(HEX, 'fail(') }], [F]],
    ['\\x 이스케이프 제목 — 다른 제목이면 대조 안 됨', HEX, [{ title: 'x41b', ...at(HEX, 'fail(') }], []],
    ['템플릿 문자열 제목 — 푼 값(aB)과 맞음', TPL, [{ title: 'aB', ...at(TPL, 'fail(') }], [F]],
    ['템플릿 문자열 제목 — 다른 제목이면 대조 안 됨', TPL, [{ title: 'a\\u0042', ...at(TPL, 'fail(') }], []],
    ['템플릿 ${ } 제목 — 위치로 대조(실행 값 버그 1)', TPL_EXPR, [{ title: '버그 1', ...at(TPL_EXPR, 'fail(') }], [F]],
    ['템플릿 ${ } 제목 — 결과에 없음', TPL_EXPR, [], []],
    ['확정할 수 없는 이스케이프 — 위치로 대조', BAD, [{ title: '무엇이든', ...at(BAD, 'fail(') }], [F]],
    ['확정할 수 없는 이스케이프 — 결과에 없음', BAD, [], []],
  ])('%s', (_t, src, specs, want) => {
    const results = [pwTree('only.spec.ts', specs as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src as string, F) })]).toEqual(want);
  });

  it('testDecls: 변수 제목 skip · fixme · only 도 선언으로 남고(제목 null · 동적) 보통 시험의 변수 제목은 남지 않는다', () => {
    const src = "test(t1, async () => {}); test.skip(t2, async () => {}); test.fixme(t3, async () => {}); test.only(t4, async () => {});";
    const d = testDecls(src, F).map((x: { title: string | null; mods: string[]; dynamic: boolean; callCol: number }) => [x.title, x.mods, x.dynamic, x.callCol]);
    expect(d).toEqual([
      [null, ['skip'], true, at(src, 'skip(').column],
      [null, ['fixme'], true, at(src, 'fixme(').column],
      [null, ['only'], true, at(src, 'only(').column],
    ]);
  });

  it('unescapeJs: 실제 JS 문자열 값과 같고, 확정할 수 없으면 null', () => {
    const cases = [String.raw`A`, String.raw`\u{1F600}`, String.raw`\x41\x62`, String.raw`a\nb\tc`, String.raw`\0`, String.raw`\'\"\\`, 'a\\\nb', String.raw`\q`];
    for (const raw of cases) expect(unescapeJs(raw)).toBe(new Function(`return '${raw}';`)());
    for (const raw of [String.raw`\u00`, String.raw`\u{110000}`, String.raw`\u{zz}`, String.raw`\x4`, String.raw`\1`, String.raw`\00`, String.raw`\8`]) expect(unescapeJs(raw)).toBeNull();
    expect(unescapeJs('a\r\nb', true)).toBe('a\nb'); // 템플릿 날 줄바꿈은 LF
  });
});

describe('Allure Playwright 보고기 — NEODB_ALLURE_RESULTS 가 있을 때만', () => {
  it('변수가 없으면(npm run e2e 직접) list + json 그대로', () => {
    expect(playwrightReporters({})).toEqual([['list'], ['json', { outputFile: 'playwright-report/playwright.json' }]]);
    expect(playwrightReporters({ PLAYWRIGHT_JSON_OUTPUT_NAME: '/r/playwright.json' })[1]).toEqual(['json', { outputFile: '/r/playwright.json' }]);
  });
  it('변수가 있으면 allure-playwright 를 더하고 결과 폴더를 그 값으로', () => {
    const r = playwrightReporters({ NEODB_ALLURE_RESULTS: '/r/allure-results', PLAYWRIGHT_JSON_OUTPUT_NAME: '/r/playwright.json' });
    expect(r).toEqual([['list'], ['json', { outputFile: '/r/playwright.json' }], ['allure-playwright', { resultsDir: '/r/allure-results' }]]);
  });
});

describe('F-069 — trace 첨부를 일반 zip 첨부로(외부 뷰어 버튼 없음 · 내려받기 유지)', () => {
  const result = () => ({
    name: '실패 시험', status: 'failed',
    attachments: [
      { name: 'trace', source: 'a-attachment.zip', type: PW_TRACE_TYPE },
      { name: 'screenshot', source: 'b-attachment.png', type: 'image/png' },
    ],
    steps: [{ name: '단계', attachments: [{ name: 'trace', source: 'c-attachment.zip', type: `${PW_TRACE_TYPE}; charset=binary` }], steps: [{ name: '안', attachments: [{ name: 'trace', source: 'd.zip', type: 'Application/Vnd.Allure.Playwright-Trace' }] }] }],
  });

  it('결과 · 단계(중첩 포함)의 trace 형식을 application/zip 으로 — 이름 · 파일 · 다른 첨부는 그대로', () => {
    const { value, count } = neutralizeTraceTypes(result());
    expect(count).toBe(3);
    expect(value.attachments).toEqual([
      { name: 'trace', source: 'a-attachment.zip', type: 'application/zip' },
      { name: 'screenshot', source: 'b-attachment.png', type: 'image/png' },
    ]);
    expect(value.steps[0].attachments[0]).toEqual({ name: 'trace', source: 'c-attachment.zip', type: 'application/zip' });
    expect(value.steps[0].steps[0].attachments[0].type).toBe('application/zip');
    expect(traceTypeCount(value)).toBe(0);
    expect(traceTypeCount(result())).toBe(3);
  });

  it('trace 가 없으면 바꾸지 않는다(count 0)', () => {
    const { count } = neutralizeTraceTypes({ attachments: [{ name: 'x', source: 'x.txt', type: 'text/plain' }] });
    expect(count).toBe(0);
  });

  it('폴더: *-result.json · *-container.json 만 고쳐 쓰고 다시 돌려도 같다 · 첨부 파일 자체는 건드리지 않는다 · 읽지 못한 결과는 남음', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'allure-trace-'));
    try {
      writeFileSync(join(dir, 'u1-result.json'), JSON.stringify(result()));
      writeFileSync(join(dir, 'u2-container.json'), JSON.stringify({ befores: [{ attachments: [{ name: 'trace', source: 'e.zip', type: PW_TRACE_TYPE }] }] }));
      // 시험 · 단계 이름에 형식 글이 들어 있어도(allure-vitest 가 expect 단계를 남김) 첨부가 아니면 남은 것으로 세지 않는다
      writeFileSync(join(dir, 'u3-result.json'), JSON.stringify({ name: 'vitest', steps: [{ name: `expect("${PW_TRACE_TYPE}")`, attachments: [] }], attachments: [] }));
      writeFileSync(join(dir, 'a-attachment.zip'), PW_TRACE_TYPE);
      writeFileSync(join(dir, 'broken-result.json'), '{깨짐');
      const r = await neutralizeTraceDir(dir);
      expect(r).toEqual({ files: 2, attachments: 4, remaining: 1, unreadable: ['broken-result.json'], remainingFiles: ['broken-result.json'] });
      expect(JSON.parse(readFileSync(join(dir, 'u1-result.json'), 'utf8')).attachments[0].type).toBe('application/zip');
      expect(readFileSync(join(dir, 'a-attachment.zip'), 'utf8')).toBe(PW_TRACE_TYPE);
      expect(await neutralizeTraceDir(dir)).toEqual({ files: 0, attachments: 0, remaining: 1, unreadable: ['broken-result.json'], remainingFiles: ['broken-result.json'] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('폴더가 없으면 아무것도 하지 않는다', async () => {
    expect(await neutralizeTraceDir(join(tmpdir(), 'no-such-allure-dir-t-p1-11c'))).toEqual({ files: 0, attachments: 0, remaining: 0, unreadable: [], remainingFiles: [] });
  });
});

describe('[TP111C-02] Allure 가 읽는 결과 파일 전부 — -globals.json 의 전역 trace 첨부 포함', () => {
  const withDir = async (fn: (dir: string) => unknown) => {
    const dir = mkdtempSync(join(tmpdir(), 'allure-trace-g-'));
    try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };

  it('[TP111C-02] -globals.json 의 trace 첨부를 일반 zip 으로 바꾸고 test:report 관문을 통과한다', () => withDir(async (dir) => {
    writeFileSync(join(dir, 'g1-globals.json'), JSON.stringify({ attachments: [{ name: 'trace', source: 'g-attachment.zip', type: PW_TRACE_TYPE, timestamp: 1 }], errors: [] }));
    const { fix, problem } = await traceGate(dir);
    expect(fix).toMatchObject({ files: 1, attachments: 1, remaining: 0 });
    expect(problem).toBeNull();
    expect(JSON.parse(readFileSync(join(dir, 'g1-globals.json'), 'utf8')).attachments[0]).toEqual({ name: 'trace', source: 'g-attachment.zip', type: 'application/zip', timestamp: 1 });
  }));

  it.each([
    ['읽지 못하는 -globals.json 에 trace 형식', 'g2-globals.json', `{"attachments":[{"type":"${PW_TRACE_TYPE}"`],
    ['allure1 -testsuite.xml', 'x-testsuite.xml', `<attachment title="trace" source="a.zip" type="${PW_TRACE_TYPE}"/>`],
    ['cucumber 메시지(.ndjson)', 'm.ndjson', `{"attachment":{"mediaType":"${PW_TRACE_TYPE}"}}`],
    ['cucumber JSON(그 밖 .json)', 'cucumber.json', `[{"elements":[{"steps":[{"embeddings":[{"mime_type":"${PW_TRACE_TYPE}"}]}]}]}]`],
  ])('[TP111C-02] %s 처럼 고칠 수 없는 파일에 trace 형식이 남으면 test:report 관문이 실패한다', (_t, name, body) => withDir(async (dir) => {
    writeFileSync(join(dir, name), body);
    const { fix, problem } = await traceGate(dir);
    expect(fix.remaining).toBe(1);
    expect(fix.remainingFiles).toEqual([name]);
    expect(problem).toMatch(new RegExp(`있다\\(파일 1개: ${name.replace(/\./g, '\\.')}`));
  }));

  it('[TP111C-02] 첨부 파일 내용 · .tmp(Allure 가 읽지 않음)는 보지 않는다 — 형식 글이 있어도 남음 아님', () => withDir(async (dir) => {
    writeFileSync(join(dir, 'a-attachment.zip'), PW_TRACE_TYPE);
    writeFileSync(join(dir, 'b-attachment'), PW_TRACE_TYPE);
    writeFileSync(join(dir, 'c-result.json.tmp'), PW_TRACE_TYPE);
    expect((await traceGate(dir)).problem).toBeNull();
  }));

  it('[TP111C-02] 설치된 Allure 소스와 대조 — 기본 읽개 · allure2 가 읽는 파일 종류가 바뀌면 실패(목록을 다시 확인할 것)', () => {
    const nm = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '@allurereport');
    const reader = readFileSync(join(nm, 'reader', 'dist', 'allure2', 'index.js'), 'utf8');
    const fnBody = reader.slice(reader.indexOf('const matchesAllure2File'), reader.indexOf('export const allure2'));
    const suffixes = [...fnBody.matchAll(/endsWith\("([^"]+)"\)/g)].map((m) => m[1]).sort();
    const names = [...fnBody.matchAll(/=== "([^"]+)"/g)].map((m) => m[1]).sort();
    expect(suffixes).toEqual(['-check.json', '-container.json', '-globals.json', '-perf.json', '-result.json']);
    expect(names).toEqual(['categories.json', 'environment.properties', 'environment.xml', 'executor.json', 'performance.json']);
    const core = readFileSync(join(nm, 'core', 'dist', 'report.js'), 'utf8');
    expect(core).toMatch(/readers = \[allure1, allure2, cucumberjson, cucumberMessages, openTestReporting, junitXml, attachments\]/);
    expect(core).toMatch(/dirent\.isFile\(\) && !dirent\.name\.endsWith\("\.tmp"\)/);
    // allure2 에서 첨부 형식({ type, source })을 담는 JSON 은 모두 고쳐 쓰고, 나머지 읽는 파일은 읽개 검사(read) — 빠지는 종류 없음
    for (const sfx of suffixes) expect(allureFileKind(`u${sfx}`)).not.toBe('skip');
    for (const n of names) expect(allureFileKind(n)).toBe('read');
    expect(['-result.json', '-container.json', '-globals.json', '-check.json'].map((s) => allureFileKind(`u${s}`))).toEqual(['allure2', 'allure2', 'allure2', 'allure2']);
    for (const n of ['x-testsuite.xml', 'junit.xml', 'm.jsonl', 'm.ndjson', 'cucumber.json', 'history.json', 'readme.txt']) expect(allureFileKind(n)).toBe('read');
  });
});

describe('[TP111C-09] Allure 3.33 읽개 순서 그대로 분류 · 파싱한 첨부 형식 필드만 검사', () => {
  const withDir = async (files: Record<string, string>, fn: (dir: string) => unknown) => {
    const dir = mkdtempSync(join(tmpdir(), 'allure-trace-09-'));
    try {
      for (const [n, b] of Object.entries(files)) writeFileSync(join(dir, n), b);
      await fn(dir);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const BS = String.fromCharCode(92);
  const ESCAPED = `application${BS}u002fvnd.allure.playwright${BS}u002Dtrace`; // JSON 이스케이프 — 푼 값은 PW_TRACE_TYPE
  const cucumber = (mime: string) => JSON.stringify([{ id: 'f', name: 'F', uri: 'f.feature', keyword: 'Feature', elements: [{ id: 's', name: 'S', keyword: 'Scenario', type: 'scenario', steps: [{ keyword: 'Given ', name: 'x', result: { status: 'passed', duration: 1 }, embeddings: [{ mime_type: 'MIME', data: 'eA==' }] }] }] }]).replace('MIME', mime);
  const messages = (mime: string) => [
    '{"pickle":{"id":"p","name":"s","uri":"f.feature","astNodeIds":[],"steps":[],"tags":[]}}',
    '{"testCase":{"id":"c","pickleId":"p","testSteps":[]}}',
    '{"testCaseStarted":{"id":"s1","testCaseId":"c","attempt":0,"timestamp":{"seconds":1,"nanos":0}}}',
    `{"attachment":{"testCaseStartedId":"s1","body":"eA==","contentEncoding":"BASE64","mediaType":"${mime}"}}`,
    '{"testCaseFinished":{"testCaseStartedId":"s1","timestamp":{"seconds":2,"nanos":0},"willBeRetried":false}}',
  ].join('\n');
  const traceResult = { uuid: 'u', name: 'n', status: 'passed', attachments: [{ name: 'trace', source: 'a.zip', type: PW_TRACE_TYPE }] };

  it('[TP111C-09] 첨부 이름 규칙과 결과 규칙에 다 해당하는 파일(x-attachment.y-result.json)은 Allure 처럼 결과로 — 고쳐 쓰고 통과', () => withDir({ 'x-attachment.y-result.json': JSON.stringify(traceResult) }, async (dir) => {
    expect(allureFileKind('x-attachment.y-result.json')).toBe('allure2');
    const { fix, problem } = await traceGate(dir);
    expect(fix).toMatchObject({ files: 1, attachments: 1, remaining: 0 });
    expect(problem).toBeNull();
    expect(JSON.parse(readFileSync(join(dir, 'x-attachment.y-result.json'), 'utf8')).attachments[0].type).toBe('application/zip');
  }));

  it('[TP111C-09] 두 규칙에 다 해당하는 -container · -globals 도 결과 쪽(allure2 갈래 순서)', () => {
    expect(['a-attachment.b-container.json', 'a-attachment.b-globals.json', 'a-attachment.b-check.json'].map(allureFileKind)).toEqual(['allure2', 'allure2', 'allure2']);
    expect(['a-attachment', 'a-attachment.json', 'a-attachment.xml'].map(allureFileKind)).toEqual(['attachment', 'attachment', 'attachment']);
  });

  it('[TP111C-09] 환경 메모(environment.properties · executor.json)에 MIME 글이 있어도 첨부 형식이 아니면 통과', () => withDir({
    'environment.properties': `note=${PW_TRACE_TYPE}\n`,
    'executor.json': JSON.stringify({ name: PW_TRACE_TYPE, type: 'github', buildName: PW_TRACE_TYPE }),
    'ok-result.json': JSON.stringify({ uuid: 'u', name: `trace ${PW_TRACE_TYPE}`, status: 'passed', attachments: [] }),
  }, async (dir) => {
    const { fix, problem } = await traceGate(dir);
    expect(fix.remainingFiles).toEqual([]);
    expect(problem).toBeNull();
  }));

  it.each([
    ['cucumber JSON 의 \\u 이스케이프된 mime_type', 'cucumber.json', cucumber(ESCAPED)],
    ['cucumber 메시지(.ndjson)의 \\u 이스케이프된 mediaType', 'm.ndjson', messages(ESCAPED)],
    ['allure1 -testsuite.xml 의 첨부 type', 'x-testsuite.xml', `<?xml version="1.0"?><ns2:test-suite xmlns:ns2="urn:model.allure.qatools.yandex.ru" start="1" stop="2"><name>s</name><test-cases><test-case start="1" stop="2" status="passed"><name>t</name><attachments><attachment title="trace" source="a.zip" type="${PW_TRACE_TYPE}"/></attachments></test-case></test-cases></ns2:test-suite>`],
  ])('[TP111C-09] %s — 읽개가 푼 형식 필드로 잡아 관문 실패', (_t, name, body) => withDir({ [name]: body }, async (dir) => {
    const { fix, problem } = await traceGate(dir);
    expect(fix.remainingFiles).toEqual([name]);
    expect(fix.unreadable).toEqual([]);
    expect(problem).not.toBeNull();
  }));

  it('[TP111C-09] -result.json 의 \\u 이스케이프된 type 도 JSON 으로 풀어 고쳐 쓴다', () => withDir({ 'e-result.json': JSON.stringify(traceResult).replace(PW_TRACE_TYPE, ESCAPED) }, async (dir) => {
    const { fix, problem } = await traceGate(dir);
    expect(fix).toMatchObject({ files: 1, attachments: 1, remaining: 0 });
    expect(problem).toBeNull();
  }));

  it.each([
    ['깨진 -result.json', 'bad-result.json', '{'],
    ['깨진 -container.json', 'bad-container.json', '{'],
    ['junit · OTR 어느 쪽도 아닌 .xml', 'junk.xml', '<a>b</a>'],
    ['cucumber 가 아닌 .json', 'misc.json', '{"a":1}'],
  ])('[TP111C-09] 파싱 못 하는 Allure 읽기 대상(%s)은 형식 글이 없어도 실패(안전한 쪽)', (_t, name, body) => withDir({ [name]: body }, async (dir) => {
    const { fix, problem } = await traceGate(dir);
    expect(fix.unreadable).toEqual([name]);
    expect(problem).toMatch(/읽지 못함/);
  }));

  it('[TP111C-09] 정상 묶음(결과 · 첨부 · 형식 아닌 다른 첨부)은 통과', () => withDir({
    'u-result.json': JSON.stringify({ uuid: 'u', name: 'n', status: 'passed', attachments: [{ name: 's', source: 'p-attachment.png', type: 'image/png' }] }),
    'p-attachment.png': 'x',
  }, async (dir) => {
    expect((await traceGate(dir)).problem).toBeNull();
  }));

  it('[TP111C-09] 설치된 Allure 판 · allure2 read 갈래 순서 대조 — 바뀌면 실패(분류 규칙을 다시 확인할 것)', () => {
    const nm = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'node_modules', '@allurereport');
    expect(JSON.parse(readFileSync(join(nm, 'reader', 'package.json'), 'utf8')).version).toBe('3.33.0');
    const src = readFileSync(join(nm, 'reader', 'dist', 'allure2', 'index.js'), 'utf8');
    const read = src.slice(src.indexOf('read: async (visitor, data)'), src.indexOf('const processTestResult'));
    const order = [...read.matchAll(/originalFileName(?:\.endsWith\("([^"]+)"\)| === "([^"]+)")|historyMetadataKeys\[|visitAttachmentFile/g)]
      .map((m) => m[1] ?? m[2] ?? (m[0].startsWith('history') ? 'history' : 'attachment'));
    expect(order).toEqual(['-check.json', '-perf.json', 'performance.json', '-result.json', '-container.json', '-globals.json', 'history', 'executor.json', 'categories.json', 'environment.properties', 'environment.xml', 'attachment']);
  });
});

describe('[F-1285] 실행 중 표시(test.fixme(조건, 이유) · test.skip() · test.fail()) — 선언이 아니라 결과와 대조하지 않는다', () => {
  // Playwright: 첫 인자가 제목 글이 아니고 마지막 인자가 함수(시험 본문)가 아니면 시험 선언이 아니라 실행 중 표시다 — 둘러싼 시험 · describe 의
  // 결과가 skipped(annotations fixme) · 예상 실패로 남을 뿐, 그 호출 위치의 결과는 없다. 대조하면 파일 전체가 ‘실행 사실 없음’으로 빠졌다(P3 G6 2회차 6파일).
  const BODY = "test('[BH-a-1] 본문 fixme', async () => {\n  test.fixme(true, 'P4 배정 화면 필요');\n});";
  const DESC = "test.describe('묶음', () => {\n  test.fixme(true, R_START);\n  test('[BH-a-2] 안', async () => {});\n});";
  const HELPER = "const P3 = (why: string) => test.fixme(true, `F-837 P3 미룸: ${why}`);\ntest('[BH-a-3] 도우미', async () => { P3('x'); });";
  const COND_FN = "test.skip(({ browserName }) => browserName === 'webkit', '웹킷 제외');\ntest('[BH-a-4] 보통', async () => {});";
  const NOARG = "test('[BH-a-5] 인자 없음', async () => { test.fixme(); test.fail(); test.skip(); });";
  const MIXED = "test('[BH-a-6] 본문', async () => { test.fixme(true, '이유'); });\ntest.fixme(t, async () => {});";
  it.each([
    ['시험 본문 안 test.fixme(true, 이유) — 둘러싼 시험 결과만 있어도 실행 사실 있음', BODY, [{ title: '[BH-a-1] 본문 fixme', ...at(BODY, "test('[BH"), expectedStatus: 'skipped', status: 'skipped' }], [F]],
    ['describe 안 test.fixme(true, 변수) — 묶음 안 시험 결과만 있어도 실행 사실 있음', DESC, [{ title: '[BH-a-2] 안', ...at(DESC, "test('[BH"), path: ['묶음'], expectedStatus: 'skipped', status: 'skipped' }], [F]],
    ['도우미 함수 안 test.fixme(true, 템플릿) — 실행 사실 있음', HELPER, [{ title: '[BH-a-3] 도우미', ...at(HELPER, "test('[BH"), expectedStatus: 'skipped', status: 'skipped' }], [F]],
    ['조건 함수 test.skip(({ browserName }) => …, 이유) — 실행 사실 있음', COND_FN, [{ title: '[BH-a-4] 보통', ...at(COND_FN, "test('[BH") }], [F]],
    ['인자 없는 test.fixme() · test.fail() · test.skip() — 실행 사실 있음', NOARG, [{ title: '[BH-a-5] 인자 없음', ...at(NOARG, "test('[BH"), expectedStatus: 'skipped', status: 'skipped' }], [F]],
    ['표시와 변수 제목 선언이 섞이면 선언은 그대로 대조 — 선언 결과가 없으면 실행 사실 없음', MIXED, [{ title: '[BH-a-6] 본문', ...at(MIXED, "test('[BH"), expectedStatus: 'skipped', status: 'skipped' }], []],
    ['표시와 변수 제목 선언이 섞여도 선언 결과가 있으면 실행 사실 있음', MIXED, [{ title: '[BH-a-6] 본문', ...at(MIXED, "test('[BH"), expectedStatus: 'skipped', status: 'skipped' }, { title: '숨김', ...at(MIXED, 'fixme(t,'), expectedStatus: 'skipped', status: 'skipped' }], [F]],
  ])('%s', (_t, src, specs, want) => {
    const results = [pwTree('only.spec.ts', specs as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src as string, F) })]).toEqual(want);
  });

  it('testDecls: 실행 중 표시는 annotation: true, 본문 함수가 있는 선언(제목 글 · 변수 제목)은 표시가 아니다', () => {
    const src = "test.fixme(true, '이유');\ntest.skip(() => true, '이유');\ntest.fail();\ntest.fixme(t, async () => {});\ntest.skip('제목', async ({ page }) => {});\ntest.fixme(t, function () {});\nit.todo('할 일');";
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[1, true], [2, true], [3, true], [4, false], [5, false], [6, false], [7, false]]);
  });

  // TP4009-01: 본문이 함수 참조(변수)인 선언 test.fail(title, body) 는 표시가 아니다 — 불확실하면 대조에 남긴다(관문을 느슨하게 하지 않음)
  const REF_BODY = "const title = '미해결';\nconst body = async () => {};\ntest.fail(title, body);\ntest('[BH-a-7] 보통', async () => {});";
  it('TP4009-01 testDecls: 함수 참조 본문 test.fail(title, body) · 조건만 있는 test.fixme(isMobile) 는 표시가 아니다(대조에 남김)', () => {
    const src = 'test.fail(title, body);\ntest.skip(name, run);\ntest.fail(t, makeBody());';
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[1, false], [2, false], [3, false]]);
  });
  // 수정 2: 글자 패턴이 아니라 구문 트리로 인자 종류를 본다 — 둘째 인자가 함수일 수 있으면(조건식 · 호출 · 함수로 선언된 식별자 · 알 수 없는 식별자) 선언
  it('TP4009-01 testDecls: 둘째 인자가 함수가 될 수 있는 식이면 선언(대조에 남김), 첫 인자만 있거나 이유가 글 · 글 변수면 표시', () => {
    const src = [
      "test.fail(title, 'webkit' === browser ? async () => {} : body);", // 1 조건식 — 함수일 수 있다
      "const run = async () => {};\ntest.fixme(name, run);", // 3 함수로 선언된 식별자
      'function go() {}\ntest.skip(name, go);', // 5 함수 선언
      'test.fixme(name, IMPORTED);', // 6 이 파일에서 선언을 못 찾음 — 판단 불가 → 선언
      "const WHY = '이유';\ntest.fixme(isMobile, WHY);", // 8 글 변수 — 이유
      'test.fixme(isMobile);', // 9 조건 하나 — Playwright 는 둘째 인자 함수 없이 선언하지 않는다
      'test.fail(title, { tag: "@x" }, body);', // 10 (제목, 세부, 본문)
    ].join('\n');
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[1, false], [3, false], [5, false], [6, false], [8, true], [9, true], [10, false]]);
  });
  // F-1296 · TP4009-05: 재할당할 수 있는 바인딩(let · var · 매개변수)은 초기값이 글이어도 함수가 될 수 있다 — 선언으로 남긴다. const 글 변수만 이유로 본다
  it('TP4009-05 testDecls: let 변수를 함수로 재할당한 test.fail(title, body)는 선언, const 글 이유는 표시', () => {
    const src = [
      "const title = '미해결';", // 1
      "let body: string | (() => Promise<void>) = '';", // 2
      'body = async () => {};', // 3
      'test.fail(title, body);', // 4 재할당된 let — 함수일 수 있다 → 선언
      "var WHY2 = '이유';", // 5
      'test.fixme(isMobile, WHY2);', // 6 var — 재할당될 수 있다 → 선언
      "const WHY = '이유';", // 7
      'test.fixme(isMobile, WHY);', // 8 const 글 — 이유(표시)
    ].join('\n');
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[4, false], [6, false], [8, true]]);
  });
  const COND_BODY = "test.fail(title, 'webkit' === browser ? async () => {} : body);\ntest('[BH-a-9] 보통', async () => {});";
  it('TP4009-01 test.fail(title, 조건식 본문) 결과만 빠지면 실행 사실 없음 → ‘제목 확인 불가’로 막는다', () => {
    const decls = testDecls(COND_BODY, F);
    const results = [pwTree('only.spec.ts', [{ title: '[BH-a-9] 보통', ...at(COND_BODY, "test('[BH") }] as Spec[])];
    expect([...runFactFiles({ results, base, decls })]).toEqual([]);
    const out = untaggedNonPassing({ results, decls, ids: new Set<string>(), base });
    expect(out.map((x: { status: string }) => x.status)).toContain('unknown-title');
  });
  // TP4009-04: 이유 변수가 있는 블록 본문 조건 콜백은 표시다 — 조건이 거짓이라 정상 결과만 있어도 실행 사실로 인정
  const BLOCK_COND = "const REASON = '웹킷 제외';\ntest.skip(({ browserName }) => { return browserName === 'webkit'; }, REASON);\ntest('[BH-a-10] 보통', async () => {});";
  it('TP4009-04 블록 본문 조건 콜백 + 이유 변수 test.skip(({ browserName }) => { … }, REASON) 는 표시 — 정상 결과만 있어도 실행 사실 있음', () => {
    const decls = testDecls(BLOCK_COND, F);
    expect(decls.filter((x: { annotation?: boolean }) => x.annotation).map((x: { line: number }) => x.line)).toEqual([2]);
    const results = [pwTree('only.spec.ts', [{ title: '[BH-a-10] 보통', ...at(BLOCK_COND, "test('[BH") }] as Spec[])];
    expect([...runFactFiles({ results, base, decls })]).toEqual([F]);
    expect(untaggedNonPassing({ results, decls, ids: new Set<string>(), base })).toEqual([]);
  });
  it('TP4009-04 이유가 import 한 변수여도 첫 인자가 함수 · 불리언이면 표시(제목일 수 없다)', () => {
    const src = 'test.skip(({ browserName }) => { return browserName === "webkit"; }, REASON);\ntest.fixme(true, R_START);\ntest.skip(function () { return true; }, WHY);';
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[1, true], [2, true], [3, true]]);
  });
  it('TP4009-01 test.fail(title, body) 결과만 빠지면 실행 사실 없음 → 정적 보조가 ‘제목 확인 불가’로 막는다', () => {
    const decls = testDecls(REF_BODY, F);
    const results = [pwTree('only.spec.ts', [{ title: '[BH-a-7] 보통', ...at(REF_BODY, "test('[BH") }] as Spec[])];
    expect([...runFactFiles({ results, base, decls })]).toEqual([]);
    const out = untaggedNonPassing({ results, decls, ids: new Set<string>(), base });
    expect(out.map((x: { status: string }) => x.status)).toContain('unknown-title');
  });
  it('TP4009-01 test.fail(title, body) 결과가 있으면 실행 사실 있음', () => {
    const results = [pwTree('only.spec.ts', [
      { title: '[BH-a-7] 보통', ...at(REF_BODY, "test('[BH") },
      { title: '미해결', ...at(REF_BODY, 'fail(title'), expectedStatus: 'failed', status: 'failed' },
    ] as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(REF_BODY, F) })]).toEqual([F]);
  });
  // TP4009-02: 이유를 생략한 조건 함수 test.skip(({ browserName }) => …) 는 표시다(인자 하나짜리 식 본문 화살표 함수는 시험 본문이 아니다)
  it('TP4009-02 이유 없는 조건 함수 test.skip(({ browserName }) => …) 는 표시 — 실행 사실 있음', () => {
    const src = "test.skip(({ browserName }) => browserName === 'webkit');\ntest('[BH-a-8] 보통', async () => {});";
    expect(testDecls(src, F).filter((x: { annotation?: boolean }) => x.annotation).length).toBe(1);
    const results = [pwTree('only.spec.ts', [{ title: '[BH-a-8] 보통', ...at(src, "test('[BH") }] as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src, F) })]).toEqual([F]);
  });
  // 수정 2(TP4009-04): Playwright 는 함수 하나만 받은 호출을 시험으로 선언하지 않는다(조건 콜백) — 블록 본문 · async 여도 표시
  it('TP4009-02 · 04 함수 하나만 있는 호출(블록 본문 · async 포함)은 조건 콜백 표시, (글 제목, 함수) 는 선언', () => {
    const src = 'test.skip(async ({ page }) => { await page.goto("/"); });\ntest.fixme(({ page }) => { page; });\ntest.fixme(`제목`, ({ page }) => { page; });';
    const d = testDecls(src, F).map((x: { line: number; annotation?: boolean }) => [x.line, x.annotation === true]);
    expect(d).toEqual([[1, true], [2, true], [3, false]]);
  });

  it('실행 사실이 없는 파일의 정적 보조: 실행 중 test.fail() 표시는 그대로 ‘제목 확인 불가’로 막는다(약해지지 않음)', () => {
    const out = untaggedNonPassing({ results: [], decls: testDecls('test.fail();', F), ids: new Set<string>(), base });
    expect(out.map((x: { status: string }) => x.status)).toEqual(['unknown-title']);
  });
});
