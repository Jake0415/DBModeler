// 시험 결과 기록 — docs/impl/03-test-plan.md §6-1
//   npm run test:record -- --task <작업 ID> --gate <G1|G5|G6> --round <처음|n> [--model <모델 · effort>]
//   npm run test:record -- --phase <P0~P6> --gate <G5|G6> --round <처음|n>
//   npm run test:record -- --index
// 가장 최근 .trace/runs/<시각>/ (meta.json · 러너 결과 JSON · 실행 사실 기록)을 읽어 docs/impl/test-runs/<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json + .md 를
// 새 파일로 만든다(같은 이름이 있으면 실패). --index 는 그 폴더의 요약 JSON 에서 README.md 목록을 다시 만든다.
// 러너가 실패했거나 결과 파일이 없어도 기록은 한다(판정 = 실패 — 이력 · 증거). 필수 러너(vitest · integration)마다 실행 사실 기록 있음 ·
// 시험 1건 이상 · 건너뜀 · todo · 실행 안 함 0 을 직접 확인한다(trace-runner runFactContentProblems — trace:test · trace:check 와 같은 규칙).
// D-022(T-P1-20): 추적 ID 가 모두 현재 단계보다 뒤에 배정된 fixme 는 건너뜀이 아니라 ‘보류’ 칸으로 센다(목록 상위 20건). NEODB_RECORD_STRICT_SKIP=1 이면 예전 판정.
// 종료 코드: 통과 요약일 때만 0, 실패 · 불안정 요약은 저장한 뒤 1(T-P1-F083 수정 1 [TPF083-01]). 행 판정 · 끝 관문은 trace:check 가 한다.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gateRunProblems } from '../e2e/fixtures/e2e-guard-rules.mjs';
import { parseRecordArgs, recordLatestRun, renderIndex, VERDICT } from './test-record-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'docs', 'impl', 'test-runs');
const fail = (msg) => { console.error(`test:record 실패 — ${msg}`); process.exit(1); };

// TP113-08: 확인용 강제 실패 변수(NEODB_E2E_FAIL_AT)가 있으면 기록 · 목록을 쓰기 전에 거부 — playwright.config.ts 와 같은 규칙(e2e/fixtures/e2e-guard-rules.mjs)
const guard = gateRunProblems(process.env, { gate: 'test:record' });
if (guard.length) fail(guard.join(' / '));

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

// 메시지에서 가릴 홈 경로 — %USERPROFILE% · HOME(Git Bash 의 /c/Users/<이름> 포함) · os.homedir()
const homes = [homedir(), process.env.USERPROFILE, process.env.HOME].filter(Boolean);

let rec;
try { rec = recordLatestRun({ root, args, env: process.env, homes }); } catch (e) { fail(e.message); }
const { runId, summary } = rec;
const t = summary.totals;
console.log(`요약 만듦: docs/impl/test-runs/${summary.file}.json · .md`);
console.log(`실행 ${runId} · 커밋 ${String(summary.commit).slice(0, 7)} · 통과 ${t.passed} · 실패 ${t.failed} · 건너뜀 ${t.skipped} · 미실행 ${t.notRun} · 불안정 ${t.flaky} · 보류 ${t.deferred ?? 0}(현재 단계 ${summary.currentPhase}${summary.strictSkip ? ' · 엄격' : ''}) · 판정 ${summary.verdict}`);
if (summary.deferred?.count) console.log(`  보류(뒤 단계 배정 fixme, D-022 — 건너뜀으로 세지 않음): ${summary.deferred.count}건 — 목록은 요약 .md ‘보류’ 절`);
for (const pr of summary.problems) console.log(`  문제: ${pr}`);
// 통과 요약일 때만 0 — 실패 · 불안정 요약은 저장은 하되 명령은 실패(시험 계획 §0-2: 건너뜀 · 실행 안 함은 통과가 아니다)
if (summary.verdict !== VERDICT.pass) {
  console.error(`test:record — 판정 ${summary.verdict}: 요약은 저장했지만 통과가 아니다(종료 1)`);
  process.exitCode = 1;
}
