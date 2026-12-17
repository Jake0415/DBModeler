#!/usr/bin/env node
// 이미지 스캔 판정(T-P1-18b — D-019 · 인프라 03 I-04).  npm run scan:images -- [옵션]
//   (옵션 없음)            dist/images/images.json의 스캔 결과(prod-images --scan)를 판정한다
//   --from <폴더>          images.json이 있는 폴더(기본 dist/images)
//   --images <참조,…>      빌드 없이 이미 있는 이미지를 SBOM → grype 스캔한 뒤 판정(예: neodb/api:0.1.0-b20261204,neodb/postgres:0.1.0-b20261204)
//   --out <폴더>           --images 결과 폴더(기본 dist/scan — git 제외)
//   --db-volume <이름>     grype 취약점 DB 캐시 볼륨(기본 neodb-grype-db)
//   --exceptions <파일>    예외 목록(기본 infra/security/scan-exceptions.yaml)
//   --strict               엄격 모드(= NEODB_SCAN_STRICT=1) — 예외 무시, High · Critical 0
//   --init-exceptions      판정 대신 스캔 결과에서 예외 파일을 다시 만든다(고칠 판 없는 기반 이미지 고위험, 만료 = 오늘 + 90일)
// 종료 코드: 통과 0 · 실패 1 · 미실행 2(스캔을 받지 못함 — 통과 아님). 인자 오류(모르는 인자 · 빈 값 · --images와 --from 동시)도 미실행 2. 판정 결과는 <폴더>/scan/verdict.json에도 남긴다.
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { GRYPE_DB_VOLUME, realExec, scanImageRefs } from './prod-run-lib.mjs';
import { judgeScans, makeExceptions, parseExceptions, scanExitCode, serializeExceptions, strictFromEnv, validateScanInput } from './scan-verdict-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const rel = (p) => relative(root, p).split(sep).join('/');
const LABEL = { pass: '통과', fail: '실패', 'not-run': '미실행(통과 아님)' };

/** 인자 오류 — 스캔 입력을 정하지 못했으므로 미실행(종료 2). 예외 파일 · 결과 폴더는 건드리지 않는다(TP118B-07) */
function argNotRun(msg) {
  console.error(`scan-images: 인자 오류(미실행 — 아무 파일도 바꾸지 않음) — ${msg}`);
  console.log(`판정: ${LABEL['not-run']}`);
  process.exit(2);
}

// 미실행으로 분류한 뒤에는 어떤 오류가 나도 종료 2를 지킨다(TP118B-03) — 바깥 catch가 이 값을 본다
let notRun = false;

try {
  let args;
  try {
    args = parseArgs(process.argv.slice(2), {
      from: { type: 'string', default: null }, images: { type: 'string', default: null }, out: { type: 'string', default: null },
      'db-volume': { type: 'string', default: null }, exceptions: { type: 'string', default: null },
      strict: { type: 'boolean', default: false }, 'init-exceptions': { type: 'boolean', default: false },
    }, { rejectFlagValue: true });
  } catch (e) { argNotRun(e.message); }
  // 옵션은 ‘지정 여부’(null이 아님)로 분기한다 — 지정했는데 비어 있으면 미실행(TP118B-07)
  for (const k of ['from', 'images', 'out', 'db-volume', 'exceptions']) if (args[k] !== null && !args[k].trim()) argNotRun(`--${k}에 값이 비어 있습니다`);
  if (args.images !== null && args.from !== null) argNotRun('--images와 --from은 함께 쓸 수 없습니다');
  if (args.from !== null && args.out !== null) argNotRun('--out은 --images와만 씁니다');
  const exFile = resolve(args.exceptions ?? join(root, 'infra', 'security', 'scan-exceptions.yaml'));
  const strict = args.strict || strictFromEnv(process.env);

  // 스캔 입력 읽기 — images.json(또는 --images 스캔 결과로 만든 같은 꼴)만 읽고, 검증은 아래 validateScanInput 한 곳에서(TP118B-01 · 03 · 06).
  // 이 구간의 실패(이미지 조회 · 목록 없음 · JSON 깨짐)도 모두 ‘미실행’(종료 2)
  let manifest = null;
  let reason = '';
  let dir;
  try {
    if (args.images !== null) {
      dir = resolve(args.out ?? join(root, 'dist', 'scan'));
      const refs = args.images.split(',').map((x) => x.trim());
      if (refs.some((x) => !x)) argNotRun(`--images 목록에 빈 항목이 있습니다(${args.images})`);
      let r;
      if (!refs.length) r = { status: 'not-run', reason: '--images에 대상이 없음', sbom: [] };
      else {
        try {
          r = scanImageRefs({ exec: realExec, root, outDir: dir, refs, dbVolume: args['db-volume'] ?? GRYPE_DB_VOLUME, log: (m) => console.log(m) });
        } catch (e) {
          r = { status: 'not-run', reason: `스캔 입력 실패: ${e.message}`, sbom: [] };
        }
      }
      // 같은 결과를 다시 판정할 수 있게(--from <폴더>) prod-images와 같은 꼴의 images.json을 남긴다 — 조회 실패로 폴더가 아직 없어도 만든다
      manifest = { schema: 1, generatedAt: new Date().toISOString(), refs, sbom: r.sbom ?? [], scan: r.status === 'done' ? { status: 'done', results: r.results } : { status: 'not-run', reason: r.reason } };
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'images.json'), `${JSON.stringify(manifest, null, 2)}
`);
    } else {
      dir = resolve(args.from ?? join(root, 'dist', 'images'));
      const file = join(dir, 'images.json');
      if (!existsSync(file)) reason = `이미지 목록이 없습니다: ${file} — node scripts/prod-images.mjs --scan 또는 --images로 스캔합니다`;
      else manifest = JSON.parse(readFileSync(file, 'utf8'));
    }
  } catch (e) {
    manifest = null;
    reason = `스캔 입력 실패: ${e.message}`;
  }

  // 스캔 입력 검증 — 여기를 통과한 입력(input.scans · input.expected)만 판정 · 예외 생성에 쓴다. 결과 파일은 폴더 안 · 대상마다 다른 파일
  // 결과 파일 — 실제 경로(realpath)가 결과 폴더의 실제 경로 안이어야 한다(링크 · junction으로 밖을 가리키면 미실행).
  // 같은 파일 판별은 장치:inode(bigint) — 경로 별칭 · 하드 링크 · junction도 같은 파일로 잡는다(TP118B-01, D-023)
  const resultFile = (p) => {
    const lexical = resolve(dir, p);
    const back = relative(dir, lexical);
    if (!back || back.startsWith('..') || isAbsolute(back)) throw new Error(`스캔 결과 파일이 결과 폴더 밖입니다: ${p}`);
    if (!existsSync(lexical)) throw new Error(`스캔 결과 파일이 없습니다: ${lexical}`);
    const realDir = realpathSync(dir);
    const real = realpathSync(lexical);
    const realBack = relative(realDir, real);
    if (!realBack || realBack.startsWith('..') || isAbsolute(realBack)) throw new Error(`스캔 결과 파일의 실제 경로가 결과 폴더 밖입니다: ${p} → ${real}`);
    return real;
  };
  const readDoc = (p) => JSON.parse(readFileSync(resultFile(p), 'utf8'));
  const fileKey = (p) => {
    const real = resultFile(p);
    const st = statSync(real, { bigint: true });
    if (!st.isFile()) throw new Error(`스캔 결과가 파일이 아닙니다: ${p}`);
    // inode를 주지 않는 파일 시스템(0)이면 실제 경로로 대신한다
    return st.ino ? `${st.dev}:${st.ino}` : (process.platform === 'win32' ? real.toLowerCase() : real);
  };
  const input = manifest ? validateScanInput({ manifest, readDoc, fileKey }) : { ok: false, reason };
  if (!input.ok) notRun = true;

  if (args['init-exceptions']) {
    if (!input.ok) { console.error(`예외 파일을 만들 스캔 결과가 없습니다(미실행 — 예외 파일은 그대로) — ${input.reason}`); process.exit(2); }
    const { exceptions, skipped } = makeExceptions(input.scans, { today, expected: input.expected });
    const header = [
      '이미지 스캔 예외 목록(D-019 · 인프라 03 I-04) — scripts/scan-verdict-lib.mjs가 읽는다.',
      '고칠 판이 없는 기반 이미지(Debian) 고위험만 둔다. 만료(expires)는 만든 날 + 90일 이하 — 지나면 판정이 실패한다.',
      `생성: npm run scan:images -- --init-exceptions (${today}). 갱신 절차: infra/security/README.md`,
    ].join('\n');
    mkdirSync(join(exFile, '..'), { recursive: true });
    writeFileSync(exFile, serializeExceptions(exceptions, { header }));
    const per = {};
    for (const e of exceptions) per[e.image] = (per[e.image] ?? 0) + 1;
    console.log(`예외 파일 ${rel(exFile)}: ${exceptions.length}건 ${JSON.stringify(per)}`);
    for (const s of skipped) console.log(`  넣지 않음 ${s.image} ${s.id} ${s.package}(${s.type}) — ${s.why}`);
    process.exit(0);
  }

  // 예외 파일이 깨지면 판정 실패(종료 1) — 단 스캔 입력이 미실행이면 미실행(종료 2)이 앞선다.
  // 엄격 모드는 예외를 쓰지 않으므로 예외 파일을 읽지 않는다(F-253 ② — 깨진 YAML로 실패하지 않게)
  let exceptions = [];
  if (strict) console.log(`  (엄격 모드 — 예외 파일을 읽지 않음: ${rel(exFile)})`);
  else if (existsSync(exFile)) {
    try { exceptions = parseExceptions(readFileSync(exFile, 'utf8')); } catch (e) { if (input.ok) throw e; console.log(`  (예외 파일을 읽지 못함 — ${e.message})`); }
  }
  const v = input.ok ? judgeScans({ scans: input.scans, expected: input.expected, exceptions, strict, today }) : judgeScans({ scans: null, exceptions, strict, today, reason: input.reason });
  console.log(`판정 모드: ${v.mode === 'strict' ? '엄격(NEODB_SCAN_STRICT=1 — 고위험 0, 예외 무시)' : `기본(예외 목록 + 고칠 수 있는 고위험 0) · 예외 ${exceptions.length}건(${rel(exFile)})`}`);
  for (const r of v.images) {
    console.log(`  ${r.ref}  고위험 ${r.highOrCritical} · 고칠 수 있음 ${r.fixable} · 예외 적용 ${r.excepted} · 예외 밖 Critical ${r.unexceptedCritical} · 예외 밖 High ${r.unexceptedHigh} · 만료 ${r.expired} · 고칠 판 생긴 예외 ${r.exceptionFixed}`);
  }
  for (const p of v.problems) console.log(`  문제: ${p}`);
  if (v.verdict === 'not-run') console.log(`  사유: ${v.reason}`);
  console.log(`판정: ${LABEL[v.verdict]}`);
  // 판정 기록(verdict.json) — 못 써도 판정 · 종료 코드는 그대로, 경고만(예: --from이 파일 · scan이 파일)
  try {
    if (!existsSync(dir)) throw new Error(`결과 폴더가 없습니다: ${dir}`);
    mkdirSync(join(dir, 'scan'), { recursive: true });
    writeFileSync(join(dir, 'scan', 'verdict.json'), `${JSON.stringify({ judgedAt: new Date().toISOString(), today, exceptionsFile: rel(exFile), exceptions: exceptions.length, ...v }, null, 2)}\n`);
  } catch (e) {
    console.warn(`  경고: 판정 기록을 남기지 못함(판정 · 종료 코드는 그대로) — ${e.message}`);
  }
  process.exit(scanExitCode(v.verdict));
} catch (e) {
  console.error(`scan-images: ${e.message}`);
  process.exit(notRun ? 2 : 1);
}
