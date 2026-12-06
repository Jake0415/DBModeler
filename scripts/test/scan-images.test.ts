// [T-P1-18b] npm run scan:images(scripts/scan-images.mjs) 종료 코드 시험 — 통과 0 · 실패 1 · 미실행 2(스캔 입력을 받지 못함).
// 실제 CLI를 띄운다(--from 폴더는 docker 없이, --images 조회 실패는 실제 docker CLI로 — 없으면 그것도 조회 실패 = 미실행).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'neodb-scan-images-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const EMPTY_EX = join(tmp, 'empty-exceptions.yaml');
writeFileSync(EMPTY_EX, 'version: 1\nexceptions: []\n');

const run = (...args: string[]) => {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/scan-images.mjs'), '--exceptions', EMPTY_EX, ...args], { encoding: 'utf8', env: { ...process.env, NEODB_SCAN_STRICT: '' }, timeout: 60_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const REFS = ['neodb/api:0.1.0-x', 'neodb/postgres:0.1.0-x'];
const grypeDoc = (sev = 'Low', fix = 'not-fixed') => ({ descriptor: { version: '0.122.1' }, matches: [{ vulnerability: { id: 'CVE-1', severity: sev, fix: { state: fix } }, artifact: { name: 'libc6', version: '1', type: 'deb' } }] });
/** --from 폴더: images.json(refs · scan.results) + scan/*.grype.json */
function folder(name: string, { files = REFS, results = REFS, docs = {} as Record<string, unknown> } = {}) {
  const dir = join(tmp, name);
  mkdirSync(join(dir, 'scan'), { recursive: true });
  const rs = results.map((ref) => ({ image: ref, path: `scan/${ref.replace(/[/:]/g, '_')}.grype.json` }));
  for (const r of rs) if (files.includes(r.image)) writeFileSync(join(dir, r.path), typeof docs[r.image] === 'string' ? (docs[r.image] as string) : JSON.stringify(docs[r.image] ?? grypeDoc()));
  writeFileSync(join(dir, 'images.json'), JSON.stringify({ schema: 1, refs: REFS, scan: { status: 'done', results: rs } }));
  return dir;
}

describe('[T-P1-18b] scan:images 종료 코드', () => {
  it('[I-04][D-019] 결과가 모두 있으면 판정 — 통과 0 · 실패 1', () => {
    expect(run('--from', folder('ok')).code).toBe(0);
    const bad = run('--from', folder('fail', { docs: { [REFS[0]!]: grypeDoc('Critical', 'fixed') } }));
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/판정: 실패/);
  });

  it('[I-04][D-019][TP118B-01] 선언한 대상 중 하나의 결과가 빠지면 미실행(종료 2)', () => {
    const r = run('--from', folder('missing-result', { results: [REFS[0]!] }));
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/미실행/);
  });

  it('[I-04][D-019][TP118B-03] 결과 파일 없음 · JSON 깨짐 · matches 없음 · 이미지 목록 깨짐은 미실행(종료 2)', () => {
    const noFile = run('--from', folder('no-file', { files: [REFS[0]!] }));
    expect(noFile.code).toBe(2);
    expect(noFile.out).toMatch(/사유: 스캔 입력 실패: 스캔 결과 파일이 없습니다[\s\S]*판정: 미실행/);
    expect(run('--from', folder('bad-json', { docs: { [REFS[1]!]: '{ 깨짐' } })).code).toBe(2);
    expect(run('--from', folder('no-matches', { docs: { [REFS[1]!]: { descriptor: {} } } })).code).toBe(2);
    const broken = folder('bad-manifest');
    writeFileSync(join(broken, 'images.json'), '{');
    expect(run('--from', broken).code).toBe(2);
    expect(run('--from', join(tmp, '없는-폴더')).code).toBe(2);
  });

  it('[I-04][D-019][TP118B-03] --images 조회 실패는 출력 폴더가 없어도 미실행(종료 2)', () => {
    const out = join(tmp, 'new-out', 'deeper');
    const r = run('--images', 'neodb/does-not-exist-t-p1-18b:0', '--out', out, '--db-volume', 'neodb-t-p1-18b-test-unused');
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/미실행/);
    expect(existsSync(join(out, 'images.json'))).toBe(true);
  });
});
