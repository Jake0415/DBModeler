// trace:test 전용 vitest 리포터 — 시험마다 **실행 사실**을 .trace/runs/<시각>/vitest-tasks.json 에 남긴다(T-P0-03 수정 2).
//   NEODB_VITEST_TASKS = 기록 파일 경로  (scripts/trace-test.mjs 가 넣는다)
// 왜: vitest JSON 리포터는 it.fails 가 예상대로 실패하면 status 'passed' 로 남기고 fails 표시가 없다. 시험 파일 글을 읽어 찾는 방식은
//   별칭 import · 옵션 객체({ fails: true }) · 실행 때 정해지는 제목을 놓친다 → 러너가 실제로 돌린 시험의 옵션과 결과를 받는다.
// 근거(vitest 5.1.2 — node_modules/vitest/dist/chunks):
//   plugin.d.*.d.ts  Reporter.onTestRunEnd(testModules, unhandledErrors, reason) · TestModule(moduleId · state() · errors() · children.allTests())
//                    · TestCase(name · fullName · options · location · result()) · TaskOptions(fails · mode: run | only | skip | todo)
//   cli-api.*.js     buildOptions(task) → fails: task.type === 'test' && task.fails (러너가 it.fails · { fails: true } 로 넣은 값)
//   location 은 includeTaskLocation 이 켜져 있을 때만 온다(trace-test 가 --includeTaskLocation 을 붙인다) — 없으면 null
// 설정 파일(vitest.config.ts)에는 넣지 않는다 — 일반 `npm test` 는 이 기록을 만들지 않는다.
// 판정은 trace-lib(taskStatus · untaggedNonPassing · testOutcomes · runFactProblems)가 한다. 이 파일은 기록 형식만 안다.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';

export const TASK_FILE = 'vitest-tasks.json';
/** 통합 시험(vitest.integration.config.ts) 실행 사실 — 단위 기록과 파일이 섞이지 않게 따로(T-P1-F083) */
export const INTEGRATION_TASK_FILE = 'vitest-integration-tasks.json';
export const TASK_FILE_VERSION = 1;

const relFile = (moduleId, root) => relative(root, String(moduleId)).replace(/\\/g, '/');

/**
 * vitest TestCase → 실행 사실 한 건.
 * { file(기준 폴더 기준 '/' 경로), line, column(없으면 null), name(시험 제목 자체 — 실행 때의 글), fullName(describe 포함),
 *   mode('run' | 'only' | 'skip' | 'todo'), fails(예상된 실패 선언 — 참 · 거짓), state('passed' | 'failed' | 'skipped' | 'pending') }
 */
export function taskRecord(testCase, root) {
  const options = testCase.options ?? {};
  const loc = testCase.location;
  return {
    file: relFile(testCase.module.moduleId, root),
    line: loc?.line ?? null,
    column: loc?.column ?? null,
    name: testCase.name,
    fullName: testCase.fullName ?? testCase.name,
    mode: options.mode,
    fails: Boolean(options.fails),
    state: testCase.result().state,
  };
}

/**
 * 실행 전체 → 기록 파일 내용.
 * { version, runner: 'vitest', reason(실행이 끝난 이유 — passed | failed | interrupted), modules: [{ file, state, errors(수), tests(수) }], tests: [taskRecord] }
 * modules 는 시험이 0건인 파일(불러오기 실패)도 남긴다 — '이 파일은 러너가 돌렸다'는 사실.
 */
export function buildTaskFile(testModules, { root, reason = null } = {}) {
  const modules = [];
  const tests = [];
  for (const m of testModules) {
    const own = [...m.children.allTests()].map((t) => taskRecord(t, root));
    modules.push({ file: relFile(m.moduleId, root), state: m.state(), errors: m.errors().length, tests: own.length });
    tests.push(...own);
  }
  return { version: TASK_FILE_VERSION, runner: 'vitest', reason, modules, tests };
}

const isStr = (v) => typeof v === 'string' && v.length > 0;
/**
 * 기록 파일 글 → { tasks, problem }. 읽을 수 없거나 형식이 다르면 tasks = null · problem = 이유(판정할 수 없음 = 통과 아님).
 * 모르는 값을 통과로 읽지 않게 시험마다 file · name · mode · state(글) · fails(참 · 거짓)를 확인한다.
 */
export function parseTaskFile(text) {
  const bad = (problem) => ({ tasks: null, problem });
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return bad(`JSON 으로 읽을 수 없다(${e.message})`);
  }
  if (!data || typeof data !== 'object') return bad('내용이 객체가 아니다');
  if (data.version !== TASK_FILE_VERSION) return bad(`version 이 ${TASK_FILE_VERSION} 이 아니다(${data.version})`);
  if (!Array.isArray(data.modules) || !Array.isArray(data.tests)) return bad('modules · tests 가 배열이 아니다');
  const m = data.modules.findIndex((x) => !x || !isStr(x.file));
  if (m >= 0) return bad(`modules[${m}] 에 file 이 없다`);
  const t = data.tests.findIndex((x) => !x || !isStr(x.file) || typeof x.name !== 'string' || !isStr(x.mode) || !isStr(x.state) || typeof x.fails !== 'boolean');
  if (t >= 0) return bad(`tests[${t}] 의 형식이 다르다(file · name · mode · state · fails)`);
  return { tasks: data, problem: null };
}

/**
 * 여러 실행 사실 기록(단위 · 통합)을 하나로 합친다 — trace:check 가 행 판정 · 끝 관문에 쓴다(T-P1-F083).
 * parts: [{ file(기록 파일 이름), text(글 — 없으면 null) }]. 하나라도 없거나 읽을 수 없으면 tasks = null · problem = '<파일> <이유>'
 * (판정할 수 없음 = 통과 아님). 합친 reason 은 하나라도 interrupted 면 interrupted, failed 면 failed.
 */
export function mergeTaskFiles(parts) {
  const all = [];
  for (const { file, text } of parts) {
    if (text == null) return { tasks: null, problem: `${file} 없음` };
    const { tasks, problem } = parseTaskFile(text);
    if (!tasks) return { tasks: null, problem: `${file} ${problem}` };
    all.push(tasks);
  }
  const reasons = all.map((t) => t.reason);
  const reason = ['interrupted', 'failed'].find((r) => reasons.includes(r)) ?? reasons[0] ?? null;
  return { tasks: { version: TASK_FILE_VERSION, runner: 'vitest', reason, modules: all.flatMap((t) => t.modules), tests: all.flatMap((t) => t.tests) }, problem: null };
}

export default class NeodbTaskReporter {
  constructor() {
    this.out = process.env.NEODB_VITEST_TASKS;
    if (!this.out) throw new Error('NEODB_VITEST_TASKS 가 없다 — 이 리포터는 npm run trace:test 에서만 쓴다');
    this.root = null;
  }

  onInit(vitest) {
    this.root = vitest?.config?.root ?? null;
  }

  // 실행이 끝났을 때 한 번 — 모은 시험 전체(건너뛴 시험 포함)를 쓴다. 임시 파일에 쓴 뒤 이름을 바꿔 반쯤 쓴 파일이 남지 않게 한다.
  onTestRunEnd(testModules, _unhandledErrors, reason) {
    const data = buildTaskFile(testModules, { root: this.root ?? process.cwd(), reason: reason ?? null });
    mkdirSync(dirname(this.out), { recursive: true });
    const tmp = `${this.out}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n');
    renameSync(tmp, this.out);
  }
}
