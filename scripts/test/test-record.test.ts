// T-P0-05 — 시험 결과 기록(scripts/test-record-lib.mjs): 요약 만들기 · 이름 규칙 · 같은 이름 실패 · 목록 정렬 · 비밀 값 가리기 · [ID] 뽑기 · meta 처리
// 기준: docs/impl/03-test-plan.md §6-1. 실제 vitest · Allure 를 띄우지 않는다(재귀 실행 금지) — 순수 함수와 임시 폴더 쓰기만.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  allureConfig,
  buildSummary,
  externalRefs,
  formatStamp,
  parseRecordArgs,
  pickLatestRun,
  playwrightOutcome,
  redact,
  renderIndex,
  renderSummaryMd,
  secretValuesFromEnv,
  stripAnalytics,
  summaryBaseName,
  traceIds,
  vitestOutcome,
  writeNewFile,
  // @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
} from '../test-record-lib.mjs';

const ROOT = 'C:/repo';
const meta = (over: Record<string, unknown> = {}) => ({
  state: 'done',
  at: '2026-12-02T06:30:00.000Z',
  finishedAt: '2026-12-02T06:30:42.500Z',
  commit: 'abc1234def5678',
  dirty: false,
  inputsHash: 'h-123',
  changedDuringRun: false,
  runners: { vitest: 0 },
  runnerResults: { vitest: true },
  runnersOk: true,
  ...over,
});
const assertion = (title: string, status: string, ancestors: string[] = ['묶음'], failureMessages: string[] = []) => ({
  ancestorTitles: ancestors, fullName: [...ancestors, title].join(' '), status, title, failureMessages,
});
const vitestJson = (files: Array<{ name: string; status?: string; message?: string; tests: unknown[] }>) => ({
  testResults: files.map((f) => ({ name: f.name, status: f.status ?? 'passed', message: f.message ?? '', assertionResults: f.tests })),
});
const args = { task: 'T-P0-05', phase: null, gate: 'G1', round: '처음', model: 'claude-opus-5-5 · high' };

describe('parseRecordArgs — test:record 인자', () => {
  it('작업 · 관문 · 회차 · 모델을 읽는다', () => {
    expect(parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1', '--round', '처음', '--model', 'opus'])).toEqual({
      index: false, task: 'T-P0-05', phase: null, gate: 'G1', round: '처음', model: 'opus',
    });
  });
  it('--model 이 없으면 빈 값', () => {
    expect(parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1', '--round', '2']).model).toBe('');
  });
  it('--index 만 주면 목록 만들기', () => {
    expect(parseRecordArgs(['--index'])).toEqual({ index: true });
  });
  it('작업 대신 단계(--phase)로 G6 기록', () => {
    const a = parseRecordArgs(['--phase', 'P1', '--gate', 'G6', '--round', '처음']);
    expect(a.task).toBeNull();
    expect(a.phase).toBe('P1');
  });
  it('관문이 G1 · G5 · G6 밖이면 거부', () => {
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G2', '--round', '처음'])).toThrow(/관문/);
  });
  it('관문이 없으면 거부', () => {
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--round', '처음'])).toThrow(/관문/);
  });
  it('회차가 처음 · 숫자가 아니면 거부(0 도 거부)', () => {
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1', '--round', 'x'])).toThrow(/회차/);
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1', '--round', '0'])).toThrow(/회차/);
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1'])).toThrow(/회차/);
  });
  it('작업도 단계도 없으면 거부 · 둘 다 주어도 거부', () => {
    expect(() => parseRecordArgs(['--gate', 'G1', '--round', '처음'])).toThrow(/--task|--phase/);
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--phase', 'P1', '--gate', 'G6', '--round', '처음'])).toThrow(/--task|--phase/);
  });
  it('작업 ID · 단계 형식이 틀리면 거부(파일 이름에 쓰이므로 경로 문자 금지)', () => {
    expect(() => parseRecordArgs(['--task', '../x', '--gate', 'G1', '--round', '처음'])).toThrow(/작업 ID/);
    expect(() => parseRecordArgs(['--phase', 'P9', '--gate', 'G6', '--round', '처음'])).toThrow(/단계/);
  });
  it('값 없는 인자는 거부', () => {
    expect(() => parseRecordArgs(['--task', '--gate', 'G1', '--round', '처음'])).toThrow(/--task/);
  });
  it('모르는 인자는 거부', () => {
    expect(() => parseRecordArgs(['--task', 'T-P0-05', '--gate', 'G1', '--round', '처음', '--force'])).toThrow(/--force/);
  });
});

describe('이름 규칙 — <YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>', () => {
  it('시각은 로컬 시각 YYYYMMDD-HHmm(두 자리 채움)', () => {
    expect(formatStamp(new Date(2026, 0, 3, 4, 5))).toBe('20260103-0405');
  });
  it('작업 ID · 처음', () => {
    expect(summaryBaseName({ date: new Date(2026, 11, 2, 15, 30), task: 'T-P0-05', gate: 'G1', round: '처음' })).toBe('20261202-1530_T-P0-05_처음');
  });
  it('단계-관문 · 수정 회차는 수정n', () => {
    expect(summaryBaseName({ date: new Date(2026, 11, 2, 23, 59), task: null, phase: 'P1', gate: 'G6', round: '3' })).toBe('20261202-2359_P1-G6_수정3');
  });
});

describe('writeNewFile — 새 파일만(같은 이름이 있으면 실패)', () => {
  let dir = '';
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  it('없으면 만든다 · 있으면 덮어쓰지 않고 실패', () => {
    dir = mkdtempSync(join(tmpdir(), 'neodb-rec-'));
    const p = join(dir, 'a.json');
    writeNewFile(p, '첫째');
    expect(() => writeNewFile(p, '둘째')).toThrow(/이미 있/);
    expect(readFileSync(p, 'utf8')).toBe('첫째');
  });
});

describe('traceIds — 실패 시험 제목의 [ID] 추적 태그', () => {
  it('여러 태그를 순서대로 · 중복 없이', () => {
    expect(traceIds('[BH-approvals-012][R-02] 자기 승인 [R-02]')).toEqual(['BH-approvals-012', 'R-02']);
  });
  it('MS · 점이 든 ID', () => {
    expect(traceIds('[MS-erd.panel-01] 패널')).toEqual(['MS-erd.panel-01']);
  });
  it('태그 모양이 아니면 뽑지 않는다(소문자 시작 · 하이픈 없음 · 빈 괄호)', () => {
    expect(traceIds('[abc-1] [ID] [] 배열[0] 제목')).toEqual([]);
  });
});

describe('redact — 비밀 값 가리기', () => {
  const secrets = ['S3cret!pw'];
  it('.env 의 TEST_PASSWORD 값', () => {
    expect(redact('login tadm / S3cret!pw 실패', secrets)).toBe('login tadm / *** 실패');
  });
  it('password= · password: · "password":"…"', () => {
    expect(redact('url?user=tadm&password=abc123&x=1', [])).toBe('url?user=tadm&password=***&x=1');
    expect(redact('Password: hunter2', [])).toBe('Password: ***');
    expect(redact('{"password":"hunter2","id":"tadm"}', [])).toBe('{"password":"***","id":"tadm"}');
  });
  it('Bearer 토큰', () => {
    expect(redact('Authorization: Bearer eyJhbGciOi.abc-def_g', [])).toBe('Authorization: Bearer ***');
  });
  it('Set-Cookie · Cookie 헤더 값(줄 끝까지)', () => {
    expect(redact('Set-Cookie: sid=abc; HttpOnly\n다음 줄', [])).toBe('Set-Cookie: ***\n다음 줄');
    expect(redact('cookie: sid=zzz', [])).toBe('cookie: ***');
  });
  it('이메일 형식', () => {
    expect(redact('사용자 hong.gildong+x@corp.example.co.kr 없음', [])).toBe('사용자 [이메일] 없음');
  });
  it('URL 안의 계정:비밀번호', () => {
    expect(redact('postgres://neodb:pw1234@localhost:5432/db', [])).toBe('postgres://***@localhost:5432/db');
  });
  it('시험 계정 이름(tadm 등)은 남긴다 · 비밀 없는 글은 그대로', () => {
    expect(redact('[R-01] tadm 로그인 → 403', ['S3cret!pw'])).toBe('[R-01] tadm 로그인 → 403');
  });
  it('정규식 특수 문자가 든 비밀 값도 글자 그대로 가린다', () => {
    expect(redact('a.b*c 와 aXbbc', ['a.b*c'])).toBe('*** 와 aXbbc');
  });
});

describe('secretValuesFromEnv — .env 에서 가릴 값', () => {
  it('PASSWORD · SECRET · TOKEN · KEY 이름의 값(따옴표 벗김), 짧은 값 · 주석 제외', () => {
    const env = ['# 주석', 'TEST_PASSWORD="S3cret!pw"', 'SESSION_SECRET=abcdefgh', 'API_PORT=3001', 'GH_TOKEN=', 'X_KEY=ab', "JWT_KEY='k3y-value'"].join('\n');
    expect(secretValuesFromEnv(env).sort()).toEqual(['S3cret!pw', 'abcdefgh', 'k3y-value'].sort());
  });
  it('.env 가 없으면(빈 글) 빈 목록', () => {
    expect(secretValuesFromEnv('')).toEqual([]);
  });
});

describe('vitestOutcome — vitest 결과 JSON 세기', () => {
  it('통과 · 실패 · 건너뜀(skip · pending · disabled) · 미실행(todo)을 센다', () => {
    const o = vitestOutcome(vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [
      assertion('가', 'passed'), assertion('[R-01] 나', 'failed', ['묶음'], ['AssertionError: expected 1 to be 2\n    at C:/Users/x/a.test.ts:3']),
      assertion('다', 'skipped'), assertion('라', 'pending'), assertion('마', 'todo'), assertion('바', 'disabled'),
    ] }]), ROOT);
    expect(o).toMatchObject({ passed: 1, failed: 1, skipped: 3, notRun: 1 });
    expect(o.failures).toEqual([{ title: '묶음 › [R-01] 나', ids: ['R-01'], file: 'a.test.ts', message: 'AssertionError: expected 1 to be 2' }]);
  });
  it('불러오지 못한 시험 파일(시험 0 · 파일 실패)도 실패 1 로 센다', () => {
    const o = vitestOutcome(vitestJson([{ name: `${ROOT}/scripts/test/b.test.ts`, status: 'failed', message: 'Failed to load url ./x', tests: [] }]), ROOT);
    expect(o.failed).toBe(1);
    expect(o.failures[0]).toMatchObject({ title: '(시험 파일 실패) scripts/test/b.test.ts', ids: [], message: 'Failed to load url ./x' });
  });
  it('[ID] 는 시험 제목에서만 뽑는다(describe 제목의 ID 는 세지 않음)', () => {
    const o = vitestOutcome(vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [assertion('제목', 'failed', ['[BH-x-1] 묶음'])] }]), ROOT);
    expect(o.failures[0].ids).toEqual([]);
  });
  it('빈 결과(시험 0)', () => {
    expect(vitestOutcome({ testResults: [] }, ROOT)).toMatchObject({ passed: 0, failed: 0, skipped: 0, notRun: 0, failures: [] });
  });
  it('모양이 틀린 JSON 은 거부', () => {
    expect(() => vitestOutcome({}, ROOT)).toThrow(/vitest/);
  });
});

describe('playwrightOutcome — Playwright 결과 JSON 세기(T-P1-11 대비)', () => {
  const pw = {
    suites: [{ title: 'a.spec.ts', file: 'e2e/a.spec.ts', specs: [], suites: [{ title: '로그인', specs: [
      { title: '[S-01] 통과', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'expected', results: [{ status: 'passed' }] }] },
      { title: '[S-02] 실패', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'unexpected', results: [{ status: 'failed', error: { message: 'expect(locator).toBeVisible() failed\nCall log' } }] }] },
      { title: '불안정', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'flaky', results: [{ status: 'failed' }, { status: 'passed' }] }] },
      { title: '건너뜀', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'skipped', status: 'skipped', results: [{ status: 'skipped' }] }] },
      { title: 'test.fail', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'failed', status: 'expected', results: [{ status: 'failed' }] }] },
      { title: '끊김', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'unexpected', results: [{ status: 'interrupted' }] }] },
    ] }] }],
  };
  it('expected · flaky = 통과, unexpected = 실패, skipped · test.fail = 건너뜀, interrupted = 미실행', () => {
    const o = playwrightOutcome(pw);
    expect(o).toMatchObject({ passed: 2, failed: 1, skipped: 2, notRun: 1 });
    expect(o.failures).toEqual([{ title: '로그인 › [S-02] 실패', ids: ['S-02'], file: 'e2e/a.spec.ts', message: 'expect(locator).toBeVisible() failed' }]);
  });
  it('모양이 틀린 JSON 은 거부', () => {
    expect(() => playwrightOutcome({ stats: {} })).toThrow(/Playwright/);
  });
});

describe('pickLatestRun — 가장 최근 실행 폴더', () => {
  it('ISO 시각 이름 중 가장 늦은 것', () => {
    expect(pickLatestRun(['2026-12-01T10-00-00-000Z', '2026-12-02T01-00-00-000Z', '2026-11-30T23-59-59-999Z'])).toBe('2026-12-02T01-00-00-000Z');
  });
  it('시각 모양이 아닌 이름은 무시 · 없으면 null', () => {
    expect(pickLatestRun(['tmp', '.DS_Store'])).toBeNull();
    expect(pickLatestRun([])).toBeNull();
  });
});

describe('buildSummary — 실행 요약', () => {
  const okVitest = vitestJson([{ name: `${ROOT}/a.test.ts`, tests: [assertion('가', 'passed'), assertion('나', 'passed')] }]);
  const build = (over: Record<string, unknown> = {}) => buildSummary({ runId: '2026-12-02T06-30-00-000Z', meta: meta(), results: { vitest: okVitest }, args, secrets: [], root: ROOT, ...over });

  it('깨끗한 통과 실행 — 필드 전부 · 판정 통과', () => {
    const s = build();
    expect(s).toMatchObject({
      schema: 1, run: '2026-12-02T06-30-00-000Z', at: '2026-12-02T06:30:00.000Z', finishedAt: '2026-12-02T06:30:42.500Z', durationSec: 42.5,
      commit: 'abc1234def5678', dirty: false, changedDuringRun: false, inputsHash: 'h-123',
      gate: 'G1', task: 'T-P0-05', phase: null, round: '처음', model: 'claude-opus-5-5 · high',
      runners: { vitest: { exitCode: 0, result: true, passed: 2, failed: 0, skipped: 0, notRun: 0 } },
      totals: { passed: 2, failed: 0, skipped: 0, notRun: 0 }, failures: [], problems: [], verdict: '통과',
    });
  });
  it('러너 종료 코드 ≠ 0 · 실패 시험이 있으면 기록은 하되 판정 실패 · 실패 제목과 ID', () => {
    const v = vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [assertion('[R-07] 막힘', 'failed', ['묶음'], ['Error: boom'])] }]);
    const s = build({ meta: meta({ runners: { vitest: 1 }, runnersOk: false }), results: { vitest: v } });
    expect(s.verdict).toBe('실패');
    expect(s.runners.vitest.exitCode).toBe(1);
    expect(s.failures).toEqual([{ runner: 'vitest', title: '묶음 › [R-07] 막힘', ids: ['R-07'], file: 'a.test.ts', message: 'Error: boom' }]);
    expect(s.problems).toContain('러너 실패 — vitest 종료 코드 1');
    expect(s.problems).toContain('실패 시험 1');
  });
  it('결과 파일이 없으면 그 러너는 미실행(수 = null) · 판정 실패', () => {
    const s = build({ meta: meta({ runnerResults: { vitest: false }, runnersOk: false }), results: { vitest: null } });
    expect(s.runners.vitest).toEqual({ exitCode: 0, result: false, passed: null, failed: null, skipped: null, notRun: null });
    expect(s.problems).toContain('vitest 결과 없음 — 미실행');
    expect(s.verdict).toBe('실패');
  });
  it('러너를 띄우지 못함(-1)', () => {
    const s = build({ meta: meta({ runners: { vitest: -1 }, runnerResults: { vitest: false }, runnersOk: false }), results: { vitest: null } });
    expect(s.runners.vitest.exitCode).toBe(-1);
    expect(s.problems).toContain('러너 실패 — vitest 실행 실패(종료 코드 -1)');
  });
  it('결과 JSON 이 깨졌으면(읽기 오류) 미실행으로 · 판정 실패', () => {
    const s = build({ results: { vitest: new Error('Unexpected end of JSON input') } });
    expect(s.runners.vitest.passed).toBeNull();
    expect(s.problems.some((p: string) => p.startsWith('vitest 결과 읽기 실패'))).toBe(true);
  });
  it('예전 meta(runners 없음)는 기록하되 문제로 남긴다', () => {
    const { runners: _r, runnerResults: _rr, runnersOk: _ok, ...old } = meta();
    const s = build({ meta: old });
    expect(s.problems).toContain('최근 실행에 러너 종료 코드 기록(runners)이 없다');
    expect(s.verdict).toBe('실패');
  });
  it('건너뜀 · 미실행이 있거나 dirty · changedDuringRun 이면 판정 실패', () => {
    const v = vitestJson([{ name: `${ROOT}/a.test.ts`, tests: [assertion('가', 'passed'), assertion('나', 'skipped'), assertion('다', 'todo')] }]);
    const s = build({ meta: meta({ dirty: true, changedDuringRun: true }), results: { vitest: v } });
    expect(s.problems).toEqual(expect.arrayContaining(['건너뛴 시험 1', '미실행 시험 1', '작업 트리에 커밋하지 않은 변경(dirty)', '실행 중 입력 · 커밋 변경(changedDuringRun)']));
    expect(s.verdict).toBe('실패');
  });
  it('Playwright 결과도 러너별로 · 합계에 더한다', () => {
    const pw = { suites: [{ title: 'f', specs: [{ title: '[S-1] x', file: 'e2e/f.spec.ts', tests: [{ expectedStatus: 'passed', status: 'expected', results: [] }] }] }] };
    const s = build({ meta: meta({ runners: { vitest: 0, playwright: 0 }, runnerResults: { vitest: true, playwright: true } }), results: { vitest: okVitest, playwright: pw } });
    expect(s.runners.playwright).toMatchObject({ exitCode: 0, passed: 1 });
    expect(s.totals.passed).toBe(3);
  });
  it('실패 제목 · 메시지의 비밀 값을 가린다(첨부 · 스택은 넣지 않음)', () => {
    const v = vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [
      assertion('tadm 로그인 S3cret!pw', 'failed', ['묶음'], ['Error: password=S3cret!pw Bearer abc.def kim@corp.kr\n    at stack (C:/Users/x/a.ts:1)']),
    ] }]);
    const s = build({ results: { vitest: v }, secrets: ['S3cret!pw'] });
    expect(s.failures[0].title).toBe('묶음 › tadm 로그인 ***');
    expect(s.failures[0].message).toBe('Error: password=*** Bearer *** [이메일]');
    expect(JSON.stringify(s)).not.toMatch(/S3cret|kim@|abc\.def|stack/);
  });
  it('실패 메시지는 300자로 자른다', () => {
    const v = vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [assertion('긴', 'failed', ['묶음'], ['x'.repeat(1000)])] }]);
    expect(build({ results: { vitest: v } }).failures[0].message).toHaveLength(300);
  });
  it('meta 가 없거나 실행이 끝나지 않았으면(state ≠ done) 거부', () => {
    expect(() => build({ meta: null })).toThrow(/meta/);
    expect(() => build({ meta: meta({ state: 'running' }) })).toThrow(/끝나지 않/);
  });
  it('끝 시각이 없으면 소요 시간 null', () => {
    const { finishedAt: _f, ...m } = meta();
    expect(build({ meta: m }).durationSec).toBeNull();
  });
});

describe('renderSummaryMd — 같은 이름 .md', () => {
  it('한국어 머리 · 숫자 · 실패 표 · 문제 목록', () => {
    const v = vitestJson([{ name: `${ROOT}/a.test.ts`, status: 'failed', tests: [assertion('[R-07] 막힘 | 파이프', 'failed', ['묶음'], ['Error: boom'])] }]);
    const s = buildSummary({ runId: 'r1', meta: meta({ runners: { vitest: 1 }, runnersOk: false }), results: { vitest: v }, args, secrets: [], root: ROOT });
    const md = renderSummaryMd(s);
    expect(md).toMatch(/^# 시험 실행 요약 — T-P0-05 · G1 · 처음/);
    // 요약은 docs/impl/test-runs/ 에 놓인다 — 시험 계획(docs/impl/03-test-plan.md)은 한 단계 위
    expect(md).toContain('](../03-test-plan.md)');
    expect(md).toContain('| vitest | 1 | 있음 | 0 | 1 | 0 | 0 |');
    expect(md).toContain('판정: **실패**');
    expect(md).toContain('| vitest | 묶음 › [R-07] 막힘 \\| 파이프 | R-07 | a.test.ts | Error: boom |');
    expect(md).toContain('- 러너 실패 — vitest 종료 코드 1');
  });
  it('통과면 실패 표 대신 ‘없음’', () => {
    const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: { testResults: [] } }, args, secrets: [], root: ROOT });
    const md = renderSummaryMd(s);
    expect(md).toContain('판정: **통과**');
    expect(md).toContain('실패 시험: 없음');
  });
});

describe('renderIndex — docs/impl/test-runs/README.md', () => {
  const sum = (file: string, at: string, verdict = '통과') => ({ file, at, task: 'T-P0-05', phase: null, gate: 'G1', round: '처음', model: '', commit: 'abc1234def', totals: { passed: 3, failed: 0, skipped: 0, notRun: 0 }, verdict });
  it('시각 역순(같은 시각이면 이름 역순) · 한국어 머리 · 링크', () => {
    const md = renderIndex([sum('a_T_처음', '2026-12-01T00:00:00.000Z'), sum('c_T_처음', '2026-12-02T00:00:00.000Z', '실패'), sum('b_T_처음', '2026-12-01T00:00:00.000Z')]);
    expect(md).toMatch(/^# 시험 실행 요약 목록/);
    expect(md).toContain('손으로 고치지 않는다');
    const order = ['c_T_처음', 'b_T_처음', 'a_T_처음'].map((f) => md.indexOf(`(${f}.md)`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(md).toContain('| abc1234 |');
  });
  it('단계-관문 기록은 단계를 보인다 · 빈 목록이면 ‘기록 없음’', () => {
    const md = renderIndex([{ ...sum('x', '2026-12-01T00:00:00.000Z'), task: null, phase: 'P1', gate: 'G6' }]);
    expect(md).toContain('| P1 | G6 |');
    expect(renderIndex([])).toContain('기록 없음');
  });
});

describe('allureConfig — test:report 의 Allure 3 설정(오프라인 · 한 파일)', () => {
  it('이력 파일 · 보고서 이름 · awesome 한 파일(singleFile) · 외부 전송 플러그인 없음', () => {
    const c = allureConfig({ historyPath: 'C:/r/.test-history/history.jsonl', name: 'NeoDB 시험 r1' });
    expect(c).toEqual({
      name: 'NeoDB 시험 r1', historyPath: 'C:/r/.test-history/history.jsonl', appendHistory: true,
      plugins: { awesome: { options: { singleFile: true, reportLanguage: 'ko', reportName: 'NeoDB 시험 r1' } } },
    });
  });
});

describe('writeNewFile 로 만든 요약은 JSON 으로 다시 읽힌다', () => {
  it('왕복', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-rec-'));
    try {
      const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: { testResults: [] } }, args, secrets: [], root: ROOT });
      const p = join(dir, 's.json');
      writeNewFile(p, JSON.stringify(s));
      writeFileSync(join(dir, 'other.txt'), 'x');
      expect(JSON.parse(readFileSync(p, 'utf8')).verdict).toBe('통과');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('stripAnalytics · externalRefs — 보고서를 열 때 외부 전송 없음(Allure awesome 의 gtag 고정 삽입 제거)', () => {
  const gtag = [
    '    <script async src="https://www.googletagmanager.com/gtag/js?id=G-LNDJ3J7WT0"></script>',
    '    <script>',
    '        window.dataLayer = window.dataLayer || [];',
    '        function gtag(){dataLayer.push(arguments);}',
    "        gtag('js', new Date());",
    "        gtag('config', 'G-LNDJ3J7WT0', { \"report\": \"awesome\" });",
    '    </script>',
  ].join('\n');
  const page = (mid: string) => `<html><head><link rel="icon" href="data:image/svg+xml,x"></head><body><script>window.allure = {};</script>\n${mid}\n<script id="d" type="application/json">{"u":"https://github.com/allure"}</script></body></html>`;
  it('gtag 로더 · 설정 스크립트를 지우고 나머지 스크립트는 남긴다', () => {
    const out = stripAnalytics(page(gtag));
    expect(out).not.toMatch(/googletagmanager|dataLayer|gtag\(/);
    expect(out).toContain('<script>window.allure = {};</script>');
    expect(out).toContain('<script id="d" type="application/json">');
  });
  it('gtag 가 없으면 그대로', () => {
    expect(stripAnalytics(page(''))).toBe(page(''));
  });
  it('externalRefs — 태그 속성(src · href)의 http(s) 주소만 찾는다(data: · JSON 글 안의 주소는 제외)', () => {
    expect(externalRefs(page(gtag))).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-LNDJ3J7WT0']);
    expect(externalRefs(page(''))).toEqual([]);
    expect(externalRefs("<img src='http://x.test/a.png'><link href=\"https://cdn.test/a.css\">")).toEqual(['http://x.test/a.png', 'https://cdn.test/a.css']);
  });
  it('지운 뒤에는 외부 주소가 없다', () => {
    expect(externalRefs(stripAnalytics(page(gtag)))).toEqual([]);
  });
});
