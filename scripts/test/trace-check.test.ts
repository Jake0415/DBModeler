// T-P0-03 — trace:check 판정: 태그 없는 시험의 실패 · 건너뜀 · 예상된 실패 · 관문의 승인 대기 · 근거 없는 제외 · 목업 장치 제외 목록
// 수정 1: 제목을 정적으로 알 수 없는 예상된 실패 선언(TP003-01) · 관문 판정 한 함수(TP003-02)
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { exemptStatus, gateVerdict, mockupExemptRows, scanTestFiles, testDecls, untaggedNonPassing } from '../trace-lib.mjs';

const base = join(process.cwd(), '__repo__');
const ids = new Set(['BH-home-001', 'MS-home-1']);

/** vitest JSON 보고 형식 — testResults[].name(절대 경로) · assertionResults[].title · status */
const vitest = (file: string, tests: Array<[string, string]>, fileStatus = 'passed', message = '') => ({
  name: 'vitest.json',
  json: { testResults: [{ name: join(base, file), status: fileStatus, message, assertionResults: tests.map(([title, status]) => ({ title, status })) }] },
});
type PwTest = { title: string; expectedStatus?: string; results?: Array<{ status: string }>; annotations?: Array<{ type: string }> };
/** Playwright JSON 보고 형식 — suites[].specs[](title · file: rootDir 기준) · tests[](expectedStatus · results · annotations) */
const playwright = (file: string, tests: PwTest[]) => ({
  name: 'playwright.json',
  json: {
    config: { rootDir: join(base, 'e2e') },
    suites: [{ title: file, suites: [{ title: '묶음', specs: tests.map((t) => ({ title: t.title, file, tests: [{ expectedStatus: t.expectedStatus ?? 'passed', results: t.results ?? [], annotations: t.annotations ?? [] }] })) }] }],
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

  it('vitest it.fails 는 JSON 에서 passed 로 보이므로 정적 선언(fails · fail)으로 예상된 실패를 잡는다', () => {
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
      { file: 'packages/a/test/a.test.ts', line: 2, title: '[BH-home-001] 제목', mods: [], dynamic: false, head: "it('[BH-home-001] 제목'" },
      { file: 'packages/a/test/a.test.ts', line: 3, title: '건너뜀', mods: ['skip'], dynamic: false, head: 'test.skip("건너뜀"' },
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

describe('실제 수집 경로 — 시험 파일 → scanTestFiles → untaggedNonPassing (TP003-01 회귀)', () => {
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
