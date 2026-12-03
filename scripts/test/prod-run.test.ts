// [T-P1-18] 운영 이미지 빌드 · 비밀 파일 · 기동 점검 실행기(scripts/prod-run-lib.mjs) 시험.
// 비밀 파일은 실제 파일로(OS 임시 폴더), docker · git은 가짜 실행기로 — 점검기가 틀린 상태를 실패로 잡고 중간에 실패해도 정리하는지를 본다.
// 실제 스택을 띄우는 확인은 node scripts/prod-compose-check.mjs 실행 기록(docs/impl/test-runs/*_T-P1-18_prod-compose-check.md)이다.
// compose config만은 실제 docker로 돌린다(정책 표와 실제 파일이 어긋나지 않게) — Docker CLI가 없으면 실패한다.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { DB_SECRETS, OCI_LABELS, SCRAM_RE, findSecretLeaks, scramVerifier, toBytes } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { GRYPE_IMAGE, IMAGES, PLATFORM, SYFT_IMAGE, buildImages, checkImageLabels, defaultHostProbe, formatCheckReport, gitInfo, realExec, realSleep, runComposeCheck, verifyScram, writeSecrets } from '../prod-run-lib.mjs';

/* eslint-disable @typescript-eslint/no-explicit-any */
type R = { code: number; stdout: string; stderr: string };
type Exec = (cmd: string, args: string[], opts?: any) => R;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TAG = '0.1.0-b20261203';
const PROJECT = 'neodb-t18fake';
const out = (stdout = '', code = 0, stderr = ''): R => ({ code, stdout, stderr });
const md5 = (s: string) => createHash('md5').update(s).digest('hex');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

let tmp = '';
beforeAll(() => { tmp = mkdtempSync(join(tmpdir(), 'neodb-t18-run-')); });
afterAll(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });
const fresh = (name: string) => { const d = join(tmp, `${name}-${Math.random().toString(36).slice(2, 8)}`); mkdirSync(d); return d; };

describe('[T-P1-18] writeSecrets — 운영 DB 비밀 파일(F-147: 역할 비밀번호는 SCRAM-SHA-256 검증값으로)', () => {
  it('[T-P1-18] 평문 5개 · 검증값 4개를 만들고, 검증값은 그 평문의 것이며 평문을 담지 않는다', () => {
    const dir = join(fresh('sec'), 'secrets');
    const made = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
    expect(made.map((m) => m.file).sort()).toEqual(['neodb-secret-db-app', 'neodb-secret-db-app-scram', 'neodb-secret-db-backup', 'neodb-secret-db-backup-scram',
      'neodb-secret-db-owner', 'neodb-secret-db-owner-scram', 'neodb-secret-db-ro', 'neodb-secret-db-ro-scram', 'neodb-secret-db-super']);
    expect(made.every((m) => m.action === '새로 만듦')).toBe(true);
    expect(readdirSync(dir)).toHaveLength(9);
    const seen = new Set<string>();
    for (const role of ['owner', 'app', 'ro', 'backup'] as const) {
      const pw = readFileSync(join(dir, DB_SECRETS[role].plain), 'utf8');
      const v = readFileSync(join(dir, DB_SECRETS[role].scram), 'utf8').trim();
      expect(pw).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(v).toMatch(SCRAM_RE);
      expect(v).not.toContain(pw);
      expect(verifyScram(pw, v)).toBe(true);
      expect(verifyScram(`${pw}x`, v)).toBe(false);
      seen.add(pw);
    }
    // 역할마다 다른 값 · 돌려준 목록에는 값이 없다
    expect(seen.size).toBe(4);
    expect(findSecretLeaks(JSON.stringify(made), Object.fromEntries([...seen].map((p, i) => [`p${i}`, p])))).toEqual([]);
  });

  it('[T-P1-18] 다시 실행하면 있는 파일을 그대로 둔다(값이 바뀌지 않는다)', () => {
    const dir = fresh('again');
    writeSecrets({ dir, root: ROOT });
    const before = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
    const second = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
    expect(second.every((m) => m.action.startsWith('있음'))).toBe(true);
    expect(Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))).toEqual(before);
  });

  it('[T-P1-18] 먼저 넣어 둔 평문(기관이 정한 비밀번호 · 특수 문자)을 그대로 쓰고 그 검증값을 만든다', () => {
    const dir = fresh('custom');
    const pw = `Org-Chosen@:/?#%&+=!~$'"${String.fromCharCode(92)}9`;
    writeFileSync(join(dir, 'neodb-secret-db-app'), `${pw}\n`);
    const made = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
    expect(made.find((m) => m.file === 'neodb-secret-db-app')!.action).toBe('있음 — 그대로');
    expect(verifyScram(pw, readFileSync(join(dir, 'neodb-secret-db-app-scram'), 'utf8'))).toBe(true);
  });

  it('[T-P1-18] 검증값이 평문과 맞지 않거나 꼴이 틀리면 멈춘다 — 덮어쓰지 않는다', () => {
    const dir = fresh('mismatch');
    writeSecrets({ dir, root: ROOT });
    const stale = readFileSync(join(dir, 'neodb-secret-db-app-scram'), 'utf8');
    rmSync(join(dir, 'neodb-secret-db-app'), { force: true });
    writeFileSync(join(dir, 'neodb-secret-db-app'), 'Another-Password-1234');
    expect(() => writeSecrets({ dir, root: ROOT })).toThrow(/neodb-secret-db-app-scram: neodb-secret-db-app의 비밀번호와 맞지 않습니다/);
    expect(readFileSync(join(dir, 'neodb-secret-db-app-scram'), 'utf8')).toBe(stale);
    rmSync(join(dir, 'neodb-secret-db-app-scram'), { force: true });
    writeFileSync(join(dir, 'neodb-secret-db-app-scram'), 'Another-Password-1234');
    expect(() => writeSecrets({ dir, root: ROOT })).toThrow(/SCRAM-SHA-256 검증값 꼴이 아닙니다/);
  });

  it('[T-P1-18] 쓸 수 없는 평문(공백 · 짧음)은 거부하고 오류에 값을 싣지 않는다', () => {
    for (const [file, pw] of [['neodb-secret-db-owner', 'has space inside it'], ['neodb-secret-db-super', 'short']] as const) {
      const dir = fresh('badpw');
      writeFileSync(join(dir, file), pw);
      let msg = '';
      try { writeSecrets({ dir, root: ROOT }); } catch (e) { msg = (e as Error).message; }
      expect(msg).toContain(`${file}: `);
      expect(msg).toContain('보이는 ASCII');
      expect(msg).not.toContain(pw);
    }
  });

  it('[T-P1-18] 저장소 안 폴더 · 폴더 없음은 거부한다(비밀 파일을 저장소에 두지 않는다)', () => {
    expect(() => writeSecrets({ dir: join(ROOT, 'infra', 'secrets'), root: ROOT })).toThrow(/저장소 밖/);
    expect(() => writeSecrets({ dir: ROOT, root: ROOT })).toThrow(/저장소 밖/);
    expect(() => writeSecrets({ dir: null, root: ROOT })).toThrow(/--dir/);
    expect(existsSync(join(ROOT, 'infra', 'secrets'))).toBe(false);
  });

  it('[T-P1-18] verifyScram — 꼴이 틀린 값은 거짓', () => {
    expect(verifyScram('pencil-pencil', 'md5abcdef')).toBe(false);
    expect(verifyScram('pencil-pencil', undefined)).toBe(false);
    expect(verifyScram('pencil-pencil', scramVerifier('pencil-pencil'))).toBe(true);
  });
});

// ───────────────────────────── 이미지 빌드(가짜 docker · git) ─────────────────────────────

const labelsFor = (name: string, tag: string, over: Record<string, string | undefined> = {}) => {
  const l: Record<string, string> = { 'org.opencontainers.image.title': name, 'org.opencontainers.image.description': '설명', 'org.opencontainers.image.version': tag,
    'org.opencontainers.image.revision': 'c0ffee', 'org.opencontainers.image.created': '2026-12-03T00:00:00Z', 'org.opencontainers.image.source': 'https://example.com/acme/repo', 'org.opencontainers.image.vendor': 'NeoDB' };
  for (const [k, v] of Object.entries(over)) { if (v === undefined) delete l[k]; else l[k] = v; }
  return l;
};
const imageJson = (ref: string, over: any = {}) => {
  const [name, tag] = ref.split(':') as [string, string];
  return JSON.stringify([{ Id: `sha256:${sha256(ref)}`, RepoDigests: [], Os: 'linux', Architecture: 'amd64', Size: 123_000_000, Created: '2026-12-03T00:00:00Z',
    Config: { User: name === 'neodb/api' ? '1000:1000' : '999:999', Labels: labelsFor(name, tag, over.labels), Env: ['PATH=/usr/bin'] }, Descriptor: { digest: `sha256:${sha256(ref)}` }, ...over.top }]);
};

function buildWorld(over: { build?: (ref: string) => R; inspect?: (ref: string) => R | null; syftPull?: R; syftRun?: 'ok' | 'fail' | 'empty'; grype?: 'ok' | 'fail' | 'nopull'; hasTools?: boolean } = {}) {
  const calls: string[][] = [];
  const exec: Exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    const a = args.join(' ');
    if (cmd === 'git') {
      if (a.startsWith('rev-parse')) return out('0123456789abcdef0123456789abcdef01234567\n');
      if (a.startsWith('status')) return out('');
      return out('https://user:token@example.com/acme/repo.git\n');
    }
    if (a.startsWith('version')) return out('29.8.2\n');
    if (args[0] === 'build') { const ref = args[args.indexOf('-t') + 1]!; return over.build?.(ref) ?? out('', 0, '#6 transferring context: 704.94kB 0.1s done'); }
    if (a.startsWith('image inspect') && (a.includes(SYFT_IMAGE) || a.includes(GRYPE_IMAGE))) return over.hasTools === false ? out('', 1, 'No such image') : out('sha256:tool\n');
    if (a.startsWith('image inspect')) { const ref = args[2]!; const r = over.inspect?.(ref); return r === null ? out('', 1, 'No such image') : (r ?? out(imageJson(ref))); }
    if (args[0] === 'pull') return a.includes(GRYPE_IMAGE) ? (over.grype === 'nopull' ? out('', 1, 'network unreachable') : out('')) : (over.syftPull ?? out(''));
    if (args[0] === 'save') { writeFileSync(args[2]!, 'tar'); return out(''); }
    if (args[0] === 'run' && a.includes(SYFT_IMAGE)) {
      if (a.includes(' version ')) return out(JSON.stringify({ version: '1.57.2' }));
      if (over.syftRun === 'fail') return out('', 1, 'could not read archive');
      const mount = args[args.indexOf('-v') + 1]!;
      const host = mount.slice(0, mount.lastIndexOf(':/work'));
      const target = args.find((x) => x.startsWith('cyclonedx-json='))!.slice('cyclonedx-json=/work/'.length);
      const components = over.syftRun === 'empty' ? [] : [{ type: 'library', name: 'pg', purl: 'pkg:npm/pg@8.16.3' }, { type: 'library', name: 'libc6', purl: 'pkg:deb/debian/libc6@2.41' }, { type: 'file', name: '/app/x' }];
      writeFileSync(join(host, target), JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.7', components }));
      return out('');
    }
    if (args[0] === 'run' && a.includes(GRYPE_IMAGE)) {
      if (over.grype === 'fail') return out('', 1, 'failed to load vulnerability db: unable to fetch');
      const mount = args[args.indexOf('-v') + 1]!;
      const host = mount.slice(0, mount.lastIndexOf(':/work'));
      const target = args[args.indexOf('--file') + 1]!.slice('/work/'.length);
      writeFileSync(join(host, target), JSON.stringify({ descriptor: { version: '0.99.0', db: { status: { built: '2026-12-02T00:00:00Z' } } },
        matches: [{ vulnerability: { severity: 'High', fix: { state: 'fixed' } } }, { vulnerability: { severity: 'Critical', fix: { state: 'not-fixed' } } }, { vulnerability: { severity: 'Low' } }, { vulnerability: {} }] }));
      return out('');
    }
    return out('', 1, `가짜 실행기가 모르는 명령: ${cmd} ${a.slice(0, 80)}`);
  };
  return { exec, calls };
}
const NOW = new Date('2026-12-03T04:05:06Z');

describe('[T-P1-18] buildImages — 이미지 두 개 · 이미지 목록 JSON · CycloneDX SBOM(I-04)', () => {
  it('[T-P1-18] linux/amd64로 두 이미지를 빌드하고 태그 · OCI 라벨 인자 · 기반 다이제스트 · SBOM을 목록에 남긴다', () => {
    const w = buildWorld();
    const outDir = fresh('img');
    const logs: string[] = [];
    const r = buildImages({ exec: w.exec, root: ROOT, outDir, now: NOW, log: (m: string) => logs.push(m) }) as any;
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
    const m = JSON.parse(readFileSync(join(outDir, 'images.json'), 'utf8'));
    expect(m).toEqual(r.manifest);
    expect(m.tag).toBe(TAG);
    expect(m.platform).toBe('linux/amd64');
    expect(m.revision).toBe('0123456789abcdef0123456789abcdef01234567');
    expect(m.dirty).toBe(false);
    // 원격 주소의 계정 · 토큰은 라벨 · 목록에 들어가지 않는다
    expect(m.source).toBe('https://example.com/acme/repo');
    expect(JSON.stringify(m)).not.toContain('token');
    expect(m.images.map((i: any) => i.ref)).toEqual([`neodb/api:${TAG}`, `neodb/postgres:${TAG}`]);
    expect(m.images[0].base.name).toMatch(/^node:26\.14-[a-z]+-slim$/);
    expect(m.images[0].base.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(m.images[1].base.name).toBe('postgres:18.7');
    expect(m.images[0].user).toBe('1000:1000');
    for (const key of OCI_LABELS as string[]) expect(m.images[0].labels[key]).toBeTruthy();
    const builds = w.calls.filter((c) => c[1] === 'build');
    expect(builds).toHaveLength(2);
    for (const b of builds) {
      const line = b.join(' ');
      expect(line).toContain(`--platform ${PLATFORM}`);
      expect(line).toContain('--provenance=false');
      expect(line).toContain(`--build-arg VERSION=${TAG}`);
      expect(line).toContain('--build-arg REVISION=0123456789abcdef0123456789abcdef01234567');
      expect(line).toContain('--build-arg CREATED=2026-12-03T04:05:06Z');
      expect(line).toContain('--build-arg SOURCE=https://example.com/acme/repo');
      expect(line).not.toContain('latest');
    }
    // 원격으로 올리지 않는다 · SBOM은 네트워크 없는 컨테이너에서
    expect(w.calls.some((c) => c.includes('push') || c.includes('--push'))).toBe(false);
    for (const c of w.calls.filter((c) => c[1] === 'run')) expect(c.join(' ')).toContain('--network none');
    expect(m.sbom).toHaveLength(2);
    expect(m.sbom[0]).toMatchObject({ image: `neodb/api:${TAG}`, path: `sbom/neodb-api_${TAG}.cdx.json`, format: 'CycloneDX', specVersion: '1.7', components: 3, byType: { npm: 1, deb: 1, file: 1 } });
    expect(m.sbom[0].tool).toEqual({ name: 'syft', version: '1.57.2', image: SYFT_IMAGE });
    expect(m.sbom[0].sha256).toBe(sha256(readFileSync(join(outDir, m.sbom[0].path), 'utf8')));
    expect(existsSync(join(outDir, 'tmp'))).toBe(false); // docker save tar는 지운다
    expect(m.scan).toEqual({ status: 'not-run', reason: '--scan을 주지 않음' });
    expect(logs.some((l) => l.startsWith('빌드 neodb/api'))).toBe(true);
    expect(IMAGES).toHaveLength(2);
  });

  it('[T-P1-18] 빌드 실패 · 이미지 없음 · 라벨 누락 · 다른 플랫폼 · 루트 사용자는 문제로 나온다(ok = false)', () => {
    const fail = buildImages({ exec: buildWorld({ build: (ref) => (ref.startsWith('neodb/api') ? out('', 1, 'ERROR: failed to solve') : out('')) }).exec, root: ROOT, outDir: fresh('f1'), now: NOW, sbom: false }) as any;
    expect(fail.ok).toBe(false);
    expect(fail.problems.join('\n')).toMatch(/neodb\/api:0\.1\.0-b20261203: 빌드 실패\(1\) — ERROR: failed to solve/);
    expect(fail.manifest.images.map((i: any) => i.name)).toEqual(['neodb/postgres']);
    const gone = buildImages({ exec: buildWorld({ inspect: () => null }).exec, root: ROOT, outDir: fresh('f2'), now: NOW }) as any;
    expect(gone.problems.join('\n')).toMatch(/빌드 뒤 이미지를 찾지 못했습니다/);
    const bad = buildImages({ exec: buildWorld({ inspect: (ref) => out(imageJson(ref, { labels: { 'org.opencontainers.image.revision': undefined, 'org.opencontainers.image.version': 'latest', 'org.opencontainers.image.vendor': 'x', 'org.opencontainers.image.title': '' },
      top: { Architecture: 'arm64', Config: { User: '', Labels: labelsFor('x', 'latest', { 'org.opencontainers.image.revision': undefined, 'org.opencontainers.image.vendor': 'x', 'org.opencontainers.image.title': '' }) } } })) }).exec, root: ROOT, outDir: fresh('f3'), now: NOW }) as any;
    const text = bad.problems.join('\n');
    expect(text).toMatch(/플랫폼이 linux\/amd64이 아닙니다\(linux\/arm64\)/);
    expect(text).toMatch(/실행 사용자가 1000:1000가 아닙니다\(루트\)/);
    expect(text).toMatch(/라벨 org\.opencontainers\.image\.revision가 없습니다/);
    expect(text).toMatch(/라벨 org\.opencontainers\.image\.title가 비어 있습니다/);
    expect(text).toMatch(/version 라벨이 태그/);
    expect(text).toMatch(/vendor 라벨이 NeoDB가 아닙니다/);
    expect(bad.manifest.sbom).toEqual([]); // 문제가 있으면 SBOM으로 넘어가지 않는다
  });

  it('[T-P1-18] SBOM을 못 만들면 실패다 — 도구 없음 · 생성 실패 · 구성 요소 0 · --no-sbom', () => {
    const noTool = buildImages({ exec: buildWorld({ hasTools: false, syftPull: out('', 1, 'network unreachable') }).exec, root: ROOT, outDir: fresh('s1'), now: NOW }) as any;
    expect(noTool.ok).toBe(false);
    expect(noTool.problems.join('\n')).toMatch(/SBOM 도구\(.*\)가 없고 받지 못했습니다/);
    const pulled = buildImages({ exec: buildWorld({ hasTools: false }).exec, root: ROOT, outDir: fresh('s1b'), now: NOW }) as any;
    expect(pulled.ok).toBe(true);
    const runFail = buildImages({ exec: buildWorld({ syftRun: 'fail' }).exec, root: ROOT, outDir: fresh('s2'), now: NOW }) as any;
    expect(runFail.problems.join('\n')).toMatch(/SBOM 생성 실패\(1\) — could not read archive/);
    const empty = buildImages({ exec: buildWorld({ syftRun: 'empty' }).exec, root: ROOT, outDir: fresh('s3'), now: NOW }) as any;
    expect(empty.problems.join('\n')).toMatch(/SBOM 구성 요소가 0개입니다/);
    const skipped = buildImages({ exec: buildWorld().exec, root: ROOT, outDir: fresh('s4'), now: NOW, sbom: false }) as any;
    expect(skipped.ok).toBe(false);
    expect(skipped.problems.join('\n')).toMatch(/I-04 인수 기준 미충족/);
  });

  it('[T-P1-18] --scan: 고위험 수를 세고, 취약점 DB · 도구를 받지 못하면 ‘미실행’(통과로 세지 않는다)', () => {
    const done = buildImages({ exec: buildWorld({ grype: 'ok' }).exec, root: ROOT, outDir: fresh('g1'), now: NOW, scan: true }) as any;
    expect(done.manifest.scan.status).toBe('done');
    expect(done.manifest.scan.highOrCritical).toBe(4);
    expect(done.manifest.scan.results[0]).toMatchObject({ image: `neodb/api:${TAG}`, highOrCritical: 2, highOrCriticalFixable: 1, counts: { High: 1, Critical: 1, Low: 1, Unknown: 1 }, db: '2026-12-02T00:00:00Z' });
    const noDb = buildImages({ exec: buildWorld({ grype: 'fail' }).exec, root: ROOT, outDir: fresh('g2'), now: NOW, scan: true }) as any;
    expect(noDb.manifest.scan.status).toBe('not-run');
    expect(noDb.manifest.scan.reason).toMatch(/취약점 DB를 받지 못했을 수 있음/);
    const noPull = buildImages({ exec: buildWorld({ hasTools: false, grype: 'nopull' }).exec, root: ROOT, outDir: fresh('g3'), now: NOW, scan: true }) as any;
    expect(noPull.manifest.scan).toMatchObject({ status: 'not-run' });
    expect(noPull.manifest.scan.reason).toMatch(/스캐너 이미지를 받지 못함/);
  });

  it('[T-P1-18] docker가 없으면 이유를 보이며 멈춘다 · git이 없으면 revision unknown', () => {
    expect(() => buildImages({ exec: () => out('', 127, 'docker: command not found'), root: ROOT, outDir: fresh('d1'), now: NOW })).toThrow(/docker를 쓸 수 없습니다: docker: command not found/);
    expect(gitInfo(() => out('', 128, 'not a git repository'), ROOT)).toEqual({ revision: 'unknown', dirty: null, source: '' });
    expect(gitInfo((_c: string, a: string[]) => (a[0] === 'status' ? out(' M x\n') : a[0] === 'rev-parse' ? out('abc\n') : out('git@github.com:acme/repo.git\n')), ROOT)).toEqual({ revision: 'abc', dirty: true, source: 'https://github.com/acme/repo' });
  });

  it('[T-P1-18] checkImageLabels — source만 비어도 된다(원격 없는 저장소)', () => {
    expect(checkImageLabels(labelsFor('neodb/api', TAG, { 'org.opencontainers.image.source': '' }), TAG)).toEqual([]);
    expect((checkImageLabels(undefined, TAG) as string[]).length).toBeGreaterThanOrEqual(7);
  });
});

// ───────────────────────────── 기동 점검(가짜 docker — compose config만 실제) ─────────────────────────────

type World = { exec: Exec; calls: string[][]; lines: () => string[] };
type Over = Array<[RegExp, (args: string[], opts: any) => R]>;

const configCache = new Map<string, R>();

/** 정상으로 뜬 스택을 흉내 내는 가짜 docker. over = [명령 줄 정규식, 응답] — 앞에 맞는 것이 먼저다 */
function stackWorld(over: Over = [], { mount = '400 1000\n400 999' }: { mount?: string } = {}): World {
  const calls: string[][] = [];
  let cfg: any = null;
  let secretsDir = '';
  const journal = JSON.parse(readFileSync(join(ROOT, 'packages/db/migrations/meta/_journal.json'), 'utf8')).entries.length;
  const confSha = sha256(readFileSync(join(ROOT, 'infra/postgres/postgresql.conf'), 'utf8').replace(/\r\n/g, '\n'));
  const secret = (f: string) => readFileSync(join(secretsDir, f), 'utf8').trim();
  const names = { pg: `${PROJECT}-postgres`, migrate: `${PROJECT}-db-migrate`, api1: `${PROJECT}-api-1`, api2: `${PROJECT}-api-2` };
  const svcOf = (n: string) => (n === names.pg ? 'postgres' : n === names.migrate ? 'db-migrate' : 'api');
  const ipOf: Record<string, string> = { [names.api1]: '10.9.0.2', [names.api2]: '10.9.0.3', [names.pg]: '10.9.0.4' };
  const fullInspect = (n: string) => {
    const s = cfg.services[svcOf(n)];
    return JSON.stringify([{ Name: `/${n}`, State: n === names.migrate ? { Status: 'exited', ExitCode: 0 } : { Status: 'running', Health: { Status: 'healthy' } },
      Config: { Env: ['NODE_ENV=production', 'POSTGRES_PASSWORD_FILE=/run/secrets/neodb-secret-db-super'], User: s.user },
      HostConfig: { ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: null, SecurityOpt: ['no-new-privileges:true'], Privileged: false, Init: true, Memory: toBytes(s.mem_limit), MemorySwap: toBytes(s.memswap_limit),
        NanoCpus: Math.round(Number(s.cpus) * 1e9), PidsLimit: Number(s.pids_limit), ShmSize: s.shm_size ? toBytes(s.shm_size) : 67108864, LogConfig: { Type: 'local', Config: { 'max-size': '100m', 'max-file': '10' } },
        RestartPolicy: { Name: s.restart ?? 'no' }, PortBindings: {}, PublishAllPorts: false },
      NetworkSettings: { Ports: { '5432/tcp': null }, Networks: { [`${PROJECT}-net-data`]: { IPAddress: ipOf[n] ?? '' } } } }]);
  };
  const proc = (uid: string) => `uid=${uid}\ngid=${uid}\npid1uid=${uid}\nrootfs=touch: cannot touch '/t18probe': Read-only file system\ntmp=ok\nCapPrm:0000000000000000\nCapEff:0000000000000000\nNoNewPrivs:1\n`;
  const psql = (sql: string): R => {
    if (sql.includes('__drizzle_migrations')) return out(`${journal} neodb_owner\n`);
    if (sql.includes('string_agg(distinct tableowner')) return out('neodb_owner\n');
    if (sql.includes('pg_get_userbyid(datdba)')) return out('neodb_owner\n');
    if (sql.includes('pg_stat_activity')) return out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n');
    if (sql.includes('rolsuper')) return out('neodb_app=false,neodb_owner=false\n');
    if (sql.includes('pg_authid')) return out(['app', 'backup', 'owner', 'ro'].map((r) => `neodb_${r} ${md5(secret(`neodb-secret-db-${r}-scram`))}`).join('\n'));
    if (sql.includes('pg_hba_file_rules')) return out('local:-:peer host:127.0.0.1:scram-sha-256 host:all:scram-sha-256\n');
    if (sql.includes("current_setting('config_file')")) return out('/etc/postgresql/postgresql.conf 8GB on\n');
    return out('', 1, `가짜 psql이 모르는 질의: ${sql.slice(0, 60)}`);
  };
  const entryRun = (args: string[], a: string): R => {
    const script = args.at(-1)!;
    const isPg = a.includes('uid=999');
    const enforce = a.includes('NEODB_PERMS_CHECK=enforce');
    const loose = script.includes('chmod 0444');
    if (isPg) {
      const app = args[args.indexOf('-e', args.findIndex((x) => x.startsWith('T18_1=')) - 1) + 1] ?? '';
      if (loose && enforce) return out('', 78, 'neodb-postgres-entrypoint: 비밀 파일 권한이 느슨합니다(지금 444, 소유자만 읽기 0400이어야 합니다): /run/secrets/neodb-secret-db-super');
      if (!/^T18_1=SCRAM-SHA-256\$/.test(app)) return out('', 78, 'neodb-postgres-entrypoint: SCRAM-SHA-256 검증값 꼴이 아닙니다(scripts/prod-secrets.mjs로 만든 파일이어야 합니다): /run/secrets/neodb-secret-db-app-scram');
      return out('postgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+1)\n');
    }
    if (!script.includes('printf')) return out('', 78, 'neodb-entrypoint: 비밀 파일이 없습니다: /run/secrets/neodb-secret-db-app');
    if (args.includes('T18_A=')) return out('', 78, 'neodb-entrypoint: 비밀 파일이 비어 있습니다: /run/secrets/neodb-secret-db-app');
    if (!a.includes('NEODB_DB_ROLE=')) return out('', 78, 'neodb-entrypoint: NEODB_DB_ROLE은 app(api) 또는 owner(db-migrate)여야 합니다');
    if (loose && enforce) return out('', 78, 'neodb-entrypoint: 비밀 파일 권한이 느슨합니다(지금 444, 소유자만 읽기 0400이어야 합니다): /run/secrets/neodb-secret-db-app');
    if (loose) return out('started\n', 0, 'neodb-entrypoint: 경고 — 비밀 파일 권한이 느슨합니다(지금 444, 0400이어야 합니다): /run/secrets/neodb-secret-db-app');
    if (script.includes('migrate.js')) return out('대상 DB: neodb (neodb-postgres:5432, DATABASE_OWNER_URL · 사용자 neodb_owner)\n', 1, 'error: password authentication failed for user "neodb_owner"\n  code: 28P01');
    return out('url-ok\nno-owner\n');
  };
  const probeRun = (args: string[]): R => {
    const label = args[args.indexOf('--name') + 1]!.replace(`${PROJECT}-probe-`, '');
    const res: Record<string, any> = {
      app: { api: 200, pgName: 'EAI_AGAIN', pgSvc: 'EAI_AGAIN', pgTcp: 'EAI_AGAIN' }, 'app-ip': { pgIp: 'ENETUNREACH' },
      data: { pg: 'open', outIp: 'ENETUNREACH', outDns: 'EAI_AGAIN', outHttp: 'EAI_AGAIN' }, 'app-out': { outIp: 'ENETUNREACH', outHttp: 'EAI_AGAIN' }, control: { outIp: 'open' },
    };
    return out(`${JSON.stringify(res[label])}\n`);
  };
  const exec: Exec = (cmd, args, opts) => {
    calls.push([cmd, ...args]);
    const a = args.join(' ');
    if (opts?.env?.NEODB_SECRETS_DIR) secretsDir = opts.env.NEODB_SECRETS_DIR;
    for (const [re, fn] of over) if (re.test(a)) return fn(args, opts);
    // compose config는 실제 docker로 — 정책 표 · 필수 변수 검사가 진짜 파일을 본다
    if (args[0] === 'compose' && args.includes('config')) {
      // 실제 호출은 명령 꼴(인자 + 필수 변수 유무)마다 한 번만 — 결과는 비밀 폴더 경로만 다르고 판정에 쓰이지 않는다(단위 시험 시간)
      const key = `${a}|${Boolean(opts?.env?.NEODB_VERSION)}|${Boolean(opts?.env?.NEODB_SECRETS_DIR)}`;
      const r = configCache.get(key) ?? (realExec('docker', args, opts) as R);
      configCache.set(key, r);
      if (r.code === 0 && a.includes('--format json')) cfg = JSON.parse(r.stdout);
      return r;
    }
    if (a.startsWith('image inspect') && a.includes('--format')) return out('sha256:abc\n');
    if (a.startsWith('image inspect')) return out(imageJson(args[2]!));
    if (a.startsWith('ps -a --filter')) return out('');
    if (a.startsWith('inspect neodb-dev-postgres')) return out('devid running 2026-12-03T00:00:00Z\n');
    if (a.startsWith('volume ls')) return out(a.includes('--filter') ? '' : 'neodb-dev-something\nother-vol\n');
    if (a.startsWith('network ls')) return out(a.includes('--filter') ? '' : 'bridge\nhost\nnone\n');
    if (args[0] === 'run' && a.includes('--entrypoint stat')) return out(`${mount}\n`);
    if (args[0] === 'compose' && args.includes('up')) return out('', 0, ' Container started');
    if (args[0] === 'compose' && args.includes('down')) return out('', 0, ' Removed');
    if (args[0] === 'compose' && args.includes('ps')) return out([names.pg, names.api1, names.api2].map((n) => JSON.stringify({ Name: n, State: 'running', Health: 'healthy', Publishers: [{ URL: '', TargetPort: 5432, PublishedPort: 0, Protocol: 'tcp' }] })).join('\n'));
    if (args[0] === 'compose' && args.includes('run')) return out(proc('1000'));
    if (args[0] === 'inspect' && a.includes('{{.State.Status}}')) return out('running healthy\n');
    if (args[0] === 'inspect') return out(fullInspect(args[1]!));
    if (args[0] === 'logs') return args[1] === names.migrate ? out('대상 DB: neodb (neodb-postgres:5432, DATABASE_OWNER_URL · 사용자 neodb_owner)\n마이그레이션을 적용했습니다\n') : out('', 0, 'LOG: ready\n');
    if (args[0] === 'exec' && args[2] === 'psql') return psql(args.at(-1)!);
    if (args[0] === 'exec' && args[2] === 'env') return out('PATH=/usr/local/bin\nNODE_ENV=production\nNEODB_DB_ROLE=app\n');
    if (args[0] === 'exec' && args[2] === 'neodb-api-entrypoint') return out(`${JSON.stringify({ ownerUrl: false, user: 'neodb_app', superuser: false, select: 0, update: '42501', delete: '42501', ddl: '42501' })}\n`);
    if (args[0] === 'exec' && args[2] === 'node') return out(`${JSON.stringify({ status: 200, body: { ok: true, db: 'up', sessRev: 'listening' } })}\n`);
    if (args[0] === 'exec' && args[2] === 'sh') {
      const script = args.at(-1)!;
      if (script.includes('/data/files')) return out('1000 750\nfiles=ok\n');
      if (script.includes('/proc/$p/environ')) return out('node=1\nowner=0\ninit=0\n');
      if (script.includes('ls /run/secrets')) return args[1] === names.pg
        ? out('neodb-secret-db-app-scram neodb-secret-db-backup-scram neodb-secret-db-owner-scram neodb-secret-db-ro-scram neodb-secret-db-super 400 999 ')
        : out('neodb-secret-db-app 400 1000\n');
      return out(proc(args[1] === names.pg ? '999' : '1000'));
    }
    if (a.startsWith('network inspect')) {
      const n = args[2]!;
      if (n.endsWith('-net-edge')) return out('[]', 1, 'network not found');
      const members = n.endsWith('-net-app') ? [names.api1, names.api2] : [names.api1, names.api2, names.pg];
      return out(JSON.stringify([{ Name: n, Internal: true, Containers: Object.fromEntries(members.map((m, i) => [`id${i}`, { Name: m }])) }]));
    }
    if (args[0] === 'run' && a.includes('--name')) return probeRun(args);
    if (args[0] === 'run' && a.includes('--tmpfs /run/secrets')) return entryRun(args, a);
    if (args[0] === 'run' && a.includes('--entrypoint sh') && a.includes('neodb/api')) {
      return out(`env=0\nts=0\ntests=0\npkgmgr=0\nsql=${journal}\njournal=ok\nscripts=migrate.js,seed.js,\nlinks=api,db,domain,rules,\nnode=v26.14.0\nnodeenv=production\nowner=0\nargon2=true\n`);
    }
    if (args[0] === 'run' && a.includes('--entrypoint sh') && a.includes('neodb/postgres')) {
      return out(`initdb=00-neodb-role-secrets.sh,10-roles.sql,15-neodb-role-secrets-unset.sh,20-database.sql,\nexec=0\ncrlf=0\nconf=${confSha}\ngosu=0\npostgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+1)\n`);
    }
    if (args[0] === 'history') return out('IMAGE CREATED BY\nsha256:x RUN npm ci\n');
    if (args[0] === 'rm') return out('');
    return out('', 1, `가짜 실행기가 모르는 명령: ${a.slice(0, 100)}`);
  };
  return { exec, calls, lines: () => calls.map((c) => c.join(' ')) };
}

const run = (w: World, extra: Record<string, unknown> = {}) => {
  const tmpRoot = fresh('chk');
  const logs: string[] = [];
  const r = runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, project: PROJECT, tmpRoot, sleep: () => {}, hostProbe: () => ({ 5432: 'ECONNREFUSED', 4310: 'ECONNREFUSED' }), log: (m: string) => logs.push(m), upTimeoutSec: 0, ...extra }) as
    { ok: boolean; results: Array<{ id: string; title: string; ok: boolean; checks: Array<{ name: string; ok: boolean; detail: string }> }>; info: any };
  return { ...r, tmpRoot, logs, failed: r.results.flatMap((s) => s.checks.filter((c) => !c.ok).map((c) => `${s.id} ${c.name} :: ${c.detail}`)) };
};
const cleanedUp = (w: World, tmpRoot: string) => {
  expect(w.lines().some((l) => l.includes(`compose -p ${PROJECT}`) && l.includes('down -v --remove-orphans'))).toBe(true);
  expect(readdirSync(tmpRoot)).toEqual([]); // 임시 비밀 폴더가 남지 않는다
};

describe('[T-P1-18] runComposeCheck — 기동 점검 ① ~ ⑨ 판정과 정리', { timeout: 60_000 }, () => {
  it('[T-P1-18] 정상 스택이면 모든 단계가 통과하고, 시험 프로젝트 이름으로만 띄우고 내린다', () => {
    const w = stackWorld();
    const r = run(w);
    expect(r.failed).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '기동', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨']);
    expect(r.info.permsCheck).toBe('enforce');
    // compose 명령은 모두 -p <시험 프로젝트> · 운영 compose 파일 · 원격 pull · 빌드 없음
    const composeCalls = w.lines().filter((l) => l.startsWith('docker compose'));
    expect(composeCalls.length).toBeGreaterThan(5);
    for (const l of composeCalls) expect(l).toContain(`compose -p ${PROJECT} -f infra/compose.prod.yml`);
    expect(w.lines().find((l) => l.includes(' up '))).toContain('up -d --pull never --no-build');
    // 개발 DB · 다른 프로젝트는 건드리지 않는다: 읽기(inspect)만, 지우는 명령은 시험 프로젝트 이름에만
    for (const l of w.lines().filter((x) => /\b(rm|down|stop|kill|prune)\b/.test(x) && !x.includes(' run --rm '))) expect(l).toMatch(new RegExp(`${PROJECT}`));
    expect(w.lines().filter((l) => l.includes('neodb-dev-postgres')).every((l) => l.startsWith('docker inspect neodb-dev-postgres'))).toBe(true);
    expect(w.lines().some((l) => /\b(push|prune)\b/.test(l))).toBe(false);
    cleanedUp(w, r.tmpRoot);
    expect(r.logs.filter((l) => l.startsWith('통과'))).toHaveLength(11);
  });

  it('[T-P1-18] 기록(formatCheckReport)에 단계 표 · 이미지 · 권한 방식이 있고 비밀값 · 임시 경로가 없다', () => {
    const w = stackWorld();
    let secrets: Record<string, string> = {};
    const spy: Exec = (cmd, args, opts) => {
      const dir = opts?.env?.NEODB_SECRETS_DIR;
      if (dir && existsSync(join(dir, 'neodb-secret-db-ro-scram')) && !Object.keys(secrets).length) secrets = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8').trim()]));
      return w.exec(cmd, args, opts);
    };
    const r = run({ ...w, exec: spy });
    expect(Object.keys(secrets)).toHaveLength(9);
    const md = formatCheckReport(r, { when: new Date('2026-12-03T05:00:00Z'), revision: 'abc123', docker: '29.8.2 · Compose 5.5.1' }) as string;
    expect(md).toContain('- 판정: **통과**');
    expect(md).toContain('| ⑥ | 망 분리');
    expect(md).toContain('운영 값 그대로(덮어쓰기 파일 없음)');
    expect(md).toContain('NEODB_PERMS_CHECK=enforce');
    expect(md).toContain(`이미지 \`neodb/api:${TAG}\`: 123MB · 사용자 1000:1000`);
    expect(md).toContain('커밋 abc123 · Docker 29.8.2');
    expect(findSecretLeaks(md, secrets)).toEqual([]);
    expect(md).not.toContain(r.tmpRoot);
    const failedMd = formatCheckReport({ ok: false, results: [{ id: '④', title: 'x', ok: false, checks: [{ name: 'a', ok: false, detail: 'b`c' }] }], info: { tag: TAG, project: PROJECT, composeFiles: ['a.yml', 'b.yml'], permsCheck: 'warn', notes: [] } }) as string;
    expect(failedMd).toContain('- 판정: **실패** — 확인 1건 · 통과 0 · 실패 1');
    expect(failedMd).toContain('덮어쓰기 파일로 낮춘 값 — 운영 값은 config 검증만');
    expect(failedMd).toContain("- **실패** — a `b'c`");
  });

  it('[T-P1-18] 마운트가 권한을 싣지 못하는 호스트(Docker Desktop)면 warn으로 띄우고 그렇게 적는다 — enforce로 돌았다고 하지 않는다', () => {
    const w = stackWorld([], { mount: '555 0\n555 0' });
    const r = run(w);
    expect(r.failed).toEqual([]);
    expect(r.info.permsCheck).toBe('warn');
    expect(r.info.notes.join('\n')).toMatch(/NEODB_PERMS_CHECK=warn으로 돌렸다/);
    expect((formatCheckReport(r) as string)).toContain('NEODB_PERMS_CHECK=warn');
    cleanedUp(w, r.tmpRoot);
  });

  const breaks: Array<[string, Over, RegExp]> = [
    ['db-migrate가 0이 아닌 코드로 끝남', [[/^inspect neodb-t18fake-db-migrate$/, () => out(JSON.stringify([{ State: { Status: 'exited', ExitCode: 1 }, HostConfig: { RestartPolicy: { Name: 'no' } } }]))]], /② db-migrate 종료\(exited\) · 코드 0/],
    ['마이그레이션 기록 소유가 슈퍼유저', [[/__drizzle_migrations/, () => out('3 postgres\n')]], /② 마이그레이션 기록 \d+건 · 기록 표 소유 neodb_owner/],
    ['/readyz 503', [[/^exec \S+ node -e/, () => out(`${JSON.stringify({ status: 503, body: { code: 'db_down' } })}\n`)]], /③ neodb-t18fake-api-1 \/readyz 200/],
    ['api가 슈퍼유저로 붙음', [[/pg_stat_activity/, () => out('10.9.0.2 postgres 2\n10.9.0.3 neodb_app 2\n')]], /④ pg_stat_activity/],
    ['모르는 주소의 연결', [[/pg_stat_activity/, () => out('10.9.0.2 neodb_app 1\n10.9.0.3 neodb_app 1\n10.9.0.99 neodb_app 1\n')]], /④ pg_stat_activity.*모르는 주소/],
    ['앱 계정으로 감사 행 수정이 됨', [[/neodb-api-entrypoint node -e/, () => out(`${JSON.stringify({ ownerUrl: false, user: 'neodb_app', superuser: false, select: 0, update: 'allowed', delete: '42501', ddl: '42501' })}\n`)]], /④ audit\.events UPDATE 거부\(42501\) — I-03 :: allowed/],
    ['역할 비밀번호가 넘긴 검증값과 다름(평문으로 초기화)', [[/pg_authid/, () => out('neodb_app x\nneodb_backup x\nneodb_owner x\nneodb_ro x\n')]], /④ neodb_app 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로\(F-147\)/],
    ['pg_hba에 trust', [[/pg_hba_file_rules/, () => out('local:-:trust host:all:scram-sha-256\n')]], /④ pg_hba: trust 없음/],
    ['루트로 도는 컨테이너', [[/^exec neodb-t18fake-api-2 sh -c echo uid/, () => out('uid=0\ngid=0\npid1uid=0\nrootfs=\ntmp=ok\nCapPrm:00000000a80425fb\nCapEff:00000000a80425fb\nNoNewPrivs:0\n')]],
      /⑤ api-2: UID 1000\(루트 아님\)[\s\S]*⑤ api-2: 루트 파일 시스템 쓰기 거부[\s\S]*⑤ api-2: CapEff · CapPrm = 0[\s\S]*⑤ api-2: NoNewPrivs = 1/],
    ['자원 제한이 compose와 다름', [[/^inspect neodb-t18fake-postgres$/, () => out(JSON.stringify([{ State: { Status: 'running', Health: { Status: 'healthy' } }, HostConfig: { ReadonlyRootfs: false, CapDrop: [], CapAdd: ['CHOWN'], SecurityOpt: [], Privileged: false, Init: false, Memory: 0, MemorySwap: 0, NanoCpus: 0, PidsLimit: null, ShmSize: 1, LogConfig: { Type: 'json-file', Config: {} }, RestartPolicy: { Name: 'no' }, PortBindings: {} }, NetworkSettings: { Ports: {}, Networks: { 'neodb-t18fake-net-data': { IPAddress: '10.9.0.4' } } } }]))]],
      /⑤ postgres: inspect — ReadonlyRootfs[\s\S]*⑤ postgres: 자원 제한 = compose 값[\s\S]*⑤ postgres: 로그 드라이버 local[\s\S]*⑤ postgres: 재시작 정책 always[\s\S]*⑤ postgres: shm_size/],
    ['net-app에서 DB에 닿음', [[/--name neodb-t18fake-probe-app /, () => out(`${JSON.stringify({ api: 200, pgName: 'resolved', pgSvc: 'resolved', pgTcp: 'open' })}\n`)]], /⑥ net-app 탐침 → neodb-postgres 이름 해석 · 5432 접속 실패/],
    ['net-data에서 바깥에 닿음', [[/--name neodb-t18fake-probe-data /, () => out(`${JSON.stringify({ pg: 'open', outIp: 'open', outDns: 'resolved', outHttp: 200 })}\n`)]], /⑥ net-data 탐침 → 바깥\(1\.1\.1\.1:443 · example\.com\) 접속 실패/],
    ['net-data가 internal 아님', [[/^network inspect neodb-t18fake-net-data/, () => out(JSON.stringify([{ Internal: false, Containers: {} }]))]], /⑥ neodb-t18fake-net-data: internal/],
    ['게시 포트가 있음', [[/^compose .* ps --format json/, () => out(JSON.stringify({ Name: 'neodb-t18fake-postgres', State: 'running', Health: 'healthy', Publishers: [{ PublishedPort: 5432 }] }))]], /③ compose ps: 게시 포트 0/],
    ['exec 환경에 DB 주소가 보임', [[/^exec \S+ env$/, () => out('DATABASE_URL=postgres://neodb_app:x@neodb-postgres:5432/neodb\n')]], /⑦ 컨테이너 설정 · exec 환경에 DATABASE_URL/],
    ['느슨한 권한인데 enforce가 통과시킴', [[/--tmpfs \/run\/secrets:uid=1000.*NEODB_PERMS_CHECK=enforce[\s\S]*chmod 0444/, () => out('started\n')]], /⑦ 진입\(api\) 0444 \+ enforce → 종료 78/],
    ['postgres가 평문 검증값으로 초기화를 시작함', [[/--tmpfs \/run\/secrets:uid=999[\s\S]*T18_1=Fake-/, () => out('postgres (PostgreSQL) 18.7\n')]], /⑦ 진입\(postgres\) 검증값 자리에 평문 → 종료 78/],
    ['이미지에 개발 도구 · 소스가 있음', [[/^run .*--entrypoint sh neodb\/api:\S+ -c cd \/app/, () => out('env=1\nts=12\ntests=3\nhas=typescript\nhas=vitest\npkgmgr=2\nsql=0\njournal=\nscripts=migrate.js,roles.js,seed-test.js,seed.js,\nlinks=api,db,domain,rules,web,\nnode=v20.1.0\nnodeenv=\nowner=1000\nargon2=false\n')]],
      /⑧ api 이미지: \.env 파일 0[\s\S]*⑧ api 이미지: typescript · vitest[\s\S]*:: typescript, vitest[\s\S]*⑧ api 이미지: 패키지 관리자[\s\S]*⑧ api 이미지: 마이그레이션 SQL[\s\S]*⑧ api 이미지: workspace 연결[\s\S]*⑧ api 이미지: Node 26\.14\.x/],
    ['postgres 이미지 설정이 저장소와 다름 · CRLF', [[/^run .*--entrypoint sh neodb\/postgres:\S+ -c/, () => out('initdb=10-roles.sql,20-database.sql,\nexec=1\ncrlf=40\nconf=deadbeef\ngosu=1\npostgres (PostgreSQL) 17.2\n')]], /⑧ postgres 이미지: 초기화 파일 4개[\s\S]*⑧ postgres 이미지: postgresql\.conf = 저장소 운영 설정[\s\S]*⑧ postgres 이미지: gosu 없음/],
    ['정리 뒤 볼륨이 남음', [[/^volume ls --filter/, () => out('neodb-t18fake-pgdata\n')]], /⑨ 시험 프로젝트 볼륨 잔여물 0 :: neodb-t18fake-pgdata/],
  ];
  it.each(breaks)('[T-P1-18] %s → 실패로 잡고 정리는 한다', (_title, over, expected) => {
    const w = stackWorld(over);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(expected);
    cleanedUp(w, r.tmpRoot);
  });

  it('[T-P1-18] 로그에 비밀값이 나오면 ⑦이 실패하고, 실패 내용 · 기록에는 그 값이 가려진다', () => {
    let leaked = '';
    const w = stackWorld([[/^logs neodb-t18fake-api-1$/, (_a, opts) => { leaked = readFileSync(join(opts.env.NEODB_SECRETS_DIR, 'neodb-secret-db-app'), 'utf8').trim(); return out(`connect postgres://neodb_app:${leaked}@neodb-postgres/neodb\n`); }],
      [/^exec neodb-t18fake-api-1 node -e/, () => out(`${JSON.stringify({ status: 500 })} ${leaked}\n`)]]);
    const r = run(w);
    expect(leaked.length).toBeGreaterThan(20);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/⑦ \d+곳\(inspect · 로그 · exec env · history · 이미지 inspect · config\)에 비밀값 9개 없음 :: logs neodb-t18fake-api-1: neodb-secret-db-app/);
    expect(JSON.stringify(r.results)).not.toContain(leaked);
    expect(formatCheckReport(r) as string).not.toContain(leaked);
    cleanedUp(w, r.tmpRoot);
  });

  it('[T-P1-18] 이미지가 없으면 띄우지 않고 멈춘다 — 그래도 정리(⑨)는 돈다', () => {
    const w = stackWorld([[/^image inspect neodb\/api:\S+ --format/, () => out('', 1, 'No such image')]]);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '중단', '⑨']);
    expect(r.failed.join('\n')).toMatch(/⓪ 이미지 neodb\/api:0\.1\.0-b20261203 :: 없으면 node scripts\/prod-images\.mjs 먼저/);
    expect(w.lines().some((l) => l.includes(' up '))).toBe(false);
    cleanedUp(w, r.tmpRoot);
  });

  it('[T-P1-18] 같은 이름의 컨테이너가 남아 있으면 띄우지 않는다', () => {
    const w = stackWorld([[/^ps -a --filter/, () => out('neodb-t18fake-postgres\nneodb-t18fake-api-1\n')]]);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/⓪ 같은 이름의 컨테이너 없음 :: 남아 있음: neodb-t18fake-postgres, neodb-t18fake-api-1/);
    expect(w.lines().some((l) => l.includes(' up '))).toBe(false);
  });

  it('[T-P1-18] 필수 변수가 빠져도 config가 통과하면(기본값이 생기면) ①이 실패한다', () => {
    const w = stackWorld([[/config --quiet/, () => out('')]]);
    const r = run(w);
    expect(r.failed.join('\n')).toMatch(/① NEODB_VERSION 없으면 실패[\s\S]*① NEODB_SECRETS_DIR 없으면 실패/);
  });

  it('[T-P1-18] config 자체가 실패하면 띄우지 않고 멈춘다', () => {
    const w = stackWorld([[/config --format json/, () => out('', 15, 'yaml: line 3: mapping values are not allowed')]]);
    const r = run(w);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '중단', '⑨']);
    expect(w.lines().some((l) => l.includes(' up '))).toBe(false);
    cleanedUp(w, r.tmpRoot);
  });

  it('[T-P1-18] up이 실패하고 api가 healthy가 되지 않으면 기동 단계가 실패하고, 뒤 단계가 예외를 내도 정리까지 간다', () => {
    const w = stackWorld([[/ up -d/, () => out('', 1, 'dependency failed to start: container neodb-t18fake-db-migrate exited (1)')],
      [/^inspect \S+ --format \{\{\.State\.Status\}\}/, () => out('', 1, 'No such object')], [/^inspect neodb-t18fake-(api|db|postgres)\S*$/, () => out('', 1, 'No such object')]]);
    let slept = 0;
    const r = run(w, { sleep: () => { slept++; }, upTimeoutSec: 0 });
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/기동 up -d 종료 코드 0 :: dependency failed to start[\s\S]*기동 api 2개 running · healthy :: 없음 \/ 없음/);
    expect(r.failed.join('\n')).toMatch(/② 단계 실행 :: 예외: docker inspect neodb-t18fake-db-migrate 실패: No such object/);
    expect(slept).toBeGreaterThanOrEqual(1);
    cleanedUp(w, r.tmpRoot);
  });

  it('[T-P1-18] 개발 DB 컨테이너가 점검 뒤 달라졌으면 ⑨가 실패한다 · down 실패도 실패', () => {
    let n = 0;
    const w = stackWorld([[/^inspect neodb-dev-postgres/, () => out(n++ === 0 ? 'devid running t1\n' : 'devid2 running t2\n')], [/ down -v/, () => out('', 1, 'volume is in use')], [/^volume ls --format/, () => out(n > 1 ? 'other-vol\n' : 'neodb-dev-something\nother-vol\n')]]);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/⑨ down -v 종료 코드 0 :: volume is in use[\s\S]*⑨ 개발 DB\(neodb-dev-postgres\) 그대로[\s\S]*⑨ 점검 전 이름 있는 볼륨 2개 · 네트워크 3개가 모두 남아 있음 :: neodb-dev-something/);
  });

  it('[T-P1-18] 점검 중 다른 작업의 이름 없는 볼륨이 사라진 것은 실패가 아니라 참고다 — 이름 있는 볼륨 · 네트워크가 사라지면 실패', () => {
    const anon = 'a'.repeat(64);
    let calls = 0;
    const gone = stackWorld([[/^volume ls --format/, () => out(calls++ === 0 ? `neodb-dev-something\n${anon}\nother-vol\n` : 'neodb-dev-something\nother-vol\n')]]);
    const r = run(gone);
    expect(r.failed).toEqual([]);
    expect(r.info.notes.join('\n')).toMatch(/이름 없는 볼륨 1개가 사라졌다/);
    let netCalls = 0;
    const netGone = stackWorld([[/^network ls --format/, () => out(netCalls++ === 0 ? 'bridge\nhost\nnone\nsomeone-net\n' : 'bridge\nhost\nnone\n')]]);
    expect(run(netGone).failed.join('\n')).toMatch(/⑨ 점검 전 이름 있는 볼륨 2개 · 네트워크 4개가 모두 남아 있음 :: someone-net/);
  });

  it('[T-P1-18] 호스트 포트가 다른 프로세스로 열려 있으면 참고로만 적는다(이 스택의 게시 포트는 inspect로 본다)', () => {
    const w = stackWorld();
    const r = run(w, { hostProbe: () => ({ 5432: 'open', 4310: 'ECONNREFUSED' }) });
    expect(r.ok).toBe(true);
    expect(r.info.notes.join('\n')).toMatch(/호스트 127\.0\.0\.1:5432은 다른 프로세스가 열고 있다/);
  });

  it('[T-P1-18] 운영 이름(neodb) · 개발 이름 · 틀린 태그로는 돌리지 않는다', () => {
    const w = stackWorld();
    for (const project of ['neodb', 'neodb-dev', 'prod', 'neodb_x']) expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, project, tmpRoot: tmp })).toThrow(/시험 프로젝트 이름/);
    expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: 'latest', project: PROJECT, tmpRoot: tmp })).toThrow(/태그가/);
    expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, project: PROJECT, tmpRoot: join(ROOT, 'scripts') })).toThrow(/저장소 안/);
    expect(w.calls).toEqual([]);
    expect(readdirSync(join(ROOT, 'scripts')).filter((f) => f.startsWith('neodb-t18check-'))).toEqual([]);
  });
});

describe('[T-P1-18] 실제 실행기 · 호스트 탐침', () => {
  it('[T-P1-18] realExec — 종료 코드 · 출력을 돌려주고, 없는 명령은 127', () => {
    const ok = realExec(process.execPath, ['-e', 'console.log("hi"); console.error("warn"); process.exit(3)']) as R;
    expect(ok).toEqual({ code: 3, stdout: 'hi\n', stderr: 'warn\n' });
    const none = realExec('neodb-t18-no-such-command', []) as R;
    expect(none.code).toBe(127);
    expect(none.stderr).toMatch(/ENOENT/);
  });

  it('[T-P1-18] defaultHostProbe — 닫힌 포트는 열림이 아니다 · realSleep은 기다린다', () => {
    const r = defaultHostProbe([1]) as Record<string, string>;
    expect(Object.keys(r)).toEqual(['1']);
    expect(r['1']).not.toBe('open');
    const t = Date.now();
    realSleep(30);
    expect(Date.now() - t).toBeGreaterThanOrEqual(25);
  });
});
