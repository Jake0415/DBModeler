#!/usr/bin/env node
// 운영 이미지 빌드 + 이미지 목록 JSON + CycloneDX SBOM(T-P1-18 — 인프라 03 §5.0 · §8 · §14 I-04).
//   node scripts/prod-images.mjs [--out <폴더>] [--no-sbom] [--scan]
// 결과(기본 dist/images — git 제외): images.json(이름 · 태그 · 이미지 ID · 기반 이미지 다이제스트 · 플랫폼 · 라벨 · SBOM · 스캔) ·
//   sbom/<이름>_<태그>.cdx.json. T-P1-15(오프라인 묶음)의 release-manifest 입력이다. 원격 레지스트리로 올리지 않는다.
// --scan: SBOM을 grype로 스캔한다(취약점 DB를 원격에서 받는다). 받지 못하면 ‘미실행’으로 적는다 — 통과로 세지 않는다.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { buildImages, realExec } from './prod-run-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), { out: { type: 'string', default: null }, 'no-sbom': { type: 'boolean', default: false }, scan: { type: 'boolean', default: false } });
  const r = buildImages({ exec: realExec, root, outDir: args.out ? resolve(args.out) : join(root, 'dist', 'images'), sbom: !args['no-sbom'], scan: args.scan, log: (m) => console.log(m) });
  for (const im of r.manifest.images) console.log(`  ${im.ref}  ${im.platform}  ${(im.size / 1e6).toFixed(0)}MB  ${im.id.slice(0, 19)}…  기반 ${im.base?.name}  문맥 전송 ${im.contextTransferred ?? "?"}`);
  for (const s of r.manifest.sbom) console.log(`  SBOM ${s.path}  ${s.format} ${s.specVersion}  구성 요소 ${s.components}  ${(s.bytes / 1024).toFixed(0)}KB  syft ${s.tool.version}`);
  const sc = r.manifest.scan;
  if (sc.status === 'done') for (const x of sc.results) console.log(`  스캔 ${x.image}  고위험(High + Critical) ${x.highOrCritical}(고칠 판 있음 ${x.highOrCriticalFixable})  ${JSON.stringify(x.counts)}  grype ${x.tool.version}`);
  if (sc.status === 'done') console.log('  판정(D-019 — 예외 목록 · 엄격 모드): npm run scan:images');
  else console.log(`  스캔: 미실행 — ${sc.reason}`);
  console.log(`이미지 목록: ${r.file}`);
  if (!r.ok) { for (const p of r.problems) console.error(`문제: ${p}`); process.exit(1); }
} catch (e) {
  console.error(`prod-images: ${e.message}`);
  process.exit(1);
}
