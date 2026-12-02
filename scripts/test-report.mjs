// 시험 이력 보고서 — docs/impl/03-test-plan.md §6-1 (조정자가 main 에서 G6 뒤)
//   npm run test:report
// 가장 최근 .trace/runs/<시각>/allure-results/ 로 Allure 3 정적 보고서 .test-history/reports/<시각>/index.html 을 만들고
// 실행 기록을 .test-history/history.jsonl 에 더한다(Allure 이력 — 추이 · 불안정 시험 · 실패 이력). .test-history/ 는 git 제외.
// 네트워크 호출 없음: 보고서를 여는 서버를 띄우지 않고(generate 만, --open 없음) 업데이트 확인을 끈다. 보고서는 한 파일(singleFile) — 파일로 연다.
// Allure awesome 이 고정으로 넣는 Google 분석(gtag)은 생성 뒤 지우고, 태그 속성에 외부 주소가 남으면 실패한다(열 때 외부 전송 없음).
// 같은 실행으로 두 번 만들지 않는다(이력이 겹치지 않게) — 보고서 폴더가 이미 있으면 실패.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allureConfig, externalRefs, pickLatestRun, stripAnalytics } from './test-record-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fail = (msg) => { console.error(`test:report 실패 — ${msg}`); process.exit(1); };
const runsDir = join(root, '.trace', 'runs');
const runId = pickLatestRun(existsSync(runsDir) ? readdirSync(runsDir) : []);
if (!runId) fail('.trace/runs/ 에 실행이 없다 — npm run trace:test 를 먼저 실행한다');
const results = join(runsDir, runId, 'allure-results');
if (!existsSync(results) || readdirSync(results).length === 0) fail(`Allure 결과가 없다: .trace/runs/${runId}/allure-results — npm run trace:test 를 다시 실행한다`);
let commit = '';
try { commit = String(JSON.parse(readFileSync(join(runsDir, runId, 'meta.json'), 'utf8')).commit ?? '').slice(0, 7); } catch { /* meta 없음 — 이름에서 뺀다 */ }

const hist = join(root, '.test-history');
const out = join(hist, 'reports', runId);
if (existsSync(out)) fail(`이미 보고서가 있다(같은 실행을 두 번 이력에 넣지 않는다): .test-history/reports/${runId}`);
mkdirSync(join(hist, 'reports'), { recursive: true });
const historyPath = join(hist, 'history.jsonl');
const lines = () => (existsSync(historyPath) ? readFileSync(historyPath, 'utf8').split('\n').filter(Boolean).length : 0);
const before = lines();
const name = `NeoDB 시험 ${runId}${commit ? ` · ${commit}` : ''}`;
const cfg = join(hist, 'allurerc.json');
writeFileSync(cfg, `${JSON.stringify(allureConfig({ historyPath, name }), null, 1)}\n`);

const cli = join(root, 'node_modules', 'allure', 'cli.js');
if (!existsSync(cli)) fail('Allure 3 CLI(node_modules/allure)가 없다 — npm install');
const env = { ...process.env, NO_UPDATE_NOTIFIER: '1' };
const r = spawnSync(process.execPath, [cli, 'generate', results, '--config', cfg, '--output', out, '--no-update-notifier'], { cwd: root, stdio: 'inherit', env });
if (r.status !== 0) fail(`allure generate 종료 코드 ${r.status}`);
const index = join(out, 'index.html');
if (!existsSync(index)) fail(`보고서가 생기지 않았다: ${index}`);
const html = stripAnalytics(readFileSync(index, 'utf8'));
writeFileSync(index, html);
const ext = externalRefs(html);
if (ext.length) fail(`보고서에 외부 주소가 남았다(열 때 외부 전송): ${ext.join(' · ')}`);
console.log(`보고서: .test-history/reports/${runId}/index.html (${statSync(index).size} 바이트) · 외부 주소 0 — 파일로 연다(서버 없음)`);
console.log(`이력: .test-history/history.jsonl ${before} → ${lines()}줄`);
