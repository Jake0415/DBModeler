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
// 종료 코드: 통과 0 · 실패 1 · 미실행 2(스캔을 받지 못함 — 통과 아님). 판정 결과는 <폴더>/scan/verdict.json에도 남긴다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { GRYPE_DB_VOLUME, readScanResults, realExec, scanImageRefs } from './prod-run-lib.mjs';
import { judgeScans, makeExceptions, scanInputProblem, parseExceptions, scanExitCode, serializeExceptions, strictFromEnv } from './scan-verdict-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const rel = (p) => relative(root, p).split(sep).join('/');
const LABEL = { pass: '통과', fail: '실패', 'not-run': '미실행(통과 아님)' };

try {
  const args = parseArgs(process.argv.slice(2), {
    from: { type: 'string', default: null }, images: { type: 'string', default: null }, out: { type: 'string', default: null },
    'db-volume': { type: 'string', default: GRYPE_DB_VOLUME }, exceptions: { type: 'string', default: null },
    strict: { type: 'boolean', default: false }, 'init-exceptions': { type: 'boolean', default: false },
  });
  const exFile = resolve(args.exceptions ?? join(root, 'infra', 'security', 'scan-exceptions.yaml'));
  const strict = args.strict || strictFromEnv(process.env);

  // 스캔 입력 읽기 — 이 구간의 실패(이미지 조회 · 결과 파일 없음 · JSON 깨짐 · 목록 깨짐)는 모두 ‘미실행’(종료 2, TP118B-03)
  let scans = null;
  let expected = null;
  let reason = '';
  let dir;
  try {
    if (args.images) {
      dir = resolve(args.out ?? join(root, 'dist', 'scan'));
      const refs = args.images.split(',').map((x) => x.trim()).filter(Boolean);
      expected = refs;
      let r;
      try {
        r = scanImageRefs({ exec: realExec, root, outDir: dir, refs, dbVolume: args['db-volume'], log: (m) => console.log(m) });
      } catch (e) {
        r = { status: 'not-run', reason: `스캔 입력 실패: ${e.message}`, sbom: [] };
      }
      if (r.status === 'done') scans = r.scans; else reason = r.reason;
      // 같은 결과를 다시 판정할 수 있게(--from <폴더>) prod-images와 같은 꼴의 images.json을 남긴다 — 조회 실패로 폴더가 아직 없어도 만든다
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'images.json'), `${JSON.stringify({ schema: 1, generatedAt: new Date().toISOString(), refs, sbom: r.sbom ?? [], scan: r.status === 'done' ? { status: 'done', results: r.results } : { status: 'not-run', reason } }, null, 2)}\n`);
    } else {
      dir = resolve(args.from ?? join(root, 'dist', 'images'));
      const manifest = join(dir, 'images.json');
      if (!existsSync(manifest)) reason = `이미지 목록이 없습니다: ${manifest} — node scripts/prod-images.mjs --scan 또는 --images로 스캔합니다`;
      else {
        const m = JSON.parse(readFileSync(manifest, 'utf8'));
        // 선언한 대상: scan-images 결과는 refs, prod-images 결과는 images[].ref(없으면 sbom[].image) — 대상마다 결과 하나(TP118B-01)
        expected = Array.isArray(m.refs) ? m.refs : Array.isArray(m.images) && m.images.length ? m.images.map((x) => x.ref) : Array.isArray(m.sbom) && m.sbom.length ? m.sbom.map((x) => x.image) : null;
        if (m.scan?.status !== 'done') reason = `images.json에 스캔 결과가 없습니다: ${m.scan?.reason ?? '알 수 없음'}`;
        else scans = readScanResults(dir, m.scan);
      }
    }
  } catch (e) {
    scans = null;
    reason = `스캔 입력 실패: ${e.message}`;
  }

  if (args['init-exceptions']) {
    const bad = scans ? scanInputProblem(scans, expected) : reason;
    if (bad) { console.error(`예외 파일을 만들 스캔 결과가 없습니다(미실행) — ${bad}`); process.exit(2); }
    const { exceptions, skipped } = makeExceptions(scans, { today });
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

  const exceptions = existsSync(exFile) ? parseExceptions(readFileSync(exFile, 'utf8')) : [];
  const v = judgeScans({ scans, expected, exceptions, strict, today, reason });
  console.log(`판정 모드: ${v.mode === 'strict' ? '엄격(NEODB_SCAN_STRICT=1 — 고위험 0)' : '기본(예외 목록 + 고칠 수 있는 고위험 0)'} · 예외 ${exceptions.length}건(${rel(exFile)})`);
  for (const r of v.images) {
    console.log(`  ${r.ref}  고위험 ${r.highOrCritical} · 고칠 수 있음 ${r.fixable} · 예외 적용 ${r.excepted} · 예외 밖 Critical ${r.unexceptedCritical} · 예외 밖 High ${r.unexceptedHigh} · 만료 ${r.expired} · 고칠 판 생긴 예외 ${r.exceptionFixed}`);
  }
  for (const p of v.problems) console.log(`  문제: ${p}`);
  if (v.verdict === 'not-run') console.log(`  사유: ${v.reason}`);
  console.log(`판정: ${LABEL[v.verdict]}`);
  if (existsSync(dir)) {
    mkdirSync(join(dir, 'scan'), { recursive: true });
    writeFileSync(join(dir, 'scan', 'verdict.json'), `${JSON.stringify({ judgedAt: new Date().toISOString(), today, exceptionsFile: rel(exFile), exceptions: exceptions.length, ...v }, null, 2)}\n`);
  }
  process.exit(scanExitCode(v.verdict));
} catch (e) {
  console.error(`scan-images: ${e.message}`);
  process.exit(1);
}
