#!/usr/bin/env node
// 운영 compose 기동 점검(T-P1-18 — 인프라 03 §14 I-01): 시험 전용 프로젝트 이름으로 실제로 띄워 ① ~ ⑨를 확인하고 내린다.
//   node scripts/prod-compose-check.mjs [--tag <태그>] [--prefix neodb-t18check] [--override <덮어쓰기 compose>] [--record <기록 파일.md>]
// 먼저 node scripts/prod-images.mjs 로 이미지를 만든다(--tag를 주지 않으면 dist/images/images.json의 태그).
// 비밀 파일은 저장소 밖 OS 임시 폴더에 무작위 값으로 만들고 끝나면 지운다. 하나라도 실패면 종료 코드 1.
// --override: 시험 PC가 운영 자원 값(postgres 12GB 등)을 감당하지 못할 때만 — 그 경우 운영 값은 config 검증만 한 것으로 기록된다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { COMPOSE_FILE, formatCheckReport, gitInfo, realExec, runComposeCheck } from './prod-run-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), { tag: { type: 'string', default: null }, prefix: { type: 'string', default: 'neodb-t18check' },
    override: { type: 'string', default: null }, record: { type: 'string', default: null } });
  let tag = args.tag;
  if (!tag) {
    const list = join(root, 'dist', 'images', 'images.json');
    if (!existsSync(list)) throw new Error('--tag가 없고 dist/images/images.json도 없습니다 — node scripts/prod-images.mjs 먼저');
    tag = JSON.parse(readFileSync(list, 'utf8')).tag;
  }
  const composeFiles = args.override ? [COMPOSE_FILE, args.override] : [COMPOSE_FILE];
  const result = runComposeCheck({ exec: realExec, root, tag, projectPrefix: args.prefix, composeFiles, log: (m) => console.log(m) });
  const n = result.results.reduce((a, r) => a + r.checks.length, 0);
  const failed = result.results.reduce((a, r) => a + r.checks.filter((c) => !c.ok).length, 0);
  console.log(`\n기동 점검 ${result.ok ? '통과' : '실패'} — 확인 ${n}건 · 통과 ${n - failed} · 실패 ${failed}`);
  if (args.record) {
    const engine = realExec('docker', ['version', '--format', '{{.Server.Version}}'], { cwd: root });
    const compose = realExec('docker', ['compose', 'version', '--short'], { cwd: root });
    const report = formatCheckReport(result, { revision: gitInfo(realExec, root).revision, command: `node scripts/prod-compose-check.mjs ${process.argv.slice(2).join(' ')}`.trim(),
      docker: `${engine.stdout.trim()} · Compose ${compose.stdout.trim()}` });
    // 비밀값 · 임시 폴더는 실행기가 이미 가렸다 — OS 임시 경로가 남지 않았는지만 한 번 더 본다
    if (report.includes(tmpdir())) throw new Error('기록에 임시 경로가 들어 있습니다 — 쓰지 않습니다');
    const file = resolve(root, args.record);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, report);
    console.log(`기록: ${args.record}`);
  }
  process.exit(result.ok ? 0 : 1);
} catch (e) {
  console.error(`prod-compose-check: ${e.message}`);
  process.exit(1);
}
