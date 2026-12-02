// 시험 결과 기록 — docs/impl/03-test-plan.md §6-1
//   npm run test:record -- --task <작업 ID> --gate <G1|G5|G6> --round <처음|n> [--model <모델 · effort>]
//   npm run test:record -- --phase <P0~P6> --gate <G5|G6> --round <처음|n>
//   npm run test:record -- --index
// 가장 최근 .trace/runs/<시각>/ (meta.json · 러너 결과 JSON)을 읽어 docs/impl/test-runs/<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json + .md 를
// 새 파일로 만든다(같은 이름이 있으면 실패). --index 는 그 폴더의 요약 JSON 에서 README.md 목록을 다시 만든다.
// 러너가 실패했거나 결과 파일이 없어도 기록은 한다(판정 = 실패). 판정은 trace:check 가 한다 — 요약은 이력 · 증거용.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSummary, parseRecordArgs, pickLatestRun, renderIndex, renderSummaryMd, secretValues, writeNewFile } from './test-record-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'docs', 'impl', 'test-runs');
const fail = (msg) => { console.error(`test:record 실패 — ${msg}`); process.exit(1); };

let args;
try { args = parseRecordArgs(process.argv.slice(2)); } catch (e) { fail(e.message); }

if (args.index) {
  const list = [];
  for (const f of existsSync(OUT) ? readdirSync(OUT).filter((n) => n.endsWith('.json')).sort() : []) {
    try { list.push(JSON.parse(readFileSync(join(OUT, f), 'utf8'))); } catch (e) { console.warn(`읽지 못한 요약 건너뜀: ${f} (${e.message})`); }
  }
  writeFileSync(join(OUT, 'README.md'), renderIndex(list));
  console.log(`목록 다시 만듦: docs/impl/test-runs/README.md (${list.length}건)`);
  process.exit(0);
}

const runsDir = join(root, '.trace', 'runs');
const runId = pickLatestRun(existsSync(runsDir) ? readdirSync(runsDir) : []);
if (!runId) fail('.trace/runs/ 에 실행이 없다 — npm run trace:test 를 먼저 실행한다');
const runDir = join(runsDir, runId);
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return e; } };
const meta = existsSync(join(runDir, 'meta.json')) ? readJson(join(runDir, 'meta.json')) : null;
if (meta instanceof Error) fail(`meta.json 을 읽지 못했다: ${meta.message}`);
const names = Object.keys(meta?.runners ?? { vitest: 0 });
const results = Object.fromEntries(names.map((k) => {
  const p = join(runDir, `${k}.json`);
  return [k, existsSync(p) ? readJson(p) : null];
}));
const envPath = join(root, '.env');
// 가릴 값 — .env 와 이 프로세스의 환경 변수(CI · 셸에서만 준 TEST_PASSWORD 등) 둘 다에서(규칙은 secretValues 한 곳)
const secrets = secretValues({ envText: existsSync(envPath) ? readFileSync(envPath, 'utf8') : '', env: process.env });
// 메시지에서 가릴 홈 경로 — %USERPROFILE% · HOME(Git Bash 의 /c/Users/<이름> 포함) · os.homedir()
const homes = [homedir(), process.env.USERPROFILE, process.env.HOME].filter(Boolean);

let summary;
try { summary = buildSummary({ runId, meta, results, args, secrets, root, homes }); } catch (e) { fail(e.message); }
const base = join(OUT, summary.file);
for (const ext of ['.json', '.md']) if (existsSync(base + ext)) fail(`이미 있다 — 덮어쓰지 않는다: docs/impl/test-runs/${summary.file}${ext}`);
try {
  writeNewFile(`${base}.json`, `${JSON.stringify(summary, null, 1)}\n`);
  writeNewFile(`${base}.md`, renderSummaryMd(summary));
} catch (e) { fail(e.message); }
const t = summary.totals;
console.log(`요약 만듦: docs/impl/test-runs/${summary.file}.json · .md`);
console.log(`실행 ${runId} · 커밋 ${String(summary.commit).slice(0, 7)} · 통과 ${t.passed} · 실패 ${t.failed} · 건너뜀 ${t.skipped} · 미실행 ${t.notRun} · 불안정 ${t.flaky} · 판정 ${summary.verdict}`);
for (const p of summary.problems) console.log(`  문제: ${p}`);
