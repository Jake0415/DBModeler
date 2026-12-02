// 통합 시험 판정 리포터 — `npm run test:integration`(vitest.integration.config.ts)에서만 쓴다 (T-P1-01 수정 1 [TP101-01]).
// 왜: vitest 는 시험이 모두 건너뜀(it.skip · todo · describe.skip · skipIf)이어도 종료 코드 0 을 돌려준다. 시험 계획 §0-2 는
//   건너뜀 · 실행 안 함을 통과로 세지 않고, test:integration 결과는 trace:test 가 보지 않으므로(후속 F-083) 이 명령 자체가 실패해야 한다.
// 판정: 실패 · 파일 오류(beforeAll 실패 포함) · 처리되지 않은 오류 · 중단 · 예상된 실패 · 건너뜀 · todo · 실행 안 함 · 시험 0건 · 파일 0개 → 실패.
//   하나라도 있으면 process.exitCode = 1(vitest 는 성공 때 종료 코드를 0 으로 다시 쓰지 않는다 — cli-api 의 exitCode 는 실패 때만 1).
// 근거(vitest 5.1.2 — node_modules/vitest/dist/chunks/plugin.d.*.d.ts): Reporter.onTestRunEnd(testModules, unhandledErrors, reason) ·
//   TestModule(moduleId · state() · errors() · children.allTests() · children.allSuites()) · TestSuite.errors()(beforeAll 오류) ·
//   TestCase(fullName · options.mode: run | only | skip | todo · options.fails · result(): state · errors · note)
// 예상된 실패(T-P1-01 수정 2 [TP101-04]): it.fails · { fails: true } · describe(…, { fails: true }) 시험이 예상대로 실패하면 vitest 는
//   state 'passed' 로 보고한다(뜻밖에 통과하면 'failed'). 표시는 TestCase.options.fails 에만 있다 — cli-api.*.js buildOptions(task):
//   fails: task.type === 'test' && task.fails. 같은 방식: scripts/vitest-task-reporter.mjs(T-P0-03 수정 2) · trace-lib taskStatus.
import { relative } from 'node:path';

const message = (e) => String(e?.message || e?.name || e).split('\n')[0];
const relFile = (moduleId, root) => relative(root, String(moduleId)).replace(/\\/g, '/');

/** vitest 리포터 객체 → 판정 입력(순수 자료) */
export function collectRun(testModules, unhandledErrors, reason, root) {
  const modules = [...testModules].map((m) => {
    const suiteErrors = [...m.children.allSuites()].flatMap((s) => s.errors());
    return {
      file: relFile(m.moduleId, root),
      state: m.state(),
      errors: [...m.errors(), ...suiteErrors].map(message),
      tests: [...m.children.allTests()].map((t) => {
        const r = t.result();
        return { fullName: t.fullName, mode: t.options?.mode ?? 'run', fails: Boolean(t.options?.fails), state: r.state, errors: (r.errors ?? []).map(message), note: r.note ?? null };
      }),
    };
  });
  return { reason: reason ?? null, unhandledErrors: [...(unhandledErrors ?? [])].map(message), modules };
}

/**
 * 판정 — 순수 함수. 입력: collectRun 의 결과. 출력: { ok, problems(한국어 이유 — 원래 오류가 먼저), counts }.
 * 원래 오류(처리되지 않은 오류 · 파일 오류 · 실패 시험)를 건너뜀보다 먼저 적는다 — beforeAll 실패로 건너뛴 시험도 원인이 보이게.
 * 통과는 state 'passed' 이고 fails 표시가 없을 때뿐이다. passed + fails = 예상된 실패(통과 아님 — 시험 계획 §0-2).
 */
export function judgeIntegrationRun(run) {
  const errors = [];
  const notPassed = [];
  const counts = { files: run.modules.length, tests: 0, passed: 0, failed: 0, expectedFail: 0, skipped: 0, todo: 0 };
  if (run.reason === 'interrupted') errors.push('실행이 중단되었다(interrupted)');
  for (const e of run.unhandledErrors) errors.push(`처리되지 않은 오류: ${e}`);
  for (const m of run.modules) {
    for (const e of m.errors) errors.push(`파일 오류: ${m.file} — ${e}`);
    for (const t of m.tests) {
      counts.tests += 1;
      const where = `${t.fullName} (${m.file})`;
      if (t.state === 'failed') {
        // fails 표시 시험의 failed = 실패해야 하는데 실패하지 않았다(vitest 오류 'Expect test to fail') — 표시를 함께 보인다
        counts.failed += 1;
        errors.push(`실패${t.fails ? '(it.fails 표시)' : ''}: ${where}${t.errors.length ? ` — ${t.errors.join(' / ')}` : ''}`);
      } else if (t.state === 'passed' && t.fails) {
        counts.expectedFail += 1;
        notPassed.push(`예상된 실패(it.fails): ${where}`);
      } else if (t.state === 'passed') counts.passed += 1;
      else if (t.mode === 'todo') {
        counts.todo += 1;
        notPassed.push(`todo: ${where}`);
      } else if (t.state === 'skipped') {
        counts.skipped += 1;
        notPassed.push(`건너뜀: ${where}${t.note ? ` — ${t.note}` : ''}`);
      } else notPassed.push(`실행 안 함: ${where} — 상태 ${t.state}`);
    }
  }
  if (counts.files === 0) errors.push('통합 시험 파일이 0개다');
  else if (counts.tests === 0) errors.push('실행한 통합 시험이 0건이다');
  const problems = [...errors, ...notPassed];
  return { ok: problems.length === 0, problems, counts };
}

/** 판정 → 한국어 요약 */
export function formatVerdict({ ok, problems, counts: c }) {
  if (ok) return `통합 시험 판정: 통과 — 파일 ${c.files} · 시험 ${c.tests} · 통과 ${c.passed}`;
  const head = `통합 시험 판정: 실패 — 파일 ${c.files} · 시험 ${c.tests} · 통과 ${c.passed} · 실패 ${c.failed} · 예상된 실패 ${c.expectedFail} · 건너뜀 ${c.skipped} · todo ${c.todo}`
    + ' (시험 계획 §0-2: 건너뜀 · 예상된 실패 · 실행 안 함은 통과가 아니다)';
  return [head, ...problems.map((p) => `  - ${p}`)].join('\n');
}

export default class IntegrationVerdictReporter {
  // vitest 는 리포터를 옵션 객체(설정 배열의 두 번째 값 — 없으면 {})로 만든다. log 는 시험용.
  constructor(options = {}) {
    this.log = typeof options?.log === 'function' ? options.log : (s) => console.error(s);
    this.root = process.cwd();
  }

  onInit(vitest) {
    this.root = vitest?.config?.root ?? this.root;
  }

  onTestRunEnd(testModules, unhandledErrors, reason) {
    const verdict = judgeIntegrationRun(collectRun(testModules, unhandledErrors, reason, this.root));
    this.log(formatVerdict(verdict));
    if (!verdict.ok) process.exitCode = 1;
  }
}
