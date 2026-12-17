// [T-P1-18b] npm run scan:images(scripts/scan-images.mjs) 종료 코드 시험 — 통과 0 · 실패 1 · 미실행 2(스캔 입력을 받지 못함).
// 실제 CLI를 띄운다(--from 폴더는 docker 없이, --images 조회 실패는 실제 docker CLI로 — 없으면 그것도 조회 실패 = 미실행).
import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/scan-images.mjs'), '--exceptions', EMPTY_EX, ...args], { encoding: 'utf8', cwd: tmp, env: { ...process.env, NEODB_SCAN_STRICT: '' }, timeout: 60_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
};
const REFS = ['neodb/api:0.1.0-x', 'neodb/postgres:0.1.0-x'];
const grypeDoc = (sev = 'Low', fix = 'not-fixed') => ({ descriptor: { version: '0.122.1' }, matches: [{ vulnerability: { id: 'CVE-1', severity: sev, fix: { state: fix, versions: fix === 'fixed' ? ['2'] : [] } }, artifact: { name: 'libc6', version: '1', type: 'deb' } }] });
/** 보고서에 대상과 같은 출처(source)를 붙인다 — 출처 없는 보고서는 미실행(F-257 ④). 이미 source 칸이 있거나 객체가 아니면 그대로 */
const sourced = (doc: unknown, image: string) => (doc !== null && typeof doc === 'object' && !Array.isArray(doc) && !('source' in doc) ? { ...doc, source: { type: 'image', target: { userInput: image } } } : doc);
/** --from 폴더: images.json(refs · scan.results) + scan/*.grype.json */
function folder(name: string, { files = REFS, results = REFS, docs = {} as Record<string, unknown> } = {}) {
  const dir = join(tmp, name);
  mkdirSync(join(dir, 'scan'), { recursive: true });
  const rs = results.map((ref) => ({ image: ref, path: `scan/${ref.replace(/[/:]/g, '_')}.grype.json` }));
  for (const r of rs) if (files.includes(r.image)) writeFileSync(join(dir, r.path), typeof docs[r.image] === 'string' ? (docs[r.image] as string) : JSON.stringify(sourced(docs[r.image] ?? grypeDoc(), r.image)));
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

// ── 수정 3 — 재리뷰 1 높음(TP118B-01 잔여 · 03 잔여 · 06): 스캔 입력 검증(validateScanInput)을 통과한 입력만 판정 · 예외 생성 ──
/** 원시 images.json을 그대로 쓰는 폴더 — 결과 파일은 files(경로 → 내용)로 */
function rawFolder(name: string, manifest: unknown, files: Record<string, unknown> = {}) {
  const dir = join(tmp, name);
  mkdirSync(join(dir, 'scan'), { recursive: true });
  for (const [p, doc] of Object.entries(files)) writeFileSync(join(dir, p), typeof doc === 'string' ? doc : JSON.stringify(doc));
  writeFileSync(join(dir, 'images.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return dir;
}
const P = ['scan/a.grype.json', 'scan/b.grype.json'];
const okFiles = { [P[0]!]: sourced(grypeDoc(), REFS[0]!), [P[1]!]: sourced(grypeDoc(), REFS[1]!) };
const results = (imgs = REFS, paths = P) => imgs.map((image, i) => ({ image, path: paths[i] }));
const done = (rs: unknown) => ({ status: 'done', results: rs });

describe('[T-P1-18b] 수정 3 — 스캔 입력 검증 우회 경로', () => {
  it('[I-04][D-019][TP118B-01] 선언 형식(refs · images[].ref · sbom[].image)마다 비어 있지 않은 대상 목록이 있어야 판정한다', () => {
    // 올바른 세 형식 — 판정(통과 0)
    expect(run('--from', rawFolder('fmt-refs', { refs: REFS, scan: done(results()) }, okFiles)).code).toBe(0);
    expect(run('--from', rawFolder('fmt-images', { images: REFS.map((ref) => ({ ref })), sbom: [], scan: done(results()) }, okFiles)).code).toBe(0);
    expect(run('--from', rawFolder('fmt-sbom', { sbom: REFS.map((image) => ({ image })), scan: done(results()) }, okFiles)).code).toBe(0);
    // 못 읽거나 빈 선언 — 미실행(종료 2)
    const bad: Array<[string, unknown]> = [
      ['decl-none', { scan: done(results()) }],
      ['decl-refs-empty', { refs: [], scan: done(results()) }],
      ['decl-refs-not-list', { refs: 'neodb/api:0.1.0-x', scan: done(results()) }],
      ['decl-refs-blank', { refs: [REFS[0], ''], scan: done(results()) }],
      ['decl-refs-dup', { refs: [REFS[0], REFS[0], REFS[1]], scan: done(results()) }],
      ['decl-images-empty', { images: [], sbom: REFS.map((image) => ({ image })), scan: done(results()) }],
      ['decl-images-no-ref', { images: [{ ref: REFS[0] }, { name: 'postgres' }], scan: done(results()) }],
      ['decl-sbom-empty', { sbom: [], scan: done(results()) }],
      ['decl-sbom-null-item', { sbom: [{ image: REFS[0] }, null], scan: done(results()) }],
      ['decl-not-object', [REFS]],
    ];
    for (const [name, m] of bad) {
      const r = run('--from', rawFolder(name, m, okFiles));
      expect(r.code, name).toBe(2);
      expect(r.out, name).toMatch(/판정: 미실행/);
    }
  });

  it('[I-04][D-019][TP118B-01] 대상 ↔ 결과 파일은 일대일 — 두 대상이 같은 파일 · 결과 목록 깨짐 · 폴더 밖 파일은 미실행', () => {
    const same = run('--from', rawFolder('same-file', { refs: REFS, scan: done(results(REFS, [P[0]!, P[0]!])) }, okFiles));
    expect(same.code).toBe(2);
    expect(same.out).toMatch(/같은 결과 파일/);
    expect(run('--from', rawFolder('same-file-alias', { refs: REFS, scan: done(results(REFS, [P[0]!, 'scan/../scan/a.grype.json'])) }, okFiles)).code).toBe(2);
    expect(run('--from', rawFolder('results-empty', { refs: REFS, scan: done([]) }, okFiles)).code).toBe(2);
    expect(run('--from', rawFolder('results-not-list', { refs: REFS, scan: done({}) }, okFiles)).code).toBe(2);
    expect(run('--from', rawFolder('results-no-path', { refs: REFS, scan: done([{ image: REFS[0] }, { image: REFS[1], path: P[1] }]) }, okFiles)).code).toBe(2);
    expect(run('--from', rawFolder('results-null', { refs: REFS, scan: done([null, { image: REFS[1], path: P[1] }]) }, okFiles)).code).toBe(2);
    writeFileSync(join(tmp, 'outside.grype.json'), JSON.stringify(grypeDoc()));
    expect(run('--from', rawFolder('outside', { refs: REFS, scan: done(results(REFS, [P[0]!, '../outside.grype.json'])) }, okFiles)).code).toBe(2);
    expect(run('--from', rawFolder('scan-not-done', { refs: REFS, scan: { status: 'not-run', reason: 'DB 없음' } }, okFiles)).code).toBe(2);
  });

  it('[I-04][D-019][TP118B-03] matches 원소가 null · 객체 아님 · 필수 칸(vulnerability.id/severity · artifact.name/type) 없음이면 판정 중 예외 없이 미실행(종료 2)', () => {
    const base = grypeDoc().matches[0]!;
    const broken: Record<string, unknown> = {
      'm-null': null,
      'm-string': 'CVE-1',
      'm-no-vuln': { artifact: base.artifact },
      'm-no-id': { vulnerability: { severity: 'High', fix: { state: 'fixed' } }, artifact: base.artifact },
      'm-no-sev': { vulnerability: { id: 'CVE-1', fix: { state: 'fixed' } }, artifact: base.artifact },
      'm-no-artifact': { vulnerability: base.vulnerability },
      'm-no-name': { vulnerability: base.vulnerability, artifact: { version: '1', type: 'deb' } },
      'm-no-type': { vulnerability: base.vulnerability, artifact: { name: 'libc6', version: '1' } },
      'm-bad-fix': { vulnerability: { ...base.vulnerability, fix: 'fixed' }, artifact: base.artifact },
    };
    for (const [name, m] of Object.entries(broken)) {
      for (const strict of ['', '1']) {
        const dir = folder(`${name}-${strict || 'd'}`, { docs: { [REFS[1]!]: { matches: [grypeDoc('High', 'fixed').matches[0], m] } } });
        const r = spawnSync(process.execPath, [join(ROOT, 'scripts/scan-images.mjs'), '--exceptions', EMPTY_EX, '--from', dir], { encoding: 'utf8', env: { ...process.env, NEODB_SCAN_STRICT: strict }, timeout: 60_000 });
        expect(r.status, `${name} strict=${strict}`).toBe(2);
        expect(`${r.stdout}${r.stderr}`, name).toMatch(/판정: 미실행/);
      }
    }
  });

  it('[I-04][D-019][TP118B-06] --init-exceptions도 같은 입력 검증을 통과해야 한다 — 대상 · 결과 0개 · 깨진 원소면 종료 2 · 예외 파일 그대로', () => {
    const exFile = join(tmp, 'keep-exceptions.yaml');
    const before = '# 손으로 둔 예외\nversion: 1\nexceptions:\n  - id: "CVE-1"\n    package: "libc6"\n    type: "deb"\n    image: "neodb/api"\n    reason: "r"\n    fixState: "wont-fix"\n    expires: "2027-01-01"\n';
    const cases: Array<[string, string]> = [
      ['init-zero', rawFolder('init-zero', { refs: [], scan: done([]) })],
      ['init-zero-images', rawFolder('init-zero-images', { images: [], sbom: [], scan: done([]) })],
      ['init-null-match', folder('init-null-match', { docs: { [REFS[0]!]: { matches: [null] } } })],
      ['init-same-file', rawFolder('init-same-file', { refs: REFS, scan: done(results(REFS, [P[0]!, P[0]!])) }, okFiles)],
      ['init-no-decl', rawFolder('init-no-decl', { scan: done(results()) }, okFiles)],
    ];
    for (const [name, dir] of cases) {
      writeFileSync(exFile, before);
      const r = run('--exceptions', exFile, '--from', dir, '--init-exceptions');
      expect(r.code, name).toBe(2);
      expect(r.out, name).toMatch(/미실행/);
      expect(readFileSync(exFile, 'utf8'), name).toBe(before);
    }
    // 올바른 입력이면 다시 만든다(종료 0)
    writeFileSync(exFile, before);
    const ok = run('--exceptions', exFile, '--from', folder('init-ok', { docs: { [REFS[0]!]: grypeDoc('High', 'wont-fix') } }), '--init-exceptions');
    expect(ok.code).toBe(0);
    expect(readFileSync(exFile, 'utf8')).toMatch(/image: "neodb\/api"/);
  });

  it('[I-04][D-019][TP118B-03] 스캔 입력이 미실행이면 예외 파일이 깨져 있어도 미실행(종료 2) — 입력이 올바르면 예외 파일 깨짐은 실패(종료 1)', () => {
    const brokenEx = join(tmp, 'broken-exceptions.yaml');
    writeFileSync(brokenEx, ['version: 1', 'exceptions:', '  이상한 줄', ''].join('\n'));
    expect(run('--exceptions', brokenEx, '--from', rawFolder('bad-input-broken-ex', { refs: [], scan: done([]) })).code).toBe(2);
    expect(run('--exceptions', brokenEx, '--from', folder('ok-input-broken-ex')).code).toBe(1);
  });

  it('[I-04][D-019][TP118B-06] --images 대상이 비면 스캔하지 않고 미실행(종료 2)', () => {
    const r = run('--images', ' , ', '--out', join(tmp, 'empty-images-out'), '--db-volume', 'neodb-t-p1-18b-test-unused');
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/판정: 미실행/);
  });
});

// ── 수정 4 — 재리뷰 2 높음(TP118B-01 · 07 · 09): 옵션 지정 여부 · 실제 경로 경계 · 장치:inode · 보고서 출처 ──
describe('[T-P1-18b] 수정 4 — 옵션 · 링크 · 출처', () => {
  it('[I-04][D-019][D-023][TP118B-07] 옵션은 지정 여부로 분기한다 — 빈 값(--images= 등) · --images와 --from 동시 · 모르는 인자는 종료 2, 예외 파일 그대로', () => {
    const ok = folder('opt-ok');
    expect(run('--from', ok).code).toBe(0);
    const exFile = join(tmp, 'opt-exceptions.yaml');
    const before = 'version: 1\nexceptions: []\n# 그대로 있어야 함\n';
    const cases: Array<[string, string[]]> = [
      ['--images= + --from', ['--images=', '--from', ok]],
      ['--images "" + --from', ['--images', '', '--from', ok]],
      ['--images= 단독', ['--images=']],
      ['--from=', ['--from=']],
      ['--out=', ['--images=neodb/does-not-exist-t-p1-18b:0', '--out=']],
      ['--exceptions=', ['--from', ok, '--exceptions=']],
      ['--db-volume=', ['--images=neodb/does-not-exist-t-p1-18b:0', '--db-volume=', '--out', join(tmp, 'opt-out')]],
      ['--images + --from', ['--images', 'neodb/does-not-exist-t-p1-18b:0', '--from', ok]],
      ['모르는 인자', ['--from', ok, '--nope']],
      ['값 없는 --from', ['--from']],
      ['--from + --out', ['--from', ok, '--out', join(tmp, 'opt-out2')]],
      ['--images 빈 항목', ['--images', 'neodb/a:1,,neodb/b:1', '--out', join(tmp, 'opt-out3')]],
    ];
    for (const [name, args] of cases) {
      for (const init of [false, true]) {
        writeFileSync(exFile, before);
        const r = run('--exceptions', exFile, ...args, ...(init ? ['--init-exceptions'] : []));
        expect(r.code, `${name} init=${init}`).toBe(2);
        expect(readFileSync(exFile, 'utf8'), `${name} init=${init}`).toBe(before);
      }
    }
    expect(existsSync(join(tmp, 'images.json'))).toBe(false); // --out= 이 현재 폴더에 쓰지 않는다
  }); // 자식 프로세스 25번 — 공통 20초 제한. 실측(T-P3-020, F-795): 단독 2.5초 · 동시 3(scripts/test 전체 부하) 4.0초라 60초 예외를 뺐다

  it('[I-04][D-019][D-023][TP118B-01] 하드 링크 · junction으로 같은 파일을 두 대상이 가리키면 미실행(장치:inode)', () => {
    const hard = rawFolder('hard', { refs: REFS, scan: done(results()) }, { [P[0]!]: grypeDoc() });
    linkSync(join(hard, P[0]!), join(hard, P[1]!));
    const r = run('--from', hard);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/같은 결과 파일/);
    const jn = rawFolder('junction-alias', { refs: REFS, scan: done(results(REFS, [P[0]!, 'j/a.grype.json'])) }, okFiles);
    symlinkSync(join(jn, 'scan'), join(jn, 'j'), 'junction');
    expect(run('--from', jn).code).toBe(2);
  });

  it('[I-04][D-019][D-023][TP118B-01] junction · 심볼릭 링크로 결과 폴더 밖을 가리키면 미실행(실제 경로 경계)', () => {
    const outside = join(tmp, 'outside-dir');
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, 'b.grype.json'), JSON.stringify(grypeDoc()));
    const jn = rawFolder('junction-out', { refs: REFS, scan: done(results(REFS, [P[0]!, 'out/b.grype.json'])) }, okFiles);
    symlinkSync(outside, join(jn, 'out'), 'junction');
    const r = run('--from', jn);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/결과 폴더 밖/);
    // 파일 심볼릭 링크 — 윈도우에서 개발자 모드 · 관리자 권한이 없으면 만들 수 없다(EPERM). 만들 수 있는 곳(리눅스 CI)에서는 같은 기대
    const sl = rawFolder('symlink-out', { refs: REFS, scan: done(results(REFS, [P[0]!, 'scan/link.grype.json'])) }, okFiles);
    let made = true;
    try { symlinkSync(join(outside, 'b.grype.json'), join(sl, 'scan', 'link.grype.json'), 'file'); } catch (e) { made = false; expect((e as NodeJS.ErrnoException).code).toBe('EPERM'); }
    if (made) expect(run('--from', sl).code).toBe(2);
  });

  it('[I-04][D-019][D-023][TP118B-09] 보고서 출처(source.target)가 다른 이미지를 가리키면 미실행(종료 2) — 같으면 판정', () => {
    const withSrc = (userInput: string, tag: string) => ({ ...grypeDoc(), source: { type: 'image', target: { userInput, manifestDigest: tag } } });
    expect(run('--from', folder('src-ok', { docs: { [REFS[0]!]: withSrc('neodb/api', '0.1.0-x'), [REFS[1]!]: withSrc('neodb/postgres', '0.1.0-x') } })).code).toBe(0);
    const swapped = run('--from', folder('src-swap', { docs: { [REFS[0]!]: withSrc('neodb/postgres', '0.1.0-x'), [REFS[1]!]: withSrc('neodb/api', '0.1.0-x') } }));
    expect(swapped.code).toBe(2);
    expect(swapped.out).toMatch(/source\.target\.userInput\(neodb\/postgres\)/);
    expect(run('--from', folder('src-tag', { docs: { [REFS[0]!]: withSrc('neodb/api', '0.0.9') } })).code).toBe(2);
  });
});

// ── T-P6-603 — 스캔 판정 엄격 모드 정리(F-253 ② · F-257 ④) ──
describe('[T-P6-603] scan:images 엄격 모드 · 출처 필수', () => {
  it('[I-04][F-253] 엄격 모드(--strict · NEODB_SCAN_STRICT=1)는 예외 파일을 읽지 않는다 — 깨진 예외 파일로 실패하지 않고 판정한다', () => {
    const brokenEx = join(tmp, 'strict-broken-exceptions.yaml');
    writeFileSync(brokenEx, ['version: 1', 'exceptions:', '  이상한 줄', ''].join('\n'));
    const ok = folder('strict-broken-ex');
    const r = run('--exceptions', brokenEx, '--strict', '--from', ok);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/판정: 통과/);
    expect(r.out).toMatch(/예외 파일을 읽지 않음/);
    const env = spawnSync(process.execPath, [join(ROOT, 'scripts/scan-images.mjs'), '--exceptions', brokenEx, '--from', ok], { encoding: 'utf8', cwd: tmp, env: { ...process.env, NEODB_SCAN_STRICT: '1' }, timeout: 60_000 });
    expect(env.status).toBe(0);
    // 엄격 모드도 고위험은 실패(예외를 읽지 않으므로 예외로 빠지지 않음)
    expect(run('--exceptions', brokenEx, '--strict', '--from', folder('strict-broken-ex-high', { docs: { [REFS[0]!]: grypeDoc('High', 'wont-fix') } })).code).toBe(1);
    // 기본 모드는 그대로 예외 파일 깨짐 = 실패(종료 1)
    expect(run('--exceptions', brokenEx, '--from', ok).code).toBe(1);
  });

  it('[I-04][F-257] 출처(source)가 없는 보고서는 미실행(종료 2) — 통과가 아니다', () => {
    const r = run('--from', folder('no-source', { docs: { [REFS[1]!]: { ...grypeDoc(), source: undefined } } }));
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/source가 없음/);
  });
});

// ── 수정 5 — 재리뷰 3 높음(TP118B-03 · 07): 미실행 뒤 종료 1 없음 · 깃발에 = 값 거부 ──
describe('[T-P1-18b] 수정 5 — 미실행 유지 · 깃발 값', () => {
  it('[I-04][D-019][D-023][TP118B-03] 미실행으로 분류한 뒤에는 verdict.json을 쓰지 못해도 종료 2(기록 실패는 경고)', () => {
    const asFile = join(tmp, 'from-is-file.txt');
    writeFileSync(asFile, 'not a folder');
    const r = run('--from', asFile);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/판정: 미실행/);
    // 결과 폴더 안 scan이 폴더가 아니라 파일 — 결과를 못 읽어 미실행, verdict.json도 못 씀
    const dir = rawFolder('scan-is-file', { refs: REFS, scan: done(results()) });
    rmSync(join(dir, 'scan'), { recursive: true, force: true });
    writeFileSync(join(dir, 'scan'), 'file');
    const r2 = run('--from', dir);
    expect(r2.code).toBe(2);
    expect(r2.out).toMatch(/판정 기록을 남기지 못함/);
  });

  it('[I-04][D-019][D-023][TP118B-07] 값을 받지 않는 깃발에 =가 붙으면(--init-exceptions= · --strict=x) 종료 2 · 예외 파일 그대로', () => {
    const ok = folder('flag-ok', { docs: { [REFS[0]!]: grypeDoc('High', 'wont-fix') } });
    const exFile = join(tmp, 'flag-exceptions.yaml');
    const before = 'version: 1\nexceptions: []\n# 그대로\n';
    for (const a of ['--init-exceptions=', '--init-exceptions=1', '--init-exceptions=false', '--strict=x', '--strict=']) {
      writeFileSync(exFile, before);
      const r = run('--exceptions', exFile, '--from', ok, a, ...(a.startsWith('--strict') ? ['--init-exceptions'] : []));
      expect(r.code, a).toBe(2);
      expect(readFileSync(exFile, 'utf8'), a).toBe(before);
    }
    writeFileSync(exFile, before);
    expect(run('--exceptions', exFile, '--from', ok, '--init-exceptions').code).toBe(0);
  });
});
