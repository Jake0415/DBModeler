#!/usr/bin/env node
// 오프라인 설치 묶음 만들기(T-P1-15a — 인프라 03 §11.2 · §14 I-08 · §17.3).
//   npm run release:bundle -- [--images dist/images/images.json] [--tag <이미지 태그>] [--out dist/release] [--sbom] [--scan]
// 이미지: prod-images.mjs 결과(images.json — 태그 · 이미지 ID · SBOM · 스캔)를 기본으로 쓴다. 없으면 --tag로 지금 있는 이미지를 쓰고,
//   --sbom이면 그 이미지의 SBOM을 만들어 넣는다(--scan이면 grype 스캔 — 취약점 DB를 원격에서 받는다, 못 받으면 ‘미실행’).
// 서명: 환경 변수 NEODB_SIGN_KEY(개인 키 PEM 경로)가 있으면 SHA256SUMS에 서명, 없으면 ‘서명 없음’(D-8 결정 전). 키를 만들지 않는다.
// 결과: <out>/neodb-<판>.tar · neodb-<판>.tar.sha256 (판 = package.json 판 + 짧은 커밋). 설치: infra/neodb.sh install <묶음>.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { makeSboms, realExec, scanSboms } from './prod-run-lib.mjs';
import { buildBundle } from './release-bundle-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
let work = null;
try {
  const args = parseArgs(process.argv.slice(2), { images: { type: 'string', default: null }, tag: { type: 'string', default: null }, out: { type: 'string', default: null },
    sbom: { type: 'boolean', default: false }, scan: { type: 'boolean', default: false } });
  const listFile = args.images ? resolve(args.images) : join(root, 'dist', 'images', 'images.json');
  let imagesList = null;
  let imagesDir = null;
  if (!args.tag || args.images) {
    if (!existsSync(listFile)) throw new Error(`이미지 목록이 없습니다(${listFile}) — node scripts/prod-images.mjs 먼저, 또는 --tag <태그>`);
    imagesList = JSON.parse(readFileSync(listFile, 'utf8'));
    imagesDir = dirname(listFile);
  }
  const outDir = args.out ? resolve(args.out) : join(root, 'dist', 'release');
  let sbom = null;
  if (!imagesList && args.sbom) {
    // 목록 없이 태그만 받은 경우 — 지금 있는 이미지로 SBOM(· 스캔)을 만든다(이미지는 바꾸지 않는다)
    mkdirSync(outDir, { recursive: true });
    work = mkdtempSync(join(outDir, '.sbom-'));
    const images = ['neodb/web', 'neodb/api', 'neodb/postgres'].map((name) => ({ name, tag: args.tag, ref: `${name}:${args.tag}` }));
    const made = makeSboms({ exec: realExec, root, outDir: work, images, log: (m) => console.log(m) });
    if (made.problems.length) throw new Error(`SBOM: ${made.problems.join(' / ')}`);
    sbom = made.sbom;
    imagesDir = work;
    imagesList = { tag: args.tag, images: [], sbom, scan: args.scan ? scanSboms({ exec: realExec, root, outDir: work, sbom, log: (m) => console.log(m) }) : null };
  }
  const r = buildBundle({ exec: realExec, root, outDir, imagesList, imagesDir, tag: args.tag, sbom, log: (m) => console.log(m) });
  for (const w of r.warnings) console.log(`경고: ${w}`);
  if (!r.ok) {
    for (const p of r.problems) console.error(`문제: ${p}`);
    throw new Error(`묶음을 만들지 못했습니다 — 문제 ${r.problems.length}건`);
  }
  const m = r.manifest;
  for (const i of m.images) console.log(`  포함 ${i.ref}  ${(i.bytes / 1e6).toFixed(0)}MB  ${i.configDigest.slice(0, 19)}…`);
  for (const i of m.missingImages) console.log(`  ${i.name}: ${i.status}`);
  console.log(`  렌더러(Chromium · 한글 글꼴): ${m.renderer.status} · 마이그레이션 ${m.migrations.length}개(되돌릴 수 없는 변경 ${m.migrations.filter((x) => x.irreversible).length}) · SBOM ${m.sbom.length} · 스캔 ${m.scan.status} · 서명 ${m.signature.status}`);
  console.log(`묶음: ${r.file}  ${(r.size / 1e6).toFixed(0)}MB  해시 ${r.sums.length}개  sha256 ${r.sha256}`);
} catch (e) {
  console.error(`release-bundle: ${e.message}`);
  process.exitCode = 1;
} finally {
  if (work) rmSync(work, { recursive: true, force: true });
}
