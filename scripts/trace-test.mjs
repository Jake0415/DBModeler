// 추적 검사용 전체 테스트 실행 — docs/impl/00-orchestration-plan.md §15
//   node scripts/trace-test.mjs      (npm run trace:test)
//
// 실행마다 .trace/runs/<시각>/ 에 결과를 따로 남긴다:
//   vitest.json      vitest --reporter=json (packages · apps · e2e 의 vitest 테스트 — 단위 설정 vitest.config.ts)
//   integration.json 통합 시험 vitest --reporter=json (vitest.integration.config.ts — Testcontainers · Docker 필요, T-P1-F083).
//                    판정 리포터(scripts/integration-verdict.mjs)를 함께 붙인다 — 건너뜀 · todo · 실행 안 함 · 시험 0건 = 종료 코드 1.
//                    Docker 가 없으면 컨테이너 시작이 실패해 이 러너가 실패한다(조용히 건너뛰지 않는다)
//   playwright.json  Playwright json 보고기(playwright.config.* 가 있을 때만). 명령은 trace-runner playwrightRun — --forbid-only(F-078: .only 가 남으면
//                    러너 실패 = 이 명령 실패) · 보고기는 설정이 정한다(list + json + allure-playwright — NEODB_ALLURE_RESULTS 로 같은 allure-results).
//                    실행 뒤 Allure 결과의 trace 첨부 형식을 일반 zip 으로 바꾼다(F-069 — scripts/allure-trace-lib.mjs, 외부 trace 뷰어 버튼 없음)
//   vitest-integration-tasks.json  통합 시험 실행 사실(같은 리포터 · 단위 기록과 파일을 섞지 않는다) — trace:check 가 두 기록을 합쳐 판정한다
//   vitest-tasks.json  vitest 실행 사실(scripts/vitest-task-reporter.mjs, 이 명령에서만 붙인다) — 시험마다 mode · fails(예상된 실패) · state · 파일 · 줄.
//                    trace:check 가 예상된 실패 · 건너뜀을 이 기록으로 판정한다(vitest.json 에는 fails 표시가 없다). 줄은 --includeTaskLocation 으로
//   allure-results/  Allure 원본 결과(단위 · 통합이 같은 폴더 — 결과 파일은 uuid 이름이라 섞이지 않는다. vitest — scripts/allure-vitest-reporter.mjs, 이 명령에서만 붙인다 · 일반 npm test 는 만들지 않음) — test:report · 시험 계획 §6-1
//   meta.json        커밋 · 작업 트리 변경 여부 · 입력 지문 · 러너별 종료 코드(runners) · 결과 파일 유무(runnerResults) · 러너 판정(runnersOk) · 시각
// trace:check 는 가장 최근 실행만 읽고, end 관문은 meta(커밋 = HEAD · 변경 없음 · 지문 일치 · 필수 러너 · 러너 종료 코드)를 확인한다.
// 러너 하나라도 종료 코드 ≠ 0(-1 = 실행 실패)이거나 결과 파일이 없으면 이 명령도 0 이 아닌 종료 코드로 끝난다(시험 계획 §0-8).
// vitest · 통합 러너가 돌았는데 실행 사실 기록(vitest-tasks.json · vitest-integration-tasks.json)이 없어도 0 이 아닌 종료 코드로 끝난다(끝 관문이 판정할 수 없다 — 러너 판정 runnersOk 와는 따로).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inputsHash, root } from './trace-lib.mjs';
import { integrationRunArgs, playwrightRun, RUN_FACT_FILES, runFactFileProblems, runnerVerdict } from './trace-runner.mjs';
import { neutralizeTraceDir } from './allure-trace-lib.mjs';
import { vitestRunLimits } from './vitest-run-limits.mjs';

/**
 * 실행 중 감시로 잡힌 경로 중 git 이 무시하지 않는 것(= 추적 대상 · 새 소스)만 남긴다. .git · .trace · node_modules 는 뺀다.
 * @param {string[]} touched 저장소 기준 '/' 경로
 * @param {string} cwd 저장소 폴더
 */
export function changedTrackedFiles(touched, cwd = root) {
  const candidates = [...touched].filter((f) => !/^(\.git|\.trace|node_modules)(\/|$)/.test(f) && !/(^|\/)node_modules\//.test(f));
  if (!candidates.length) return [];
  // F-233 — 입력 · 출력 모두 NUL 구분(-z) + quotepath 끔: 한글 경로를 따옴표 · 8진수로 감싸지 않아 그대로 맞춘다
  // F-831 — 무시 경로가 수만 개면(시험이 쓴 개발 DB 데이터 infra/data/pg) 출력이 기본 버퍼 1MB를 넘어 잘린다(ENOBUFS) → 버퍼를 넉넉히,
  // 그래도 git 이 실패하면(잘린 출력으로 판정하지 않는다) 오류로 멈춘다
  const ig = spawnSync('git', ['-c', 'core.quotepath=false', 'check-ignore', '-z', '--stdin'], { cwd, encoding: 'utf8', input: `${candidates.join('\0')}\0`, maxBuffer: 1 << 30 });
  // check-ignore 종료 코드: 0 = 하나 이상 무시, 1 = 무시 없음, 그 밖 = 오류
  if (ig.error || (ig.status !== 0 && ig.status !== 1)) {
    throw new Error(`git check-ignore 실패(${ig.error?.message ?? `종료 코드 ${ig.status}`}) — 실행 중 바뀐 파일을 판정하지 못했다: ${String(ig.stderr ?? '').trim()}`);
  }
  const ignored = new Set(String(ig.stdout ?? '').split('\0').filter(Boolean));
  return candidates.filter((f) => !ignored.has(f));
}

// 단위 vitest 인자 — 실행 조건(동시 수 · 시간 제한)은 넣지 않는다: vitest.config.ts(scripts/vitest-run-limits.mjs)를 그대로 따른다(T-P2-G6F32)
export function unitVitestArgs(dir) {
  return ['vitest', 'run', '--includeTaskLocation', '--reporter=default', '--reporter=json', `--outputFile.json=${join(dir, 'vitest.json')}`, '--reporter=./scripts/allure-vitest-reporter.mjs', '--reporter=./scripts/vitest-task-reporter.mjs'];
}

// meta.json vitestLimits — vitest 자식은 같은 환경 변수(process.env)로 돌므로 설정 파일이 고른 값과 같다
export const metaVitestLimits = (env = process.env) => vitestRunLimits(env);

/**
 * git 명령 실행 — 실행 오류 · 종료 코드 ≠ 0(신호로 끝남 포함)이면 출력을 믿지 않고 error 에 이유를 남긴다(TP3025-03).
 * 빈 출력을 ‘깨끗한 트리’로 잘못 읽지 않게 하는 것이 목적이다.
 * @returns {{ out: string, error: string | null }}
 */
export function gitRun(args, cwd = root, run = spawnSync) {
  const r = run('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.error || r.status !== 0) {
    const why = r.error ? r.error.message : `종료 코드 ${r.status}`;
    const err = String(r.stderr ?? '').trim();
    return { out: '', error: `git ${args.join(' ')} 실패(${why})${err ? `: ${err}` : ''}` };
  }
  return { out: String(r.stdout ?? '').trim(), error: null };
}

/** trace:check end 관문 — meta 의 git 판정 오류(gitErrors) · 판정 못한 commit · dirty. 예전 meta(gitErrors 없음)는 commit · dirty 로만 본다. */
export function metaGitProblems(meta) {
  const problems = (Array.isArray(meta?.gitErrors) ? meta.gitErrors : []).map((e) => `최근 실행의 git 판정 오류 — ${e}`);
  if (typeof meta?.dirty !== 'boolean') problems.push('최근 실행의 작업 트리 상태(dirty)를 판정하지 못했다');
  if (typeof meta?.commit !== 'string' || !meta.commit) problems.push('최근 실행의 커밋(commit)을 판정하지 못했다');
  return problems;
}

/** trace:check end 관문(G6 · G7) — 단위 vitest 에 느린 시험(SLOW_TESTS)이 들어가지 않은 실행은 통과 아님(T-P3-020 · TP3020-01) */
export function metaVitestLimitProblems(meta) {
  if (meta?.vitestLimits?.includeSlow === true) return [];
  return [`느린 시험 빠짐 — 최근 실행의 vitestLimits.includeSlow 가 ${JSON.stringify(meta?.vitestLimits?.includeSlow ?? null)}(VITEST_EXCLUDE_SLOW=1 없이 npm run trace:test 를 다시 실행)`];
}

async function main() {
  const gitErrors = [];
  // 실패한 git 은 gitErrors 에 남기고 null — 판정은 null 을 ‘바뀜’ · ‘판정 못함’으로 다룬다
  const git = (...a) => { const r = gitRun(a); if (r.error) { gitErrors.push(r.error); return null; } return r.out; };
  // 끝 관문에 쓸 실행은 커밋된 깨끗한 작업 트리에서 — 변경이 있으면 거부(--allow-dirty 로 시험용 실행만 허용, meta 에 dirty 로 남아 끝 관문은 실패)
  const startStatus = git('status', '--porcelain');
  if (startStatus === null) {
    console.error(`작업 트리 상태를 판정하지 못했습니다 — ${gitErrors.join(' · ')}`);
    process.exit(1);
  }
  if (startStatus.length > 0 && !process.argv.includes('--allow-dirty')) {
    console.error('작업 트리에 커밋하지 않은 변경이 있습니다. 커밋한 뒤 실행하세요(시험용은 --allow-dirty). 작업 에이전트가 모두 멈춘 상태에서 실행합니다.');
    process.exit(1);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(root, '.trace', 'runs', stamp);
  mkdirSync(dir, { recursive: true });
  const shell = process.platform === 'win32';
  // 실행 중 파일 변경 감시 — 바뀌었다가 복원된 경우도 잡는다(끝에서 git 이 무시하는 파일 · .git · .trace 는 뺀다)
  const touched = new Set();
  const watcher = watch(root, { recursive: true }, (_e, f) => { if (f) touched.add(String(f).replace(/\\/g, '/')); });
  const run = (cmd, args, opts = {}) => new Promise((ok) => {
    const p = spawn(cmd, args, { cwd: root, stdio: 'inherit', shell, ...opts });
    p.on('close', (code) => ok(code));
    p.on('error', () => ok(-1));
  });

  // 실행 전에 상태를 먼저 기록한다(실행 중 바뀐 상태를 결과에 붙이지 않게). 끝나면 state = done 으로 바꾼다.
  const before = { state: 'running', at: new Date().toISOString(), commit: git('rev-parse', 'HEAD'), dirty: startStatus.length > 0, inputsHash: inputsHash(), gitErrors };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(before, null, 1) + '\n');
  const runners = {};
  const factPath = (k) => join(dir, RUN_FACT_FILES[k]);
  const allureEnv = { NEODB_ALLURE_RESULTS: join(dir, 'allure-results') };
  const t0 = Date.now();
  runners.vitest = await run('npx', unitVitestArgs(dir), {
    env: { ...process.env, ...allureEnv, NEODB_VITEST_TASKS: factPath('vitest') },
  });
  const t1 = Date.now();
  // 통합 시험(T4) — 단위와 같은 규칙으로 판정한다(종료 코드 · 결과 파일 · 실행 사실)
  runners.integration = await run('npx', integrationRunArgs(dir), {
    env: { ...process.env, ...allureEnv, NEODB_VITEST_TASKS: factPath('integration') },
  });
  const t2 = Date.now();
  const pwConfig = ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs'].find((f) => existsSync(join(root, f)));
  if (pwConfig) {
    const pw = playwrightRun(dir, process.env);
    runners.playwright = await run('npx', pw.args, { stdio: ['ignore', 'ignore', 'inherit'], env: pw.env });
  }
  // F-069 — trace 첨부를 일반 zip 으로(외부 뷰어 버튼 없음). 결과 폴더가 없거나 trace 가 없으면 아무것도 하지 않는다
  const traceFix = await neutralizeTraceDir(allureEnv.NEODB_ALLURE_RESULTS);
  if (traceFix.attachments) console.log(`Allure trace 첨부 ${traceFix.attachments}건을 일반 zip 첨부로 바꿨다(F-069)`);
  await new Promise((ok) => setTimeout(ok, 500)); // 늦게 오는 감시 이벤트
  watcher.close();
  // 판정 실패는 실행 결과(meta.json)를 잃지 않게 잡아서 ‘바뀜’으로 남긴다(이유를 changedFiles 첫 줄에)
  let changedFiles;
  try { changedFiles = changedTrackedFiles(touched); } catch (e) { console.error(e.message); changedFiles = [`(판정 실패) ${e.message}`]; }
  const afterCommit = git('rev-parse', 'HEAD');
  const afterStatus = git('status', '--porcelain');
  const runnerResults = Object.fromEntries(Object.keys(runners).map((k) => [k, existsSync(join(dir, `${k}.json`))]));
  const verdict = runnerVerdict(runners, runnerResults);
  const runFacts = Object.fromEntries(Object.keys(RUN_FACT_FILES).filter((k) => k in runners).map((k) => [k, existsSync(factPath(k))]));
  const meta = {
    ...before,
    state: 'done',
    finishedAt: new Date().toISOString(),
    // 실행 중에 커밋 · 작업 트리 · 입력이 바뀌었으면 기록(검사는 이 실행을 믿지 않는다)
    // git 판정 오류(afterCommit · afterStatus = null)는 ‘바뀜’으로 친다 — 이유는 gitErrors(끝 관문이 metaGitProblems 로 막는다)
    changedDuringRun: gitErrors.length > 0 || afterCommit === null || afterStatus === null || afterCommit !== before.commit || (afterStatus.length > 0) !== before.dirty || inputsHash() !== before.inputsHash || changedFiles.length > 0,
    gitErrors: [...gitErrors],
    changedFiles: changedFiles.slice(0, 50),
    playwrightConfig: pwConfig ?? null,
    runners,
    runnerResults,
    runnersOk: verdict.ok,
    runFacts, // 러너별 실행 사실 기록 있음? — 내용 판정은 trace:check(runFactProblems)
    vitestTasks: runFacts.vitest, // 예전 이름(단위 기록) — 읽는 쪽 호환
    vitestLimits: metaVitestLimits(), // 단위 vitest 실행 조건(동시 수 · 시험 시간 제한) — vitest.config.ts 와 같은 값(T-P2-G6F32)
    durationsSec: { vitest: (t1 - t0) / 1000, integration: (t2 - t1) / 1000, ...(pwConfig && { playwright: (Date.now() - t2) / 1000 }) },
    allureResults: existsSync(join(dir, 'allure-results')), // 이력 보고서용(판정에는 쓰지 않는다)
  };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');
  console.log(`추적 실행 결과: ${dir}`);
  console.log(`러너 종료 코드: ${Object.entries(runners).map(([k, v]) => `${k}=${v}`).join(' · ')}${pwConfig ? '' : ' (Playwright 설정 없음 — T-P1-11 이후 추가)'}`);
  // 결과(state = done)를 쓴 뒤 종료 코드를 정한다 — 러너 실패 · 결과 파일 없음이면 실패. 행별 판정은 trace:check 가 한다.
  if (!verdict.ok) {
    console.error(`러너 실패 — trace:test 실패: ${verdict.problems.join(' · ')}`);
    process.exitCode = 1;
  }
  // 러너를 띄웠는데(-1 이 아님) 실행 사실 기록이 없으면 예상된 실패를 판정할 수 없다 — 이 실행으로는 끝 관문을 통과할 수 없으니 여기서 알린다
  const factProblems = runFactFileProblems(runners, runFacts);
  if (factProblems.length) {
    console.error(`실행 사실 기록 없음 — trace:test 실패: ${factProblems.join(' · ')} (scripts/vitest-task-reporter.mjs)`);
    process.exitCode = 1;
  }
}

// 직접 실행할 때만 돈다(시험은 changedTrackedFiles 만 불러 쓴다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
