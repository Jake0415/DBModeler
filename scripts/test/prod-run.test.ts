// [T-P1-18] 운영 이미지 빌드 · 비밀 파일 · 기동 점검 실행기(scripts/prod-run-lib.mjs) 시험.
// 비밀 파일은 실제 파일로(OS 임시 폴더), docker · git은 가짜 실행기로 — 점검기가 틀린 상태를 실패로 잡고 중간에 실패해도 정리하는지를 본다.
// 실제 스택을 띄우는 확인은 node scripts/prod-compose-check.mjs 실행 기록(docs/impl/test-runs/*_T-P1-18_prod-compose-check.md)이다.
// compose config만은 실제 docker로 돌린다(정책 표와 실제 파일이 어긋나지 않게) — Docker CLI가 없으면 실패한다.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { DB_SECRETS, OCI_LABELS, SCRAM_RE, findSecretLeaks, percentEncodeAll, scramVerifier, toBytes } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { GRYPE_DB_VOLUME, GRYPE_IMAGE, IMAGES, PLATFORM, SIGNAL_EXIT, SYFT_IMAGE, buildImages, checkImageLabels, defaultHostProbe, formatCheckReport, gitInfo, readScanResults, realExec, realSleep, runComposeCheck, scanImageRefs, trapSignals, verifyScram, writeSecrets } from '../prod-run-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { ARGON2_JS } from '../prod-edge-lib.mjs';
import { LOGIN_REQ_ID, NGINX_PEER, accessLog, edgeFakes } from './edge-fakes.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type R = { code: number; stdout: string; stderr: string };
type Exec = (cmd: string, args: string[], opts?: any) => R;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TAG = '0.1.0-b20261203';
/** 시험 프로젝트 이름의 접두사 — 실제 이름은 실행마다 <접두사>-<시각>-<난수>로 다르다(TP118-01) */
const PREFIX = 'neodb-t18fake';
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
    // T-P6-701 — 앱 비밀 3개(collab RPC · 공식 ERD 렌더 서명 · 사전 행 서명)도 같이
    // T-P6-703 — 백업 저장소 키(neodb-secret-backup-cipher)도 같이
    // F-1834 — 운영 쓰기 역할(neodb_ops_worker) 평문 · 검증값도 같이
    expect(made.map((m) => m.file).sort()).toEqual(['neodb-secret-backup-cipher', 'neodb-secret-collab-rpc', 'neodb-secret-db-app', 'neodb-secret-db-app-scram', 'neodb-secret-db-backup', 'neodb-secret-db-backup-scram',
      'neodb-secret-db-ops-worker', 'neodb-secret-db-ops-worker-scram',
      'neodb-secret-db-owner', 'neodb-secret-db-owner-scram', 'neodb-secret-db-ro', 'neodb-secret-db-ro-scram', 'neodb-secret-db-super', 'neodb-secret-dict-row-sig', 'neodb-secret-erd-render']);
    expect(made.every((m) => m.action === '새로 만듦')).toBe(true);
    expect(readdirSync(dir)).toHaveLength(15);
    // 앱 비밀: 보이는 ASCII 43자(32자 이상 — 렌더 서명 최소 길이) · 서로 다른 값
    const appVals = ['neodb-secret-collab-rpc', 'neodb-secret-erd-render', 'neodb-secret-dict-row-sig'].map((f) => readFileSync(join(dir, f), 'utf8'));
    for (const v of appVals) expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(new Set(appVals).size).toBe(3);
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

  it('[T-P1-18] 저장소 안인지는 실제 경로로 판정한다 — `..secrets` 같은 이름의 하위 폴더 · 저장소 안을 가리키는 폴더 링크도 거부한다(TP118-06)', () => {
    // 저장소를 흉내 낸 임시 폴더로 본다 — 실제 저장소에는 아무것도 만들지 않는다
    const repo = fresh('repo');
    mkdirSync(join(repo, 'inner'));
    for (const dir of [join(repo, '..secrets'), join(repo, '..secrets', 'deep'), join(repo, 'inner', '..hidden'), join(repo, '..', basename(repo), 'x')]) {
      expect(() => writeSecrets({ dir, root: repo }), dir).toThrow(/저장소 밖/);
    }
    expect(readdirSync(repo)).toEqual(['inner']);
    expect(readdirSync(join(repo, 'inner'))).toEqual([]);
    // 저장소 밖에 있지만 저장소 안을 가리키는 폴더 링크(윈도우 접합 · 리눅스 심볼릭 링크)
    const outside = fresh('outside');
    symlinkSync(join(repo, 'inner'), join(outside, 'link'), 'junction');
    for (const dir of [join(outside, 'link'), join(outside, 'link', 'secrets')]) expect(() => writeSecrets({ dir, root: repo }), dir).toThrow(/저장소 밖/);
    expect(readdirSync(join(repo, 'inner'))).toEqual([]);
    // 이름이 ..로 시작해도 저장소 밖이면 쓴다
    expect(writeSecrets({ dir: join(outside, '..secrets'), root: repo })).toHaveLength(15);
    expect(readdirSync(join(outside, '..secrets'))).toHaveLength(15);
  });

  it('[T-P6-701] 앱 비밀 — 있던 값은 그대로(collab RPC 교체 중 두 줄 포함) · 렌더 서명이 32자보다 짧거나 · CRLF · 빈 collab RPC면 멈춘다(값은 싣지 않는다)', () => {
    const dir = fresh('app');
    writeFileSync(join(dir, 'neodb-secret-collab-rpc'), 'new-rpc-value\nold-rpc-value\n');
    writeFileSync(join(dir, 'neodb-secret-erd-render'), `${'e'.repeat(40)}\n`);
    const made = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
    expect(made.filter((m) => /collab-rpc|erd-render/.test(m.file)).map((m) => m.action)).toEqual(['있음 — 그대로', '있음 — 그대로']);
    expect(made.find((m) => m.file === 'neodb-secret-dict-row-sig')!.action).toBe('새로 만듦');
    expect(readFileSync(join(dir, 'neodb-secret-collab-rpc'), 'utf8')).toBe('new-rpc-value\nold-rpc-value\n');
    const bad: Array<[string, string, RegExp]> = [
      ['neodb-secret-erd-render', 'short-secret-31-chars-xxxxxxxxx', /neodb-secret-erd-render: 32자 이상/],
      ['neodb-secret-dict-row-sig', 'row-key\r\n', /neodb-secret-dict-row-sig: .*CR/],
      ['neodb-secret-collab-rpc', '\n', /neodb-secret-collab-rpc: 비어 있습니다/],
    ];
    for (const [file, content, msg] of bad) {
      const d = fresh(`app-bad-${file}`);
      writeFileSync(join(d, file), content);
      let err = '';
      try { writeSecrets({ dir: d, root: ROOT }); } catch (e) { err = (e as Error).message; }
      expect(err, file).toMatch(msg);
      if (content.trim()) expect(err).not.toContain(content.trim());
    }
  });

  it('[T-P1-18] --chown은 이미 있던 파일에도 읽는 컨테이너 UID:GID · 0400을 적용하고, 적용된 값을 다시 읽어 확인한다(TP118-11)', () => {
    const dir = fresh('own');
    // 기관이 먼저 넣어 둔 평문(다른 소유 · 0644)과 새로 만들 파일이 섞여 있다
    writeFileSync(join(dir, 'neodb-secret-db-app'), 'Org-Chosen-Password-1');
    writeFileSync(join(dir, 'neodb-secret-db-super'), 'Org-Chosen-Password-2\n');
    const state = new Map<string, { mode: number; uid: number; gid: number }>();
    const of = (f: string) => { const k = basename(f); if (!state.has(k)) state.set(k, { mode: 0o644, uid: 0, gid: 0 }); return state.get(k)!; };
    const fsx = {
      chmodSync: (f: string, mode: number) => { of(f).mode = mode; },
      chownSync: (f: string, uid: number, gid: number) => { Object.assign(of(f), { uid, gid }); },
      statSync: (f: string) => ({ mode: 0o100000 | of(f).mode, uid: of(f).uid, gid: of(f).gid }),
    };
    const made = writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx, platform: 'linux' }) as Array<{ file: string; action: string }>;
    expect(made.find((m) => m.file === 'neodb-secret-db-app')!.action).toBe('있음 — 그대로');
    const seen = Object.fromEntries([...state].map(([k, v]) => [k, `${v.uid}:${v.gid} ${v.mode.toString(8)}`]));
    expect(seen).toEqual({
      'neodb-secret-db-super': '999:999 400', 'neodb-secret-db-owner': '1000:1000 400', 'neodb-secret-db-app': '1000:1000 400',
      // ro · backup 평문은 지금 읽는 컨테이너가 없다 — 소유는 그대로(루트), 모드만 0400
      'neodb-secret-db-ro': '0:0 400', 'neodb-secret-db-backup': '0:0 400',
      'neodb-secret-db-owner-scram': '999:999 400', 'neodb-secret-db-app-scram': '999:999 400', 'neodb-secret-db-ro-scram': '999:999 400', 'neodb-secret-db-backup-scram': '999:999 400',
      // F-1834 운영 쓰기 역할 — 평문은 job-worker(1000)가 OPS_DATABASE_URL로, 검증값은 postgres 초기화(999)가 읽는다
      'neodb-secret-db-ops-worker': '1000:1000 400', 'neodb-secret-db-ops-worker-scram': '999:999 400',
      // T-P6-701 앱 비밀 — 앱 컨테이너(api · erd-collab · job-worker = 1000)가 읽는다
      'neodb-secret-collab-rpc': '1000:1000 400', 'neodb-secret-erd-render': '1000:1000 400', 'neodb-secret-dict-row-sig': '1000:1000 400',
      // T-P6-703 백업 저장소 키 — postgres(archive-push) · backup(UID 999)이 읽는다
      'neodb-secret-backup-cipher': '999:999 400',
    });
    // 적용되지 않았으면(파일 시스템이 권한 · 소유를 싣지 않음) 멈춘다 — 맞다고 넘어가지 않는다
    const stuck = { ...fsx, chmodSync: () => {} };
    state.clear();
    expect(() => writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx: stuck, platform: 'linux' })).toThrow(/neodb-secret-db-super: 모드가 0400이 아닙니다\(지금 0644\)/);
    const wrongOwner = { ...fsx, chownSync: () => {} };
    state.clear();
    expect(() => writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx: wrongOwner, platform: 'linux' })).toThrow(/neodb-secret-db-super: 소유가 999:999가 아닙니다\(지금 0:0\)/);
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
    Config: { User: ({ 'neodb/api': '1000:1000', 'neodb/web': '101:101', 'neodb/erd-collab': '1000:1000', 'neodb/job-worker': '1000:1000' } as Record<string, string>)[name] ?? '999:999', Labels: labelsFor(name, tag, over.labels), Env: ['PATH=/usr/bin'] }, Descriptor: { digest: `sha256:${sha256(ref)}` }, ...over.top }]);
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

describe('[T-P1-18] buildImages — 이미지 세 개(T-P1-19 web 포함) · 이미지 목록 JSON · CycloneDX SBOM(I-04)', () => {
  it('[T-P1-19][T-P6-701] linux/amd64로 다섯 이미지(api · postgres · web · erd-collab · job-worker)를 빌드하고 태그 · OCI 라벨 인자 · 기반 다이제스트 · SBOM을 목록에 남긴다', () => {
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
    // T-P6-703 — 백업 이미지(postgres와 같은 기반 · 999)
    expect(m.images.map((i: any) => i.ref)).toEqual([`neodb/api:${TAG}`, `neodb/postgres:${TAG}`, `neodb/web:${TAG}`, `neodb/erd-collab:${TAG}`, `neodb/job-worker:${TAG}`, `neodb/backup:${TAG}`]);
    expect([m.images[5].base.name, m.images[5].base.digest, m.images[5].user]).toEqual([m.images[1].base.name, m.images[1].base.digest, '999:999']);
    // erd-collab · job-worker — api와 같은 node 기반 · 비루트 1000
    for (const i of [3, 4]) expect([m.images[i].base.name, m.images[i].base.digest, m.images[i].user]).toEqual([m.images[0].base.name, m.images[0].base.digest, '1000:1000']);
    // web의 기반 = 실행 단계(nginx) — 빌드 단계(node)가 아니다
    expect(m.images[2].base.name).toBe('nginx:1.30-alpine');
    expect(m.images[2].user).toBe('101:101');
    expect(m.images[0].base.name).toMatch(/^node:26\.14-[a-z]+-slim$/);
    expect(m.images[0].base.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(m.images[1].base.name).toBe('postgres:18.7');
    expect(m.images[0].user).toBe('1000:1000');
    for (const key of OCI_LABELS as string[]) expect(m.images[0].labels[key]).toBeTruthy();
    const builds = w.calls.filter((c) => c[1] === 'build');
    expect(builds).toHaveLength(6); // T-P6-703 backup 포함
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
    expect(m.sbom).toHaveLength(6);
    expect(m.sbom[0]).toMatchObject({ image: `neodb/api:${TAG}`, path: `sbom/neodb-api_${TAG}.cdx.json`, format: 'CycloneDX', specVersion: '1.7', components: 3, byType: { npm: 1, deb: 1, file: 1 } });
    expect(m.sbom[0].tool).toEqual({ name: 'syft', version: '1.57.2', image: SYFT_IMAGE });
    expect(m.sbom[0].sha256).toBe(sha256(readFileSync(join(outDir, m.sbom[0].path), 'utf8')));
    expect(readdirSync(outDir).sort()).toEqual(['images.json', 'sbom']); // docker save tar · 실행별 임시 폴더는 지운다
    expect(m.scan).toEqual({ status: 'not-run', reason: '--scan을 주지 않음' });
    expect(logs.some((l) => l.startsWith('빌드 neodb/api'))).toBe(true);
    expect(IMAGES).toHaveLength(6);
  });

  it('[T-P1-18] SBOM 임시 파일은 실행별 임시 폴더에만 둔다 — 출력 폴더에 있던 tmp · 다른 파일은 건드리지 않는다(TP118-02)', () => {
    const seed = (name: string) => {
      const outDir = fresh(name);
      mkdirSync(join(outDir, 'tmp', 'deep'), { recursive: true });
      writeFileSync(join(outDir, 'tmp', 'deep', 'mine.txt'), '사용자 파일');
      writeFileSync(join(outDir, 'notes.md'), '메모');
      return outDir;
    };
    const kept = (outDir: string) => {
      expect(existsSync(join(outDir, 'tmp', 'deep', 'mine.txt')), '출력 폴더에 있던 사용자 파일').toBe(true);
      expect(readFileSync(join(outDir, 'tmp', 'deep', 'mine.txt'), 'utf8')).toBe('사용자 파일');
      expect(readFileSync(join(outDir, 'notes.md'), 'utf8')).toBe('메모');
      // 이 실행이 만든 임시 폴더는 남기지 않는다 — 남는 것은 사용자 파일과 산출물(images.json · sbom)뿐
      expect(readdirSync(outDir).filter((f) => !['images.json', 'notes.md', 'sbom', 'tmp'].includes(f))).toEqual([]);
      expect(readdirSync(join(outDir, 'tmp'))).toEqual(['deep']);
    };
    const okDir = seed('keep');
    const w = buildWorld();
    const r = buildImages({ exec: w.exec, root: ROOT, outDir: okDir, now: NOW }) as any;
    expect(r.problems).toEqual([]);
    kept(okDir);
    // docker save가 쓰는 곳 · syft 컨테이너에 붙이는 곳은 실행별 임시 폴더다(출력 폴더의 tmp가 아니다)
    const tars = w.calls.filter((c) => c[1] === 'save').map((c) => c[3]!);
    expect(tars).toHaveLength(6);
    for (const tar of tars) {
      expect(dirname(tar)).not.toBe(join(okDir, 'tmp'));
      expect(dirname(dirname(tar))).toBe(okDir);
      expect(existsSync(dirname(tar))).toBe(false);
    }
    const mounts = w.calls.filter((c) => c[1] === 'run' && c.includes('scan')).map((c) => c[c.indexOf('-v') + 1]!);
    expect(mounts).toEqual(tars.map((t) => `${dirname(t)}:/work`));
    expect(r.manifest.sbom.map((s: any) => existsSync(join(okDir, s.path)))).toEqual([true, true, true, true, true, true]);
    // 중간에 실패해도(SBOM 생성 실패 · docker save 실패) 임시 폴더만 지우고 사용자 파일은 그대로다
    const failDir = seed('keepfail');
    expect((buildImages({ exec: buildWorld({ syftRun: 'fail' }).exec, root: ROOT, outDir: failDir, now: NOW }) as any).ok).toBe(false);
    kept(failDir);
    const saveDir = seed('keepsave');
    const noSave = buildWorld();
    const saveFail = buildImages({ exec: (cmd: string, args: string[], opts: any) => (args[0] === 'save' ? out('', 1, 'no space left on device') : noSave.exec(cmd, args, opts)), root: ROOT, outDir: saveDir, now: NOW }) as any;
    expect(saveFail.problems.join('\n')).toMatch(/docker save 실패 — no space left on device/);
    kept(saveDir);
  });

  it('[T-P1-18] 빌드 실패 · 이미지 없음 · 라벨 누락 · 다른 플랫폼 · 루트 사용자는 문제로 나온다(ok = false)', () => {
    const fail = buildImages({ exec: buildWorld({ build: (ref) => (ref.startsWith('neodb/api') ? out('', 1, 'ERROR: failed to solve') : out('')) }).exec, root: ROOT, outDir: fresh('f1'), now: NOW, sbom: false }) as any;
    expect(fail.ok).toBe(false);
    expect(fail.problems.join('\n')).toMatch(/neodb\/api:0\.1\.0-b20261203: 빌드 실패\(1\) — ERROR: failed to solve/);
    expect(fail.manifest.images.map((i: any) => i.name)).toEqual(['neodb/postgres', 'neodb/web', 'neodb/erd-collab', 'neodb/job-worker', 'neodb/backup']);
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
    expect(done.manifest.scan.highOrCritical).toBe(12); // 이미지 6개 × 2(T-P6-701 — erd-collab · job-worker, T-P6-703 — backup 포함)
    expect(done.manifest.scan.results[0]).toMatchObject({ image: `neodb/api:${TAG}`, highOrCritical: 2, highOrCriticalFixable: 1, counts: { High: 1, Critical: 1, Low: 1, Unknown: 1 }, db: '2026-12-02T00:00:00Z' });
    const noDb = buildImages({ exec: buildWorld({ grype: 'fail' }).exec, root: ROOT, outDir: fresh('g2'), now: NOW, scan: true }) as any;
    expect(noDb.manifest.scan.status).toBe('not-run');
    expect(noDb.manifest.scan.reason).toMatch(/취약점 DB를 받지 못했을 수 있음/);
    const noPull = buildImages({ exec: buildWorld({ hasTools: false, grype: 'nopull' }).exec, root: ROOT, outDir: fresh('g3'), now: NOW, scan: true }) as any;
    expect(noPull.manifest.scan).toMatchObject({ status: 'not-run' });
    expect(noPull.manifest.scan.reason).toMatch(/스캐너 이미지를 받지 못함/);
  });

  it('[T-P1-18b][D-019] scanImageRefs: 빌드 없이 있는 이미지를 SBOM → 스캔해 판정 입력을 만들고, 받지 못하면 ‘미실행’', () => {
    const refs = [`neodb/api:${TAG}`, `neodb/postgres:${TAG}`];
    const w = buildWorld();
    const outDir = fresh('sr1');
    const r = scanImageRefs({ exec: w.exec, root: ROOT, outDir, refs, dbVolume: 'neodb-t-p1-18b-grype-db' }) as any;
    expect(r.status).toBe('done');
    expect(r.scans.map((x: any) => x.image)).toEqual(refs);
    expect(r.scans[0].doc.matches.length).toBe(4);
    expect(w.calls.some((c) => c[1] === 'build')).toBe(false);
    const grypeRuns = w.calls.filter((c) => c[1] === 'run' && c.includes(GRYPE_IMAGE));
    expect(grypeRuns.length).toBe(2);
    for (const c of grypeRuns) expect(c).toContain('neodb-t-p1-18b-grype-db:/.cache/grype');
    expect(readScanResults(outDir, { results: r.results })).toEqual(r.scans);
    expect(() => readScanResults(outDir, { results: [{ image: 'x', path: 'scan/없음.json' }] })).toThrow(/스캔 결과 파일이 없습니다/);
    expect(GRYPE_DB_VOLUME).toBe('neodb-grype-db');
    // 미실행: 태그 없음 · 이미지 없음 · SBOM 실패 · 취약점 DB 실패
    expect(scanImageRefs({ exec: w.exec, root: ROOT, outDir, refs: ['neodb/api'] })).toMatchObject({ status: 'not-run', reason: expect.stringMatching(/태그가 없습니다/) });
    expect(scanImageRefs({ exec: buildWorld({ inspect: () => null }).exec, root: ROOT, outDir: fresh('sr2'), refs })).toMatchObject({ status: 'not-run', reason: expect.stringMatching(/이미지가 없습니다/) });
    expect(scanImageRefs({ exec: buildWorld({ syftRun: 'fail' }).exec, root: ROOT, outDir: fresh('sr3'), refs })).toMatchObject({ status: 'not-run', reason: expect.stringMatching(/SBOM을 만들지 못함/) });
    expect(scanImageRefs({ exec: buildWorld({ grype: 'fail' }).exec, root: ROOT, outDir: fresh('sr4'), refs })).toMatchObject({ status: 'not-run', scans: [], reason: expect.stringMatching(/취약점 DB/) });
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

type World = { exec: Exec; calls: string[][]; lines: () => string[]; project: () => string; collab: { up: boolean } };
type Over = Array<[RegExp, (args: string[], opts: any) => R]>;
type Step = { id: string; title: string; ok: boolean; checks: Array<{ name: string; ok: boolean; detail: string }> };

type Cached = { r: R; project: string; dir: string };
const configCache = new Map<string, Cached>();
const jsonEsc = (s: string) => JSON.stringify(s).slice(1, -1);
/** 처음 받은 실제 config 결과를 이번 실행의 프로젝트 이름 · 비밀 폴더로 바꿔 읽는다 — 실제 docker 호출은 명령 꼴마다 한 번(단위 시험 시간) */
const retarget = (text: string, from: Cached, to: { project: string; dir: string }) => {
  let t = text;
  if (from.dir && to.dir) t = t.split(jsonEsc(from.dir)).join(jsonEsc(to.dir)).split(from.dir).join(to.dir);
  return t.split(from.project).join(to.project);
};

/** 정상으로 뜬 스택을 흉내 내는 가짜 docker. over = [명령 줄 정규식, 응답] — 앞에 맞는 것이 먼저다. 프로젝트 이름은 점검기가 넘긴 -p 값을 따라간다 */
function stackWorld(over: Over = [], { mount = '400 1000\n400 999' }: { mount?: string } = {}): World {
  const calls: string[][] = [];
  let cfg: any = null;
  let secretsDir = '';
  let project = `${PREFIX}-unknown`;
  let webIp = '10.231.150.10';
  let sessionQueries = 0;
  const collab = { up: true };
  const journal = JSON.parse(readFileSync(join(ROOT, 'packages/db/migrations/meta/_journal.json'), 'utf8')).entries.length;
  const confSha = sha256(readFileSync(join(ROOT, 'infra/postgres/postgresql.conf'), 'utf8').replace(/\r\n/g, '\n'));
  const secret = (f: string) => readFileSync(join(secretsDir, f), 'utf8').trim();
  // T-P6-701 — 실행 서비스 6개(postgres · api 2 · erd-collab · job-worker · web) + 일회성 2개(db-migrate · worker-install)
  const N = () => ({ pg: `${project}-postgres`, migrate: `${project}-db-migrate`, api1: `${project}-api-1`, api2: `${project}-api-2`, web: `${project}-web`,
    collab: `${project}-erd-collab`, install: `${project}-worker-install`, worker: `${project}-job-worker` });
  const svcOf = (n: string) => ({ [N().pg]: 'postgres', [N().migrate]: 'db-migrate', [N().web]: 'web', [N().collab]: 'erd-collab', [N().install]: 'worker-install', [N().worker]: 'job-worker' })[n] ?? 'api';
  const ipOf = (n: string) => ({ [N().api1]: '10.9.0.2', [N().api2]: '10.9.0.3', [N().pg]: '10.9.0.4', [N().collab]: '10.9.0.5', [N().worker]: '10.9.0.6' })[n] ?? '';
  const oneShot = (n: string) => n === N().migrate || n === N().install;
  /** 그 서비스가 compose 설정에서 받는 비밀 파일 이름(정렬) — ls /run/secrets 흉내 */
  const secretNames = (svc: string) => (cfg.services[svc].secrets ?? []).map((x: any) => String(x.target ?? x.source).split('/').pop()).sort();
  const fullInspect = (n: string) => {
    const s = cfg.services[svcOf(n)];
    return JSON.stringify([{ Name: `/${n}`, State: oneShot(n) ? { Status: 'exited', ExitCode: 0 } : { Status: 'running', Health: { Status: 'healthy' } },
      Config: { Env: ['NODE_ENV=production', 'POSTGRES_PASSWORD_FILE=/run/secrets/neodb-secret-db-super', `NEODB_TRUST_PROXY=${webIp}`], User: s.user },
      HostConfig: { ReadonlyRootfs: true, CapDrop: ['ALL'], CapAdd: null, SecurityOpt: ['no-new-privileges:true'], Privileged: false, Init: true, Memory: toBytes(s.mem_limit), MemorySwap: toBytes(s.memswap_limit),
        NanoCpus: Math.round(Number(s.cpus) * 1e9), PidsLimit: Number(s.pids_limit), ShmSize: s.shm_size ? toBytes(s.shm_size) : 67108864, LogConfig: { Type: 'local', Config: { 'max-size': '100m', 'max-file': '10' } },
        RestartPolicy: { Name: s.restart ?? 'no' }, PublishAllPorts: false,
        PortBindings: n === N().web ? { '8443/tcp': [{ HostIp: '127.0.0.1', HostPort: '18443' }], '8080/tcp': [{ HostIp: '127.0.0.1', HostPort: '18080' }] } : {} },
      NetworkSettings: { Ports: { '5432/tcp': null }, Networks: n === N().web ? { [`${project}-net-app`]: { IPAddress: webIp } } : { [`${project}-net-data`]: { IPAddress: ipOf(n) } } } }]);
  };
  const proc = (uid: string) => `uid=${uid}\ngid=${uid}\npid1uid=${uid}\nrootfs=touch: cannot touch '/t18probe': Read-only file system\ntmp=ok\nCapPrm:0000000000000000\nCapEff:0000000000000000\nNoNewPrivs:1\n`;
  const psql = (sql: string): R => {
    if (sql.includes('__drizzle_migrations')) return out(`${journal} neodb_owner\n`);
    if (sql.includes('string_agg(distinct tableowner')) return out('neodb_owner\n');
    if (sql.includes('pg_get_userbyid(datdba)')) return out('neodb_owner\n');
    if (sql.includes('pg_stat_activity')) return out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n10.9.0.5 neodb_app 1\n10.9.0.6 neodb_app 3\n');
    if (sql.includes('rolsuper')) return out('neodb_app=false,neodb_owner=false\n');
    if (sql.includes('pg_authid')) return out(['app', 'backup', 'owner', 'ro'].map((r) => `neodb_${r} ${md5(secret(`neodb-secret-db-${r}-scram`))}`).join('\n'));
    if (sql.includes('pg_hba_file_rules')) return out('local:-:peer host:127.0.0.1:scram-sha-256 host:all:scram-sha-256\n');
    if (sql.includes("current_setting('config_file')")) return out('/etc/postgresql/postgresql.conf 8GB on\n');
    // T-P1-19 ⑩ — 시험 계정 · 세션(첫 조회 = nginx 경유 로그인, 다음 = net-app 탐침의 직접 로그인) · 감사의 출처 IP
    if (sql.includes('insert into iam.users')) return out('INSERT 0 1\n');
    if (sql.includes('from iam.sessions')) return out(`${sessionQueries++ === 0 ? NGINX_PEER : webIp.replace(/\.10$/, '.77')}\n`);
    if (sql.includes('from audit.events')) return out(`${NGINX_PEER}\n`);
    return out('', 1, `가짜 psql이 모르는 질의: ${sql.slice(0, 60)}`);
  };
  /** 진입 스크립트만 따로 돌리는 일회용 컨테이너 — 실제 스크립트의 판정을 흉내 낸다(실제 실행은 scripts/test/prod-entrypoint.test.ts) */
  const entryRun = (args: string[], a: string): R => {
    const script = args.at(-1)!;
    const isPg = a.includes('uid=999');
    const uid = isPg ? 999 : 1000;
    const who = isPg ? 'neodb-postgres-entrypoint' : 'neodb-entrypoint';
    const file = `/run/secrets/neodb-secret-db-${isPg ? 'super' : 'app'}`;
    const enforce = a.includes('NEODB_PERMS_CHECK=enforce');
    const mode = /chmod (0\d{3}) /.exec(script)?.[1] ?? '0400';
    const loose = mode !== '0400';
    const crlf = script.includes(`${String.fromCharCode(92)}r`);
    const perms = `비밀 파일 권한이 맞지 않습니다(지금 모드 ${mode.slice(1)} · 소유 UID ${uid} — 이 컨테이너 UID ${uid} 소유 · 모드 0400이어야 합니다): ${file}`;
    if (isPg) {
      const app = args[args.indexOf('-e', args.findIndex((x) => x.startsWith('T18_1=')) - 1) + 1] ?? '';
      if (loose && enforce) return out('', 78, `${who}: ${perms}`);
      // 데이터가 있는 볼륨으로 다시 기동 — 권한만 보고 넘어간다
      if (script.includes('PG_VERSION')) return out('postgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+1)\n');
      if (!/^T18_1=SCRAM-SHA-256\$/.test(app)) return out('', 78, `${who}: SCRAM-SHA-256 검증값 꼴이 아닙니다(scripts/prod-secrets.mjs로 만든 파일이어야 합니다): /run/secrets/neodb-secret-db-app-scram`);
      return out('postgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+1)\n');
    }
    if (!script.includes('printf')) return out('', 78, `${who}: 비밀 파일이 없습니다: ${file}`);
    if (!a.includes('NEODB_DB_ROLE=')) return out('', 78, `${who}: NEODB_DB_ROLE은 app(api) 또는 owner(db-migrate)여야 합니다`);
    if (loose && enforce) return out('', 78, `${who}: ${perms}`);
    if (args.includes('T18_A=')) return out('', 78, `${who}: 비밀 파일이 비어 있습니다: ${file}`);
    if (crlf) return out('', 78, `${who}: 비밀 파일에 CR(CRLF 줄 끝)이 있습니다 — LF로 저장하거나 줄바꿈 없이 저장하세요: ${file}`);
    if (loose) return out('started\n', 0, `${who}: 경고 — ${perms}`);
    if (script.includes('migrate.js')) return out('대상 DB: neodb (neodb-postgres:5432, DATABASE_OWNER_URL · 사용자 neodb_owner)\n', 1, 'error: password authentication failed for user "neodb_owner"\n  code: 28P01');
    return out('url-ok\nno-owner\n');
  };
  const probeRun = (args: string[]): R => {
    const label = args[args.indexOf('--name') + 1]!.replace(`${project}-probe-`, '');
    const res: Record<string, any> = {
      app: { api: 200, pgName: 'EAI_AGAIN', pgSvc: 'EAI_AGAIN', pgTcp: 'EAI_AGAIN' }, 'app-ip': { pgIp: 'ENETUNREACH' },
      data: { pg: 'open', outIp: 'ENETUNREACH', outDns: 'EAI_AGAIN', outHttp: 'EAI_AGAIN' }, 'app-out': { outIp: 'ENETUNREACH', outHttp: 'EAI_AGAIN' }, control: { outIp: 'open' },
      'app-login': { status: 200 },
    };
    return out(`${JSON.stringify(res[label])}\n`);
  };
  const exec: Exec = (cmd, args, opts) => {
    calls.push([cmd, ...args]);
    const a = args.join(' ');
    if (opts?.env?.NEODB_SECRETS_DIR) secretsDir = opts.env.NEODB_SECRETS_DIR;
    if (opts?.env?.NEODB_WEB_APP_IP) webIp = opts.env.NEODB_WEB_APP_IP;
    if (args[0] === 'compose' && args[1] === '-p') project = args[2]!;
    for (const [re, fn] of over) if (re.test(a)) return fn(args, opts);
    // compose config는 실제 docker로 — 정책 표 · 필수 변수 검사가 진짜 파일을 본다
    if (args[0] === 'compose' && args.includes('config')) {
      const dir = opts?.env?.NEODB_SECRETS_DIR ?? '';
      const key = `${a.split(project).join('<P>')}|${Boolean(opts?.env?.NEODB_VERSION)}|${Boolean(dir)}`;
      let hit = configCache.get(key);
      if (!hit) { hit = { r: realExec('docker', args, opts) as R, project, dir }; configCache.set(key, hit); }
      const r = { ...hit.r, stdout: retarget(hit.r.stdout, hit, { project, dir }) };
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
    // ⑩ collab 중단 경우 — erd-collab을 멈췄다가 다시 띄운다(가짜 nginx가 그 상태로 /collab에 답한다)
    if (args[0] === 'compose' && args.includes('stop') && args.at(-1) === 'erd-collab') { collab.up = false; return out('', 0, ' Container stopped'); }
    if (args[0] === 'compose' && args.includes('start') && args.at(-1) === 'erd-collab') { collab.up = true; return out('', 0, ' Container started'); }
    if (args[0] === 'compose' && args.includes('ps')) return out([N().pg, N().api1, N().api2, N().collab, N().worker, N().web].map((n) => JSON.stringify({ Name: n, State: 'running', Health: 'healthy', Publishers: n === N().web ? [{ URL: '127.0.0.1', TargetPort: 8443, PublishedPort: 18443, Protocol: 'tcp' }, { URL: '127.0.0.1', TargetPort: 8080, PublishedPort: 18080, Protocol: 'tcp' }] : [{ URL: '', TargetPort: 5432, PublishedPort: 0, Protocol: 'tcp' }] })).join('\n'));
    if (args[0] === 'compose' && args.includes('run')) return out(proc('1000'));
    if (args[0] === 'inspect' && a.includes('{{.State.Status}}')) return out('running healthy\n');
    if (args[0] === 'inspect') return out(fullInspect(args[1]!));
    if (args[0] === 'logs' && args[1] === N().web) return out(accessLog(), 0, '');
    if (args[0] === 'exec' && args[1] === N().web && args[2] === 'nginx') return args[3] === '-t'
      ? out('', 0, 'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful\n')
      : out(nginxDump(), 0, '');
    if (args[0] === 'exec' && args[2] === 'node' && args.includes(ARGON2_JS)) return out('$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA\n');
    if (args[0] === 'logs') return args[1] === N().migrate ? out('대상 DB: neodb (neodb-postgres:5432, DATABASE_OWNER_URL · 사용자 neodb_owner)\n마이그레이션을 적용했습니다\n') : out('', 0, 'LOG: ready\n');
    if (args[0] === 'exec' && args[2] === 'psql') return psql(args.at(-1)!);
    if (args[0] === 'exec' && args[2] === 'env') return out('PATH=/usr/local/bin\nNODE_ENV=production\nNEODB_DB_ROLE=app\n');
    if (args[0] === 'exec' && args[2] === 'neodb-api-entrypoint') return out(`${JSON.stringify({ ownerUrl: false, user: 'neodb_app', superuser: false, select: 0, update: '42501', delete: '42501', ddl: '42501' })}\n`);
    if (args[0] === 'exec' && args[2] === 'node') return out(`${JSON.stringify({ status: 200, body: { ok: true, db: 'up', sessRev: 'listening' } })}\n`);
    if (args[0] === 'exec' && args[2] === 'sh') {
      const script = args.at(-1)!;
      if (script.includes('/data/files')) return out('1000 750\nfiles=ok\n');
      if (script.includes('/proc/$p/environ')) return out('node=1\nowner=0\ninit=0\n');
      if (script.includes('ls /run/secrets')) return args[1] === N().pg
        ? out('neodb-secret-db-app-scram neodb-secret-db-backup-scram neodb-secret-db-ops-worker-scram neodb-secret-db-owner-scram neodb-secret-db-ro-scram neodb-secret-db-super 400 999 ')
        : out(`${secretNames(svcOf(args[1]!)).join(' ')} \n400 1000 \n`);
      return out(proc(args[1] === N().pg ? '999' : args[1] === N().web ? '101' : '1000'));
    }
    if (a.startsWith('network inspect')) {
      const n = args[2]!;
      if (n.endsWith('-net-edge')) return out(JSON.stringify([{ Name: n, Internal: false, Containers: { w: { Name: N().web } } }]));
      // 끝난 일회성 컨테이너(db-migrate · worker-install)는 네트워크에 붙어 있지 않다
      const members = n.endsWith('-net-app') ? [N().api1, N().api2, N().collab, N().worker, N().web] : [N().api1, N().api2, N().collab, N().worker, N().pg];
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
    if (args[0] === 'run' && a.includes('--entrypoint sh') && a.includes('neodb/web')) return out('maps=0\nentry=0\nconfd=0\nindex=ok\nowner=0\nnode=0\nuid=101\nnginx version: nginx/1.30.8\n');
    if (args[0] === 'history') return out('IMAGE CREATED BY\nsha256:x RUN npm ci\n');
    if (args[0] === 'rm') return out('');
    return out('', 1, `가짜 실행기가 모르는 명령: ${a.slice(0, 100)}`);
  };
  return { exec, calls, lines: () => calls.map((c) => c.join(' ')), project: () => project, collab };
}

/** 컨테이너 안 `nginx -T` 흉내 — 저장소 infra/nginx 파일을 그대로 싣는다 */
const nginxDump = () => ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok',
  ...[['/etc/nginx/nginx.conf', 'infra/nginx/nginx.conf'], ['/etc/nginx/neodb/proxy-api.conf', 'infra/nginx/neodb/proxy-api.conf'], ['/etc/nginx/neodb/security-headers.conf', 'infra/nginx/neodb/security-headers.conf'],
    ['/etc/nginx/neodb/maintenance-headers.conf', 'infra/nginx/neodb/maintenance-headers.conf']]
    .map(([to, from]) => `# configuration file ${to}:\n${readFileSync(join(ROOT, from!), 'utf8').replace(/\r\n/g, '\n')}\n`)].join('\n');

type Run = { ok: boolean; interrupted?: string | null; results: Step[]; info: any; tmpRoot: string; logs: string[]; failed: string[] };
/** ⑩의 가짜 도구(정상 nginx) — 시험이 extra로 바꿀 수 있다 */
const edgeDefaults = (w?: World) => { const f = edgeFakes({ collabUp: w ? () => w.collab.up : undefined }); return { edgeClient: f.edgeClient, browserProbe: f.browserProbe, certMaker: f.certMaker, freePorts: f.freePorts, sleep: f.sleep, clock: f.now }; };
const run = (w: World, extra: Record<string, unknown> = {}): Run => {
  const tmpRoot = fresh('chk');
  const logs: string[] = [];
  const r = runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, projectPrefix: PREFIX, tmpRoot, sleep: () => {}, hostProbe: () => ({ 5432: 'ECONNREFUSED', 4310: 'ECONNREFUSED' }), log: (m: string) => logs.push(m), upTimeoutSec: 0, ...edgeDefaults(w), ...extra }) as
    { ok: boolean; results: Step[]; info: any };
  return { ...r, tmpRoot, logs, failed: r.results.flatMap((s) => s.checks.filter((c) => !c.ok).map((c) => `${s.id} ${c.name} :: ${c.detail}`)) };
};
/** 컨테이너 · 볼륨 · 네트워크를 바꾸는 명령 줄(일회용 `run --rm`은 뺀다) */
const changing = (w: World) => w.lines().filter((l) => /\b(up|down|rm|stop|kill|prune)\b/.test(l) && !l.includes(' run --rm '));
/** 이 실행이 띄운 프로젝트만 내렸고 임시 비밀 폴더가 남지 않았다 */
const cleanedUp = (w: World, r: Run) => {
  expect(w.lines().filter((l) => / down /.test(l))).toEqual([`docker compose -p ${r.info.project} -f infra/compose.prod.yml down -v --remove-orphans --timeout 30`]);
  expect(readdirSync(r.tmpRoot)).toEqual([]);
};
/** 띄우지 않았으면 내리지도 않는다(같은 이름의 다른 프로젝트 볼륨 보호 — TP118-01) · 임시 비밀 폴더는 지운다 */
const neverStarted = (w: World, r: Run) => {
  expect(changing(w)).toEqual([]);
  expect(r.results.at(-1)!.checks.map((c) => c.name).join('\n')).toMatch(/down -v를 실행하지 않음/);
  expect(readdirSync(r.tmpRoot)).toEqual([]);
};

describe('[T-P1-18] runComposeCheck — 기동 점검 ① ~ ⑨ 판정과 정리', { timeout: 60_000 }, () => {
  it('[T-P1-18] 정상 스택이면 모든 단계가 통과하고, 이 실행의 프로젝트 이름으로만 띄우고 내린다', () => {
    const w = stackWorld();
    const r = run(w);
    expect(r.failed).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '기동', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑩', '⑨']);
    expect(r.info.permsCheck).toBe('enforce');
    // compose 명령은 모두 -p <이 실행의 프로젝트> · 운영 compose 파일 · 원격 pull · 빌드 없음
    expect(r.info.project).toMatch(/^neodb-t18fake-\d{8}t\d{6}-[0-9a-f]{6}$/);
    const composeCalls = w.lines().filter((l) => l.startsWith('docker compose'));
    expect(composeCalls.length).toBeGreaterThan(5);
    for (const l of composeCalls) expect(l).toContain(`compose -p ${r.info.project} -f infra/compose.prod.yml`);
    expect(w.lines().find((l) => l.includes(' up '))).toContain('up -d --pull never --no-build');
    // 정책 검사에 쓰는 config는 모든 프로필을 켠다 — 프로필 뒤에 숨긴 서비스도 본다(TP118-04)
    expect(w.lines().find((l) => l.includes('config --format json'))).toContain(' --profile * config --format json');
    // 개발 DB · 다른 프로젝트는 건드리지 않는다: 읽기(inspect)만, 바꾸는 명령은 이 실행의 프로젝트 이름에만
    expect(changing(w).length).toBeGreaterThanOrEqual(3);
    for (const l of changing(w)) expect(l).toContain(r.info.project);
    expect(w.lines().filter((l) => l.includes('neodb-dev-postgres')).every((l) => l.startsWith('docker inspect neodb-dev-postgres'))).toBe(true);
    expect(w.lines().some((l) => /\b(push|prune)\b/.test(l))).toBe(false);
    cleanedUp(w, r);
    expect(r.logs.filter((l) => l.startsWith('통과'))).toHaveLength(12);
    // T-P1-19 — 게시 포트 · 서브넷은 실행마다 무작위(운영 443 · 80 · 10.231.10.0/24와 따로) · 신뢰 프록시 = web 주소
    expect(r.info.edge).toMatchObject({ https: 18443, http: 18080 });
    expect(r.info.edge.subnet).toMatch(/^10\.231\.(1\d\d|2[0-4]\d)\.0\/24$/);
    expect(r.info.edge.webIp).toBe(r.info.edge.subnet.replace('.0/24', '.10'));
    expect(LOGIN_REQ_ID).toHaveLength(32);
  });

  it('[T-P6-701] 새 서비스 — 실행 6개(erd-collab · job-worker 포함) healthy · 일회성 2개 성공 종료 · 네트워크 · 비밀 마운트 · collab 연결을 본다(TP6701-02)', () => {
    const w = stackWorld();
    const r = run(w);
    expect(r.failed).toEqual([]);
    const names = r.results.flatMap((s) => s.checks.map((c) => `${s.id} ${c.name}`)).join('\n');
    expect(names).toMatch(/기동 api 2개 · web · erd-collab · job-worker running · healthy/);
    expect(names).toMatch(/② worker-install 종료\(exited\) · 코드 0/);
    expect(names).toMatch(/③ compose ps: 실행 6개\(postgres 1 · api 2 · erd-collab 1 · job-worker 1 · web 1\) · 모두 healthy/);
    expect(names).toMatch(/⑥ \S+-net-app: internal · 붙은 컨테이너 = \[api-1, api-2, erd-collab, job-worker, web\]/);
    expect(names).toMatch(/⑥ \S+-net-data: internal · 붙은 컨테이너 = \[api-1, api-2, erd-collab, job-worker, postgres\]/);
    expect(names).toMatch(/⑦ api-1: \/run\/secrets = compose 설정\(neodb-secret-collab-rpc, neodb-secret-db-app, neodb-secret-dict-row-sig, neodb-secret-erd-render\)/);
    expect(names).toMatch(/⑦ erd-collab: \/run\/secrets = compose 설정\(neodb-secret-collab-rpc, neodb-secret-db-app\)/);
    expect(names).toMatch(/⑦ job-worker: \/run\/secrets = compose 설정\(neodb-secret-db-app, neodb-secret-db-ops-worker, neodb-secret-dict-row-sig, neodb-secret-erd-render\)/);
    expect(names).toMatch(/⑩ WS \/collab 업그레이드: erd-collab 연결 → 101/);
    expect(names).toMatch(/⑩ WS \/collab 업그레이드: erd-collab 중단 → 503/);
    // collab 중단 경우는 이 실행의 프로젝트에서만 멈췄다가 다시 띄운다
    expect(w.lines().filter((l) => / (stop|start) erd-collab$/.test(l))).toEqual([
      `docker compose -p ${r.info.project} -f infra/compose.prod.yml stop erd-collab`, `docker compose -p ${r.info.project} -f infra/compose.prod.yml start erd-collab`]);
    expect(w.collab.up).toBe(true);
  });

  const newSvcBreaks: Array<[string, Over, RegExp]> = [
    ['worker-install 실패 종료(1)', [[/^inspect \S+-worker-install$/, () => out(JSON.stringify([{ State: { Status: 'exited', ExitCode: 1 }, HostConfig: { RestartPolicy: { Name: 'no' } } }]))]], /② worker-install 종료\(exited\) · 코드 0 :: exited 1/],
    ['job-worker unhealthy', [[/^inspect \S+-job-worker --format/, () => out('running unhealthy\n')]], /기동 api 2개 · web · erd-collab · job-worker running · healthy :: .*running unhealthy/],
    ['compose ps에 erd-collab 없음(실행 5개)', [[/^compose .* ps --format json$/, (args) => out([`${args[2]}-postgres`, `${args[2]}-api-1`, `${args[2]}-api-2`, `${args[2]}-job-worker`, `${args[2]}-web`].map((n) => JSON.stringify({ Name: n, State: 'running', Health: 'healthy', Publishers: n.endsWith('-web') ? [{ URL: '127.0.0.1', TargetPort: 8443, PublishedPort: 18443 }, { URL: '127.0.0.1', TargetPort: 8080, PublishedPort: 18080 }] : [] })).join('\n'))]],
      /③ compose ps: 실행 6개.* :: /],
    ['net-app에 job-worker가 붙지 않음', [[/^network inspect \S+-net-app$/, (args) => out(JSON.stringify([{ Name: args[2], Internal: true, Containers: Object.fromEntries(['api-1', 'api-2', 'erd-collab', 'web'].map((m, i) => [`id${i}`, { Name: args[2]!.replace('-net-app', `-${m}`) }])) }]))]],
      /⑥ \S+-net-app: internal · 붙은 컨테이너 = \[api-1, api-2, erd-collab, job-worker, web\] :: internal=true \[[^\]]*-api-1, [^\]]*-api-2, [^\]]*-erd-collab, [^\]]*-web\]/],
    ['api 비밀 마운트가 옛 구성(db-app 하나)', [[/^exec \S+-api-1 sh -c ls \/run\/secrets/, () => out('neodb-secret-db-app \n400 1000 \n')]], /⑦ api-1: \/run\/secrets = compose 설정.* :: neodb-secret-db-app/],
    ['DB에 모르는 주소의 연결', [[/pg_stat_activity where datname/, () => out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n10.9.0.99 neodb_app 1\n')]], /④ pg_stat_activity: 원격 연결은 .* :: .*모르는 주소/],
    ['job-worker가 neodb_owner로 접속', [[/pg_stat_activity where datname/, () => out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n10.9.0.5 neodb_app 1\n10.9.0.6 neodb_owner 1\n')]], /④ pg_stat_activity: .* :: .*job-worker neodb_owner/],
    // T-P6-702 F-1765 — erd-collab · job-worker의 neodb_app 연결이 빠져도 잡는다(api 두 개만 필수로 보던 것)
    ['erd-collab의 DB 연결 없음', [[/pg_stat_activity where datname/, () => out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n10.9.0.6 neodb_app 3\n')]], /④ pg_stat_activity: .* :: .*연결 없음: \S+-erd-collab/],
    ['job-worker의 DB 연결 없음', [[/pg_stat_activity where datname/, () => out('10.9.0.2 neodb_app 2\n10.9.0.3 neodb_app 2\n10.9.0.5 neodb_app 1\n')]], /④ pg_stat_activity: .* :: .*연결 없음: \S+-job-worker/],
    ['erd-collab /healthz 유도 실패', [[/^exec \S+-erd-collab node -e/, () => out(`${JSON.stringify({ status: 503, body: { ok: false } })}\n`)]], /④ \S+-erd-collab \/healthz 200/],
  ];
  it('[T-P6-702][F-1765] ④ 앞에서 erd-collab(/healthz) · job-worker(/readyz)에 DB 질의를 유도한 뒤 pg_stat_activity를 본다 — 넷 모두 neodb_app 연결 필수', () => {
    const w = stackWorld();
    const r = run(w);
    expect(r.failed).toEqual([]);
    const lines = w.lines();
    const pg = lines.findIndex((l) => l.includes('pg_stat_activity where datname'));
    const ci = lines.findIndex((l) => /^docker exec \S+-erd-collab node -e .*4320\/healthz/.test(l));
    const wi = lines.findIndex((l) => /^docker exec \S+-job-worker node -e .*4330\/readyz/.test(l));
    expect(pg).toBeGreaterThan(-1);
    expect(ci).toBeGreaterThan(-1);
    expect(wi).toBeGreaterThan(-1);
    expect(ci).toBeLessThan(pg);
    expect(wi).toBeLessThan(pg);
  });
  it.each(newSvcBreaks)('[T-P6-701] %s → 기동 점검이 실패로 잡는다(TP6701-02)', (_t, over, expected) => {
    const r = run(stackWorld(over));
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(expected);
  });

  it('[T-P1-18] 프로젝트 이름은 실행마다 다르다 — <접두사>-<시각>-<난수>(TP118-01)', () => {
    const a = run(stackWorld());
    const b = run(stackWorld());
    expect(a.info.project).not.toBe(b.info.project);
    for (const r of [a, b]) expect(r.info.project).toMatch(/^neodb-t18fake-\d{8}t\d{6}-[0-9a-f]{6}$/);
    const fixed = run(stackWorld(), { now: new Date('2026-12-03T04:05:06Z'), runSuffix: () => 'abc123' });
    expect(fixed.info.project).toBe('neodb-t18fake-20261203t040506-abc123');
    expect(fixed.failed).toEqual([]);
    // 고정 이름을 다시 쓰게 만드는 난수(빈 값 · 글자 수 모자람)는 받지 않는다
    for (const bad of ['', 'ab', 'ABC123', 'a b c d']) expect(() => run(stackWorld(), { runSuffix: () => bad })).toThrow(/실행 구분값/);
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
    // DB 비밀 11개(F-1834 운영 쓰기 역할 2 포함) + 앱 비밀 3개(T-P6-701) + 백업 저장소 키(T-P6-703) + 시험 TLS 인증서 · 키(T-P1-19)
    expect(Object.keys(secrets)).toHaveLength(17);
    const md = formatCheckReport(r, { when: new Date('2026-12-03T05:00:00Z'), revision: 'abc123', docker: '29.8.2 · Compose 5.5.1' }) as string;
    expect(md).toContain('- 판정: **통과**');
    expect(md).toContain('| ⑥ | 망 분리');
    expect(md).toContain('운영 값 그대로(덮어쓰기 파일 없음)');
    expect(md).toContain('NEODB_PERMS_CHECK=enforce');
    expect(md).toContain(`시험 프로젝트 \`${r.info.project}\``);
    expect(md).toContain(`이미지 \`neodb/api:${TAG}\`: 123MB · 사용자 1000:1000`);
    expect(md).toContain('커밋 abc123 · Docker 29.8.2');
    expect(findSecretLeaks(md, secrets)).toEqual([]);
    expect(md).not.toContain(r.tmpRoot);
    const failedMd = formatCheckReport({ ok: false, results: [{ id: '④', title: 'x', ok: false, checks: [{ name: 'a', ok: false, detail: 'b`c' }] }], info: { tag: TAG, project: `${PREFIX}-x`, composeFiles: ['a.yml', 'b.yml'], permsCheck: 'warn', notes: [] } }) as string;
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
    cleanedUp(w, r);
  });

  it('[T-P1-18] 통과한 확인에는 실패 문구(다름 · 역할 없음)를 붙이지 않는다(TP118-12)', () => {
    const r = run(stackWorld());
    const scram = r.results.find((s) => s.id === '④')!.checks.filter((c) => c.name.includes('SCRAM-SHA-256 검증값 그대로'));
    expect(scram).toHaveLength(4);
    expect(scram.map((c) => `${c.ok} ${c.detail}`)).toEqual(['true ', 'true ', 'true ', 'true ']);
    const bad = run(stackWorld([[/pg_authid/, () => out('neodb_app x\nneodb_owner x\nneodb_ro x\n')]]));
    const details = bad.results.find((s) => s.id === '④')!.checks.filter((c) => c.name.includes('SCRAM-SHA-256 검증값 그대로')).map((c) => `${c.name.split(' ')[0]} ${c.ok} ${c.detail}`);
    expect(details).toEqual(['neodb_owner false 다름', 'neodb_app false 다름', 'neodb_ro false 다름', 'neodb_backup false 역할 없음']);
  });

  const afterDown = (leftover: (args: string[]) => string): Over => {
    let downed = false;
    return [[/ down -v/, () => { downed = true; return out('', 0, ' Removed'); }], [/^volume ls --filter/, (args) => out(downed ? leftover(args) : '')]];
  };
  const breaks: Array<[string, Over, RegExp]> = [
    ['db-migrate가 0이 아닌 코드로 끝남', [[/^inspect \S+-db-migrate$/, () => out(JSON.stringify([{ State: { Status: 'exited', ExitCode: 1 }, HostConfig: { RestartPolicy: { Name: 'no' } } }]))]], /② db-migrate 종료\(exited\) · 코드 0/],
    ['마이그레이션 기록 소유가 슈퍼유저', [[/__drizzle_migrations/, () => out('3 postgres\n')]], /② 마이그레이션 기록 \d+건 · 기록 표 소유 neodb_owner/],
    ['/readyz 503', [[/^exec \S+ node -e/, () => out(`${JSON.stringify({ status: 503, body: { code: 'db_down' } })}\n`)]], /③ \S+-api-1 \/readyz 200/],
    ['api가 슈퍼유저로 붙음', [[/pg_stat_activity/, () => out('10.9.0.2 postgres 2\n10.9.0.3 neodb_app 2\n')]], /④ pg_stat_activity/],
    ['모르는 주소의 연결', [[/pg_stat_activity/, () => out('10.9.0.2 neodb_app 1\n10.9.0.3 neodb_app 1\n10.9.0.99 neodb_app 1\n')]], /④ pg_stat_activity.*모르는 주소/],
    ['앱 계정으로 감사 행 수정이 됨', [[/neodb-api-entrypoint node -e/, () => out(`${JSON.stringify({ ownerUrl: false, user: 'neodb_app', superuser: false, select: 0, update: 'allowed', delete: '42501', ddl: '42501' })}\n`)]], /④ audit\.events UPDATE 거부\(42501\) — I-03 :: allowed/],
    ['역할 비밀번호가 넘긴 검증값과 다름(평문으로 초기화)', [[/pg_authid/, () => out('neodb_app x\nneodb_backup x\nneodb_owner x\nneodb_ro x\n')]], /④ neodb_app 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로\(F-147\) :: 다름/],
    ['pg_hba에 trust', [[/pg_hba_file_rules/, () => out('local:-:trust host:all:scram-sha-256\n')]], /④ pg_hba: trust 없음/],
    ['루트로 도는 컨테이너', [[/^exec \S+-api-2 sh -c echo uid/, () => out('uid=0\ngid=0\npid1uid=0\nrootfs=\ntmp=ok\nCapPrm:00000000a80425fb\nCapEff:00000000a80425fb\nNoNewPrivs:0\n')]],
      /⑤ api-2: UID 1000\(루트 아님\)[\s\S]*⑤ api-2: 루트 파일 시스템 쓰기 거부[\s\S]*⑤ api-2: CapEff · CapPrm = 0[\s\S]*⑤ api-2: NoNewPrivs = 1/],
    ['자원 제한이 compose와 다름', [[/^inspect \S+-postgres$/, (args) => out(JSON.stringify([{ State: { Status: 'running', Health: { Status: 'healthy' } }, HostConfig: { ReadonlyRootfs: false, CapDrop: [], CapAdd: ['CHOWN'], SecurityOpt: [], Privileged: false, Init: false, Memory: 0, MemorySwap: 0, NanoCpus: 0, PidsLimit: null, ShmSize: 1, LogConfig: { Type: 'json-file', Config: {} }, RestartPolicy: { Name: 'no' }, PortBindings: {} }, NetworkSettings: { Ports: {}, Networks: { [`${args[1]!.replace(/-postgres$/, '')}-net-data`]: { IPAddress: '10.9.0.4' } } } }]))]],
      /⑤ postgres: inspect — ReadonlyRootfs[\s\S]*⑤ postgres: 자원 제한 = compose 값[\s\S]*⑤ postgres: 로그 드라이버 local[\s\S]*⑤ postgres: 재시작 정책 always[\s\S]*⑤ postgres: shm_size/],
    ['net-app에서 DB에 닿음', [[/--name \S+-probe-app /, () => out(`${JSON.stringify({ api: 200, pgName: 'resolved', pgSvc: 'resolved', pgTcp: 'open' })}\n`)]], /⑥ net-app 탐침 → neodb-postgres 이름 해석 · 5432 접속 실패/],
    ['net-data에서 바깥에 닿음', [[/--name \S+-probe-data /, () => out(`${JSON.stringify({ pg: 'open', outIp: 'open', outDns: 'resolved', outHttp: 200 })}\n`)]], /⑥ net-data 탐침 → 바깥\(1\.1\.1\.1:443 · example\.com\) 접속 실패/],
    ['net-data가 internal 아님', [[/^network inspect \S+-net-data/, () => out(JSON.stringify([{ Internal: false, Containers: {} }]))]], /⑥ \S+-net-data: internal/],
    ['게시 포트가 있음', [[/^compose .* ps --format json/, () => out(JSON.stringify({ Name: 'x-postgres', State: 'running', Health: 'healthy', Publishers: [{ PublishedPort: 5432 }] }))]], /③ compose ps: 게시 포트는 web의 443 · 80 자리 둘뿐/],
    ['exec 환경에 DB 주소가 보임', [[/^exec \S+ env$/, () => out('DATABASE_URL=postgres://neodb_app:x@neodb-postgres:5432/neodb\n')]], /⑦ 컨테이너 설정 · exec 환경에 DATABASE_URL/],
    ['느슨한 권한인데 enforce가 통과시킴', [[/--tmpfs \/run\/secrets:uid=1000.*NEODB_PERMS_CHECK=enforce[\s\S]*chmod 0444/, () => out('started\n')]], /⑦ 진입\(api\) 0444 \+ enforce → 종료 78/],
    ['0600을 0400처럼 통과시킴(TP118-05)', [[/--tmpfs \/run\/secrets:uid=1000.*NEODB_PERMS_CHECK=enforce[\s\S]*chmod 0600/, () => out('started\n')]], /⑦ 진입\(api\) 0600 \+ enforce → 종료 78/],
    ['CRLF로 끝나는 비밀 파일을 받아들임(TP118-08)', [[/--tmpfs \/run\/secrets:uid=1000[\s\S]*%s\\r\\n/, () => out('started\n')]], /⑦ 진입\(api\) CRLF로 끝나는 비밀 파일 → 종료 78/],
    ['postgres가 평문 검증값으로 초기화를 시작함', [[/--tmpfs \/run\/secrets:uid=999[\s\S]*T18_1=Fake-/, () => out('postgres (PostgreSQL) 18.7\n')]], /⑦ 진입\(postgres\) 검증값 자리에 평문 → 종료 78/],
    ['postgres가 다시 기동 때 권한 검사를 건너뜀(TP118-05)', [[/--tmpfs \/run\/secrets:uid=999[\s\S]*chmod 0444[\s\S]*PG_VERSION/, () => out('postgres (PostgreSQL) 18.7\n')]], /⑦ 진입\(postgres\) 데이터가 있는 볼륨으로 다시 기동 · 0444 \+ enforce → 종료 78/],
    ['이미지에 개발 도구 · 소스가 있음', [[/^run .*--entrypoint sh neodb\/api:\S+ -c cd \/app/, () => out('env=1\nts=12\ntests=3\nhas=typescript\nhas=vitest\npkgmgr=2\nsql=0\njournal=\nscripts=migrate.js,roles.js,seed-test.js,seed.js,\nlinks=api,db,domain,rules,web,\nnode=v20.1.0\nnodeenv=\nowner=1000\nargon2=false\n')]],
      /⑧ api 이미지: \.env 파일 0[\s\S]*⑧ api 이미지: typescript · vitest[\s\S]*:: typescript, vitest[\s\S]*⑧ api 이미지: 패키지 관리자[\s\S]*⑧ api 이미지: 마이그레이션 SQL[\s\S]*⑧ api 이미지: workspace 연결[\s\S]*⑧ api 이미지: Node 26\.14\.x/],
    ['postgres 이미지 설정이 저장소와 다름 · CRLF', [[/^run .*--entrypoint sh neodb\/postgres:\S+ -c/, () => out('initdb=10-roles.sql,20-database.sql,\nexec=1\ncrlf=40\nconf=deadbeef\ngosu=1\npostgres (PostgreSQL) 17.2\n')]], /⑧ postgres 이미지: 초기화 파일 4개[\s\S]*⑧ postgres 이미지: postgresql\.conf = 저장소 운영 설정[\s\S]*⑧ postgres 이미지: gosu 없음/],
    ['정리 뒤 볼륨이 남음', afterDown((args) => `${args[3]!.slice('name=^'.length)}pgdata\n`), /⑨ 시험 프로젝트 볼륨 잔여물 0 :: \S+-pgdata/],
    ['호스트 탐침을 실행하지 못함(TP118-09)', [], /⑥ 호스트 127\.0\.0\.1:5432 — 이 스택이 연 포트 아님 :: 탐침을 실행하지 못해 확인하지 못함/],
  ];
  it.each(breaks)('[T-P1-18] %s → 실패로 잡고 정리는 한다', (title, over, expected) => {
    const w = stackWorld(over);
    const r = run(w, title.startsWith('호스트 탐침') ? { hostProbe: () => ({ 5432: 'probe-failed', 4310: 'probe-failed' }) } : {});
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(expected);
    cleanedUp(w, r);
  });

  it('[T-P1-18] 로그에 비밀값이 나오면 ⑦이 실패하고, 실패 내용 · 기록에는 그 값이 가려진다', () => {
    let leaked = '';
    const w = stackWorld([[/^logs \S+-api-1$/, (_a, opts) => { leaked = readFileSync(join(opts.env.NEODB_SECRETS_DIR, 'neodb-secret-db-app'), 'utf8').trim(); return out(`connect postgres://neodb_app:${leaked}@neodb-postgres/neodb\n`); }],
      [/^exec \S+-api-1 node -e/, () => out(`${JSON.stringify({ status: 500 })} ${leaked}\n`)]]);
    const r = run(w);
    expect(leaked.length).toBeGreaterThan(20);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/⑦ \d+곳\(inspect · 로그 · exec env · history · 이미지 inspect · config\)에 비밀값 9개 없음 :: logs \S+-api-1: neodb-secret-db-app/);
    expect(JSON.stringify(r.results)).not.toContain(leaked);
    expect(formatCheckReport(r) as string).not.toContain(leaked);
    cleanedUp(w, r);
  });

  it('[T-P1-18] 비밀값이 URL 인코딩 · 전체 %XX · Base64 · JSON 이스케이프 꼴로 나와도 실패 내용 · 콘솔 줄 · 기록에서 가려진다(TP118-07)', () => {
    let pw = '';
    const forms = () => ({ url: encodeURIComponent(pw), pctLower: percentEncodeAll(pw) as string, pctUpper: (percentEncodeAll(pw) as string).toUpperCase(),
      base64: Buffer.from(pw).toString('base64'), json: jsonEsc(pw) });
    const w = stackWorld([
      [/ up -d/, (_a, opts) => {
        pw = readFileSync(join(opts.env.NEODB_SECRETS_DIR, 'neodb-secret-db-app'), 'utf8');
        const f = forms();
        return out('', 1, [f.url, f.pctLower, f.pctUpper, f.base64].map((x, i) => `줄${i} postgres://neodb_app:${x}@neodb-postgres/neodb`).join('\n'));
      }],
      [/^logs \S+-db-migrate$/, () => out(`{"msg":"connect ${forms().json}"}\n`)],
      // 잘라 쓰는 자리(앞 200자)에 걸친 원문 — 자른 뒤에 가리면 앞쪽 조각이 남는다
      [/^exec \S+-api-1 node -e/, () => out(`${'x'.repeat(170)}${pw}\n`)],
    ]);
    const r = run(w);
    expect(pw.length).toBeGreaterThan(40);
    expect(r.ok).toBe(false);
    const texts: Record<string, string> = { 결과: JSON.stringify(r.results), 콘솔: r.logs.join('\n'), 기록: formatCheckReport(r) as string, 참고: JSON.stringify(r.info) };
    for (const [where, text] of Object.entries(texts)) {
      for (const [form, value] of Object.entries(forms())) expect(text.includes(value), `${where}에 ${form} 꼴`).toBe(false);
      expect(text.includes(pw), `${where}에 원문`).toBe(false);
      expect(text.includes(pw.slice(0, 16)), `${where}에 원문 앞 조각`).toBe(false);
    }
    // 가린 자리는 ***로 남고, 누출 검사도 같은 표현 목록으로 찾는다(JSON 이스케이프 꼴 포함)
    expect(r.failed.join('\n')).toMatch(/기동 up -d 종료 코드 0 :: 줄0 postgres:\/\/neodb_app:\*\*\*@neodb-postgres\/neodb ⏎ 줄1 postgres:\/\/neodb_app:\*\*\*@/);
    expect(r.failed.join('\n')).toMatch(/⑦ \d+곳\(inspect · 로그 · exec env · history · 이미지 inspect · config\)에 비밀값 9개 없음 :: logs \S+-db-migrate: neodb-secret-db-app/);
    cleanedUp(w, r);
  });

  it('[T-P1-18] 이미지가 없으면 띄우지 않고 멈춘다 — 띄우지 않았으므로 내리지도 않는다(TP118-01)', () => {
    const w = stackWorld([[/^image inspect neodb\/api:\S+ --format/, () => out('', 1, 'No such image')]]);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '중단', '⑨']);
    expect(r.failed.join('\n')).toMatch(/⓪ 이미지 neodb\/api:0\.1\.0-b20261203 :: 없으면 node scripts\/prod-images\.mjs 먼저/);
    neverStarted(w, r);
  });

  const conflicts: Array<[string, Over, RegExp]> = [
    ['컨테이너', [[/^ps -a --filter/, (args) => out(`${args[3]!.slice('name=^'.length)}postgres\n${args[3]!.slice('name=^'.length)}api-1\n`)]], /⓪ 같은 이름의 컨테이너 없음 :: 남아 있음: \S+-postgres, \S+-api-1/],
    ['볼륨', [[/^volume ls --filter/, (args) => out(`${args[3]!.slice('name=^'.length)}pgdata\n`)]], /⓪ 같은 이름의 볼륨 없음 :: 남아 있음: \S+-pgdata/],
    ['네트워크', [[/^network ls --filter/, (args) => out(`${args[3]!.slice('name=^'.length)}net-data\n`)]], /⓪ 같은 이름의 네트워크 없음 :: 남아 있음: \S+-net-data/],
  ];
  it.each(conflicts)('[T-P1-18] 같은 이름의 %s가 이미 있으면(이름 충돌) 띄우지 않고 down -v도 하지 않는다 — 남의 볼륨을 지우지 않는다(TP118-01)', (_kind, over, expected) => {
    const w = stackWorld(over);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(expected);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '중단', '⑨']);
    neverStarted(w, r);
  });

  it('[T-P1-18] 필수 변수가 빠져도 config가 통과하면(기본값이 생기면) ①이 실패하고 띄우지 않는다', () => {
    const w = stackWorld([[/config --quiet/, () => out('')]]);
    const r = run(w);
    expect(r.failed.join('\n')).toMatch(/① NEODB_VERSION 없으면 실패[\s\S]*① NEODB_SECRETS_DIR 없으면 실패/);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '중단', '⑨']);
    neverStarted(w, r);
  });

  it('[T-P1-18] config 자체가 실패하면 띄우지 않고 멈춘다', () => {
    const w = stackWorld([[/config --format json/, () => out('', 15, 'yaml: line 3: mapping values are not allowed')]]);
    const r = run(w);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '중단', '⑨']);
    neverStarted(w, r);
  });

  const violations: Array<[string, (cfg: any) => void, RegExp]> = [
    ['호스트 포트 · 권한 추가', (cfg) => { cfg.services.postgres.ports = [{ target: 5432, published: '5432' }]; cfg.services.api.cap_add = ['NET_ADMIN']; }, /① 정책 표 위반 0 :: .*서비스 postgres: 호스트 포트.*서비스 api: cap_add/],
    ['api가 소유 계정의 비밀 파일을 읽음(이름은 app · 파일은 owner)', (cfg) => { cfg.secrets['neodb-secret-db-app'].file = cfg.secrets['neodb-secret-db-owner'].file; }, /① 정책 표 위반 0 :: .*비밀 neodb-secret-db-app: 파일이 비밀 이름과 다릅니다\(지금 neodb-secret-db-owner\)/],
    ['비밀 파일이 NEODB_SECRETS_DIR 밖', (cfg) => { cfg.secrets['neodb-secret-db-super'].file = join(tmp, 'elsewhere', 'neodb-secret-db-super'); }, /① 정책 표 위반 0 :: .*비밀 neodb-secret-db-super: 파일이 NEODB_SECRETS_DIR 바로 아래가 아닙니다/],
    ['호스트 경로를 볼륨 옵션으로 붙임', (cfg) => { cfg.volumes['neodb-files'].driver_opts = { type: 'none', o: 'bind', device: '/etc' }; }, /① 정책 표 위반 0 :: .*볼륨 neodb-files: driver_opts/],
  ];
  it.each(violations)('[T-P1-18] 정책 위반(%s)이 있는 구성은 띄우지 않는다 — ①에서 멈추고 실패로 끝난다(TP118-03 · 04)', (_title, mutate, expected) => {
    const w = stackWorld([[/config --format json/, (args, opts) => { const cfg = JSON.parse((realExec('docker', args, opts) as R).stdout); mutate(cfg); return out(JSON.stringify(cfg)); }]]);
    const r = run(w);
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(expected);
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '중단', '⑨']);
    neverStarted(w, r);
  });

  it('[T-P1-18] up이 실패하고 api가 healthy가 되지 않으면 기동 단계가 실패하고, 뒤 단계가 예외를 내도 정리까지 간다', () => {
    const w = stackWorld([[/ up -d/, () => out('', 1, 'dependency failed to start: container db-migrate exited (1)')],
      [/^inspect \S+ --format \{\{\.State\.Status\}\}/, () => out('', 1, 'No such object')], [/^inspect \S+-(api-\d|db-migrate|postgres)$/, () => out('', 1, 'No such object')]]);
    let slept = 0;
    const r = run(w, { sleep: () => { slept++; }, upTimeoutSec: 0 });
    expect(r.ok).toBe(false);
    expect(r.failed.join('\n')).toMatch(/기동 up -d 종료 코드 0 :: dependency failed to start[\s\S]*기동 api 2개 · web · erd-collab · job-worker running · healthy :: api-1 없음 \/ api-2 없음 \/ web 없음 \/ erd-collab 없음 \/ job-worker 없음/);
    expect(r.failed.join('\n')).toMatch(/② 단계 실행 :: 예외: docker inspect \S+-db-migrate 실패: No such object/);
    expect(slept).toBeGreaterThanOrEqual(1);
    // up을 불렀으면(일부만 만들어졌더라도) 이 실행의 프로젝트는 내린다
    cleanedUp(w, r);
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

  it('[T-P1-18] 운영 이름(neodb) · 개발 이름 · 틀린 태그 · 저장소 안 임시 폴더로는 돌리지 않는다 — docker를 부르기 전에 멈춘다', () => {
    const w = stackWorld();
    for (const projectPrefix of ['neodb', 'neodb-dev', 'prod', 'neodb_x']) expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, projectPrefix, tmpRoot: tmp })).toThrow(/시험 프로젝트 이름/);
    expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: 'latest', projectPrefix: PREFIX, tmpRoot: tmp })).toThrow(/태그가/);
    expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, projectPrefix: PREFIX, tmpRoot: join(ROOT, 'scripts') })).toThrow(/저장소 안/);
    // `..`로 시작하는 이름의 하위 폴더 · 저장소 안을 가리키는 폴더 링크도 저장소 안이다(TP118-06)
    expect(() => runComposeCheck({ exec: w.exec, root: ROOT, tag: TAG, projectPrefix: PREFIX, tmpRoot: join(ROOT, '..t18tmp') })).toThrow(/저장소 안/);
    const repo = fresh('repo2');
    const outside = fresh('outside2');
    symlinkSync(repo, join(outside, 'link'), 'junction');
    expect(() => runComposeCheck({ exec: w.exec, root: repo, tag: TAG, projectPrefix: PREFIX, tmpRoot: join(outside, 'link') })).toThrow(/저장소 안/);
    expect(readdirSync(repo)).toEqual([]);
    expect(w.calls).toEqual([]);
    expect(existsSync(join(ROOT, '..t18tmp'))).toBe(false);
    expect(readdirSync(join(ROOT, 'scripts')).filter((f) => f.startsWith('neodb-t18check-'))).toEqual([]);
  });
});

describe('[T-P1-18] 중단 신호 · 일회용 비밀값 — 정리 경로와 가림(TP118-13 · 15)', { timeout: 60_000 }, () => {
  it('[T-P1-18] 기동 전에 중단 신호가 오면 남은 단계를 건너뛰고 정리로 간다 — 띄우지 않았으므로 down 하지 않고 임시 비밀 폴더는 지운다(TP118-13)', () => {
    const interrupt = { signal: null as string | null };
    const w = stackWorld([[/^volume ls --filter/, () => { interrupt.signal = 'SIGTERM'; return out(''); }]]);
    const r = run(w, { interrupt });
    expect(r.ok).toBe(false);
    expect(r.interrupted).toBe('SIGTERM');
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '중단', '⑨']);
    expect(r.failed.join('\n')).toMatch(/중단 중단 이유 :: .*신호 SIGTERM/);
    // 신호 뒤로는 config · up 같은 다음 단계 명령을 부르지 않는다
    expect(w.lines().some((l) => / (config|up) /.test(l))).toBe(false);
    neverStarted(w, r);
  });

  const midStart: Array<[string, (interrupt: { signal: string | null }) => Over]> = [
    ['docker 자식이 신호로 끝남(Ctrl+C가 프로세스 묶음에 감)', () => [[/ up -d/, () => ({ ...out('', 130, 'canceled'), signal: 'SIGINT' })]]],
    ['신호 처리기가 표시함(up은 끝남)', (interrupt) => [[/ up -d/, () => { interrupt.signal = 'SIGINT'; return out('', 0, ' Container started'); }]]],
  ];
  it.each(midStart)('[T-P1-18] 기동 중에 중단되면(%s) 이 실행이 띄운 프로젝트만 내리고 임시 비밀 폴더를 지운다(TP118-13)', (_how, over) => {
    const interrupt = { signal: null as string | null };
    const w = stackWorld(over(interrupt));
    const r = run(w, { interrupt });
    expect(r.ok).toBe(false);
    expect(r.interrupted).toBe('SIGINT');
    expect(r.results.map((s) => s.id)).toEqual(['⓪', '①', '기동', '중단', '⑨']);
    // up 다음 docker 호출은 정리(down)다 — healthy 대기 · ② 이후 확인을 하지 않는다
    const lines = w.lines();
    const up = lines.findIndex((l) => / up -d /.test(l));
    expect(lines[up + 1]).toMatch(/ down -v /);
    cleanedUp(w, r);
  });

  it('[T-P1-18] trapSignals — SIGINT · SIGTERM · SIGHUP을 받으면 기본 종료 대신 첫 신호를 적고, 풀면 처리기를 뗀다 · 종료 코드는 128 + 신호 번호(TP118-13)', () => {
    const proc = new EventEmitter();
    const t = trapSignals({ proc }) as { interrupt: { signal: string | null }; release: () => void };
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) expect(proc.listenerCount(s)).toBe(1);
    expect(t.interrupt.signal).toBe(null);
    proc.emit('SIGTERM', 'SIGTERM');
    proc.emit('SIGINT', 'SIGINT');
    expect(t.interrupt.signal).toBe('SIGTERM');
    expect([SIGNAL_EXIT.SIGINT, SIGNAL_EXIT.SIGTERM, SIGNAL_EXIT.SIGHUP]).toEqual([130, 143, 129]);
    t.release();
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) expect(proc.listenerCount(s)).toBe(0);
  });

  it('[T-P1-18] 권한 탐침 원문 · ⑦의 일회용 평문 · SCRAM 검증값이 진단에 나와도 콘솔 · 결과 · 기록 파일 · 참고에서 가려진다(TP118-15)', () => {
    let probeLeak = '';
    const oneShot = new Set<string>();
    const valOf = (args: string[], name: string) => (args.find((x) => x.startsWith(`${name}=`)) ?? '').slice(name.length + 1);
    const w = stackWorld([
      [/--entrypoint stat/, (_a, opts) => { probeLeak = readFileSync(join(opts.env.NEODB_SECRETS_DIR, 'neodb-secret-db-super'), 'utf8').trim(); return out(`400 1000\n${probeLeak}\n`); }],
      [/--tmpfs \/run\/secrets/, (args) => {
        const vals = ['T18_A', 'T18_S', 'T18_0', 'T18_1'].map((n) => valOf(args, n)).filter(Boolean);
        for (const v of vals) oneShot.add(v);
        return out(`${vals.join('\n')}\n`, 78, `실패: ${vals.join(' ')}`);
      }],
    ]);
    const r = run(w);
    expect(probeLeak.length).toBeGreaterThan(20);
    expect([...oneShot].some((v) => v.startsWith('Fake-'))).toBe(true);
    expect([...oneShot].some((v) => SCRAM_RE.test(v))).toBe(true);
    expect(r.ok).toBe(false);
    const texts: Record<string, string> = { 결과: JSON.stringify(r.results), 콘솔: r.logs.join('\n'), 기록: formatCheckReport(r) as string, 참고: JSON.stringify(r.info) };
    for (const [where, text] of Object.entries(texts)) {
      expect(text.includes(probeLeak), `${where}에 권한 탐침 원문`).toBe(false);
      for (const v of oneShot) expect(text.includes(v), `${where}에 일회용 값 ${v.slice(0, 12)}`).toBe(false);
    }
    expect(formatCheckReport(r) as string).toMatch(/마운트에서 본 모드 · UID = 400 1000 · \*\*\*/);
    cleanedUp(w, r);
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
