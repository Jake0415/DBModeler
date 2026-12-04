// 시험 이력 보고서 — docs/impl/03-test-plan.md §6-1 (조정자가 main 에서 G6 뒤)
//   npm run test:report
// 가장 최근 .trace/runs/<시각>/allure-results/ 로 Allure 3 정적 보고서 .test-history/reports/<시각>/index.html 을 만들고
// 실행 기록을 .test-history/history.jsonl 에 더한다(Allure 이력 — 추이 · 불안정 시험 · 실패 이력). .test-history/ 는 git 제외.
// 네트워크 호출 없음: 보고서를 여는 서버를 띄우지 않고(generate 만, --open 없음) 업데이트 확인을 끈다. 보고서는 한 파일(singleFile) — 파일로 연다.
// Allure awesome 이 고정으로 넣는 Google 분석(gtag)은 생성 뒤 지우고, 태그 속성에 외부 주소가 남으면 실패한다(열 때 외부 전송 없음).
// Playwright trace 첨부는 생성 전에 일반 zip 첨부로 바꾼다 — trace.playwright.dev 로 trace 를 넘기는 열기 버튼이 생기지 않게(F-069, scripts/allure-trace-lib.mjs).
// 같은 실행으로 두 번 만들지 않는다(이력이 겹치지 않게) — 보고서 폴더가 이미 있으면 실패.
// 게시(publishReport): 임시 폴더에서 생성 · 외부 주소 검증 · 이 실행의 이력 한 행 추가를 확인한 뒤 최종 위치로 옮긴다.
// 하나라도 실패하면 reports/<시각> · history.jsonl 을 남기지 않는다 — 고친 뒤 같은 실행을 다시 처리할 수 있다.
// 게시가 끝난 뒤의 임시 폴더 정리 실패는 게시 실패가 아니다 — 경고만 알리고 성공(종료 코드 0)으로 끝낸다.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickLatestRun, publishReport } from './test-record-lib.mjs';
import { traceGate } from './allure-trace-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fail = (msg) => { console.error(`test:report 실패 — ${msg}`); process.exit(1); };
const runsDir = join(root, '.trace', 'runs');
const runId = pickLatestRun(existsSync(runsDir) ? readdirSync(runsDir) : []);
if (!runId) fail('.trace/runs/ 에 실행이 없다 — npm run trace:test 를 먼저 실행한다');
const results = join(runsDir, runId, 'allure-results');
if (!existsSync(results) || readdirSync(results).length === 0) fail(`Allure 결과가 없다: .trace/runs/${runId}/allure-results — npm run trace:test 를 다시 실행한다`);
// F-069 — Playwright trace 첨부가 외부 뷰어(trace.playwright.dev) 버튼을 달지 않게 일반 zip 첨부로 바꾼다(trace:test 가 이미 바꿨으면 그대로).
// 바꾼 뒤에도 trace 형식이 남으면 보고서를 만들지 않는다 — 내려받기는 남고, 로컬에서 npx playwright show-trace 로 연다.
// TP111C-02: Allure 가 읽는 모든 결과 파일(-globals.json · XML · 기타 JSON 포함)을 본다 — scripts/allure-trace-lib.mjs allureFileKind
const { fix: traceFix, problem: traceProblem } = await traceGate(results);
if (traceFix.attachments) console.log(`Allure trace 첨부 ${traceFix.attachments}건을 일반 zip 첨부로 바꿨다(F-069)`);
if (traceProblem) fail(`${traceProblem}: .trace/runs/${runId}/allure-results`);
let commit = '';
try { commit = String(JSON.parse(readFileSync(join(runsDir, runId, 'meta.json'), 'utf8')).commit ?? '').slice(0, 7); } catch { /* meta 없음 — 이름에서 뺀다 */ }

const hist = join(root, '.test-history');
const name = `NeoDB 시험 ${runId}${commit ? ` · ${commit}` : ''}`;
const cli = join(root, 'node_modules', 'allure', 'cli.js');
if (!existsSync(cli)) fail('Allure 3 CLI(node_modules/allure)가 없다 — npm install');
const env = { ...process.env, NO_UPDATE_NOTIFIER: '1' };
const generate = ({ config, output }) =>
  spawnSync(process.execPath, [cli, 'generate', results, '--config', config, '--output', output, '--no-update-notifier'], { cwd: root, stdio: 'inherit', env }).status;

let r;
try { r = publishReport({ hist, runId, name, generate }); } catch (e) { fail(e.leftover ? e.message : `${e.message} — 보고서 · 이력을 남기지 않았다(고친 뒤 다시 실행)`); }
console.log(`보고서: .test-history/reports/${runId}/index.html (${r.size} 바이트) · 외부 주소 0 — 파일로 연다(서버 없음)`);
console.log(`이력: .test-history/history.jsonl ${r.before} → ${r.after}줄`);
for (const w of r.warnings) console.warn(`test:report 경고 — ${w} · 보고서와 이력은 게시됐다(다시 실행하지 않는다)`);
