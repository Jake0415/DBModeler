// T-P1-11c — trace:test 의 Playwright 실행(F-078 · F-069 · Allure Playwright 보고기)
// F-078: `.only` 거짓 통과 막기 — ① 명령에서도 --forbid-only ② 결과 JSON 이 있어도 러너 종료 코드 ≠ 0 이면 실패(T-P0-01 규칙)
//        ③ 같은 파일의 test.fail 이 결과에서 빠지면 그 파일을 '실행 사실 있음'으로 세지 않는다(정적 보조가 실패로 잡는다)
// F-069: Allure Awesome 이 Playwright trace 첨부(형식 application/vnd.allure.playwright-trace)에만 trace.playwright.dev 열기 버튼을 단다 —
//        결과의 trace 첨부 형식을 일반 zip 으로 바꿔 버튼을 없애고 내려받기(로컬)는 남긴다.
// 실제 Playwright 를 띄우지 않는다(재귀 실행 금지) — 판정 · 변환 함수만 직접 부른다. 실제 확인은 작업 보고의 실행 발췌.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { playwrightRun, runnerVerdict } from '../trace-runner.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { runFactFiles, testDecls, untaggedNonPassing } from '../trace-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { neutralizeTraceDir, neutralizeTraceTypes, PW_TRACE_TYPE, traceTypeCount } from '../allure-trace-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { playwrightReporters } from '../playwright-reporters.mjs';

const base = 'C:/repo';
type Spec = { title: string; line: number; expectedStatus?: string; status?: string };
const pw = (file: string, specs: Spec[]) => ({
  name: 'playwright.json',
  json: {
    config: { rootDir: join(base, 'e2e') },
    suites: [{ title: file, specs: specs.map((s) => ({ title: s.title, file, line: s.line, column: 3, tests: [{ expectedStatus: s.expectedStatus ?? 'passed', results: [{ status: s.status ?? 'passed' }], annotations: [] }] })) }],
  },
});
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
    const results = [pw('only.spec.ts', [{ title: '하나만', line: 2 }])];
    expect([...runFactFiles({ results, base, decls })]).toEqual([]);
    const out = untaggedNonPassing({ results, decls, ids, base });
    expect(out.map((x: { title: string; status: string }) => [x.title, x.status])).toContainEqual(['알려진 버그', 'expected-fail']);
  });

  it.each([
    ['test.fail 이 결과에 있으면(줄 일치) 실행 사실 있음', [{ title: '알려진 버그', line: 3, expectedStatus: 'failed', status: 'failed' }, { title: '보통', line: 4 }], "test.fail('알려진 버그', async () => {});\ntest('보통', async () => {});", [F]],
    ['보통 시험만 있는 파일은 그대로 실행 사실 있음', [{ title: '보통', line: 1 }], "test('보통', async () => {});", [F]],
    ['test.fail 이 빠지면 실행 사실 없음(정적 선언과 결과 대조)', [{ title: '보통', line: 2 }], "test.fail('알려진 버그', async () => {});\ntest('보통', async () => {});", []],
    ['.only 가 있는 파일은 결과가 모두 있어도 실행 사실 없음(부분 실행)', [{ title: '하나만', line: 1 }, { title: '보통', line: 2 }], "test.only('하나만', async () => {});\ntest('보통', async () => {});", []],
    ['제목을 정적으로 알 수 없는 test.fail 은 줄로 대조 — 있으면 실행 사실 있음', [{ title: '동적', line: 1, expectedStatus: 'failed', status: 'failed' }], "test.fail(name, async () => {});", [F]],
    ['제목을 정적으로 알 수 없는 test.fail 이 빠지면 실행 사실 없음', [{ title: '보통', line: 2 }], "test.fail(name, async () => {});\ntest('보통', async () => {});", []],
  ])('%s', (_t, specs, src, want) => {
    const results = [pw('only.spec.ts', specs as Spec[])];
    expect([...runFactFiles({ results, base, decls: testDecls(src as string, F) })]).toEqual(want);
  });

  it('선언을 넘기지 않으면 예전과 같다(결과의 파일 = 실행 사실)', () => {
    const results = [pw('only.spec.ts', [{ title: '하나만', line: 2 }])];
    expect([...runFactFiles({ results, base })]).toEqual([F]);
  });

  it('vitest 실행 사실(리포터 기록)은 선언과 대조하지 않는다 — 기록에 모든 시험의 mode · fails 가 있다', () => {
    const tasks = { modules: [{ file: 'packages/a/test/a.test.ts' }], tests: [] };
    const d = testDecls("it.fails('x', () => {});", 'packages/a/test/a.test.ts');
    expect([...runFactFiles({ tasks, base, decls: d })]).toEqual(['packages/a/test/a.test.ts']);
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
      expect(r).toEqual({ files: 2, attachments: 4, remaining: 0, unreadable: ['broken-result.json'] });
      expect(JSON.parse(readFileSync(join(dir, 'u1-result.json'), 'utf8')).attachments[0].type).toBe('application/zip');
      expect(readFileSync(join(dir, 'a-attachment.zip'), 'utf8')).toBe(PW_TRACE_TYPE);
      expect(neutralizeTraceDir(dir)).toEqual({ files: 0, attachments: 0, remaining: 0, unreadable: ['broken-result.json'] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('폴더가 없으면 아무것도 하지 않는다', () => {
    expect(neutralizeTraceDir(join(tmpdir(), 'no-such-allure-dir-t-p1-11c'))).toEqual({ files: 0, attachments: 0, remaining: 0, unreadable: [] });
  });
});
