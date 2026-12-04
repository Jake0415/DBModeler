// [T-P1-15a] 오프라인 설치 묶음(scripts/release-bundle-lib.mjs) · neodb.sh install 묶음 검증(infra/neodb.sh) 시험.
// docker · git · openssl은 가짜 실행기로(실제 docker 없이 — prod-run 하니스 방식), neodb.sh는 bash로 실제 실행하되 PATH 앞에 가짜 docker를 둔다.
// 실제 망 분리 설치 확인은 node scripts/release-install-check.mjs 실행 기록(docs/impl/test-runs/*_T-P1-15a_install-check.md)이다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BUNDLE_IMAGES, SIGN_KEY_ENV, buildBundle, bundleVersion, destructiveOps, migrationsInfo, readTarEntry, readTarIndex, saveDigests, tarHeader, toLf, writeTarDir,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../release-bundle-lib.mjs';

/* eslint-disable @typescript-eslint/no-explicit-any */
type R = { code: number; stdout: string; stderr: string };
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TAG = '0.1.0-b20261204';
const REV = 'abc1234def5678901234567890abcdef12345678';
const VERSION = `${JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version}-abc1234`;
const TOP = `neodb-${VERSION}`;
const out = (stdout = '', code = 0, stderr = ''): R => ({ code, stdout, stderr });
const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const fwd = (p: string) => p.replace(/\\/g, '/');

let tmp = '';
beforeAll(() => { tmp = mkdtempSync(join(tmpdir(), 'neodb-t15a-')); });
afterAll(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });
const fresh = (name: string) => { const d = join(tmp, `${name}-${Math.random().toString(36).slice(2, 8)}`); mkdirSync(d, { recursive: true }); return d; };

/** docker save 꼴의 작은 tar(manifest.json · index.json · 설정 blob) — 다이제스트는 이름에서 만든다 */
function fakeSave(file: string, ref: string) {
  const d = fresh('save');
  const cfg = sha256(`cfg:${ref}`);
  const man = sha256(`man:${ref}`);
  mkdirSync(join(d, 'blobs/sha256'), { recursive: true });
  writeFileSync(join(d, 'blobs/sha256', cfg), '{}');
  writeFileSync(join(d, 'manifest.json'), JSON.stringify([{ Config: `blobs/sha256/${cfg}`, RepoTags: [ref], Layers: [] }]));
  writeFileSync(join(d, 'index.json'), JSON.stringify({ schemaVersion: 2, manifests: [{ digest: `sha256:${man}` }] }));
  writeTarDir(file, d, '');
  return { cfg: `sha256:${cfg}`, man: `sha256:${man}` };
}

/** 가짜 실행기 — present에 있는 이미지만 있다. calls에 부른 명령을 남긴다 */
function fakeExec({ present = ['neodb/web', 'neodb/api', 'neodb/postgres'], ids = {} as Record<string, string>, dirty = '', saveFails = '' } = {}) {
  const calls: string[][] = [];
  const exec = (cmd: string, args: string[]): R => {
    calls.push([cmd, ...args]);
    if (cmd === 'git' && args[0] === 'rev-parse') return out(args.includes('--short=7') ? 'abc1234\n' : `${REV}\n`);
    if (cmd === 'git' && args[0] === 'status') return out(dirty);
    if (cmd === 'docker' && args[0] === 'image' && args[1] === 'inspect') {
      const ref = args[2]!;
      const name = ref.split(':')[0]!;
      if (!present.includes(name)) return out('', 1, `Error: No such image: ${ref}`);
      const id = ids[name] ?? `sha256:${sha256(`man:${ref}`)}`;
      return out(JSON.stringify([{ Id: id, Os: 'linux', Architecture: 'amd64', Size: 1234, Config: { Labels: { 'org.opencontainers.image.revision': REV } } }]));
    }
    if (cmd === 'docker' && args[0] === 'save') {
      if (saveFails && args[3]!.startsWith(saveFails)) return out('', 1, 'save failed');
      fakeSave(args[2]!, args[3]!);
      return out();
    }
    if (cmd === 'openssl' && args[0] === 'dgst') { writeFileSync(args[args.indexOf('-out') + 1]!, 'SIGNATURE'); return out(); }
    return out('', 127, `가짜 실행기: 모르는 명령 ${cmd} ${args.join(' ')}`);
  };
  return { exec, calls };
}

/** tar를 폴더로 푼다(시험용 — 묶음 안 내용 확인 · 변조) */
function untar(file: string, dest: string) {
  for (const e of readTarIndex(file) as Array<{ path: string; type: string; size: number; offset: number }>) {
    const p = join(dest, e.path);
    if (e.type === '5') { mkdirSync(p, { recursive: true }); continue; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, readTarEntry(file, e));
  }
}
function make(opts: Parameters<typeof fakeExec>[0] = {}, extra: Record<string, unknown> = {}) {
  const { exec, calls } = fakeExec(opts);
  const outDir = fresh('out');
  const r = buildBundle({ exec, root: ROOT, outDir, tag: TAG, env: {}, now: new Date('2026-12-04T00:00:00Z'), ...extra });
  return { r, calls, outDir };
}

describe('[T-P1-15a] 묶음 만들기 — 내용 · 해시 · 누락 이미지 · 서명 자리', () => {
  it('[T-P1-15][I-08] 묶음 하나(neodb-<판>.tar)에 이미지 · 다이제스트 · 설치 파일 · 마이그레이션 · 시드 · 문서 · 해시 목록이 neodb-<판>/ 아래 들어간다', () => {
    const { r, outDir } = make();
    expect(r.ok).toBe(true);
    expect(r.version).toBe(VERSION);
    expect(r.file).toBe(join(outDir, `${TOP}.tar`));
    const paths = (readTarIndex(r.file) as Array<{ path: string; type: string }>).filter((e) => e.type !== '5').map((e) => e.path);
    expect(paths.every((p) => p.startsWith(`${TOP}/`))).toBe(true);
    const rel = paths.map((p) => p.slice(TOP.length + 1));
    for (const f of [`images/neodb-web_${TAG}.tar`, `images/neodb-api_${TAG}.tar`, `images/neodb-postgres_${TAG}.tar`, 'images/DIGESTS',
      'install/compose.prod.yml', 'install/neodb.sh', 'install/.env.example', 'install/nginx/nginx.conf', 'install/postgres/postgresql.conf',
      'tools/scripts/prod-secrets.mjs', 'tools/scripts/prod-lib.mjs', 'tools/scripts/prod-run-lib.mjs', 'tools/scripts/prod-edge-lib.mjs',
      'db/migrations/0000_last_oracle.sql', 'db/migrations/meta/_journal.json', 'db/rollback/0001-down.sql', 'db/seed/seed.ts',
      'docs/INSTALL.md', 'docs/NOTICE.md', 'docs/RELEASE.md', 'release-manifest.json', 'SHA256SUMS', 'SIGNATURE-NONE.txt']) expect(rel).toContain(f);
    // 시험 계정 시드 · 저장소 비밀(.env)은 넣지 않는다
    expect(rel.some((p) => /seed-test|(^|\/)\.env$/.test(p))).toBe(false);
    // 묶음 옆 전체 해시 파일 · 만들던 폴더는 지운다
    expect(readFileSync(`${r.file}.sha256`, 'utf8')).toBe(`${sha256(readFileSync(r.file))}  ${TOP}.tar\n`);
    expect(readdirSync(outDir).sort()).toEqual([`${TOP}.tar`, `${TOP}.tar.sha256`]);
    // 명세 · DIGESTS: 이미지별 설정 · 매니페스트 다이제스트
    const dest = fresh('x');
    untar(r.file, dest);
    const m = JSON.parse(readFileSync(join(dest, TOP, 'release-manifest.json'), 'utf8'));
    expect(m.images.map((i: any) => i.ref)).toEqual(['web', 'api', 'postgres'].map((n) => `neodb/${n}:${TAG}`));
    for (const i of m.images) expect(i.configDigest).toBe(`sha256:${sha256(`cfg:${i.ref}`)}`);
    const digests = readFileSync(join(dest, TOP, 'images/DIGESTS'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    expect(digests).toEqual(m.images.map((i: any) => `${i.ref} ${i.configDigest} ${i.manifestDigest} ${i.file}`));
    expect(m.lockfile.sha256).toBe(sha256(readFileSync(join(ROOT, 'package-lock.json'))));
    expect(m.revision).toBe(REV);
  });

  it('[T-P1-15][I-08] SHA256SUMS는 묶음 안 모든 파일(자기 자신 제외)의 해시이고 실제 내용과 맞는다', () => {
    const { r } = make();
    const dest = fresh('x');
    untar(r.file, dest);
    const base = join(dest, TOP);
    const lines = readFileSync(join(base, 'SHA256SUMS'), 'utf8').trim().split('\n');
    expect(lines).toHaveLength(r.sums.length);
    const listed = lines.map((l) => { const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(l)!; expect(sha256(readFileSync(join(base, m[2]!)))).toBe(m[1]); return m[2]; });
    const all: string[] = [];
    const walk = (d: string, rel: string) => { for (const n of readdirSync(d, { withFileTypes: true })) { const p = rel ? `${rel}/${n.name}` : n.name; if (n.isDirectory()) walk(join(d, n.name), p); else all.push(p); } };
    walk(base, '');
    expect(listed.sort()).toEqual(all.filter((p) => p !== 'SHA256SUMS').sort());
  });

  it('[T-P1-15][I-08] 아직 없는 이미지(erd-collab · job-worker · backup)는 ‘없음 — … 뒤’로 적고 묶음은 만든다 · 렌더러는 ‘렌더러 작업 뒤’', () => {
    const { r } = make();
    expect(r.ok).toBe(true);
    const missing = r.manifest.missingImages;
    expect(missing.map((x: any) => x.name)).toEqual(['neodb/erd-collab', 'neodb/job-worker', 'neodb/backup']);
    for (const x of missing) expect(x.status).toMatch(/^없음 — .+ 뒤$/);
    expect(r.manifest.renderer.status).toBe('렌더러 작업 뒤');
    const dest = fresh('x');
    untar(r.file, dest);
    const doc = readFileSync(join(dest, TOP, 'docs/RELEASE.md'), 'utf8');
    expect(doc).toContain('| `neodb/job-worker` | 없음 — job-worker 작업(T-P2-200) 뒤 |');
    expect(doc).toContain('렌더러(Chromium · 한글 글꼴): 렌더러 작업 뒤');
    expect(BUNDLE_IMAGES.filter((i: any) => i.required).map((i: any) => i.name)).toEqual(['neodb/web', 'neodb/api', 'neodb/postgres']);
  });

  it('[T-P1-15][I-08] 필수 이미지가 없거나 save가 실패하거나 목록(images.json)의 이미지 ID와 다르면 실패하고 묶음 · 만들던 폴더를 남기지 않는다', () => {
    const a = make({ present: ['neodb/web', 'neodb/api'] });
    expect(a.r.ok).toBe(false);
    expect(a.r.problems.join('\n')).toContain(`neodb/postgres:${TAG}: 이미지가 없습니다`);
    expect(readdirSync(a.outDir)).toEqual([]);
    const b = make({ saveFails: 'neodb/api' });
    expect(b.r.ok).toBe(false);
    expect(b.r.problems.join('\n')).toMatch(/neodb\/api:.*docker save 실패/);
    expect(readdirSync(b.outDir)).toEqual([]);
    const c = make({}, { imagesList: { tag: TAG, images: [{ name: 'neodb/api', id: 'sha256:other' }], sbom: [] } });
    expect(c.r.ok).toBe(false);
    expect(c.r.problems.join('\n')).toContain('이미지 ID가 목록(images.json)과 다릅니다');
  });

  it('[T-P1-15][I-08] 서명 자리 — 키가 없으면 ‘서명 없음’(SIGNATURE-NONE.txt) · NEODB_SIGN_KEY를 주면 openssl로 SHA256SUMS에 서명 · 없는 키 경로는 실패', () => {
    const none = make();
    expect(none.r.manifest.signature.status).toBe('unsigned');
    expect(none.r.manifest.signature.reason).toContain('D-8');
    expect(none.calls.some((c) => c[0] === 'openssl')).toBe(false);
    const key = join(fresh('key'), 'sign.pem');
    writeFileSync(key, 'not-a-real-key');
    const signed = make({}, { env: { [SIGN_KEY_ENV]: key } });
    expect(signed.r.ok).toBe(true);
    expect(signed.r.manifest.signature.status).toBe('signed');
    const call = signed.calls.find((c) => c[0] === 'openssl')!;
    expect(call.slice(1, 5)).toEqual(['dgst', '-sha256', '-sign', key]);
    expect(call.at(-1)).toMatch(/SHA256SUMS$/);
    const paths = (readTarIndex(signed.r.file) as Array<{ path: string }>).map((e) => e.path);
    expect(paths).toContain(`${TOP}/SHA256SUMS.sig`);
    expect(paths).not.toContain(`${TOP}/SIGNATURE-NONE.txt`);
    // 서명 파일은 해시 목록 밖(서명이 목록을 덮는다)
    expect(signed.r.sums.some((l: string) => l.endsWith('SHA256SUMS.sig'))).toBe(false);
    expect(() => make({}, { env: { [SIGN_KEY_ENV]: join(tmp, 'no-such-key.pem') } })).toThrow(/키 파일이 없습니다/);
  });

  it('[T-P1-15][I-08] 판 = package.json 판 + 짧은 커밋(수정 중이면 -dirty와 경고) · 글 파일은 CRLF 체크아웃이어도 LF로 넣는다', () => {
    expect(bundleVersion('0.1.0', 'abc1234', false)).toBe('0.1.0-abc1234');
    expect(bundleVersion('1.2.3', 'abc1234', true)).toBe('1.2.3-abc1234-dirty');
    expect(() => bundleVersion('latest', 'abc1234', false)).toThrow();
    const d = make({ dirty: ' M infra/neodb.sh\n' });
    expect(d.r.version).toBe(`${VERSION}-dirty`);
    expect(d.r.warnings.join('\n')).toContain('-dirty');
    expect(toLf(Buffer.from('#!/bin/sh\r\necho 1\r\n')).toString()).toBe('#!/bin/sh\necho 1\n');
    const dest = fresh('x');
    untar(make().r.file, dest);
    for (const f of ['install/neodb.sh', 'install/compose.prod.yml', 'install/nginx/nginx.conf', 'install/postgres/postgresql.conf', 'install/.env.example']) {
      expect(readFileSync(join(dest, TOP, f)).includes(0x0d), f).toBe(false);
    }
  });
});

describe('[T-P1-15a] 마이그레이션 · tar 도구', () => {
  it('[T-P1-15][I-08] 되돌릴 수 없는 변경 표시 — 데이터를 잃는 문만(주석 · 이름 바꾸기 · 권한은 아님)', () => {
    expect(destructiveOps('DROP TABLE a; TRUNCATE b; ALTER TABLE c ALTER COLUMN d TYPE int; DELETE FROM e;')).toEqual(['DROP TABLE', 'TRUNCATE', 'DELETE FROM', 'ALTER COLUMN … TYPE']);
    expect(destructiveOps('ALTER TABLE x DROP COLUMN y')).toEqual(['DROP COLUMN']);
    expect(destructiveOps('-- DROP TABLE a\n/* TRUNCATE b */ ALTER TABLE a RENAME TO b; REVOKE ALL ON a FROM b; DROP FUNCTION f();')).toEqual([]);
    const ms = migrationsInfo(ROOT);
    expect(ms.map((m: any) => m.tag)).toEqual(JSON.parse(readFileSync(join(ROOT, 'packages/db/migrations/meta/_journal.json'), 'utf8')).entries.map((e: any) => e.tag));
    for (const m of ms) expect(m.sha256).toBe(sha256(toLf(readFileSync(join(ROOT, 'packages/db/migrations', `${m.tag}.sql`)))));
    expect(ms.find((m: any) => m.tag.startsWith('0001'))!.rollback).toBe('db/rollback/0001-down.sql');
  });

  it('[T-P1-15][I-08] ustar 쓰기 · 읽기 — 긴 경로(prefix) · docker save의 다이제스트 두 가지', () => {
    const d = fresh('tar');
    const long = `${'a'.repeat(60)}/${'b'.repeat(60)}/c.txt`;
    mkdirSync(join(d, dirname(long)), { recursive: true });
    writeFileSync(join(d, long), 'hello');
    const f = join(fresh('t'), 'x.tar');
    writeTarDir(f, d, 'top');
    const e = (readTarIndex(f) as Array<{ path: string; size: number; offset: number; type: string }>).find((x) => x.path === `top/${long}`)!;
    expect(readTarEntry(f, e).toString()).toBe('hello');
    expect(tarHeader({ path: 'x' }).subarray(257, 262).toString()).toBe('ustar');
    const s = join(fresh('s'), 's.tar');
    const want = fakeSave(s, `neodb/web:${TAG}`);
    expect(saveDigests(s)).toEqual({ configDigest: want.cfg, manifestDigest: want.man, repoTags: [`neodb/web:${TAG}`] });
  });
});

// ─────────────────────────────── neodb.sh install — 묶음 검증 실패 경로 ───────────────────────────────

/** bash — 윈도우는 Git Bash(System32의 WSL bash가 먼저 잡히지 않게 git 위치에서 찾는다), 그 밖은 PATH의 bash */
function findBash(): string {
  if (process.env.NEODB_TEST_BASH) return process.env.NEODB_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const ex = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  // <Git>/mingw64/libexec/git-core → <Git>/bin/bash.exe
  const cand = join(ex, '..', '..', '..', 'bin', 'bash.exe');
  if (!existsSync(cand)) throw new Error(`Git Bash를 찾지 못했습니다(${cand}) — NEODB_TEST_BASH로 지정`);
  return cand;
}
const BASH = findBash();

// bash 실행마다 묶음을 풀고 해시를 다시 계산한다 — 전체 시험이 함께 돌 때(윈도우 Git Bash) 기본 5초를 넘을 수 있어 넉넉히 준다
describe('[T-P1-15a] neodb.sh install — 묶음 검증(어긋나면 아무것도 하지 않고 종료 3)', { timeout: 60_000 }, () => {
  let good = '';
  let work = '';
  beforeAll(() => {
    good = make().r.file;
    work = fresh('sh');
    mkdirSync(join(work, 'bin'));
    // 가짜 docker — 불리면 기록하고 실패한다(검증 단계에서는 한 번도 불리면 안 된다)
    writeFileSync(join(work, 'bin', 'docker'), '#!/bin/sh\necho "$*" >> "$DOCKER_LOG"\nexit 1\n', { mode: 0o755 });
  });
  /** 묶음을 풀어 바꾼 뒤 다시 싼다 */
  const tampered = (change: (base: string) => void) => {
    const d = fresh('t');
    untar(good, d);
    change(join(d, TOP));
    const f = join(fresh('b'), `${TOP}.tar`);
    writeTarDir(f, join(d, TOP), TOP);
    return f;
  };
  const run = (args: string[], env: Record<string, string> = {}) => {
    const id = Math.random().toString(36).slice(2, 8);
    const home = join(work, `home-${id}`);
    const tmpd = join(work, `tmp-${id}`);
    mkdirSync(tmpd);
    const log = join(work, `docker-${id}.log`);
    const r = spawnSync(BASH, [fwd(join(ROOT, 'infra/neodb.sh')), ...args.map(fwd)], {
      encoding: 'utf8', env: { ...process.env, PATH: `${join(work, 'bin')}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`, NEODB_HOME: fwd(home), TMPDIR: fwd(tmpd), DOCKER_LOG: fwd(log), ...env },
    });
    return { code: r.status, out: r.stdout, err: r.stderr, docker: existsSync(log) ? readFileSync(log, 'utf8') : '', homeMade: existsSync(home), leftovers: readdirSync(tmpd) };
  };
  const rejected = (r: ReturnType<typeof run>, msg: RegExp) => {
    expect(r.err).toMatch(msg);
    expect(r.code).toBe(3);
    expect(r.docker).toBe('');
    expect(r.homeMade).toBe(false);
    expect(r.leftovers).toEqual([]);
  };

  it('[T-P1-15][I-05] 정상 묶음은 검증을 통과해 다음 단계(docker 사전 점검)로 간다 — 가짜 docker가 실패해 종료 1', () => {
    const r = run(['install', good]);
    expect(r.out).toMatch(new RegExp(`묶음 검증 통과: ${TOP} · 해시 \\d+개 · 서명 없음`));
    expect(r.code).toBe(1);
    expect(r.err).toContain('docker를 쓸 수 없습니다');
    expect(r.docker).toBe('version\n');
    expect(r.homeMade).toBe(false);
    expect(r.leftovers).toEqual([]);
  });

  it('[T-P1-15][I-05] 파일 한 바이트를 바꾼 묶음 → 종료 3 · docker를 부르지 않고 설치 폴더 · 임시 폴더를 남기지 않는다', () => {
    rejected(run(['install', tampered((b) => writeFileSync(join(b, 'install/compose.prod.yml'), '#', { flag: 'a' }))]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 해시 목록 한 줄을 바꾼 묶음 → 종료 3', () => {
    rejected(run(['install', tampered((b) => {
      const p = join(b, 'SHA256SUMS');
      writeFileSync(p, readFileSync(p, 'utf8').replace(/^([0-9a-f])(\S+ {2}install\/neodb\.sh)$/m, (_m, c: string, rest: string) => `${c === '0' ? '1' : '0'}${rest}`));
    })]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 해시 목록에 없는 파일이 끼어든 묶음 · 이미지 tar가 빠진 묶음 → 종료 3', () => {
    rejected(run(['install', tampered((b) => writeFileSync(join(b, 'install/extra.sh'), 'echo evil\n'))]), /해시 목록에 없는 파일/);
    rejected(run(['install', tampered((b) => rmSync(join(b, `images/neodb-api_${TAG}.tar`)))]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 바깥 경로(..)가 든 tar · tar가 아닌 파일 → 종료 3', () => {
    const f = join(fresh('evil'), `${TOP}.tar`);
    const body = Buffer.from('x');
    writeFileSync(f, Buffer.concat([tarHeader({ path: `${TOP}/`, type: '5', mode: 0o755 }), tarHeader({ path: `${TOP}/../evil.txt`, size: 1 }), body, Buffer.alloc(511), Buffer.alloc(1024)]));
    rejected(run(['install', f]), /허용하지 않는 경로/);
    const junk = join(fresh('junk'), 'junk.tar');
    writeFileSync(junk, 'not a tar');
    rejected(run(['install', junk]), /tar로 읽지 못했습니다|neodb-<판>이 아닙니다/);
  });

  it('[T-P1-15][I-05] 서명 — 서명 파일이 있는데 공개 키가 없거나, 서명 필수인데 서명 없는 묶음 → 종료 3', () => {
    rejected(run(['install', tampered((b) => writeFileSync(join(b, 'SHA256SUMS.sig'), 'SIG'))]), /공개 키\(NEODB_SIGN_PUBKEY\)를 주지 않았습니다/);
    rejected(run(['install', good], { NEODB_REQUIRE_SIGNATURE: '1' }), /서명 없는 묶음/);
  });

  it('[T-P1-15][I-05] 아직 없는 명령은 종료 2 · 사용법 오류는 64', () => {
    for (const c of ['upgrade', 'rollback', 'backup', 'restore']) {
      const r = run([c]);
      expect(r.code, c).toBe(2);
      expect(r.err).toContain('아직 없음');
      expect(r.docker).toBe('');
    }
    expect(run([]).code).toBe(64);
    expect(run(['install']).code).toBe(64);
    expect(run(['install', join(tmp, 'no-such.tar')]).code).toBe(64);
  });
});
