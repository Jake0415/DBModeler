// T-P1-F083 — trace:test 의 통합 시험 러너(integration) 판정 · 실행 사실 · 요약
// 실제 vitest 를 다시 띄우지 않는다(재귀 실행 금지) — 판정 · 요약 함수만 직접 부른다.
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { integrationRunArgs, metaRunnerProblems, REQUIRED_RUNNERS, runFactFileProblems, runnerVerdict } from '../trace-runner.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { INTEGRATION_TASK_FILE, mergeTaskFiles, TASK_FILE, TASK_FILE_VERSION } from '../vitest-task-reporter.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { runFactProblems, testOutcomes, untaggedNonPassing } from '../trace-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { buildSummary, renderSummaryMd } from '../test-record-lib.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { judgeIntegrationRun } from '../integration-verdict.mjs';

const ROOT = 'C:/repo';
const ok = { vitest: 0, integration: 0 };
const files = { vitest: true, integration: true };

describe('runnerVerdict — 통합 시험 러너(integration)', () => {
  it('integration 은 필수 러너다', () => {
    expect(REQUIRED_RUNNERS).toEqual(['vitest', 'integration']);
  });

  it('통합 통과: 단위 · 통합 모두 0 이고 결과 파일이 있으면 통과', () => {
    expect(runnerVerdict(ok, files)).toEqual({ ok: true, problems: [] });
  });

  it('통합 실패 1(종료 코드 1 — 실패 시험 · 건너뜀 판정 리포터) 이면 실패', () => {
    expect(runnerVerdict({ ...ok, integration: 1 }, files)).toEqual({ ok: false, problems: ['integration 종료 코드 1'] });
  });

  it('통합 러너를 띄우지 못하면(-1) 실패', () => {
    expect(runnerVerdict({ ...ok, integration: -1 }, { ...files, integration: false }).problems).toEqual(['integration 실행 실패(종료 코드 -1)']);
  });

  it('통합 결과 파일(integration.json)이 없으면 종료 코드 0 이어도 실패', () => {
    expect(runnerVerdict(ok, { ...files, integration: false })).toEqual({ ok: false, problems: ['integration 결과 파일 없음'] });
  });

  it('통합 러너를 돌리지 않은 실행(runners 에 integration 없음)은 실패 — 실행하지 않은 시험은 통과가 아니다', () => {
    expect(runnerVerdict({ vitest: 0 }, { vitest: true })).toEqual({ ok: false, problems: ['integration 실행 기록 없음'] });
  });

  it('end 관문(meta) — 통합 종료 코드 ≠ 0 이면 러너 실패', () => {
    const meta = { state: 'done', runners: { ...ok, integration: 1 }, runnerResults: files, runnersOk: false };
    expect(metaRunnerProblems(meta)).toEqual(['러너 실패 — integration 종료 코드 1']);
  });
});

describe('runFactFileProblems — 러너별 실행 사실 기록', () => {
  it('단위 · 통합 실행 사실 기록이 모두 있으면 문제 없음', () => {
    expect(runFactFileProblems(ok, { vitest: true, integration: true })).toEqual([]);
  });

  it('통합 실행 사실 기록이 없으면 실패(파일 이름을 알린다)', () => {
    expect(runFactFileProblems(ok, { vitest: true, integration: false })).toEqual([`integration 실행 사실 기록 없음(${INTEGRATION_TASK_FILE})`]);
  });

  it('러너를 띄우지 못한(-1) 경우 · 돌리지 않은 러너는 기록을 요구하지 않는다(러너 판정이 따로 실패시킨다)', () => {
    expect(runFactFileProblems({ vitest: 0, integration: -1 }, { vitest: true, integration: false })).toEqual([]);
    expect(runFactFileProblems({ vitest: 0 }, { vitest: true })).toEqual([]);
  });

  it('단위 기록 파일과 통합 기록 파일은 이름이 다르다(섞이지 않게)', () => {
    expect(INTEGRATION_TASK_FILE).not.toBe(TASK_FILE);
  });
});

describe('integrationRunArgs — 통합 러너 명령', () => {
  const args = integrationRunArgs('/run');
  it('통합 설정으로 돌리고 판정 리포터(건너뜀 = 실패)를 함께 붙인다 — CLI 리포터는 설정의 리포터를 대신한다', () => {
    expect(args.slice(0, 4)).toEqual(['vitest', 'run', '-c', 'vitest.integration.config.ts']);
    expect(args).toContain('--reporter=./scripts/integration-verdict.mjs');
    expect(args).toContain('--reporter=./scripts/vitest-task-reporter.mjs');
    expect(args).toContain('--reporter=./scripts/allure-vitest-reporter.mjs');
    expect(args).toContain('--includeTaskLocation');
  });
  it('JSON 결과는 integration.json 으로', () => {
    expect(args.find((a: string) => a.startsWith('--outputFile.json='))).toMatch(/[\\/]run[\\/]integration\.json$/);
  });
});

// 실행 사실 기록(vitest-task-reporter 형식)
const rec = (file: string, name: string, over: Record<string, unknown> = {}) => ({ file, line: 1, column: 1, name, fullName: name, mode: 'run', fails: false, state: 'passed', ...over });
const taskText = (tests: ReturnType<typeof rec>[], reason = 'passed') => JSON.stringify({
  version: TASK_FILE_VERSION, runner: 'vitest', reason,
  modules: [...new Set(tests.map((t) => t.file))].map((file) => ({ file, state: 'passed', errors: 0, tests: tests.filter((t) => t.file === file).length })),
  tests,
});
const UNIT = 'packages/a/test/a.test.ts';
const INTEG = 'packages/db/test/integration/x.integration.ts';
const vitestJson = (file: string, statuses: string[]) => ({ testResults: [{ name: `${ROOT}/${file}`, status: 'passed', message: '', assertionResults: statuses.map((s, i) => ({ ancestorTitles: [], title: `t${i}`, status: s, failureMessages: [] })) }] });

describe('mergeTaskFiles — 단위 · 통합 실행 사실 합치기(trace:check)', () => {
  it('두 기록을 합친다 — 모듈 · 시험이 모두 남는다', () => {
    const { tasks, problem } = mergeTaskFiles([
      { file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) },
      { file: INTEGRATION_TASK_FILE, text: taskText([rec(INTEG, '[ARCH-13.1] 통합')]) },
    ]);
    expect(problem).toBeNull();
    expect(tasks.modules.map((m: { file: string }) => m.file)).toEqual([UNIT, INTEG]);
    expect(tasks.tests.map((t: { name: string }) => t.name)).toEqual(['u', '[ARCH-13.1] 통합']);
  });

  it('통합 실행 사실이 없으면 판정할 수 없다(tasks = null · 이유에 파일 이름)', () => {
    const r = mergeTaskFiles([{ file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) }, { file: INTEGRATION_TASK_FILE, text: null }]);
    expect(r.tasks).toBeNull();
    expect(r.problem).toBe(`${INTEGRATION_TASK_FILE} 없음`);
  });

  it('통합 기록 형식이 다르면 판정할 수 없다', () => {
    const r = mergeTaskFiles([{ file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) }, { file: INTEGRATION_TASK_FILE, text: '{' }]);
    expect(r.tasks).toBeNull();
    expect(r.problem).toMatch(new RegExp(`^${INTEGRATION_TASK_FILE.replace('.', '\\.')} JSON 으로 읽을 수 없다`));
  });

  it('중단된 실행이 하나라도 있으면 reason = interrupted', () => {
    const { tasks } = mergeTaskFiles([
      { file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) },
      { file: INTEGRATION_TASK_FILE, text: taskText([rec(INTEG, 'i')], 'interrupted') },
    ]);
    expect(tasks.reason).toBe('interrupted');
  });

  it('합친 기록으로 통합 시험 제목의 [ID] 가 행 판정(testOutcomes)에 잡힌다', () => {
    const { tasks } = mergeTaskFiles([
      { file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) },
      { file: INTEGRATION_TASK_FILE, text: taskText([rec(INTEG, '[ARCH-13.1] 롤백')]) },
    ]);
    expect(testOutcomes({ results: [], tasks, base: ROOT })).toContainEqual({ runner: 'vitest', file: INTEG, title: '[ARCH-13.1] 롤백', outcome: 'pass' });
  });

  it('통합 건너뜀 1 → 태그 없는 통과하지 않은 시험(끝 관문 실패) · 행 판정은 skip', () => {
    const { tasks } = mergeTaskFiles([
      { file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) },
      { file: INTEGRATION_TASK_FILE, text: taskText([rec(INTEG, '건너뜀', { mode: 'skip', state: 'skipped' })]) },
    ]);
    expect(untaggedNonPassing({ results: [], tasks, ids: new Set(), base: ROOT })).toEqual([{ runner: 'vitest', file: INTEG, line: 1, title: '건너뜀', status: 'skipped' }]);
    expect(testOutcomes({ results: [], tasks, base: ROOT })[1].outcome).toBe('skip');
  });

  it('합친 기록은 vitest.json + integration.json 과 파일별 시험 수가 맞는다 — 한쪽만 합치면 맞지 않음', () => {
    const results = [{ name: 'vitest.json', json: vitestJson(UNIT, ['passed']) }, { name: 'integration.json', json: vitestJson(INTEG, ['passed']) }];
    const both = mergeTaskFiles([
      { file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) },
      { file: INTEGRATION_TASK_FILE, text: taskText([rec(INTEG, 'i')]) },
    ]).tasks;
    expect(runFactProblems({ tasks: both, results, base: ROOT })).toEqual([]);
    const unitOnly = mergeTaskFiles([{ file: TASK_FILE, text: taskText([rec(UNIT, 'u')]) }]).tasks;
    expect(runFactProblems({ tasks: unitOnly, results, base: ROOT })[0]).toMatch(/맞지 않는다/);
  });
});

describe('통합 판정 리포터(integration-verdict) — 건너뜀 1 은 실패', () => {
  it('건너뛴 통합 시험 1건이 있으면 판정 실패(종료 코드 1 의 이유)', () => {
    const v = judgeIntegrationRun({ reason: 'passed', unhandledErrors: [], modules: [{ file: INTEG, errors: [], tests: [
      { fullName: '통과', mode: 'run', fails: false, state: 'passed', errors: [], note: null },
      { fullName: '건너뜀', mode: 'skip', fails: false, state: 'skipped', errors: [], note: null },
    ] }] });
    expect(v.ok).toBe(false);
    expect(v.problems).toEqual([`건너뜀: 건너뜀 (${INTEG})`]);
  });
});

describe('test:record 요약 — integration 줄', () => {
  const meta = (over: Record<string, unknown> = {}) => ({
    state: 'done', at: '2026-12-03T01:00:00.000Z', finishedAt: '2026-12-03T01:01:00.000Z', commit: 'abc1234', dirty: false, inputsHash: 'h', changedDuringRun: false,
    runners: ok, runnerResults: files, runnersOk: true, ...over,
  });
  const args = { task: 'T-P1-F083', phase: null, gate: 'G1', round: '처음', model: 'claude-opus-5-5 · medium' };
  // 실행 사실 기록(T-P1-F083 수정 1 — test:record 가 직접 확인한다): 기본 = 단위 1 · 통합 2 통과
  const okFacts = { vitest: taskText([rec(UNIT, '가')]), integration: taskText([rec(INTEG, '가'), rec(INTEG, '나')]) };
  const build = (m: unknown, integration: unknown) => buildSummary({ runId: 'r1', meta: m, results: { vitest: vitestJson(UNIT, ['passed']), integration }, facts: okFacts, args, secrets: [], root: ROOT });

  it('통합 통과 → 러너 표에 integration 줄 · 판정 통과', () => {
    const s = build(meta(), vitestJson(INTEG, ['passed', 'passed']));
    expect(s.runners.integration).toEqual({ exitCode: 0, result: true, passed: 2, failed: 0, skipped: 0, notRun: 0, flaky: 0 });
    expect(s.verdict).toBe('통과');
    expect(renderSummaryMd(s)).toMatch(/\| integration \| 0 \| 있음 \| 2 \| 0 \| 0 \| 0 \| 0 \|/);
  });

  it('통합 실패 1 → 판정 실패 · 실패 목록에 runner integration', () => {
    const s = build(meta({ runners: { ...ok, integration: 1 }, runnersOk: false }), vitestJson(INTEG, ['passed', 'failed']));
    expect(s.verdict).toBe('실패');
    expect(s.runners.integration.failed).toBe(1);
    expect(s.failures[0].runner).toBe('integration');
    expect(s.problems).toContain('러너 실패 — integration 종료 코드 1');
  });

  it('통합 건너뜀 1 → 판정 실패', () => {
    const s = build(meta({ runners: { ...ok, integration: 1 }, runnersOk: false }), vitestJson(INTEG, ['passed', 'skipped']));
    expect(s.runners.integration.skipped).toBe(1);
    expect(s.problems).toContain('건너뛴 시험 1');
    expect(s.verdict).toBe('실패');
  });

  it('통합 결과 파일 없음 → 미실행 · 판정 실패', () => {
    const s = build(meta({ runnerResults: { ...files, integration: false }, runnersOk: false }), null);
    expect(s.runners.integration).toMatchObject({ exitCode: 0, result: false, passed: null });
    expect(s.problems).toEqual(expect.arrayContaining(['러너 실패 — integration 결과 파일 없음', 'integration 결과 없음 — 미실행']));
    expect(s.verdict).toBe('실패');
  });

  it('통합 러너를 돌리지 않은 실행 → 판정 실패', () => {
    const s = build(meta({ runners: { vitest: 0 }, runnerResults: { vitest: true } }), undefined);
    expect(s.problems).toContain('러너 실패 — integration 실행 기록 없음');
    expect(s.verdict).toBe('실패');
  });
});
