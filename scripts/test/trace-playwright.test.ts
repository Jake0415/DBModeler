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
import { runFactFiles, testDecls, untaggedNonPassing } from '../trace-lib.mjs';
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

  it('폴더: *-result.json · *-container.json 만 고쳐 쓰고 다시 돌려도 같다 · 첨부 파일 자체는 건드리지 않는다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'allure-trace-'));
    try {
      writeFileSync(join(dir, 'u1-result.json'), JSON.stringify(result()));
      writeFileSync(join(dir, 'u2-container.json'), JSON.stringify({ befores: [{ attachments: [{ name: 'trace', source: 'e.zip', type: PW_TRACE_TYPE }] }] }));
      // 시험 · 단계 이름에 형식 글이 들어 있어도(allure-vitest 가 expect 단계를 남김) 첨부가 아니면 남은 것으로 세지 않는다
      writeFileSync(join(dir, 'u3-result.json'), JSON.stringify({ name: 'vitest', steps: [{ name: `expect("${PW_TRACE_TYPE}")`, attachments: [] }], attachments: [] }));
      writeFileSync(join(dir, 'a-attachment.zip'), PW_TRACE_TYPE);
      writeFileSync(join(dir, 'broken-result.json'), '{깨짐');
      const r = neutralizeTraceDir(dir);
      expect(r).toEqual({ files: 2, attachments: 4, remaining: 0, unreadable: ['broken-result.json'], remainingFiles: [] });
      expect(JSON.parse(readFileSync(join(dir, 'u1-result.json'), 'utf8')).attachments[0].type).toBe('application/zip');
      expect(readFileSync(join(dir, 'a-attachment.zip'), 'utf8')).toBe(PW_TRACE_TYPE);
      expect(neutralizeTraceDir(dir)).toEqual({ files: 0, attachments: 0, remaining: 0, unreadable: ['broken-result.json'], remainingFiles: [] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('폴더가 없으면 아무것도 하지 않는다', () => {
    expect(neutralizeTraceDir(join(tmpdir(), 'no-such-allure-dir-t-p1-11c'))).toEqual({ files: 0, attachments: 0, remaining: 0, unreadable: [], remainingFiles: [] });
  });
});

describe('[TP111C-02] Allure 가 읽는 결과 파일 전부 — -globals.json 의 전역 trace 첨부 포함', () => {
  const withDir = (fn: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), 'allure-trace-g-'));
    try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };

  it('[TP111C-02] -globals.json 의 trace 첨부를 일반 zip 으로 바꾸고 test:report 관문을 통과한다', () => withDir((dir) => {
    writeFileSync(join(dir, 'g1-globals.json'), JSON.stringify({ attachments: [{ name: 'trace', source: 'g-attachment.zip', type: PW_TRACE_TYPE, timestamp: 1 }], errors: [] }));
    const { fix, problem } = traceGate(dir);
    expect(fix).toMatchObject({ files: 1, attachments: 1, remaining: 0 });
    expect(problem).toBeNull();
    expect(JSON.parse(readFileSync(join(dir, 'g1-globals.json'), 'utf8')).attachments[0]).toEqual({ name: 'trace', source: 'g-attachment.zip', type: 'application/zip', timestamp: 1 });
  }));

  it.each([
    ['읽지 못하는 -globals.json 에 trace 형식', 'g2-globals.json', `{"attachments":[{"type":"${PW_TRACE_TYPE}"`],
    ['allure1 -testsuite.xml', 'x-testsuite.xml', `<attachment title="trace" source="a.zip" type="${PW_TRACE_TYPE}"/>`],
    ['cucumber 메시지(.ndjson)', 'm.ndjson', `{"attachment":{"mediaType":"${PW_TRACE_TYPE}"}}`],
    ['cucumber JSON(그 밖 .json)', 'cucumber.json', `[{"elements":[{"steps":[{"embeddings":[{"mime_type":"${PW_TRACE_TYPE}"}]}]}]}]`],
  ])('[TP111C-02] %s 처럼 고칠 수 없는 파일에 trace 형식이 남으면 test:report 관문이 실패한다', (_t, name, body) => withDir((dir) => {
    writeFileSync(join(dir, name), body);
    const { fix, problem } = traceGate(dir);
    expect(fix.remaining).toBe(1);
    expect(fix.remainingFiles).toEqual([name]);
    expect(problem).toMatch(new RegExp(`남았다\\(파일 1개: ${name.replace(/\./g, '\\.')}`));
  }));

  it('[TP111C-02] 첨부 파일 내용 · .tmp(Allure 가 읽지 않음)는 보지 않는다 — 형식 글이 있어도 남음 아님', () => withDir((dir) => {
    writeFileSync(join(dir, 'a-attachment.zip'), PW_TRACE_TYPE);
    writeFileSync(join(dir, 'b-attachment'), PW_TRACE_TYPE);
    writeFileSync(join(dir, 'c-result.json.tmp'), PW_TRACE_TYPE);
    expect(traceGate(dir).problem).toBeNull();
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
    // allure2 에서 첨부 형식({ type, source })을 담는 JSON 은 모두 고쳐 쓰고, 나머지 읽는 파일은 형식 글 검사(text) — 빠지는 종류 없음
    for (const sfx of suffixes) expect(allureFileKind(`u${sfx}`)).not.toBe('skip');
    for (const n of names) expect(allureFileKind(n)).toBe('text');
    expect(['-result.json', '-container.json', '-globals.json', '-check.json'].map((s) => allureFileKind(`u${s}`))).toEqual(['allure2', 'allure2', 'allure2', 'allure2']);
    for (const n of ['x-testsuite.xml', 'junit.xml', 'm.jsonl', 'm.ndjson', 'cucumber.json', 'history.json', 'readme.txt']) expect(allureFileKind(n)).toBe('text');
  });
});
