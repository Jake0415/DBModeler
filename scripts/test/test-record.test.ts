// T-P0-05 — 시험 결과 기록(scripts/test-record-lib.mjs): 요약 만들기 · 이름 규칙 · 같은 이름 실패 · 목록 정렬 · 비밀 값 가리기 · [ID] 뽑기 · meta 처리
// 수정 1: .env 를 Node 해석대로 읽기 · 요약의 경로 누출 차단(보안 [01]) · flaky 첫 실패 기록(리뷰 [03]) · test:report 임시 경로 생성 뒤 게시(리뷰 [04])
// 수정 2: 가릴 값의 출처를 프로세스 환경 변수까지(이름 규칙 한 곳) · 모든 필드(제목 · [ID] · 메시지 · 문제 · 파일 이름)에 적용 · 놓친 절대 경로 형태(보안 [01]) ·
//   게시 뒤 정리 실패는 경고(성공) · 최종 이동 실패 되돌리기(리뷰 [04])
// 기준: docs/impl/03-test-plan.md §6-1. 실제 vitest · Allure 를 띄우지 않는다(재귀 실행 금지) — 순수 함수와 임시 폴더 쓰기만.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { linkDeps, removeRepo } from './temp-repo-deps';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { runFactContentProblems } from '../trace-runner.mjs';
import {
  allureConfig,
  buildSummary,
  embeddedScripts,
  externalRefs,
  formatStamp,
  parseRecordArgs,
  pickLatestRun,
  playwrightOutcome,
  publishReport,
  recordLatestRun,
  redact,
  renderIndex,
  renderSummaryMd,
  repoFile,
  scrubPaths,
  secretValues,
  secretValuesFromEnv,
  scriptExternalLinks,
  stripAnalytics,
  stripPoweredBy,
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
  runners: { vitest: 0, integration: 0 },
  runnerResults: { vitest: true, integration: true },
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
// 실행 사실 기록(vitest-task-reporter 형식) 글 — 시험마다 { mode · state · fails } 를 바꿔 준다(기본 = 통과)
const factText = (tests: Array<Partial<{ mode: string; state: string; fails: boolean }>>) => JSON.stringify({
  version: 1, runner: 'vitest', reason: 'passed', modules: [{ file: 'a.test.ts', state: 'passed', errors: 0, tests: tests.length }],
  tests: tests.map((t, i) => ({ file: 'a.test.ts', line: i + 1, column: 3, name: `시험 ${i}`, fullName: `묶음 시험 ${i}`, mode: 'run', fails: false, state: 'passed', ...t })),
});
const okFacts = { vitest: factText([{}, {}]), integration: factText([{}, {}]) };
const okVitest = vitestJson([{ name: `${ROOT}/a.test.ts`, tests: [assertion('가', 'passed'), assertion('나', 'passed')] }]);

// 한 파일 보고서 몸(묻힌 자산 + 부트 스크립트) — Allure Awesome singleFile 꼴(createSingleFileScripts). 게시는 묻힌 앱 스크립트를 풀어 확인해야 한다(TP111C-10)
const singleBody = (scripts: Record<string, string> = { 'app-1.js': 'render();' }, gz = true, main = Object.keys(scripts)[0]) => {
  const enc = Object.fromEntries(Object.entries(scripts).map(([k, v]) => [k, (gz ? gzipSync(Buffer.from(v), { level: 9 }) : Buffer.from(v)).toString('base64')]));
  return `<script id="allure-single-file-assets" type="application/json">${JSON.stringify(enc)}</script><script>(function(){const mainScript=document.createElement("script");mainScript.src = "${main}";document.head.appendChild(mainScript);})();</script>`;
};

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
  it('expected = 통과, flaky = 불안정(통과로 세지 않음), unexpected = 실패, skipped · test.fail = 건너뜀, interrupted = 미실행', () => {
    const o = playwrightOutcome(pw);
    expect(o).toMatchObject({ passed: 1, failed: 1, skipped: 2, notRun: 1, flaky: 1 });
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
  const build = (over: Record<string, unknown> = {}) => buildSummary({ runId: '2026-12-02T06-30-00-000Z', meta: meta(), results: { vitest: okVitest, integration: okVitest }, facts: okFacts, args, secrets: [], root: ROOT, ...over });

  it('깨끗한 통과 실행 — 필드 전부 · 판정 통과', () => {
    const s = build();
    expect(s).toMatchObject({
      schema: 2, run: '2026-12-02T06-30-00-000Z', at: '2026-12-02T06:30:00.000Z', finishedAt: '2026-12-02T06:30:42.500Z', durationSec: 42.5,
      commit: 'abc1234def5678', dirty: false, changedDuringRun: false, inputsHash: 'h-123',
      gate: 'G1', task: 'T-P0-05', phase: null, round: '처음', model: 'claude-opus-5-5 · high',
      runners: { vitest: { exitCode: 0, result: true, passed: 2, failed: 0, skipped: 0, notRun: 0 } },
      totals: { passed: 4, failed: 0, skipped: 0, notRun: 0 }, failures: [], problems: [], verdict: '통과',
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
    expect(s.runners.vitest).toEqual({ exitCode: 0, result: false, passed: null, failed: null, skipped: null, notRun: null, flaky: null });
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
    const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: okVitest, integration: okVitest }, facts: okFacts, args, secrets: [], root: ROOT });
    const md = renderSummaryMd(s);
    expect(md).toContain('판정: **통과**');
    expect(md).toContain('실패 시험: 없음');
  });
  it('[TPF083-01] 빈 결과(시험 0건)는 통과가 아니다 — 판정 실패 · 이유 줄', () => {
    const empty = factText([]);
    const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: { testResults: [] }, integration: { testResults: [] } }, facts: { vitest: empty, integration: empty }, args, secrets: [], root: ROOT });
    const md = renderSummaryMd(s);
    expect(md).toContain('판정: **실패**');
    expect(md).toContain('- integration 결과에 시험이 0건이다');
    expect(md).toContain('- integration 실행한 시험이 0건이다(vitest-integration-tasks.json)');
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
      const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: okVitest, integration: okVitest }, facts: okFacts, args, secrets: [], root: ROOT });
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

// ── 수정 1 ──────────────────────────────────────────────────────────────────────────────

describe('secretValuesFromEnv — Node --env-file 해석과 같게(보안 [01]: 인라인 주석 · 따옴표 · 공백)', () => {
  // apps/api · packages/db 는 node --env-file-if-exists 로 .env 를 읽는다 — 그 해석(util.parseEnv)이 실제 비밀번호다
  const env = [
    'TEST_PASSWORD=S3cret!pw-unq # 시험 계정 비밀번호',
    'SEED_PASSWORD = "Chk-Pw#1234 xyz" # 따옴표 안의 # 은 값',
    "API_TOKEN='tok en-5678'   # 홑따옴표 · 공백",
    'export JWT_SECRET=`bt-secret-9`',
    'DB_PASSWORD="line1-abc\\nline2-long"',
    'CRLF_KEY=crlf-value-1\r',
    'HASH_KEY=abcd#efgh',
    'API_PORT=3001 # 비밀 아님',
  ].join('\n');
  it('비밀 이름의 값은 Node parseEnv 가 읽은 값 그대로 들어 있다', () => {
    const node = parseEnv(env);
    const got = secretValuesFromEnv(env);
    for (const k of ['TEST_PASSWORD', 'SEED_PASSWORD', 'API_TOKEN', 'JWT_SECRET', 'DB_PASSWORD', 'CRLF_KEY', 'HASH_KEY']) expect(got).toContain(node[k]);
    expect(got).toEqual(expect.arrayContaining(['S3cret!pw-unq', 'Chk-Pw#1234 xyz', 'tok en-5678', 'bt-secret-9', 'crlf-value-1', 'abcd']));
    expect(got).not.toContain('3001');
  });
  it('여러 줄 값은 줄마다도 가릴 값(실패 메시지는 첫 줄만 남기므로)', () => {
    expect(secretValuesFromEnv(env)).toEqual(expect.arrayContaining(['line1-abc', 'line2-long']));
  });
  it('URL 안의 비밀번호(DATABASE_URL — 이름이 비밀이 아니어도)', () => {
    const got = secretValuesFromEnv('DATABASE_URL=postgres://neodb:db%40pw-1234@localhost:5432/neodb');
    expect(got).toEqual(expect.arrayContaining(['db%40pw-1234', 'db@pw-1234']));
  });
});

describe('repoFile — 요약의 파일은 저장소 기준 상대 경로만(보안 [01])', () => {
  it('저장소 안 — 구분자 · 대소문자 · file:// 무관하게 상대 경로', () => {
    expect(repoFile('C:/repo/scripts/a.test.ts', 'C:\\repo')).toBe('scripts/a.test.ts');
    expect(repoFile('c:\\REPO\\x\\b.ts', 'C:/repo')).toBe('x/b.ts');
    expect(repoFile('file:///C:/repo/a.ts', 'C:/repo')).toBe('a.ts');
  });
  it('저장소 밖 절대 경로 — <저장소 밖>/이름만', () => {
    expect(repoFile('C:/Users/kim/elsewhere/x.test.ts', 'C:/repo')).toBe('<저장소 밖>/x.test.ts');
    expect(repoFile('C:/repo-other/a.ts', 'C:/repo')).toBe('<저장소 밖>/a.ts');
    expect(repoFile('/home/kim/x.spec.ts', '/srv/repo')).toBe('<저장소 밖>/x.spec.ts');
  });
  it('상대 경로는 정리하되 저장소 위로 나가면 <저장소 밖>', () => {
    expect(repoFile('e2e/a.spec.ts', ROOT)).toBe('e2e/a.spec.ts');
    expect(repoFile('./e2e/../e2e/a.spec.ts', ROOT)).toBe('e2e/a.spec.ts');
    expect(repoFile('../../Users/kim/a.ts', ROOT)).toBe('<저장소 밖>/a.ts');
    expect(repoFile('', ROOT)).toBe('');
  });
});

describe('scrubPaths — 메시지의 홈 · 절대 경로 가림(보안 [01])', () => {
  const ctx = { root: 'C:/Users/kim/repo', homes: ['C:\\Users\\kim'] };
  it('저장소 경로는 <저장소>, 홈은 <홈>(저장소가 홈 아래여도)', () => {
    expect(scrubPaths('at C:\\Users\\kim\\repo\\scripts\\a.ts:3 · C:/Users/kim/other/b.json', ctx)).toBe('at <저장소>\\scripts\\a.ts:3 · <홈>/other/b.json');
  });
  it('%USERPROFILE% 값(공백 든 이름) — 글자 그대로 가림', () => {
    expect(scrubPaths("ENOENT open 'C:\\Users\\Kim Lee\\AppData\\x.json'", { root: ROOT, homes: ['C:\\Users\\Kim Lee'] })).toBe("ENOENT open '<홈>\\AppData\\x.json'");
  });
  it('다른 사용자 홈(C:\\Users\\<이름> · /home/<이름> · /Users/<이름>)', () => {
    expect(scrubPaths('at C:/Users/park/proj/a.ts:1', { root: ROOT, homes: [] })).toBe('at <홈>/proj/a.ts:1');
    expect(scrubPaths('read /home/park/x.txt and /Users/lee/y', { root: ROOT, homes: [] })).toBe('read <홈>/x.txt and <홈>/y');
  });
  it('그 밖의 절대 경로(다른 드라이브 · UNC · /tmp 등)는 <절대 경로>', () => {
    expect(scrubPaths('open D:\\project\\DBModeler\\node_modules\\x.js', { root: ROOT, homes: [] })).toBe('open <절대 경로>');
    expect(scrubPaths('copy \\\\srv\\share\\a.txt', { root: ROOT, homes: [] })).toBe('copy <절대 경로>');
    expect(scrubPaths("open '/tmp/neodb-x/a.json'", { root: ROOT, homes: [] })).toBe("open '<절대 경로>'");
  });
  it('주소 · API 경로 · 정규식 · 상대 경로는 그대로', () => {
    const t = 'GET http://localhost:3001/api/models → 403 · POST /api/v1/models · to match /abc/ · 1/2 · scripts/test/a.ts';
    expect(scrubPaths(t, { root: ROOT, homes: [] })).toBe(t);
  });
  it('빈 값 · / · 드라이브만 같은 홈 · 저장소 값으로 글 전체를 지우지 않는다', () => {
    expect(scrubPaths('abc def', { root: '/', homes: ['', '/', 'C:\\'] })).toBe('abc def');
  });
});

describe('buildSummary · renderSummaryMd — 요약 두 형식에 비밀 값 · 경로 누출 없음(보안 [01] 회귀)', () => {
  const root = 'C:/Users/kim/repo';
  const envText = 'TEST_PASSWORD="Chk-Pw#1234 xyz" # 시험 계정 공통 비밀번호\n';
  const v = vitestJson([
    { name: 'C:/Users/kim/elsewhere/out.test.ts', status: 'failed', tests: [assertion('로그인', 'failed', ['묶음'], ["Error: tadm 로그인 Chk-Pw#1234 xyz 실패 — open 'C:\\Users\\kim\\AppData\\Local\\Temp\\x.json'"])] },
    { name: `${root}/scripts/in.test.ts`, status: 'failed', tests: [assertion('안', 'failed', ['묶음'], ['Error: at C:/Users/kim/repo/scripts/in.test.ts:4 · /home/kim/y'])] },
  ]);
  const s = buildSummary({ runId: 'r1', meta: meta({ runners: { vitest: 1 }, runnersOk: false }), results: { vitest: v }, args, secrets: secretValuesFromEnv(envText), root, homes: ['C:\\Users\\kim'] });
  const outputs = { json: JSON.stringify(s, null, 1), md: renderSummaryMd(s) };
  it.each(Object.keys(outputs))('%s — 비밀번호 · 사용자 이름 · 홈 · 절대 경로가 없다', (k) => {
    const text = outputs[k as keyof typeof outputs];
    expect(text).not.toMatch(/Chk-Pw|1234 xyz|kim|Users|\/home\/|[A-Za-z]:[\\/]/i);
  });
  it('남는 것 — 시험 계정 이름 · 저장소 상대 경로 · 가림 표시', () => {
    expect(s.failures.map((f: { file: string }) => f.file)).toEqual(['<저장소 밖>/out.test.ts', 'scripts/in.test.ts']);
    expect(s.failures[0].message).toBe("Error: tadm 로그인 *** 실패 — open '<홈>\\AppData\\Local\\Temp\\x.json'");
    expect(s.failures[1].message).toBe('Error: at <저장소>/scripts/in.test.ts:4 · <홈>/y');
  });
});

describe('Playwright 불안정(flaky) — 첫 실패를 지우지 않는다(리뷰 [03])', () => {
  const pwFlaky = (extra: unknown[] = []) => ({
    suites: [{ title: 'a.spec.ts', file: 'e2e/a.spec.ts', specs: [], suites: [{ title: '로그인', specs: [
      { title: '[S-01] 통과', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'expected', results: [{ retry: 0, status: 'passed' }] }] },
      { title: '[S-09][R-02] 불안정', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'flaky', results: [
        { retry: 0, status: 'failed', error: { message: 'expect(locator).toBeVisible() failed\nCall log' } },
        { retry: 1, status: 'timedOut', error: { message: 'Test timeout of 5000ms exceeded.' } },
        { retry: 2, status: 'passed' },
      ] }] },
      ...extra,
    ] }] }],
  });
  const build = (pw: unknown) => buildSummary({
    runId: 'r1', meta: meta({ runners: { vitest: 0, integration: 0, playwright: 0 }, runnerResults: { vitest: true, integration: true, playwright: true } }),
    results: { vitest: okVitest, integration: okVitest, playwright: pw }, facts: okFacts, args, secrets: [], root: ROOT,
  });
  it('flaky 수와 실패했던 시도(제목 · [ID] · 시도 번호 · 상태 · 메시지)를 남긴다', () => {
    const o = playwrightOutcome(pwFlaky());
    expect(o).toMatchObject({ passed: 1, flaky: 1, failed: 0 });
    expect(o.flakyAttempts).toEqual([
      { title: '로그인 › [S-09][R-02] 불안정', ids: ['S-09', 'R-02'], file: 'e2e/a.spec.ts', attempt: 1, status: 'failed', message: 'expect(locator).toBeVisible() failed' },
      { title: '로그인 › [S-09][R-02] 불안정', ids: ['S-09', 'R-02'], file: 'e2e/a.spec.ts', attempt: 2, status: 'timedOut', message: 'Test timeout of 5000ms exceeded.' },
    ]);
  });
  it('재시도 성공만으로는 판정 ‘통과’가 아니다 — 불안정 — 확인 필요 · 실패 시도 기록', () => {
    const s = build(pwFlaky());
    expect(s.verdict).toBe('불안정 — 확인 필요');
    expect(s.totals).toMatchObject({ passed: 5, failed: 0, flaky: 1 });
    expect(s.runners.playwright).toMatchObject({ passed: 1, flaky: 1 });
    expect(s.flakyAttempts[0]).toEqual({ runner: 'playwright', title: '로그인 › [S-09][R-02] 불안정', ids: ['S-09', 'R-02'], file: 'e2e/a.spec.ts', attempt: 1, status: 'failed', message: 'expect(locator).toBeVisible() failed' });
    expect(s.problems.some((p: string) => /불안정 시험 1/.test(p))).toBe(true);
  });
  it('불안정과 실패가 함께면 판정 실패', () => {
    const fail = { title: '[S-10] 실패', file: 'e2e/a.spec.ts', tests: [{ expectedStatus: 'passed', status: 'unexpected', results: [{ status: 'failed', error: { message: 'x' } }] }] };
    expect(build(pwFlaky([fail])).verdict).toBe('실패');
  });
  it('불안정 시도 메시지도 비밀 값 · 경로를 가린다', () => {
    const pw = pwFlaky();
    (pw.suites[0].suites[0].specs[1].tests[0].results[0] as { error: { message: string } }).error.message = 'Bearer abc.def at C:/Users/kim/x.ts';
    expect(build(pw).flakyAttempts[0].message).toBe('Bearer *** at <홈>/x.ts');
  });
  it('요약 .md — 불안정 절에 시도마다 한 줄 · 목록에 불안정 수', () => {
    const s = build(pwFlaky());
    const md = renderSummaryMd(s);
    expect(md).toContain('판정: **불안정 — 확인 필요**');
    expect(md).toContain('| playwright | 로그인 › [S-09][R-02] 불안정 | S-09 · R-02 | e2e/a.spec.ts | 1 | failed | expect(locator).toBeVisible() failed |');
    expect(md).toContain('| playwright | 로그인 › [S-09][R-02] 불안정 | S-09 · R-02 | e2e/a.spec.ts | 2 | timedOut |');
    const idx = renderIndex([{ ...s, file: 'f1' }]);
    expect(idx).toContain('| 불안정 |');
    expect(idx).toMatch(/\| 5 \| 0 \| 0 \| 0 \| 1 \| 불안정 — 확인 필요 \|/);
  });
  it('불안정이 없으면 .md 에 ‘불안정 시험: 없음’', () => {
    const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: { testResults: [] } }, args, secrets: [], root: ROOT });
    expect(renderSummaryMd(s)).toContain('불안정 시험: 없음');
    expect(s.flakyAttempts).toEqual([]);
  });
});

describe('publishReport — 임시 경로에서 만들고 검증한 뒤 게시(리뷰 [04])', () => {
  let hist = '';
  afterEach(() => { if (hist) rmSync(hist, { recursive: true, force: true }); hist = ''; });
  const GTAG = '<script async src="https://www.googletagmanager.com/gtag/js?id=G-X"></script>\n';
  // Allure 3 generate 를 흉내 — 설정 파일의 historyPath 를 읽고 output 에 index.html 을 쓴다
  type Gen = { config: string; output: string };
  const allureLike = (o: { status?: number; html?: string | null; history?: 'append' | 'none' | 'rewrite' | 'garbage' | 'other' } = {}) => ({ config, output }: Gen) => {
    const c = JSON.parse(readFileSync(config, 'utf8'));
    if (o.html !== null) {
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'index.html'), o.html ?? `<html><head>${GTAG}</head><body>ok${singleBody()}</body></html>`);
    }
    const prev = existsSync(c.historyPath) ? readFileSync(c.historyPath, 'utf8') : '';
    const h = o.history ?? 'append';
    if (h === 'append') writeFileSync(c.historyPath, `${prev}${JSON.stringify({ uuid: 'u', name: c.name })}\n`);
    if (h === 'rewrite') writeFileSync(c.historyPath, `${JSON.stringify({ uuid: 'z', name: '바뀐 이전 행' })}\n${JSON.stringify({ uuid: 'u', name: c.name })}\n`);
    if (h === 'garbage') writeFileSync(c.historyPath, `${prev}not json\n`);
    if (h === 'other') writeFileSync(c.historyPath, `${prev}${JSON.stringify({ uuid: 'u', name: '다른 실행' })}\n`);
    return o.status ?? 0;
  };
  const PREV = `${JSON.stringify({ uuid: 'p', name: '이전 실행' })}\n`;
  const setup = () => {
    hist = mkdtempSync(join(tmpdir(), 'neodb-hist-'));
    writeFileSync(join(hist, 'history.jsonl'), PREV);
    return { hist, runId: 'r1', name: 'NeoDB 시험 r1' };
  };
  const leftovers = (h: string) => readdirSync(h).filter((n) => n !== 'history.jsonl' && n !== 'reports');

  it('성공 — 최종 폴더에 보고서(gtag 지움) · 이력 한 행 추가 · 임시 폴더 없음', () => {
    const p = setup();
    const r = publishReport({ ...p, generate: allureLike() });
    expect(r).toMatchObject({ before: 1, after: 2 });
    const html = readFileSync(join(hist, 'reports', 'r1', 'index.html'), 'utf8');
    expect(html).not.toMatch(/googletagmanager/);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8').split('\n').filter(Boolean)).toHaveLength(2);
    expect(leftovers(hist)).toEqual([]);
  });
  it('이력이 처음이어도(history.jsonl 없음) 한 행으로 시작', () => {
    const p = setup();
    rmSync(join(hist, 'history.jsonl'));
    expect(publishReport({ ...p, generate: allureLike() })).toMatchObject({ before: 0, after: 1 });
  });
  it.each([
    ['generate 종료 코드 ≠ 0', { status: 1 }, /종료 코드 1/],
    ['보고서 없음', { html: null }, /보고서가 생기지 않았다/],
    ['외부 주소가 남음', { html: `<html><script src="https://cdn.example.test/x.js"></script>${singleBody()}</html>` }, /외부 주소/],
    ['묻힌 앱 스크립트 없음(TP111C-10)', { html: '<html><body>보고서</body></html>' }, /묻힌 앱 스크립트를 확인하지 못해 게시하지 않는다/],
    ['이력 행을 못 더함(오류를 출력하고 0 으로 끝남)', { history: 'none' }, /이력/],
    ['이전 이력 행이 바뀜', { history: 'rewrite' }, /이전 이력/],
    ['새 이력 행이 JSON 이 아님', { history: 'garbage' }, /JSON/],
    ['새 이력 행이 다른 실행의 것', { history: 'other' }, /이 실행/],
  ] as const)('실패: %s → 최종 폴더 · 이력을 남기지 않고, 다시 실행하면 성공', (_n, opt, msg) => {
    const p = setup();
    expect(() => publishReport({ ...p, generate: allureLike(opt as Parameters<typeof allureLike>[0]) })).toThrow(msg);
    expect(existsSync(join(hist, 'reports', 'r1'))).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
    expect(leftovers(hist)).toEqual([]);
    expect(publishReport({ ...p, generate: allureLike() })).toMatchObject({ before: 1, after: 2 });
    expect(existsSync(join(hist, 'reports', 'r1', 'index.html'))).toBe(true);
  });
  it('같은 실행의 보고서가 이미 게시됐으면 만들지 않고 실패(이력 겹침 방지)', () => {
    const p = setup();
    mkdirSync(join(hist, 'reports', 'r1'), { recursive: true });
    let ran = false;
    expect(() => publishReport({ ...p, generate: () => { ran = true; return 0; } })).toThrow(/이미/);
    expect(ran).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
  });
});

describe('secretValues — 가릴 값의 출처: .env + 프로세스 환경 변수(보안 [01] 수정 2)', () => {
  it('.env 에 없고 프로세스 환경 변수로만 준 TEST_PASSWORD 도 가릴 값이다', () => {
    expect(secretValues({ envText: 'API_PORT=3001\n', env: { TEST_PASSWORD: 'Env-Only#Pw-7788', PATH: 'C:\\Windows' } })).toEqual(['Env-Only#Pw-7788']);
  });
  it.each([
    ['PASSWORD', 'PGPASSWORD'], ['PASSWD', 'db_passwd'], ['SECRET', 'Session_Secret'], ['TOKEN', 'GITHUB_TOKEN'], ['TOKEN(소문자)', 'npm_config_authtoken'],
    ['API_KEY', 'OPENAI_API_KEY'], ['PRIVATE_KEY', 'SIGN_PRIVATE_KEY'], ['COOKIE', 'AUTH_COOKIE'], ['SESSION', 'session_id'],
  ])('이름 규칙 %s — 프로세스 환경 변수 %s 의 값(대소문자 무시)', (_rule, name) => {
    expect(secretValues({ env: { [name]: 'value-of-secret-01' } })).toEqual(['value-of-secret-01']);
  });
  it('비밀 이름이 아닌 변수(PATH · HOME · USERNAME · NODE_ENV · API_PORT · PWD)는 가리지 않는다', () => {
    expect(secretValues({ env: { PATH: 'C:\\Windows;C:\\node', HOME: '/home/kim', USERNAME: 'kimlee', NODE_ENV: 'development', API_PORT: '13001', PWD: '/work/repo' } })).toEqual([]);
  });
  it('URL 형식 값의 비밀번호 부분 — DATABASE_URL · 그 밖의 변수(% 인코딩은 푼 값도)', () => {
    const got = secretValues({ env: { DATABASE_URL: 'postgres://neodb:Db%40Pw-5566@localhost:5432/neodb', HTTP_PROXY: 'http://proxyuser:Prx-Pw-9911@proxy.local:8080' } });
    expect(got.sort()).toEqual(['Db%40Pw-5566', 'Db@Pw-5566', 'Prx-Pw-9911'].sort());
  });
  it('.env — COOKIE · SESSION 이름도, 수정 1 의 넓은 이름(PASS · KEY 등)도 그대로', () => {
    const envText = ['AUTH_COOKIE=cookie-value-1', 'SESSION_ID=sess-value-22', 'DB_PASS=dbpass-333', 'SIGNING_KEY=sign-key-4444', 'API_PORT=3001'].join('\n');
    expect(secretValues({ envText }).sort()).toEqual(['cookie-value-1', 'sess-value-22', 'dbpass-333', 'sign-key-4444'].sort());
  });
  it('짧은 값(4자 미만) · 빈 값 · 값 없음(undefined)은 뺀다 — 글 전체를 지우지 않게', () => {
    expect(secretValues({ envText: 'X_TOKEN=ab\n', env: { A_TOKEN: 'abc', B_SECRET: '', C_PASSWORD: undefined, D_TOKEN: 'abcd' } })).toEqual(['abcd']);
  });
  it('두 출처를 합치고 겹치는 값은 한 번만 · 여러 줄 값은 줄마다도', () => {
    const got = secretValues({ envText: 'TEST_PASSWORD=Same-Pw-12345\n', env: { TEST_PASSWORD: 'Same-Pw-12345', SIGN_PRIVATE_KEY: '-----BEGIN KEY-----\nMIIBVgIBADANBg\n-----END KEY-----' } });
    expect(got.filter((v: string) => v === 'Same-Pw-12345')).toHaveLength(1);
    expect(got).toEqual(expect.arrayContaining(['MIIBVgIBADANBg', '-----BEGIN KEY-----']));
  });
  it('인자 없이 불러도 빈 목록', () => {
    expect(secretValues()).toEqual([]);
  });
});

describe('buildSummary · renderSummaryMd — 환경 변수로만 준 비밀 값이 어느 필드에도 없다(보안 [01] 수정 2 회귀)', () => {
  const root = 'C:/Users/kim/repo';
  const PW = 'Env-Only#Pw-7788';
  const TOKEN = 'Tk-9f3a7c21e5';
  // 프로세스 환경 변수로만 준 값(.env 에 없음) — secretValues 가 돌려주는 목록과 같다(아래 첫 시험)
  const secrets = [PW, TOKEN];
  const v = vitestJson([
    // 제목(묶음 · 시험) · [ID] 모양 제목 · 메시지 · 저장소 안 파일 이름
    { name: `${root}/scripts/test/${TOKEN}.test.ts`, status: 'failed', tests: [
      assertion(`[${TOKEN}] 토큰 ${TOKEN} 확인`, 'failed', [`묶음 ${PW}`], [`Error: tadm 로그인 ${PW} 실패 (token ${TOKEN})`]),
    ] },
    // 저장소 밖 파일 이름 · 불러오지 못한 파일(제목에 파일 이름이 들어간다)
    { name: `D:/other/${TOKEN}.test.ts`, status: 'failed', message: `Error: cannot load ${PW}`, tests: [] },
  ]);
  const pw = { suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [
    { title: `[S-01] 불안정 ${PW}`, file: `e2e/${TOKEN}.spec.ts`, tests: [{ expectedStatus: 'passed', status: 'flaky', results: [
      { retry: 0, status: `failed ${TOKEN}`, error: { message: `locator ${PW}` } }, { retry: 1, status: 'passed' },
    ] }] },
  ] }] };
  const s = buildSummary({
    runId: 'r1', meta: meta({ runners: { vitest: 1, playwright: 0, broken: 0 }, runnerResults: { vitest: true, playwright: true, broken: true }, runnersOk: false }),
    results: { vitest: v, playwright: pw, broken: new Error(`Unexpected token ${TOKEN} in ${PW}`) }, args, secrets, root, homes: ['C:\\Users\\kim'],
  });
  const outputs = { json: JSON.stringify(s, null, 1), md: renderSummaryMd(s) };
  it.each(Object.keys(outputs))('%s — 비밀번호 · 토큰 값이 없다(제목 · [ID] · 메시지 · 문제 · 파일 이름 · 불안정 시도)', (k) => {
    const text = outputs[k as keyof typeof outputs];
    expect(text).not.toContain(PW);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toMatch(/Env-Only|7788|9f3a7c21/);
  });
  it('필드마다 가림 표시로 바뀐다 — 파일 이름 · [ID] 포함', () => {
    expect(s.failures[0]).toEqual({ runner: 'vitest', title: '묶음 *** › [***] 토큰 *** 확인', ids: [], file: 'scripts/test/***.test.ts', message: 'Error: tadm 로그인 *** 실패 (token ***)' });
    expect(s.failures[1]).toMatchObject({ title: '(시험 파일 실패) <저장소 밖>/***.test.ts', file: '<저장소 밖>/***.test.ts', message: 'Error: cannot load ***' });
    expect(s.flakyAttempts[0]).toMatchObject({ title: '[S-01] 불안정 ***', ids: ['S-01'], file: 'e2e/***.spec.ts', status: 'failed ***', message: 'locator ***' });
    expect(s.problems.find((p: string) => p.startsWith('broken'))).toBe('broken 결과 읽기 실패: Unexpected token *** in ***');
  });
  it('가릴 값 목록 = 환경 변수로만 준 TEST_PASSWORD · 이름에 TOKEN 이 든 변수(짧은 값 ab 는 빠짐) · 시험 계정 이름은 남는다', () => {
    expect(secretValues({ envText: 'API_PORT=3001\n', env: { TEST_PASSWORD: PW, DEPLOY_TOKEN: TOKEN, A_TOKEN: 'ab' } }).sort()).toEqual([...secrets].sort());
    expect(outputs.json).toContain('tadm');
    expect(outputs.json).toContain('cannot load');
  });
  it('추적 [ID] 는 가릴 값이 아니면 그대로 남는다', () => {
    const one = buildSummary({ runId: 'r1', meta: meta({ runners: { vitest: 1 }, runnersOk: false }), results: { vitest: vitestJson([{ name: `${root}/a.test.ts`, status: 'failed', tests: [assertion('[BH-approvals-012][R-02] 승인', 'failed')] }]) }, args, secrets, root });
    expect(one.failures[0].ids).toEqual(['BH-approvals-012', 'R-02']);
  });
});

describe('scrubPaths — 수정 1 이 놓친 절대 경로 형태(보안 [01] 수정 2)', () => {
  const ctx = { root: ROOT, homes: [] };
  it.each([
    ['공백 든 Windows 경로(따옴표 안)', "ENOENT: no such file or directory, open 'D:\\Client Work\\Acme Corp\\out.json'", "ENOENT: no such file or directory, open '<절대 경로>'"],
    ['공백 든 Windows 경로(따옴표 없음)', 'at D:\\Client Work\\Acme Corp\\a.ts:3:1 failed', 'at <절대 경로> failed'],
    ['공백이 둘 이상인 마디(Program Files (x86))', 'spawn C:\\Program Files (x86)\\Vendor Tool\\app.exe ENOENT', 'spawn <절대 경로> ENOENT'],
    ['공백 든 파일 이름(마지막 마디)', 'D:\\Acme Corp\\my report.xlsx 를 열 수 없다', '<절대 경로> 를 열 수 없다'],
    ['JSON 으로 적힌 경로(\\\\ 두 번)', '{"path":"D:\\\\Client Work\\\\x.ts","n":1}', '{"path":"<절대 경로>","n":1}'],
    ['공백 든 UNC','copy \\\\filesrv\\Team Share\\plan.xlsx 실패', 'copy <절대 경로> 실패'],
    ['슬래시로 쓴 UNC', 'read //filesrv/share/acme/plan.xlsx', 'read <절대 경로>'],
    ['file:// 주소(POSIX)', 'Cannot find module file:///opt/acme/build/x.mjs', 'Cannot find module <절대 경로>'],
    ['file:// 주소(Windows)', 'import file:///D:/acme/x.mjs failed', 'import <절대 경로> failed'],
    ['file://localhost', 'load file://localhost/D:/acme/x.mjs', 'load <절대 경로>'],
    ['목록에 없던 POSIX 뿌리 + 파일', 'at /data/acme-client/src/a.ts:3:1', 'at <절대 경로>'],
    ['CI 컨테이너(/__w)', 'cwd /__w/acme/acme', 'cwd <절대 경로>'],
    ['Git Bash 드라이브 경로(/d/…)', 'open /d/project/Other/secret.json', 'open <절대 경로>'],
    ['cygwin 드라이브 경로', 'open /cygdrive/d/acme/x', 'open <절대 경로>'],
    ['/run · /proc · /nix', 'read /run/secrets/db_password · /proc/1/environ · /nix/store/abc-x/bin', 'read <절대 경로> · <절대 경로> · <절대 경로>'],
    ['콜론 바로 뒤', 'cwd:/var/lib/acme/x', 'cwd:<절대 경로>'],
    ['공백 든 POSIX 경로(따옴표 안)', "open '/tmp/my dir/acme x.json'", "open '<절대 경로>'"],
  ])('%s', (_n, input, want) => {
    expect(scrubPaths(input, ctx)).toBe(want);
  });
  it('저장소 · 홈으로 이미 바꾼 file:// 주소는 그 표시를 남긴다', () => {
    expect(scrubPaths('import file:///C:/repo/scripts/a.ts · file:///C:/Users/kim/x.ts', { root: ROOT, homes: ['C:\\Users\\kim'] })).toBe('import file:///<저장소>/scripts/a.ts · file:///<홈>/x.ts');
  });
  it('주소 · 경로 별칭 · 상대 경로 · glob · MIME 은 그대로(지나치게 가리지 않는다)', () => {
    const t = "GET http://localhost:3001/api/models/a.json → 403 · POST /api/v1/export/models.xlsx · goto /models/12/columns · '@/components/a.tsx' · ./scripts/a.ts · packages/*/test/**/*.test.ts · text/html · a/b.ts · to match /abc/";
    expect(scrubPaths(t, ctx)).toBe(t);
  });
});

describe('repoFile — 주소 형식 · 드라이브가 섞인 이름도 저장소 밖(보안 [01] 수정 2)', () => {
  it.each([
    ['webpack:///C:/Users/kim/proj/x.ts'], ['file:/C:/Users/kim/proj/x.ts'], ['file://localhost/C:/Users/kim/proj/x.ts'], ['file://filesrv/share/kim/x.ts'],
    ['vscode-remote://ssh-remote+host/home/kim/proj/x.ts'], ['(C:/Users/kim/proj/x.ts'], ['sub/C:/Users/kim/proj/x.ts'],
  ])('%s → <저장소 밖>/x.ts', (name) => {
    expect(repoFile(name, ROOT)).toBe('<저장소 밖>/x.ts');
  });
  it('저장소 안을 가리키는 file: 주소(슬래시 하나 · localhost)는 상대 경로', () => {
    expect(repoFile('file:/C:/repo/scripts/a.ts', ROOT)).toBe('scripts/a.ts');
    expect(repoFile('file://localhost/C:/repo/scripts/a.ts', ROOT)).toBe('scripts/a.ts');
    expect(repoFile('file:///repo/x/a.ts', '/repo/x')).toBe('a.ts');
  });
});

describe('publishReport — 게시 뒤 정리 실패는 경고 · 최종 이동 실패는 되돌림(리뷰 [04] 수정 2)', () => {
  let hist = '';
  afterEach(() => { if (hist) rmSync(hist, { recursive: true, force: true }); hist = ''; });
  type Gen = { config: string; output: string };
  const allureOk = ({ config, output }: Gen) => {
    const c = JSON.parse(readFileSync(config, 'utf8'));
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, 'index.html'), `<html><head></head><body>보고서${singleBody()}</body></html>`);
    const prev = existsSync(c.historyPath) ? readFileSync(c.historyPath, 'utf8') : '';
    writeFileSync(c.historyPath, `${prev}${JSON.stringify({ uuid: 'u', name: c.name })}\n`);
    return 0;
  };
  const allureBad = () => 1;
  const PREV = `${JSON.stringify({ uuid: 'p', name: '이전 실행' })}\n`;
  const setup = () => {
    hist = mkdtempSync(join(tmpdir(), 'neodb-hist2-'));
    writeFileSync(join(hist, 'history.jsonl'), PREV);
    return { hist, runId: 'r1', name: 'NeoDB 시험 r1' };
  };
  const tmpDirs = (h: string) => readdirSync(h).filter((n) => n.startsWith('.tmp-'));
  const historyLines = (h: string) => readFileSync(join(h, 'history.jsonl'), 'utf8').split('\n').filter(Boolean);
  const busy = (what: string) => Object.assign(new Error(`EBUSY: resource busy or locked, ${what}`), { code: 'EBUSY' });
  const isReport = (p: string) => /[\\/]reports[\\/]r1$/.test(p);

  it('게시 완료 뒤 임시 폴더 정리가 실패해도 성공 — 경고만, 보고서 · 이력 한 행은 남는다', () => {
    const p = setup();
    const r = publishReport({ ...p, generate: allureOk, fsOps: { remove: () => { throw busy('rmdir'); } } });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/임시 폴더.*EBUSY/);
    expect(r.warnings[0]).not.toContain(hist);
    expect(r).toMatchObject({ before: 1, after: 2 });
    expect(existsSync(join(hist, 'reports', 'r1', 'index.html'))).toBe(true);
    expect(historyLines(hist)).toHaveLength(2);
    expect(JSON.parse(historyLines(hist)[1]).name).toBe('NeoDB 시험 r1');
  });
  it('정리가 되면 경고 없음 · 크기는 게시 전에 잰 값(게시 뒤 조회 없음)과 실제 파일이 같다', () => {
    const p = setup();
    const r = publishReport({ ...p, generate: allureOk });
    expect(r.warnings).toEqual([]);
    expect(r.size).toBe(statSync(join(hist, 'reports', 'r1', 'index.html')).size);
    expect(tmpDirs(hist)).toEqual([]);
  });
  it('보고서 이동(rename) 실패 → 게시 실패: 최종 폴더 · 이력을 남기지 않고, 다시 실행하면 성공', () => {
    const p = setup();
    const rename = (from: string, to: string) => { if (isReport(to)) throw busy('rename'); renameSync(from, to); };
    expect(() => publishReport({ ...p, generate: allureOk, fsOps: { rename } })).toThrow(/EBUSY/);
    expect(existsSync(join(hist, 'reports', 'r1'))).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
    expect(tmpDirs(hist)).toEqual([]);
    expect(publishReport({ ...p, generate: allureOk })).toMatchObject({ before: 1, after: 2 });
  });
  it('이력 이동(rename) 실패 → 옮긴 보고서를 되돌린다: 최종 폴더 · 이력 그대로, 다시 실행하면 성공', () => {
    const p = setup();
    const calls: string[] = [];
    const rename = (from: string, to: string) => {
      calls.push(to.endsWith('history.jsonl') ? 'history' : isReport(to) ? 'publish' : 'back');
      if (to.endsWith('history.jsonl')) throw busy('rename');
      renameSync(from, to);
    };
    expect(() => publishReport({ ...p, generate: allureOk, fsOps: { rename } })).toThrow(/EBUSY/);
    expect(calls).toEqual(['publish', 'history', 'back']);
    expect(existsSync(join(hist, 'reports', 'r1'))).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
    expect(tmpDirs(hist)).toEqual([]);
    expect(publishReport({ ...p, generate: allureOk })).toMatchObject({ before: 1, after: 2 });
  });
  it('이력 이동 실패 + 되돌리는 이동도 실패 → 보고서 폴더를 지워서 되돌린다', () => {
    const p = setup();
    const rename = (from: string, to: string) => { if (!isReport(to)) throw busy('rename'); renameSync(from, to); };
    expect(() => publishReport({ ...p, generate: allureOk, fsOps: { rename } })).toThrow(/EBUSY/);
    expect(existsSync(join(hist, 'reports', 'r1'))).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
  });
  it('되돌리기까지 실패하면 남은 보고서 폴더를 지우라고 알린다(이력은 그대로)', () => {
    const p = setup();
    const rename = (from: string, to: string) => { if (!isReport(to)) throw busy('rename'); renameSync(from, to); };
    const remove = (path: string, opt: object) => { if (isReport(path)) throw busy('rmdir'); rmSync(path, opt); };
    expect(() => publishReport({ ...p, generate: allureOk, fsOps: { rename, remove } })).toThrow(/되돌리지 못했다.*\.test-history\/reports\/r1.*지운 뒤/);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
    expect(tmpDirs(hist)).toEqual([]);
  });
  it('오류의 leftover 표시 — 보고서 폴더가 남았을 때만 true(test:report 가 ‘남기지 않았다’고 잘못 알리지 않게)', () => {
    const caught = (fsOps: object, generate = allureOk) => {
      const p = setup();
      try { publishReport({ ...p, generate, fsOps }); } catch (e) { return e as Error & { leftover?: boolean }; } finally { rmSync(hist, { recursive: true, force: true }); }
      throw new Error('던지지 않았다');
    };
    const rename = (from: string, to: string) => { if (!isReport(to)) throw busy('rename'); renameSync(from, to); };
    const remove = (path: string, opt: object) => { if (isReport(path)) throw busy('rmdir'); rmSync(path, opt); };
    expect(caught({ rename, remove }).leftover).toBe(true);
    expect(caught({ rename }).leftover).toBeUndefined();
    expect(caught({}, allureBad).leftover).toBeUndefined();
  });
  it('게시 전 실패 + 임시 폴더 정리 실패 → 원래 실패 이유를 그대로 알리고, 남은 임시 폴더는 다시 실행을 막지 않는다', () => {
    const p = setup();
    expect(() => publishReport({ ...p, generate: allureBad, fsOps: { remove: () => { throw busy('rmdir'); } } })).toThrow(/allure generate 종료 코드 1/);
    expect(existsSync(join(hist, 'reports', 'r1'))).toBe(false);
    expect(readFileSync(join(hist, 'history.jsonl'), 'utf8')).toBe(PREV);
    expect(tmpDirs(hist)).toHaveLength(1);
    expect(publishReport({ ...p, generate: allureOk })).toMatchObject({ before: 1, after: 2, warnings: [] });
  });
});

// ── T-P1-F083 수정 1 [TPF083-01] ─────────────────────────────────────────
// test:record 가 필수 러너(vitest · integration)마다 이번 실행의 실행 사실을 스스로 확인한다 — 기록 있음 · 시험 1건 이상 ·
// 건너뜀 · todo · 실행 안 함 · 예상된 실패 0(trace-lib taskStatus — trace:check 와 같은 규칙). 어기면 판정 ‘실패’ 요약을 저장하고 종료 1.

describe('[TPF083-01] runFactContentProblems — 필수 러너 실행 사실 내용 판정', () => {
  const runners = { vitest: 0, integration: 0 };
  it('정상 기록이면 문제 없음', () => {
    expect(runFactContentProblems(runners, okFacts)).toEqual([]);
  });
  it('기록 없음 — trace:test(runFactFileProblems)와 같은 문구', () => {
    expect(runFactContentProblems(runners, { vitest: okFacts.vitest, integration: null })).toEqual(['integration 실행 사실 기록 없음(vitest-integration-tasks.json)']);
    expect(runFactContentProblems(runners, undefined)).toEqual(['vitest 실행 사실 기록 없음(vitest-tasks.json)', 'integration 실행 사실 기록 없음(vitest-integration-tasks.json)']);
  });
  it('읽을 수 없는 기록 · 시험 0건', () => {
    expect(runFactContentProblems(runners, { vitest: '{', integration: factText([]) })).toEqual([
      expect.stringMatching(/^vitest 실행 사실 기록\(vitest-tasks\.json\)을 판정할 수 없다 — JSON 으로 읽을 수 없다/),
      'integration 실행한 시험이 0건이다(vitest-integration-tasks.json)',
    ]);
  });
  it('건너뜀 · todo · 실행 안 함(pending) · 예상된 실패는 통과가 아니다 — 실패 시험은 결과 JSON 쪽에서 센다', () => {
    const f = factText([{}, { mode: 'skip', state: 'skipped' }, { mode: 'todo', state: 'skipped' }, { state: 'pending' }, { fails: true }, { state: 'failed' }]);
    expect(runFactContentProblems(runners, { vitest: okFacts.vitest, integration: f })).toEqual([
      'integration 통과하지 않은 시험 — 건너뜀 1 · todo 1 · 실행 안 함(pending) 1 · 예상된 실패 1(vitest-integration-tasks.json — 시험 계획 §0-2)',
    ]);
  });
  it('돌리지 않은 러너 · 띄우지 못한 러너(-1)는 runnerVerdict 가 따로 실패시킨다 — 겹쳐 적지 않는다', () => {
    expect(runFactContentProblems({ vitest: 0 }, { vitest: okFacts.vitest })).toEqual([]);
    expect(runFactContentProblems({ vitest: 0, integration: -1 }, { vitest: okFacts.vitest })).toEqual([]);
  });
});

describe('[TPF083-01] buildSummary — 실행 사실을 어기면 판정 실패(이유 줄)', () => {
  const build = (facts: Record<string, string | null>, results: Record<string, unknown> = { vitest: okVitest, integration: okVitest }) =>
    buildSummary({ runId: 'r1', meta: meta(), results, facts, args, secrets: [], root: ROOT });
  it('통합 실행 사실 없음 → 실패', () => {
    const s = build({ vitest: okFacts.vitest, integration: null });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toContain('integration 실행 사실 기록 없음(vitest-integration-tasks.json)');
  });
  it('facts 를 주지 않으면(예전 호출) 기록 없음으로 본다 — 실패', () => {
    const s = buildSummary({ runId: 'r1', meta: meta(), results: { vitest: okVitest, integration: okVitest }, args, secrets: [], root: ROOT });
    expect(s.verdict).toBe('실패');
  });
  it('통합 0건(결과 · 실행 사실 모두 0건) → 실패', () => {
    const s = build({ vitest: okFacts.vitest, integration: factText([]) }, { vitest: okVitest, integration: { testResults: [] } });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toEqual(['integration 실행한 시험이 0건이다(vitest-integration-tasks.json)', 'integration 결과에 시험이 0건이다 — 실행하지 않은 시험은 통과가 아니다']);
  });
  it('통합 건너뜀 1 → 실패', () => {
    const s = build({ vitest: okFacts.vitest, integration: factText([{}, { mode: 'skip', state: 'skipped' }]) });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toContain('integration 통과하지 않은 시험 — 건너뜀 1(vitest-integration-tasks.json — 시험 계획 §0-2)');
  });
  it('통합 todo 1 → 실패', () => {
    const s = build({ vitest: okFacts.vitest, integration: factText([{}, { mode: 'todo', state: 'skipped' }]) });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toContain('integration 통과하지 않은 시험 — todo 1(vitest-integration-tasks.json — 시험 계획 §0-2)');
  });
  it('단위 0건 → 실패', () => {
    const s = build({ vitest: factText([]), integration: okFacts.integration }, { vitest: { testResults: [] }, integration: okVitest });
    expect(s.verdict).toBe('실패');
    expect(s.problems).toEqual(['vitest 실행한 시험이 0건이다(vitest-tasks.json)', 'vitest 결과에 시험이 0건이다 — 실행하지 않은 시험은 통과가 아니다']);
  });
  it('정상 → 통과 · 문제 없음', () => {
    const s = build(okFacts);
    expect(s.verdict).toBe('통과');
    expect(s.problems).toEqual([]);
  });
});

// 임시 저장소 — .trace/runs/<실행>/ 에 meta · 결과 · 실행 사실을 둔다(빠뜨릴 것은 omit 으로)
const RUN = '2026-12-03T01-02-03-004Z';
function fakeRepo(omit: string[] = [], over: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'neodb-rec-run-'));
  const dir = join(root, '.trace', 'runs', RUN);
  mkdirSync(dir, { recursive: true });
  const files: Record<string, string> = {
    'meta.json': JSON.stringify(meta()),
    'vitest.json': JSON.stringify(okVitest),
    'integration.json': JSON.stringify(okVitest),
    'vitest-tasks.json': okFacts.vitest,
    'vitest-integration-tasks.json': okFacts.integration,
    ...over,
  };
  for (const [f, text] of Object.entries(files)) if (!omit.includes(f)) writeFileSync(join(dir, f), text);
  return root;
}
const outFiles = (root: string) => (existsSync(join(root, 'docs', 'impl', 'test-runs')) ? readdirSync(join(root, 'docs', 'impl', 'test-runs')).sort() : []);

describe('[TPF083-01] recordLatestRun — 최근 실행을 읽어 요약 두 파일을 만든다', () => {
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
  const record = (root: string) => recordLatestRun({ root, args: { ...args, task: 'T-X-01' }, env: {}, homes: [] });
  it('정상 실행 → 통과 요약', () => {
    const root = fakeRepo();
    roots.push(root);
    const { runId, summary } = record(root);
    expect(runId).toBe(RUN);
    expect(summary.verdict).toBe('통과');
    expect(outFiles(root)).toEqual([`${summary.file}.json`, `${summary.file}.md`]);
  });
  it('통합 실행 사실 파일이 없으면 → 실패 요약(이유 줄)을 저장한다', () => {
    const root = fakeRepo(['vitest-integration-tasks.json']);
    roots.push(root);
    const { summary } = record(root);
    expect(summary.verdict).toBe('실패');
    expect(summary.problems).toContain('integration 실행 사실 기록 없음(vitest-integration-tasks.json)');
    expect(readFileSync(join(root, 'docs', 'impl', 'test-runs', `${summary.file}.md`), 'utf8')).toContain('- integration 실행 사실 기록 없음(vitest-integration-tasks.json)');
  });
  it('실행이 없음 · meta 깨짐 · 같은 이름 있음 → 거부(파일을 만들지 않는다)', () => {
    const empty = mkdtempSync(join(tmpdir(), 'neodb-rec-run-'));
    roots.push(empty);
    expect(() => record(empty)).toThrow(/실행이 없다/);
    const broken = fakeRepo();
    roots.push(broken);
    writeFileSync(join(broken, '.trace', 'runs', RUN, 'meta.json'), '{');
    expect(() => record(broken)).toThrow(/meta\.json 을 읽지 못했다/);
    const twice = fakeRepo();
    roots.push(twice);
    record(twice);
    expect(() => record(twice)).toThrow(/이미 있다/);
    expect(outFiles(twice)).toHaveLength(2);
  });
});

describe('[TPF083-01] test:record 명령 — 통과 요약일 때만 종료 0(실패 요약이면 저장 뒤 종료 1)', () => {
  const SCRIPTS = ['test-record.mjs', 'test-record-lib.mjs', 'trace-runner.mjs', 'trace-lib.mjs', 'vitest-task-reporter.mjs'];
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) removeRepo(r); });
  // 스크립트를 임시 저장소에 복사해 돌린다 — 기준 폴더(root)는 스크립트 위치에서 정해진다(실제 docs/impl/test-runs 를 건드리지 않는다)
  const runCli = (omit: string[] = [], over: Record<string, string> = {}) => {
    const root = fakeRepo(omit, over);
    roots.push(root);
    mkdirSync(join(root, 'scripts'));
    for (const f of SCRIPTS) writeFileSync(join(root, 'scripts', f), readFileSync(new URL(`../${f}`, import.meta.url)));
    linkDeps(root); // trace-lib 가 불러오는 typescript(T-P4-009a)
    // test:record 진입점의 관문 실행 막기 규칙(TP113-08 — e2e/fixtures/e2e-guard-rules.mjs)
    mkdirSync(join(root, 'e2e', 'fixtures'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'fixtures', 'e2e-guard-rules.mjs'), readFileSync(new URL('../../e2e/fixtures/e2e-guard-rules.mjs', import.meta.url)));
    const r = spawnSync(process.execPath, [join(root, 'scripts', 'test-record.mjs'), '--task', 'T-X-01', '--gate', 'G1', '--round', '1'], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, files: outFiles(root) };
  };
  it('통합 실행 사실 없음 → 실패 요약 두 파일 + 종료 1', () => {
    const r = runCli(['vitest-integration-tasks.json']);
    expect(r.status).toBe(1);
    expect(r.out).toContain('판정 실패');
    expect(r.out).toContain('integration 실행 사실 기록 없음(vitest-integration-tasks.json)');
    expect(r.files).toHaveLength(2);
  });
  it('통합 결과 0건 → 종료 1', () => {
    const r = runCli([], { 'integration.json': JSON.stringify({ testResults: [] }), 'vitest-integration-tasks.json': factText([]) });
    expect(r.status).toBe(1);
    expect(r.out).toContain('integration 실행한 시험이 0건이다');
  });
  it('정상 실행 → 통과 요약 + 종료 0', () => {
    const r = runCli();
    expect(r.out).toContain('판정 통과');
    expect(r.status).toBe(0);
    expect(r.files).toHaveLength(2);
  });
});

describe('[TP111C-S01] 보고서 하단 Powered by 외부 링크 — 묻힌 스크립트(gzip + base64)까지 풀어 지우고, 남으면 게시하지 않는다', () => {
  const APP = 'const ee=()=>(0,$.Y)("div",{className:Q.QQ,children:(0,$.FD)("a",{href:"https://allurereport.org",target:"_blank",rel:"noreferrer",children:[(0,$.Y)(E.EY,{children:"Powered by"})]})});';
  const single = (scripts: Record<string, string>, gz = true) => {
    const enc = Object.fromEntries(Object.entries(scripts).map(([k, v]) => [k, (gz ? gzipSync(Buffer.from(v), { level: 9 }) : Buffer.from(v)).toString('base64')]));
    return `<html><head></head><body><script id="allure-single-file-assets" type="application/json">${JSON.stringify(enc)}</script><script>mainScript.src = "${Object.keys(scripts)[0]}";</script></body></html>`;
  };

  it('[TP111C-S01] 링크 속성(href · target · rel)만 지우고 글(Powered by)은 남긴다 — HTML 글 검사(externalRefs)는 원래도 못 본다(대조)', () => {
    const html = single({ 'app-1.js': APP, 'x.js': 'const y=1;' });
    expect(externalRefs(html)).toEqual([]);
    expect(scriptExternalLinks(html)).toEqual(['app-1.js: https://allurereport.org']);
    const r = stripPoweredBy(html);
    expect(r.removed).toBe(1);
    expect(scriptExternalLinks(r.html)).toEqual([]);
    const app = embeddedScripts(r.html)['app-1.js'];
    expect(app).toContain('(0,$.FD)("a",{children:[');
    expect(app).toContain('Powered by');
    expect(embeddedScripts(r.html)['x.js']).toBe('const y=1;');
    expect(stripPoweredBy(single({ 'app-1.js': APP }, false)).removed).toBe(1);
  });

  it('[TP111C-S01] 지우기가 빗나간 꼴(판이 바뀐 경우)이나 다른 외부 링크는 남은 것으로 센다', () => {
    const moved = single({ 'app-2.js': APP.replace('href:"https://allurereport.org"', 'href:"https://allurereport.org/docs"') });
    expect(stripPoweredBy(moved).removed).toBe(0);
    expect(scriptExternalLinks(stripPoweredBy(moved).html)).toEqual(['app-2.js: https://allurereport.org/docs']);
    expect(scriptExternalLinks(single({ 'a.js': 'const u="see allurereport.org";' }))).toEqual(['a.js: allurereport.org']);
    expect(scriptExternalLinks(single({ 'b.js': "x({href:'https://example.test/a'})" }))).toEqual(['b.js: https://example.test/a']);
    expect(() => scriptExternalLinks('<html>묻힌 스크립트 없음</html>')).toThrow(/묻힌 자산 요소/); // TP111C-10 — 빈 목록(통과)이 아니다
  });

  it('[TP111C-S01] 설치된 Allure Awesome 묶음으로 만든 한 파일 보고서 — 링크 1개를 지우고 남은 외부 링크 0(판이 바뀌면 실패)', async () => {
    const sa = await import('@allurereport/plugin-api/static-assets');
    const tar = new URL('../../node_modules/@allurereport/plugin-awesome/dist/static/report.tar', import.meta.url);
    const assets = await sa.readReportStaticAssets(tar);
    const mainJs = assets.manifest['main.js'];
    const html = `<html><head></head><body>${sa.createSingleFileScripts(sa.selectReportStaticFiles(assets, undefined), mainJs)}</body></html>`;
    expect(scriptExternalLinks(html)).toEqual([`${mainJs}: https://allurereport.org`]);
    const r = stripPoweredBy(html);
    expect(r.removed).toBe(1);
    expect(scriptExternalLinks(r.html)).toEqual([]);
    expect(externalRefs(r.html)).toEqual([]);
  });

  it('[TP111C-S01] publishReport: 지운 보고서만 게시 · 링크가 남는 보고서는 게시하지 않는다(최종 폴더 · 이력 그대로)', () => {
    const h = mkdtempSync(join(tmpdir(), 'neodb-hist-s01-'));
    try {
      const gen = (html: string) => ({ config, output }: { config: string; output: string }) => {
        const c = JSON.parse(readFileSync(config, 'utf8'));
        mkdirSync(output, { recursive: true });
        writeFileSync(join(output, 'index.html'), html);
        writeFileSync(c.historyPath, `${JSON.stringify({ uuid: 'u', name: c.name })}\n`);
        return 0;
      };
      const bad = single({ 'app-3.js': APP.replace('https://allurereport.org"', 'https://allurereport.org/x"') });
      expect(() => publishReport({ hist: h, runId: 'r0', name: 'n0', generate: gen(bad) })).toThrow(/외부 링크가 남았다.*app-3\.js: https:\/\/allurereport\.org\/x/);
      expect(existsSync(join(h, 'reports', 'r0'))).toBe(false);
      const r = publishReport({ hist: h, runId: 'r1', name: 'n1', generate: gen(single({ 'app-1.js': APP })) });
      expect(scriptExternalLinks(readFileSync(r.index, 'utf8'))).toEqual([]);
      expect(embeddedScripts(readFileSync(r.index, 'utf8'))['app-1.js']).toContain('Powered by');
    } finally {
      rmSync(h, { recursive: true, force: true });
    }
  });
});

describe('[TP111C-10] 한 파일 보고서의 묻힌 앱 스크립트 — 찾고 풀었음을 확인한 뒤에만 게시', () => {
  const APP = 'const ee=()=>(0,$.FD)("a",{href:"https://allurereport.org",target:"_blank",rel:"noreferrer",children:["Powered by"]});';
  const gz = (t: string) => gzipSync(Buffer.from(t), { level: 9 }).toString('base64');
  const boot = (main: string) => `<script>(function(){const mainScript=document.createElement("script");mainScript.src = "${main}";})();</script>`;
  // 속성 순서 · 따옴표를 바꾼 자산 요소
  const reordered = (assets: Record<string, string>, main = 'app-1.js') =>
    `<html><body><script type='application/json' data-x="1" id='allure-single-file-assets'>${JSON.stringify(assets)}</script>${boot(main)}</body></html>`;
  const gen = (html: string) => ({ config, output }: { config: string; output: string }) => {
    const c = JSON.parse(readFileSync(config, 'utf8'));
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, 'index.html'), html);
    writeFileSync(c.historyPath, `${JSON.stringify({ uuid: 'u', name: c.name })}\n`);
    return 0;
  };
  const withHist = (fn: (h: string) => void) => {
    const h = mkdtempSync(join(tmpdir(), 'neodb-hist-10-'));
    try { fn(h); } finally { rmSync(h, { recursive: true, force: true }); }
  };

  it('[TP111C-10] 속성 순서가 바뀐 자산 요소도 찾아 Powered by 링크를 지우고 게시한다', () => withHist((h) => {
    const html = reordered({ 'app-1.js': gz(APP) });
    expect(scriptExternalLinks(html)).toEqual(['app-1.js: https://allurereport.org']);
    const r = stripPoweredBy(html);
    expect(r.removed).toBe(1);
    expect(r.html).toContain("<script type='application/json' data-x=\"1\" id='allure-single-file-assets'>");
    expect(scriptExternalLinks(r.html)).toEqual([]);
    const p = publishReport({ hist: h, runId: 'r1', name: 'n1', generate: gen(html) });
    expect(embeddedScripts(readFileSync(p.index, 'utf8'))['app-1.js']).toContain('Powered by');
  }));

  it('[TP111C-10] 속성 순서가 바뀌고 지우기가 빗나간 링크 — 빈 목록으로 통과하지 않고 게시 안 함', () => withHist((h) => {
    const html = reordered({ 'app-1.js': gz(APP.replace('allurereport.org"', 'allurereport.org/x"')) });
    expect(scriptExternalLinks(html)).toEqual(['app-1.js: https://allurereport.org/x']);
    expect(() => publishReport({ hist: h, runId: 'r1', name: 'n1', generate: gen(html) })).toThrow(/외부 링크가 남았다/);
    expect(existsSync(join(h, 'reports', 'r1'))).toBe(false);
  }));

  it.each([
    ['자산 요소 없음', '<html><body>보고서</body></html>', /묻힌 자산 요소.*0개/],
    ['자산 요소 둘', `<html><body><script id="allure-single-file-assets" type="application/json">{}</script>${reordered({ 'app-1.js': gz('x();') })}</body></html>`, /2개/],
    ['자산 JSON 깨짐', `<html><body><script id="allure-single-file-assets" type="application/json">{"app-1.js":</script>${boot('app-1.js')}</body></html>`, /JSON 을 읽지 못했다/],
    ['자산 비었음', reordered({}), /비었다/],
    ['부트 스크립트(mainScript.src) 없음', `<html><body><script id="allure-single-file-assets" type="application/json">${JSON.stringify({ 'app-1.js': gz('x();') })}</script></body></html>`, /mainScript\.src.*0개/],
    ['앱 스크립트가 자산에 없음', reordered({ 'other.js': gz('x();') }), /app-1\.js 이 자산에 없다/],
    ['깨진 base64', reordered({ 'app-1.js': 'H4sI!!!!' }), /base64 가 아니다/],
    ['깨진 gzip', reordered({ 'app-1.js': Buffer.from([0x1f, 0x8b, 8, 0, 1, 2, 3, 4, 5, 6]).toString('base64') }), /gzip 을 풀지 못했다/],
    ['UTF-8 이 아닌 자산', reordered({ 'app-1.js': Buffer.from([0xff, 0xfe, 0xfd]).toString('base64') }), /UTF-8/],
    ['다른 자산이 깨짐', reordered({ 'app-1.js': gz('x();'), 'b.js': 'H4sI' }), /묻힌 자산 b\.js 의 gzip/],
    ['앱 스크립트가 빈 글', reordered({ 'app-1.js': gz('  ') }), /비었다/],
  ])('[TP111C-10] %s → 던지고 게시하지 않는다(최종 폴더 · 이력 그대로)', (_t, html, msg) => withHist((h) => {
    expect(() => scriptExternalLinks(html)).toThrow(msg);
    expect(() => publishReport({ hist: h, runId: 'r1', name: 'n1', generate: gen(html) })).toThrow(/묻힌 앱 스크립트를 확인하지 못해 게시하지 않는다/);
    expect(existsSync(join(h, 'reports', 'r1'))).toBe(false);
    expect(existsSync(join(h, 'history.jsonl'))).toBe(false);
  }));
});
