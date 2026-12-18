// [T-P1-15a] 오프라인 설치 묶음(scripts/release-bundle-lib.mjs) · neodb.sh install 묶음 검증(infra/neodb.sh) 시험.
// docker · git · openssl은 가짜 실행기로(실제 docker 없이 — prod-run 하니스 방식), neodb.sh는 bash로 실제 실행하되 PATH 앞에 가짜 docker를 둔다.
// 실제 망 분리 설치 확인은 node scripts/release-install-check.mjs 실행 기록(docs/impl/test-runs/*_T-P1-15a_install-check.md)이다.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BUNDLE_IMAGES, SIGN_KEY_ENV, buildBundle, bundleVersion, destructiveOps, migrationsInfo, readTarEntry, readTarIndex, saveDigests, sumsOf, tarHeader, toLf, writeTarDir,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../release-bundle-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { SECRET_UIDS, composeSecrets, parseSnap, sameSnap, secretOwners, snapScript } from '../release-install-check-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { APP_SECRETS } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { writeSecrets } from '../prod-run-lib.mjs';
import { killTree, spawnOpts } from './release-bundle-proc';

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
/** bash PATH 칸 — 윈도우 C:/x는 /c/x로(: 구분자와 겹치지 않게) */
const posixPath = (p: string) => (process.platform === 'win32' ? fwd(p).replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`) : p);

let tmp = '';
beforeAll(() => { tmp = mkdtempSync(join(tmpdir(), 'neodb-t15a-')); });
afterAll(() => {
  stopBash();
  if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  // 임시 폴더(묶음 수십 개 · 풀린 트리)를 윈도우에서 지우는 데 기본 훅 제한 10초를 넘을 수 있다(T-P6-702 실행 — 시험 77개 통과 뒤 정리만 시간 초과)
}, 180_000);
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
function fakeExec({ present = ['neodb/web', 'neodb/api', 'neodb/postgres', 'neodb/erd-collab', 'neodb/job-worker', 'neodb/backup'], ids = {} as Record<string, string>, dirty = '', saveFails = '' } = {}) {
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
      'install/nginx/neodb/maintenance-headers.conf', 'install/nginx/maintenance/maintenance.html',
      'tools/scripts/prod-secrets.mjs', 'tools/scripts/prod-lib.mjs', 'tools/scripts/prod-run-lib.mjs', 'tools/scripts/prod-edge-lib.mjs',
      'db/migrations/0000_last_oracle.sql', 'db/migrations/meta/_journal.json', 'db/rollback/0001-down.sql', 'db/seed/seed.ts',
      'docs/INSTALL.md', 'docs/UPGRADE.md', 'docs/NOTICE.md', 'docs/RELEASE.md', 'release-manifest.json', 'SHA256SUMS', 'SIGNATURE-NONE.txt']) expect(rel).toContain(f);
    // 시험 계정 시드 · 저장소 비밀(.env)은 넣지 않는다
    expect(rel.some((p) => /seed-test|(^|\/)\.env$/.test(p))).toBe(false);
    // 묶음 옆 전체 해시 파일 · 만들던 폴더는 지운다
    expect(readFileSync(`${r.file}.sha256`, 'utf8')).toBe(`${sha256(readFileSync(r.file))}  ${TOP}.tar\n`);
    expect(readdirSync(outDir).sort()).toEqual([`${TOP}.tar`, `${TOP}.tar.sha256`]);
    // 명세 · DIGESTS: 이미지별 설정 · 매니페스트 다이제스트
    const dest = fresh('x');
    untar(r.file, dest);
    const m = JSON.parse(readFileSync(join(dest, TOP, 'release-manifest.json'), 'utf8'));
    expect(m.images.map((i: any) => i.ref)).toEqual(['web', 'api', 'postgres', 'erd-collab', 'job-worker', 'backup'].map((n) => `neodb/${n}:${TAG}`));
    for (const f of [`images/neodb-erd-collab_${TAG}.tar`, `images/neodb-job-worker_${TAG}.tar`, `images/neodb-backup_${TAG}.tar`, 'install/backup/pgbackrest.conf']) expect(rel).toContain(f);
    for (const i of m.images) expect(i.configDigest).toBe(`sha256:${sha256(`cfg:${i.ref}`)}`);
    const digests = readFileSync(join(dest, TOP, 'images/DIGESTS'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
    expect(digests).toEqual(m.images.map((i: any) => `${i.ref} ${i.configDigest} ${i.manifestDigest} ${i.file} ${i.platform}`));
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

  it('[T-P1-15][I-08][T-P6-701][T-P6-703] 빠진 이미지 없음 — erd-collab · job-worker · backup은 필수(F-528 · F-259) · 렌더러는 job-worker 안 ‘포함’(F-1024)', () => {
    const { r } = make();
    expect(r.ok).toBe(true);
    expect(r.manifest.missingImages).toEqual([]);
    expect(r.manifest.renderer).toMatchObject({ status: '포함', image: 'neodb/job-worker' });
    expect(r.manifest.renderer.note).toMatch(/chromium[\s\S]*fonts-noto-cjk/);
    const dest = fresh('x');
    untar(r.file, dest);
    const doc = readFileSync(join(dest, TOP, 'docs/RELEASE.md'), 'utf8');
    expect(doc).toContain('렌더러(Chromium · 한글 글꼴): 포함');
    expect(BUNDLE_IMAGES.filter((i: any) => i.required).map((i: any) => i.name)).toEqual(['neodb/web', 'neodb/api', 'neodb/postgres', 'neodb/erd-collab', 'neodb/job-worker', 'neodb/backup']);
    // compose가 쓰는 이미지 = 필수 이미지(빠지면 설치 때 이미지를 찾지 못한다)
    const used = [...new Set([...readFileSync(join(ROOT, 'infra/compose.prod.yml'), 'utf8').matchAll(/^\s+image: (neodb\/[a-z-]+):/gm)].map((x) => x[1]))].sort();
    expect(used).toEqual(BUNDLE_IMAGES.filter((i: any) => i.required).map((i: any) => i.name).sort());
  });

  it('[T-P6-701][F-528] job-worker가 없으면 묶음 실패(필수)', () => {
    const a = make({ present: ['neodb/web', 'neodb/api', 'neodb/postgres', 'neodb/erd-collab'] });
    expect(a.r.ok).toBe(false);
    expect(a.r.problems.join('\n')).toContain(`neodb/job-worker:${TAG}: 이미지가 없습니다`);
    expect(readdirSync(a.outDir)).toEqual([]);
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
/** 가짜 id · stat — bash 함수로 정의해 `export -f`로 neodb.sh(bash)에 넘긴다(아래 SH_WRAP). PATH의 sh 스크립트로 두면 stat 한 번마다
 *  sh 기동 + 명령 치환 · 파이프 자식이 여럿 생겨 윈도우 Git Bash에서 한 번에 약 80ms — 신뢰 경계 검사(경로의 모든 조상 칸)가 실행마다 stat을 100번 넘게 불러
 *  release-bundle 시험 시간 대부분이 여기였다(T-P2-009). 판정 입력 · 출력은 예전 스크립트와 같다:
 *  · id — install은 root만(TP115A-07). 윈도우 · 비root 시험 기계에서 root 실행을 흉내(FAKE_UID로 비root 흉내)
 *  · stat — `stat -c '%u %a' <경로>`(링크는 따라가지 않음)만 바꾼다: 진짜 stat의 권한은 그대로, 소유 UID는 0(root 소유 흉내 — 윈도우는 소유 개념이 다르다).
 *    FAKE_OWN 줄마다 '<경로 끝>|<UID>|<권한>' — 그 경로는 그 값으로 보인다(비root 소유 · 그룹 · 기타 쓰기 · sticky 흉내 — 여러 줄이 맞으면 마지막 줄).
 *    없는 경로는 진짜 stat처럼 실패한다. `stat -c %d <경로>`(장치 번호) — FAKE_DEV 줄마다 '<경로 끝>|<장치>'면 그 값(다른 파일 시스템 흉내 — TP115A-04).
 *    다른 꼴(장치:inode 등)은 진짜 stat 그대로. 명령 치환 안(서브셸 — BASHPID ≠ $$)에서는 진짜 stat을 exec해 자식 하나를 줄인다
 *    (neodb.sh의 stat은 모두 `$(stat …)` · `$(ident …)` 꼴의 마지막 명령).
 *    시험 임시 폴더(tmp)와 그 조상은 시험이 권한을 바꾸지 않는다 — 신뢰 경계 검사가 칸마다 다시 묻는 이 고정 칸들은 시작 때 진짜 stat으로 한 번 읽어
 *    FAKE_STAT_FIXED('|<경로>|<권한>|' 이어 붙임)로 넘기고 그 값을 낸다(출력은 진짜 stat과 같음 — fixedStat()).
 *  실제 소유 · 권한(chown · chmod)으로 같은 판정을 하는 것은 망 분리 확인(release-install-check.mjs — root로 도는 리눅스)이 본다 */
const FAKE_FNS = [
  'id() { if [ "$1" = -u ]; then echo "${FAKE_UID:-0}"; else /usr/bin/id "$@"; fi; }',
  'stat() {',
  '  local _fm=\'\' _fk _fu _fa',
  '  if [ "$1" = -c ] && [ "$2" = \'%u %a\' ] && [ $# -eq 3 ]; then',
  // FAKE_STAT_LOG — 신뢰 경계 검사가 본 경로를 한 줄씩 남긴다(F-337 — 같은 실행 안 캐시 확인)
  '    [ -z "${FAKE_STAT_LOG:-}" ] || printf \'%s\\n\' "$3" >> "$FAKE_STAT_LOG"',
  '    if [ -n "${FAKE_OWN:-}" ]; then',
  '      while IFS=\'|\' read -r _fk _fu _fa; do [ -n "$_fk" ] || continue; case "$3" in *"/$_fk") _fm="$_fu $_fa" ;; esac; done <<< "$FAKE_OWN"',
  '      if [ -n "$_fm" ]; then /usr/bin/stat -c %u "$3" > /dev/null || return 1; echo "$_fm"; return 0; fi',
  '    fi',
  // 시험 임시 폴더의 고정 조상(/ · /c · … · neodb-t15a-*)은 시험 시작 때 한 번 읽은 진짜 권한(FAKE_STAT_FIXED)으로 — 자식 프로세스 없이
  '    case "${FAKE_STAT_FIXED:-}" in *"|$3|"*) _fm=${FAKE_STAT_FIXED#*"|$3|"}; echo "0 ${_fm%%"|"*}"; return 0 ;; esac',
  '    [ "$BASHPID" = "$$" ] || exec /usr/bin/stat -c \'0 %a\' "$3"',
  '    /usr/bin/stat -c \'0 %a\' "$3"; return',
  '  fi',
  '  if [ "$1" = -c ] && [ "$2" = \'%d\' ] && [ $# -eq 3 ] && [ -n "${FAKE_DEV:-}" ]; then',
  '    while IFS=\'|\' read -r _fk _fu; do [ -n "$_fk" ] || continue; case "$3" in *"/$_fk") _fm=$_fu ;; esac; done <<< "$FAKE_DEV"',
  '    if [ -n "$_fm" ]; then echo "$_fm"; return 0; fi',
  '  fi',
  // 링크를 따라간 장치(-L -c %d — F-261): FAKE_DEV는 따라간 실제 경로로 맞춘다(링크 자체 이름으로는 맞지 않음)
  '  if [ "$1" = -L ] && [ "$2" = -c ] && [ "$3" = \'%d\' ] && [ $# -eq 4 ] && [ -n "${FAKE_DEV:-}" ]; then',
  '    local _fr; _fr=$(readlink -f -- "$4")',
  '    while IFS=\'|\' read -r _fk _fu; do [ -n "$_fk" ] || continue; case "$_fr" in *"/$_fk") _fm=$_fu ;; esac; done <<< "$FAKE_DEV"',
  '    if [ -n "$_fm" ]; then echo "$_fm"; return 0; fi',
  '  fi',
  '  [ "$BASHPID" = "$$" ] || exec /usr/bin/stat "$@"',
  '  /usr/bin/stat "$@"',
  '}',
  'export -f id stat',
  '',
].join('\n');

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
/** 가짜 docker의 tar가 GNU tar인지 — 한 번만 구해 FAKE_TAR_GNU로 넘긴다 */
const TAR_GNU = /GNU tar/.test(spawnSync(BASH, ['-c', 'tar --version'], { encoding: 'utf8' }).stdout ?? '') ? '1' : '0';

/** neodb.sh 실행 감싸개 — Git Bash 래퍼는 PATH 앞에 /usr/bin을 붙인다: 가짜 docker · curl 등이 가려지지 않게 bash 안에서 PATH 앞에 다시 두고,
 *  가짜 id · stat 함수(FAKE_FNS)를 정의 · export한 뒤 neodb.sh를 bash로 실행한다 */
const SH_WRAP = ['-c', `export PATH="$NEODB_TEST_BINS:$PATH"; [ -z "\${NEODB_TEST_UMASK:-}" ] || umask "$NEODB_TEST_UMASK"; ${FAKE_FNS}exec bash "$@"`, 'bash'];
let fixedStatMemo = '';
/** tmp와 그 조상(posix 경로)의 진짜 권한 — '|<경로>|<권한>|' 이어 붙임(FAKE_FNS의 stat이 쓴다) */
function fixedStat(): string {
  if (fixedStatMemo) return fixedStatMemo;
  const parts = posixPath(tmp).split('/').filter(Boolean);
  const paths = ['/', ...parts.map((_p, i) => `/${parts.slice(0, i + 1).join('/')}`)];
  const r = spawnSync(BASH, ['-c', 'for p; do printf "|%s|%s" "$p" "$(/usr/bin/stat -c %a "$p")" || exit 1; done; printf "|"', 'x', ...paths], { encoding: 'utf8' });
  if (r.status !== 0 || r.stdout.split('|').length !== paths.length * 2 + 2) throw new Error(`고정 조상 stat 실패: ${r.stderr}`);
  fixedStatMemo = r.stdout;
  return fixedStatMemo;
}
/** 동시에 도는 bash 수 — 시험은 describe.concurrent로 함께 돌고, 각 시험의 서로 독립인 실행도 함께 낸다(T-P2-009).
 *  윈도우 Git Bash의 fork는 CPU를 많이 써서 코어 수보다 많이 띄우면 오히려 느려진다 — NEODB_TEST_BASH_JOBS로 바꿀 수 있다 */
const BASH_JOBS = Math.max(1, Number(process.env.NEODB_TEST_BASH_JOBS) || Math.min(8, Math.max(2, cpus().length - 2)));
let bashBusy = 0;
const bashWaiters: Array<() => void> = [];
/** 실행 중인 bash — 정리(stopBash)에서 끝낸다 */
const bashKids = new Set<ChildProcess>();
let bashAborted = false;
/** 실행 슬롯을 얻은 뒤 · 실행 전(onStart) 시점부터 ms를 잰다 — 구조 타이머처럼 실행 시간과 같은 시점에 시작해야 하는 일은 onStart에서 띄운다(TP2009-01).
 *  spawnSync 대신 — 결과(종료 코드 · 출력)는 같고, 기다리는 동안 다른 시험의 실행이 돈다. ms = 대기열을 뺀 실행 자체 시간 */
async function bashRun(args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; onStart?: () => void }): Promise<{ status: number | null; stdout: string; stderr: string; ms: number }> {
  while (bashBusy >= BASH_JOBS && !bashAborted) await new Promise<void>((res) => bashWaiters.push(res));
  if (bashAborted) throw new Error('시험 정리 중 — 대기하던 bash 실행을 취소했다');
  bashBusy++;
  const t0 = Date.now();
  try {
    o.onStart?.();
    return await new Promise((res, rej) => {
      const p = spawn(BASH, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'], ...spawnOpts(process.platform) });
      bashKids.add(p);
      let stdout = '';
      let stderr = '';
      p.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
      p.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
      p.on('error', (e) => { bashKids.delete(p); rej(e); });
      p.on('close', (status) => { bashKids.delete(p); res({ status, stdout, stderr, ms: Date.now() - t0 }); });
    });
  } finally {
    bashBusy--;
    bashWaiters.shift()?.();
  }
}
/** 정리(TP2009-02) — 시간 초과 · Promise.all 한 분기 실패 뒤 남은 실행이 임시 폴더 삭제와 겹치지 않게: 대기 작업은 취소하고 실행 중 자식(과 그 자손)은 끝낸다 */
function stopBash(): void {
  bashAborted = true;
  for (const w of bashWaiters.splice(0)) w();
  // 이미 끝난 자식은 건너뛴다(F-336 — PID 재사용) · 비Windows는 프로세스 그룹째(F-335 — 자손까지)
  for (const p of bashKids) killTree(p, { platform: process.platform });
  bashKids.clear();
}

// bash 실행마다 묶음을 풀고 해시를 다시 계산한다 — 전체 시험이 함께 돌 때(윈도우 Git Bash) 기본 5초를 넘을 수 있어 넉넉히 준다
describe.concurrent('[T-P1-15a] neodb.sh install — 묶음 검증(어긋나면 아무것도 하지 않고 종료 3)', { timeout: 900_000 }, () => {
  let good = '';
  let work = '';
  beforeAll(() => {
    good = make().r.file;
    work = fresh('sh');
    mkdirSync(join(work, 'bin'));
    // 가짜 docker — 불리면 기록하고 실패한다(검증 단계에서는 한 번도 불리면 안 된다)
    writeFileSync(join(work, 'bin', 'docker'), '#!/bin/sh\necho "$*" >> "$DOCKER_LOG"\nexit 1\n', { mode: 0o755 });
    // root로 설치하는 흉내(TP115A-07 신뢰 경계) — 가짜 id · stat 함수(FAKE_FNS — SH_WRAP이 넘긴다)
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
  const run = async (args: string[], env: Record<string, string> = {}) => {
    const id = Math.random().toString(36).slice(2, 8);
    const home = join(work, `home-${id}`);
    const tmpd = join(work, `tmp-${id}`);
    mkdirSync(tmpd);
    const log = join(work, `docker-${id}.log`);
    // Git Bash 래퍼는 PATH 앞에 /usr/bin을 붙인다 — 가짜 id · stat이 가려지지 않게 bash 안에서 다시 앞에 둔다
    const r = await bashRun([...SH_WRAP, fwd(join(ROOT, 'infra/neodb.sh')), ...args.map(posixPath)], {
      encoding: 'utf8', cwd: work, env: { ...process.env, FAKE_STAT_FIXED: fixedStat(), NEODB_TEST_BINS: posixPath(join(work, 'bin')), NEODB_HOME: posixPath(home), TMPDIR: posixPath(tmpd), DOCKER_LOG: fwd(log), ...env },
    });
    return { code: r.status, out: r.stdout, err: r.stderr, docker: existsSync(log) ? readFileSync(log, 'utf8') : '', homeMade: existsSync(home), leftovers: readdirSync(tmpd) };
  };
  const rejected = (r: Awaited<ReturnType<typeof run>>, msg: RegExp) => {
    expect(r.err).toMatch(msg);
    expect(r.code).toBe(3);
    expect(r.docker).toBe('');
    expect(r.homeMade).toBe(false);
    expect(r.leftovers).toEqual([]);
  };

  it('[T-P1-15][I-05] 정상 묶음은 검증을 통과해 다음 단계(docker 사전 점검)로 간다 — 가짜 docker가 실패해 종료 1', async () => {
    const r = await run(['install', good]);
    expect(r.out).toMatch(new RegExp(`묶음 검증 통과: ${TOP} · 해시 \\d+개 · 서명 없음`));
    expect(r.code).toBe(1);
    expect(r.err).toContain('docker를 쓸 수 없습니다');
    expect(r.docker).toBe('version\n');
    expect(r.homeMade).toBe(false);
    expect(r.leftovers).toEqual([]);
  });

  it('[T-P1-15][I-05] 파일 한 바이트를 바꾼 묶음 → 종료 3 · docker를 부르지 않고 설치 폴더 · 임시 폴더를 남기지 않는다', async () => {
    rejected(await run(['install', tampered((b) => writeFileSync(join(b, 'install/compose.prod.yml'), '#', { flag: 'a' }))]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 해시 목록 한 줄을 바꾼 묶음 → 종료 3', async () => {
    rejected(await run(['install', tampered((b) => {
      const p = join(b, 'SHA256SUMS');
      writeFileSync(p, readFileSync(p, 'utf8').replace(/^([0-9a-f])(\S+ {2}install\/neodb\.sh)$/m, (_m, c: string, rest: string) => `${c === '0' ? '1' : '0'}${rest}`));
    })]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 해시 목록에 없는 파일이 끼어든 묶음 · 이미지 tar가 빠진 묶음 → 종료 3', async () => {
    rejected(await run(['install', tampered((b) => writeFileSync(join(b, 'install/extra.sh'), 'echo evil\n'))]), /해시 목록에 없는 파일/);
    rejected(await run(['install', tampered((b) => rmSync(join(b, `images/neodb-api_${TAG}.tar`)))]), /SHA-256 해시가 맞지 않습니다/);
  });

  it('[T-P1-15][I-05] 바깥 경로(..)가 든 tar · tar가 아닌 파일 → 종료 3', async () => {
    const f = join(fresh('evil'), `${TOP}.tar`);
    const body = Buffer.from('x');
    writeFileSync(f, Buffer.concat([tarHeader({ path: `${TOP}/`, type: '5', mode: 0o755 }), tarHeader({ path: `${TOP}/../evil.txt`, size: 1 }), body, Buffer.alloc(511), Buffer.alloc(1024)]));
    rejected(await run(['install', f]), /허용하지 않는 경로/);
    const junk = join(fresh('junk'), 'junk.tar');
    writeFileSync(junk, 'not a tar');
    rejected(await run(['install', junk]), /tar로 읽지 못했습니다|neodb-<판>이 아닙니다/);
  });

  it('[T-P1-15][I-05] 서명 — 서명 파일이 있는데 공개 키가 없거나, 서명 필수인데 서명 없는 묶음 → 종료 3', async () => {
    rejected(await run(['install', tampered((b) => writeFileSync(join(b, 'SHA256SUMS.sig'), 'SIG'))]), /공개 키\(--pubkey 또는 NEODB_SIGN_PUBKEY\)를 주지 않았습니다/);
    rejected(await run(['install', good], { NEODB_REQUIRE_SIGNATURE: '1' }), /서명 없는 묶음/);
  });

  it('[T-P1-15][I-05] 아직 없는 명령은 종료 2 · 사용법 오류는 64', async () => {
    // backup · restore는 T-P6-703에서 생김 — 인자 없는 restore는 사용법 오류(64)
    expect((await run(['restore'])).code).toBe(64);
    await Promise.all((['upgrade', 'rollback', 'status']).map(async (c) => {
      const r = await run([c]);
      expect(r.code, c).toBe(2);
      expect(r.err).toContain('아직 없음');
      expect(r.docker).toBe('');
    }));
    expect((await run([])).code).toBe(64);
    expect((await run(['install'])).code).toBe(64);
    expect((await run(['install', join(tmp, 'no-such.tar')])).code).toBe(64);
  });
});

// ───────────────────── neodb.sh install — 수정 1(TP115A-01 ~ 07): 항목 유형 · 이미지 대응 · 게시 주소 · 설치 홈 · 서명 인자 · TLS 사본 ─────────────────────

/**
 * 가짜 docker(sh) — 상태를 FAKE_STATE 폴더에 둔다. load는 tar의 manifest.json(Config · RepoTags)을 읽어 태그 → 설정 다이제스트를 적고,
 * image inspect는 그 표를 읽는다. compose config --images는 -f로 받은 compose 파일의 image: 줄을 NEODB_VERSION으로 채운다(실제 compose 계산과 같은 입력).
 * 불린 명령은 모두 DOCKER_LOG에 남긴다. FAKE_RETAG="<참조> <ID>" — 불러올 때마다 그 참조를 다른 ID로 바꿔 놓는다(엔진 쪽 태그 바꿔치기 흉내).
 * compose config는 deploy.replicas도 낸다(서비스별 기대 개수). FAKE_PS_SED — compose ps 결과에 적용할 sed(복제본 빠짐 · 멈춤 흉내).
 */
const FAKE_DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
S=$FAKE_STATE
P=\${COMPOSE_PROJECT_NAME:-neodb}
# 자식 프로세스를 줄인다(윈도우 Git Bash는 프로세스 하나에 약 70ms — T-P2-009): GNU tar 여부는 시험이 한 번 구해 FAKE_TAR_GNU로 넘기고, 표 찾기 · manifest 읽기는 셸 내장으로
if [ -z "\${FAKE_TAR_GNU:-}" ]; then if tar --version 2>/dev/null | grep -q 'GNU tar'; then FAKE_TAR_GNU=1; else FAKE_TAR_GNU=0; fi; fi
tarx() { if [ "$FAKE_TAR_GNU" = 1 ]; then tar --force-local -xOf "$@"; else tar -xOf "$@"; fi; }
# FOUND = 표($S/images)에서 첫 칸이 $1인 마지막 줄의 둘째 칸(없으면 빈 값)
lookup() { FOUND=; [ -f "$S/images" ] || return 0; while read -r a b _r; do [ "$a" != "$1" ] || FOUND=$b; done < "$S/images"; }
case "$1" in
  # FAKE_ON_VERSION — 사전 점검 첫 docker 호출 때(설치 홈을 만들기 전) 실행할 sh 명령(그 사이 다른 사용자가 경로를 만드는 경우 흉내)
  version) [ -z "\${FAKE_ON_VERSION:-}" ] || sh -c "$FAKE_ON_VERSION"; [ "\${FAKE_DOCKER_OK:-1}" = 1 ] || exit 1 ;;
  ps) printf '%s' "\${FAKE_EXISTING:-}" ;;
  load)
    m=$(tarx "$3" manifest.json) || exit 1
    # manifest.json 꼴 [{"Config":"blobs/sha256/<hex>","RepoTags":["<참조>",…],…}] — 설정 다이제스트 · 태그 목록
    cfg=; case "$m" in *'"Config":"blobs/sha256/'*) cfg=\${m#*'"Config":"blobs/sha256/'}; cfg=\${cfg%%'"'*} ;; esac
    tags=; case "$m" in *'"RepoTags":['*) tags=\${m#*'"RepoTags":['}; tags=\${tags%%']'*} ;; esac
    o=$IFS; IFS=' ,'; for t in $tags; do t=\${t#'"'}; t=\${t%'"'}; echo "$t sha256:$cfg" >> "$S/images"; done; IFS=$o
    [ -z "\${FAKE_RETAG:-}" ] || echo "$FAKE_RETAG" >> "$S/images"
    # FAKE_ON_LOAD — 불러오는 동안(사전 점검 뒤) 실행할 sh 명령(설치 중 경로가 바뀌는 경우 흉내)
    [ -z "\${FAKE_ON_LOAD:-}" ] || sh -c "$FAKE_ON_LOAD" ;;
  image)
    lookup "$5"; id=$FOUND; [ -n "$id" ] || exit 1; echo "$id \${FAKE_PLATFORM:-linux/amd64}" ;;
  inspect)
    case "$3" in
      # FAKE_EXIT="<컨테이너 이름 끝> <코드>" — 그 일회성 컨테이너의 종료 코드(실패 종료 흉내)
      *ExitCode*) e=\${FAKE_EXIT:-}; case "$4" in *"\${e%% *}") [ -n "$e" ] && echo "\${e#* }" || echo 0 ;; *) echo 0 ;; esac ;;
      *Image*) case "$4" in *-postgres) n=postgres ;; *-web) n=web ;; *-erd-collab) n=erd-collab ;; *-job-worker|*-worker-install) n=job-worker ;; *-backup) n=backup ;; *) n=api ;; esac
        # FAKE_SWAP="<서비스> <다른 서비스>" — 그 서비스 컨테이너가 다른 서비스의 이미지로 떠 있다(서비스 간 바꿔치기 흉내)
        [ -z "\${FAKE_SWAP:-}" ] || [ "$n" != "\${FAKE_SWAP%% *}" ] || n=\${FAKE_SWAP#* }
        if [ -f "$S/images" ]; then i=; while read -r a b _r; do case "$a" in "neodb/$n:"*) i=$b ;; esac; done < "$S/images"; echo "$i"; fi ;;
    esac ;;
  run) echo "  neodb-secret-db-app 새로 만듦" ;;
  exec) case "$*" in *readyz*) echo 200 ;; esac ;;
  compose)
    shift; f=
    while :; do case "$1" in -p|--env-file) shift 2 ;; -f) f=$2; shift 2 ;; *) break ;; esac; done
    case "$1" in
      config) if [ "\${2:-}" = --images ]; then sed -n 's/^ *image: *//p' "$f" | sed "s/\\\${NEODB_VERSION[^}]*}/$NEODB_VERSION/" | sort -u
        else printf 'services:\\n'; awk '/^[^ ]/ {s=$0} s=="services:" && (/^  [^ ]/ || /^    image: / || /^    deploy:/ || /^      replicas: /)' "$f" | sed "s/\\\${NEODB_VERSION[^}]*}/$NEODB_VERSION/"; fi ;;
      up) : > "$S/up" ;;
      # 운영 역할 확인(TP6G7E-RR1-01 — 표준 입력 SQL)은 정상 판정을 낸다. 역할 맞춤(10-roles.sql)은 출력 없음
      exec) case "$*" in *10-roles.sql*) ;; *) cat >/dev/null; printf 'OK\\nREAD_OK\\n' ;; esac ;;
      ps) [ -f "$S/up" ] && printf '%s\\n' "postgres $P-postgres running healthy" "db-migrate $P-db-migrate exited " "backup $P-backup exited " "api $P-api-1 running healthy" "api $P-api-2 running healthy" "erd-collab $P-erd-collab running healthy" "worker-install $P-worker-install exited " "job-worker $P-job-worker running healthy" "web $P-web running healthy" | sed "\${FAKE_PS_SED:-}" ;;
      port) echo "\${FAKE_PORT:-0.0.0.0:443}" ;;
    esac ;;
esac
exit 0
`;
const FAKE_CURL = '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$CURL_LOG"\nprintf 200\n';
/** 가짜 cp — FAKE_CP_FAIL이 든 인자면 실패(디스크 가득 · 권한 오류 흉내), 아니면 진짜 cp(PATH 첫 칸 = 이 폴더를 뺀다) */
const FAKE_CP = '#!/bin/sh\ncase "$*" in *"$FAKE_CP_FAIL"*) echo "cp: 쓰기 실패(흉내)" >&2; exit 1 ;; esac\nPATH="${PATH#*:}" exec cp "$@"\n';
/** 신호 흉내(mv · ln · mkdir) — 진짜 명령(PATH 첫 칸 = 이 폴더를 뺀다)을 돌린 뒤, 성공했고 인자에 FAKE_KILL_AFTER가 들어 있으면 부모(neodb.sh)에 SIGTERM.
 *  게시 단계 ‘직후’ 신호가 오는 경우 — 제품 코드에 시험용 분기를 두지 않고 바깥에서 흉내 낸다 */
const fakeSig = (cmd: string) => `#!/bin/sh\nPATH="\${PATH#*:}"\n${cmd} "$@"\ns=$?\ncase " $* " in *"$FAKE_KILL_AFTER"*) [ $s -ne 0 ] || { [ -z "\${FAKE_BEFORE_KILL:-}" ] || sh -c "$FAKE_BEFORE_KILL"; kill -TERM $PPID; } ;; esac\nexit $s\n`;
/** 가짜 ln(F-261) — 하드 링크(-s 아님)의 인자에 FAKE_LN_XDEV가 들어 있으면 EXDEV로 실패(같은 장치 번호의 다른 bind mount 경계 흉내), 아니면 진짜 ln */
const FAKE_LN = '#!/bin/sh\nif [ "$1" != -s ]; then case "$*" in *"$FAKE_LN_XDEV"*) echo "ln: failed to create hard link: Invalid cross-device link" >&2; exit 1 ;; esac; fi\nPATH="${PATH#*:}" exec ln "$@"\n';
/** 가짜 df — FAKE_DF_AVAIL(KiB)을 여유 공간으로 보인다(df -Pk 꼴) */
const FAKE_DF = '#!/bin/sh\n[ -z "${FAKE_DF_HOOK:-}" ] || sh -c "$FAKE_DF_HOOK"\nprintf \'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfake 0 0 %s 0%% /\\n\' "$FAKE_DF_AVAIL"\n';

describe.concurrent('[T-P1-15a] neodb.sh install 수정 1 — 항목 유형 · 이미지 대응 · 게시 주소 · 설치 홈 · 서명 · TLS 사본', { timeout: 900_000 }, () => {
  let good = '';
  let work = '';
  let tls = { cert: '', key: '' };
  beforeAll(() => {
    good = make().r.file;
    work = fresh('sh2');
    for (const [d, f, body] of [['bin', 'docker', FAKE_DOCKER], ['bin', 'curl', FAKE_CURL], ['cpbin', 'cp', FAKE_CP], ['dfbin', 'df', FAKE_DF], ['sigbin', 'mv', fakeSig('mv')], ['sigbin', 'ln', fakeSig('ln')], ['sigbin', 'mkdir', fakeSig('mkdir')], ['sigbin', 'mktemp', fakeSig('mktemp')], ['lnbin', 'ln', FAKE_LN]] as const) {
      mkdirSync(join(work, d), { recursive: true });
      writeFileSync(join(work, d, f), body, { mode: 0o755 });
    }
    // 운영자 TLS 원본 — 비밀 폴더 밖(기관 인증서 보관 위치 흉내)
    const o = join(work, 'operator-tls');
    mkdirSync(o);
    tls = { cert: join(o, 'cert.pem'), key: join(o, 'key.pem') };
    writeFileSync(tls.cert, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n', { mode: 0o644 });
    writeFileSync(tls.key, '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n', { mode: 0o600 });
  });
  const tlsArgs = () => ['--tls-cert', tls.cert, '--tls-key', tls.key];
  /** 묶음을 풀어 바꾼 뒤 SHA256SUMS를 다시 계산해 싼다(해시는 맞고 내용만 다른 묶음 — 서명 없는 묶음을 다시 만든 공격자 흉내) */
  const rebuilt = (change: (base: string) => void) => {
    const d = fresh('r');
    untar(good, d);
    const base = join(d, TOP);
    change(base);
    writeFileSync(join(base, 'SHA256SUMS'), `${sumsOf(base).join('\n')}\n`);
    const f = join(fresh('b'), `${TOP}.tar`);
    writeTarDir(f, base, TOP);
    return f;
  };
  /** 정상 묶음 끝(빈 블록 두 개) 앞에 항목을 덧붙인다 */
  const appended = (entries: Array<{ h: Buffer; data?: Buffer }>) => {
    const src = readFileSync(good);
    const parts: Buffer[] = [src.subarray(0, src.length - 1024)];
    for (const e of entries) {
      parts.push(e.h);
      if (e.data) { parts.push(e.data); const pad = (512 - (e.data.length % 512)) % 512; if (pad) parts.push(Buffer.alloc(pad)); }
    }
    parts.push(Buffer.alloc(1024));
    const f = join(fresh('a'), `${TOP}.tar`);
    writeFileSync(f, Buffer.concat(parts));
    return f;
  };
  const digestsOf = (base: string) => readFileSync(join(base, 'images/DIGESTS'), 'utf8');
  type Run = { code: number | null; out: string; err: string; docker: string; curl: string; home: string; secrets: string; leftovers: string[]; ms: number };
  const run = async (args: string[], o: { env?: Record<string, string>; home?: string; secrets?: string; cpFail?: string; dfAvail?: string; sigKill?: string; lnXdev?: string; cwd?: string; onStart?: () => void } = {}): Promise<Run> => {
    const id = Math.random().toString(36).slice(2, 8);
    const home = o.home ?? join(work, `home-${id}`);
    const secrets = o.secrets ?? join(home, 'secrets');
    const tmpd = join(work, `tmp-${id}`);
    const state = join(work, `state-${id}`);
    mkdirSync(tmpd);
    mkdirSync(state);
    const log = join(work, `docker-${id}.log`);
    const clog = join(work, `curl-${id}.log`);
    // Git Bash 래퍼(bin/bash.exe)는 PATH 앞에 /ucrt64/bin · /usr/bin을 붙인다 — 가짜 curl · cp가 가려지지 않게 bash 안에서 다시 앞에 둔다
    const bins = [...(o.lnXdev ? [join(work, 'lnbin')] : []), ...(o.sigKill ? [join(work, 'sigbin')] : []),...(o.cpFail ? [join(work, 'cpbin')] : []), ...(o.dfAvail ? [join(work, 'dfbin')] : []), join(work, 'bin')].map(posixPath).join(':');
    const r = await bashRun([...SH_WRAP, fwd(join(ROOT, 'infra/neodb.sh')), ...args.map(posixPath)], {
      encoding: 'utf8', cwd: o.cwd ?? work, onStart: o.onStart,
      env: { ...process.env, FAKE_STAT_FIXED: fixedStat(), FAKE_TAR_GNU: TAR_GNU, NEODB_TEST_BINS: bins, NEODB_HOME: posixPath(home), NEODB_SECRETS_DIR: posixPath(secrets), ...(o.sigKill ? { FAKE_KILL_AFTER: o.sigKill } : {}), TMPDIR: posixPath(tmpd), DOCKER_LOG: fwd(log),
        CURL_LOG: fwd(clog), FAKE_STATE: fwd(state), NEODB_READY_TIMEOUT: '5', ...(o.cpFail ? { FAKE_CP_FAIL: o.cpFail } : {}), ...(o.lnXdev ? { FAKE_LN_XDEV: o.lnXdev } : {}), ...(o.dfAvail ? { FAKE_DF_AVAIL: o.dfAvail } : {}), ...o.env },
    });
    const rd = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
    return { code: r.status, out: r.stdout, err: r.stderr, docker: rd(log), curl: rd(clog), home, secrets, leftovers: readdirSync(tmpd), ms: r.ms };
  };
  /** 설치 홈 · 비밀 폴더의 모든 파일(경로 · 크기 · 권한 · 내용 해시) — 바뀌지 않았는지 비교용 */
  const snapshot = (dir: string): string[] => {
    if (!existsSync(dir)) return [];
    const outL: string[] = [];
    const walk = (d: string, rel: string) => {
      for (const n of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const p = join(d, n.name);
        const r = rel ? `${rel}/${n.name}` : n.name;
        if (n.isDirectory()) { outL.push(`${r}/`); walk(p, r); } else { const st = statSync(p); outL.push(`${r} ${st.size} ${(st.mode & 0o777).toString(8)} ${sha256(readFileSync(p))}`); }
      }
    };
    walk(dir, '');
    return outL;
  };
  const integrity = (r: Run, msg: RegExp) => {
    expect(r.err).toMatch(msg);
    expect(r.code).toBe(3);
    expect(r.docker).toBe('');
    expect(existsSync(r.home)).toBe(false);
    expect(r.leftovers).toEqual([]);
  };
  const noLoad = (r: Run, msg: RegExp) => {
    expect(r.err).toMatch(msg);
    expect(r.code).toBe(3);
    expect(r.docker).not.toMatch(/^load /m);
    expect(r.docker).not.toMatch(/ up /);
    expect(r.leftovers).toEqual([]);
  };

  // ── TP115A-01: 풀기 전 항목 유형 · 정규화 경로 ──
  it('[I-05][TP115A-01] 심볼릭 링크 · 하드 링크 항목이 든 묶음 → 풀기 전에 종료 3 · docker 호출 0', async () => {
    integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path: `${TOP}/install/evil`, type: '2', linkname: '/etc/passwd', mode: 0o777 }) }])]), /허용하지 않는 항목/);
    integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path: `${TOP}/install/hard`, type: '1', linkname: `${TOP}/install/neodb.sh` }) }])]), /허용하지 않는 항목/);
    // 목록 안 경로를 가리키는 심볼릭 링크(예전에는 find -type f 비교를 지나갔다)
    integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path: `${TOP}/docs/link.md`, type: '2', linkname: 'INSTALL.md', mode: 0o777 }) }])]), /허용하지 않는 항목/);
  });

  it('[I-05][TP115A-01] 문자 장치 · 블록 장치 · FIFO 항목 → 종료 3 · docker 호출 0', async () => {
    await Promise.all(['3', '4', '6'].map(async (type) => integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path: `${TOP}/install/dev${type}`, type }) }])]), /허용하지 않는 항목/)));
  });

  it('[I-05][TP115A-01] 같은 경로가 두 번 든 묶음(뒤 항목이 앞을 덮음) · 정규화되지 않은 경로 · 제어 문자 · 줄바꿈 이름 → 종료 3', async () => {
    const evil = Buffer.from('services: {}\n');
    integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path: `${TOP}/install/compose.prod.yml`, size: evil.length }), data: evil }])]), /같은 경로/);
    const x = Buffer.from('x');
    await Promise.all(([`${TOP}/install//x`, `${TOP}/./install/x`, `${TOP}/install/a\nb`, `${TOP}/install/a\tb`, `${TOP}/install/a b`]).map(async (path) => {
      integrity(await run(['install', ...tlsArgs(), appended([{ h: tarHeader({ path, size: 1 }), data: x }])]), /허용하지 않는 경로|허용하지 않는 항목/);
    }));
  });

  // ── TP115A-02: compose 이미지 ↔ DIGESTS ↔ tar 대응 · 로드 뒤 재확인 · --pull never ──
  it('[I-05][TP115A-02] DIGESTS에 compose가 쓰는 이미지 행이 빠짐 → 불러오기 전에 종료 3', async () => {
    const f = rebuilt((b) => {
      writeFileSync(join(b, 'images/DIGESTS'), digestsOf(b).split('\n').filter((l) => !l.startsWith('neodb/postgres:')).join('\n'));
      rmSync(join(b, `images/neodb-postgres_${TAG}.tar`));
    });
    noLoad(await run(['install', ...tlsArgs(), f]), /DIGESTS에 없습니다.*neodb\/postgres/);
  });

  it('[I-05][TP115A-02] compose가 쓰지 않는 이미지 행이 남음 · 같은 태그 행 두 개 · DIGESTS에 없는 tar → 종료 3', async () => {
    const extra = rebuilt((b) => {
      const s = fakeSave(join(b, 'images/neodb-extra.tar'), 'neodb/extra:1');
      writeFileSync(join(b, 'images/DIGESTS'), `${digestsOf(b)}neodb/extra:1 ${s.cfg} ${s.man} images/neodb-extra.tar linux/amd64\n`);
    });
    noLoad(await run(['install', ...tlsArgs(), extra]), /compose가 쓰지 않는 이미지.*neodb\/extra/);
    const dup = rebuilt((b) => {
      const s = fakeSave(join(b, 'images/neodb-api-2.tar'), `neodb/api:${TAG}`);
      writeFileSync(join(b, 'images/DIGESTS'), `${digestsOf(b)}neodb/api:${TAG} ${s.cfg} ${s.man} images/neodb-api-2.tar linux/amd64\n`);
    });
    noLoad(await run(['install', ...tlsArgs(), dup]), /두 번/);
    const stray = rebuilt((b) => { fakeSave(join(b, 'images/neodb-stray.tar'), 'neodb/stray:1'); });
    noLoad(await run(['install', ...tlsArgs(), stray]), /DIGESTS에 없는 이미지 tar/);
  });

  it('[I-05][TP115A-02] tar 안 태그(RepoTags)가 행의 참조와 다름(뒤 tar가 앞 태그를 다시 가리킴) → 불러오기 전에 종료 3', async () => {
    const f = rebuilt((b) => {
      // api tar 자리에 web 태그를 단 tar — 불러오면 web 태그를 덮는다
      const s = fakeSave(join(b, `images/neodb-api_${TAG}.tar`), `neodb/web:${TAG}`);
      writeFileSync(join(b, 'images/DIGESTS'), digestsOf(b).replace(new RegExp(`^neodb/api:\\S+ \\S+ \\S+`, 'm'), `neodb/api:${TAG} ${s.cfg} ${s.man}`));
    });
    noLoad(await run(['install', ...tlsArgs(), f]), /태그가 행의 참조와 다릅니다/);
  });

  it('[I-05][TP115A-02] 모든 불러오기가 끝난 뒤 실행할 참조의 다이제스트를 다시 확인 — 엔진에서 태그가 바뀌어 있으면 기동 전 종료 3', async () => {
    const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_RETAG: `neodb/web:${TAG} sha256:${'e'.repeat(64)}` } });
    expect(r.err).toMatch(/다이제스트가 명세와 다릅니다: neodb\/web/);
    expect(r.code).toBe(3);
    expect(r.docker).toMatch(/^load /m);
    expect(r.docker).not.toMatch(/^run /m);
    expect(r.docker).not.toMatch(/ up /);
  });

  it('[I-05][TP115A-02][TP115A-03] 정상 설치(가짜 docker) — 모든 docker run · compose up에 --pull never, 기동한 컨테이너 이미지 = 검증한 다이제스트 · 종료 0', async () => {
    const r = await run(['install', ...tlsArgs(), good]);
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    const runs = r.docker.split('\n').filter((l) => l.startsWith('run '));
    expect(runs.length).toBeGreaterThanOrEqual(2);
    for (const l of runs) expect(l).toContain('--pull never');
    expect(r.docker).toMatch(/ up -d --pull never/);
    expect(r.docker).toMatch(/^inspect -f \{\{\.Image\}\} neodb-web$/m);
    expect(r.out).toContain('설치 완료');
    // 게시 주소가 0.0.0.0이면 루프백으로 확인
    expect(r.curl).toContain('https://127.0.0.1:443/api/healthz');
  });

  // ── TP115A-03: compose가 실제 적용한 게시 주소 · 포트로 HTTPS 확인 ──
  it('[I-05][TP115A-03] 기관망 IP에만 게시 · 포트를 환경 변수로 준 설치 → compose port의 주소로 확인해 종료 0', async () => {
    const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_PORT: '10.20.30.40:8443', NEODB_HTTPS_PORT: '8443', NEODB_WEB_BIND: '10.20.30.40' } });
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    expect(r.docker).toMatch(/compose .* port web 8443/);
    expect(r.curl).toContain('https://10.20.30.40:8443/api/healthz');
    expect(r.curl).not.toContain('127.0.0.1');
  });

  // ── TP115A-04: 설치 홈 사용 중 · 잠금 · 복사 실패 ──
  it('[I-05][TP115A-04] 다른 프로젝트 이름으로 이미 설치된 홈에 install → 종료 1 · 홈 그대로', async () => {
    const first = await run(['install', ...tlsArgs(), good]);
    expect(first.code).toBe(0);
    const before = snapshot(first.home);
    const r = await run(['install', ...tlsArgs(), good], { home: first.home, env: { NEODB_PROJECT: 'other' } });
    expect(r.err).toMatch(/이미 설치된 설치 홈/);
    expect(r.code).toBe(1);
    expect(r.docker).not.toMatch(/^load /m);
    expect(snapshot(first.home)).toEqual(before);
  });

  it('[I-05][TP115A-04] 다른 install이 잠금을 쥐고 있으면 → 종료 1 · 불러오기 · 복사 없음 · 남의 잠금을 지우지 않음', async () => {
    const home = join(work, `home-lock-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(join(home, '.install.lock'), { recursive: true });
    const r = await run(['install', ...tlsArgs(), good], { home });
    expect(r.err).toMatch(/다른 설치가 진행 중/);
    expect(r.code).toBe(1);
    expect(r.docker).not.toMatch(/^load /m);
    expect(existsSync(join(home, '.install.lock'))).toBe(true);
    expect(existsSync(join(home, 'releases'))).toBe(false);
  });

  it('[I-05][TP115A-04] 설치 파일 복사가 실패하면 릴리스를 게시하지 않음 — current · releases/<판> 없음 · 임시 경로 · 잠금 정리 · 복구 안내', async () => {
    const r = await run(['install', ...tlsArgs(), good], { cpFail: '/tools' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/설치 파일을 복사하지 못했습니다/);
    expect(r.err).toMatch(/다시 install/);
    expect(existsSync(join(r.home, 'current'))).toBe(false);
    expect(existsSync(join(r.home, 'current-version'))).toBe(false);
    expect(existsSync(join(r.home, 'releases', VERSION))).toBe(false);
    expect(readdirSync(r.home).filter((n) => n.startsWith('.incoming') || n === '.install.lock')).toEqual([]);
    expect(r.docker).not.toMatch(/ up /);
  });

  // ── TP115A-05: 서명 — 인자로 공개 키 · 실제 키 쌍 ──
  it('[I-05][TP115A-05] 실제 키 쌍(시험 중 임시 생성)으로 서명한 묶음 — --pubkey 맞는 키 → 통과 · 다른 키 → 종료 3 · 서명 필수인데 서명 없음 → 종료 3', async () => {
    const kd = fresh('keys');
    const mk = (n: string) => {
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      writeFileSync(join(kd, `${n}.pub.pem`), publicKey.export({ type: 'spki', format: 'pem' }));
      return privateKey;
    };
    const priv = mk('right');
    mk('wrong');
    const signed = (() => {
      const d = fresh('s');
      untar(good, d);
      const base = join(d, TOP);
      rmSync(join(base, 'SIGNATURE-NONE.txt'));
      writeFileSync(join(base, 'SHA256SUMS'), `${sumsOf(base).join('\n')}\n`);
      writeFileSync(join(base, 'SHA256SUMS.sig'), sign('sha256', readFileSync(join(base, 'SHA256SUMS')), priv));
      const f = join(fresh('b'), `${TOP}.tar`);
      writeTarDir(f, base, TOP);
      return f;
    })();
    const ok = await run(['install', '--pubkey', join(kd, 'right.pub.pem'), ...tlsArgs(), signed], { env: { FAKE_DOCKER_OK: '0' } });
    expect(ok.out).toMatch(/묶음 검증 통과: .* 서명 확인함/);
    expect(ok.code).toBe(1); // 검증 뒤 가짜 docker version 실패
    integrity(await run(['install', '--pubkey', join(kd, 'wrong.pub.pem'), ...tlsArgs(), signed]), /서명이 맞지 않습니다/);
    integrity(await run(['install', '--require-signature', '--pubkey', join(kd, 'right.pub.pem'), ...tlsArgs(), good]), /서명 없는 묶음/);
    integrity(await run(['install', '--require-signature', ...tlsArgs(), good]), /서명 없는 묶음/);
    // 환경 변수로 주는 방식도 그대로(sudo가 지우지 않게 명령 앞에 둔다 — INSTALL.md)
    integrity(await run(['install', ...tlsArgs(), signed], { env: { NEODB_SIGN_PUBKEY: posixPath(join(kd, 'wrong.pub.pem')) } }), /서명이 맞지 않습니다/);
    expect((await run(['install', '--pubkey'], {})).code).toBe(64);
  });

  it('[I-05][TP115A-05] INSTALL.md 예제는 관리자 권한 명령에 공개 키 · 서명 필수를 인자로 넘긴다', async () => {
    const doc = readFileSync(join(ROOT, 'infra/release/INSTALL.md'), 'utf8');
    expect(doc).toMatch(/sudo sh [^\n]*neodb\.sh install --pubkey [^\n]*--require-signature/);
    expect(doc).toMatch(/sudo NEODB_SIGN_PUBKEY=\S+ NEODB_REQUIRE_SIGNATURE=1 sh /);
  });

  // ── TP115A-07: 비밀 폴더 준비 실패 · TLS 사본만 소유 · 권한 변경 ──
  it('[I-05][TP115A-07] 비밀 폴더 자리가 폴더가 아니면(파일 — 만들 수 없음) → 종료 1 · 비밀 도구 · 기동을 부르지 않음(수정 4부터 신뢰 경계가 시작 전에 거부 — docker 0)', async () => {
    const home = join(work, `home-b-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(home);
    writeFileSync(join(home, 'secrets'), 'x');
    const r = await run(['install', ...tlsArgs(), good], { home });
    expect(r.err).toMatch(/신뢰 경계.*NEODB_SECRETS_DIR.*폴더가 아닙니다/);
    expect(r.code).toBe(1);
    expect(r.docker).toBe('');
    expect(readFileSync(join(home, 'secrets'), 'utf8')).toBe('x');
  });

  it('[I-05][TP115A-07] TLS 원본은 그대로(내용 · 권한 · 시각) — 비밀 폴더의 사본만 0400 · 소유 변경 컨테이너는 비밀 폴더만 마운트', async () => {
    const st = (p: string) => { const s = statSync(p); return `${s.mode & 0o777} ${s.mtimeMs} ${sha256(readFileSync(p))}`; };
    const before = [st(tls.cert), st(tls.key)];
    const r = await run(['install', ...tlsArgs(), good]);
    expect(r.code).toBe(0);
    expect([st(tls.cert), st(tls.key)]).toEqual(before);
    expect(readFileSync(join(r.secrets, 'neodb-tls-cert'))).toEqual(readFileSync(tls.cert));
    expect(readFileSync(join(r.secrets, 'neodb-tls-key'))).toEqual(readFileSync(tls.key));
    const chownRun = r.docker.split('\n').find((l) => l.startsWith('run ') && l.includes('chown 101:101'))!;
    expect(chownRun).toContain(`${posixPath(r.secrets)}:/secrets`);
    expect(chownRun).not.toContain('operator-tls');
    // TLS 원본을 주지 않거나 원본이 곧 사본 자리면 거부(원본을 바꾸게 되므로)
    const none = await run(['install', good]);
    expect(none.code).toBe(1);
    expect(none.err).toMatch(/--tls-cert/);
    const sd = join(work, `same-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(sd);
    writeFileSync(join(sd, 'neodb-tls-cert'), 'C');
    const same = await run(['install', '--tls-cert', join(sd, 'neodb-tls-cert'), '--tls-key', tls.key, good], { secrets: sd });
    expect(same.code).toBe(1);
    expect(same.err).toMatch(/비밀 폴더 밖/);
  });

  // ───── 수정 2 — 재리뷰 1 TP115A-07(TLS 원본 보존) · 02(이미지 ID 고정 · 서비스별 대조 · 플랫폼) · 04(설정 파일까지 게시 전 준비) · 09(임시 공간) ─────
  const fileState = (p: string) => { const s = statSync(p); return `${s.mode & 0o777} ${s.uid}:${s.gid} ${s.size} ${s.mtimeMs} ${sha256(readFileSync(p))}`; };
  const goodRows = () => { const d = fresh('g'); untar(good, d); return digestsOf(join(d, TOP)).split('\n').filter((l) => l && !l.startsWith('#')); };

  it('[I-05][TP115A-07] TLS 원본이 예전 고정 임시 경로(비밀 폴더/neodb-tls-*.new) · 비밀 폴더 · 설치 홈 안이면 시작 전에 종료 1 — 원본 내용 · 소유 · 권한 · 시각 그대로', async () => {
    await Promise.all((['old-temp', 'secrets', 'home'] as const).map(async (where) => {
      const home = join(work, `home-o-${Math.random().toString(36).slice(2, 8)}`);
      const secrets = join(home, 'secrets');
      const dir = where === 'home' ? join(home, 'tls') : secrets;
      mkdirSync(dir, { recursive: true });
      const cert = where === 'old-temp' ? join(secrets, 'neodb-tls-cert.new') : join(dir, 'cert.pem');
      const key = where === 'old-temp' ? join(secrets, 'neodb-tls-key.new') : join(dir, 'key.pem');
      writeFileSync(cert, 'C-ORIGINAL\n', { mode: 0o644 });
      writeFileSync(key, 'K-ORIGINAL\n', { mode: 0o600 });
      const before = [fileState(cert), fileState(key)];
      const r = await run(['install', '--tls-cert', cert, '--tls-key', key, good], { home, secrets });
      expect(r.code, where).toBe(1);
      expect(r.err, where).toMatch(/설치 홈 · 비밀 폴더 밖/);
      expect(r.docker, where).not.toMatch(/^(load|run) /m);
      expect([fileState(cert), fileState(key)], where).toEqual(before);
      // 잠금 · 임시 경로 · 릴리스를 남기지 않는다
      expect(readdirSync(home).filter((n) => n !== 'secrets' && n !== 'tls'), where).toEqual([]);
    }));
  });

  it('[I-05][TP115A-07] 정상 설치는 TLS 사본을 이 실행의 비공개 임시 폴더를 거쳐 놓고 남기지 않는다 · 사본 자리가 폴더면 시작 전에 거부', async () => {
    const r = await run(['install', ...tlsArgs(), good]);
    expect(r.code).toBe(0);
    expect(readdirSync(r.secrets).filter((n) => n.startsWith('.') || n.endsWith('.new'))).toEqual([]);
    expect(readFileSync(join(r.secrets, 'neodb-tls-key'), 'utf8')).toBe(readFileSync(tls.key, 'utf8'));
    const home = join(work, `home-d-${Math.random().toString(36).slice(2, 8)}`);
    mkdirSync(join(home, 'secrets', 'neodb-tls-cert'), { recursive: true });
    const d = await run(['install', ...tlsArgs(), good], { home });
    expect(d.code).toBe(1);
    expect(d.err).toMatch(/사본 자리/);
    expect(d.docker).not.toMatch(/^load /m);
    expect(readdirSync(join(home, 'secrets', 'neodb-tls-cert'))).toEqual([]);
  });

  it('[I-05][TP115A-02] 비밀 준비 · TLS 소유 보조 컨테이너는 검증한 이미지 ID(sha256:…)로 실행 — 바뀔 수 있는 태그로 실행하지 않음', async () => {
    const apiId = goodRows().find((l) => l.startsWith('neodb/api:'))!.split(' ')[1]!;
    const r = await run(['install', ...tlsArgs(), good]);
    expect(r.code).toBe(0);
    const runs = r.docker.split('\n').filter((l) => l.startsWith('run '));
    expect(runs).toHaveLength(2);
    for (const l of runs) {
      expect(l).toContain(` ${apiId} `);
      expect(l).not.toMatch(/neodb\/api:/);
    }
  });

  it('[I-05][TP115A-02] 기동 뒤 서비스마다 기대 이미지 ID와 1:1 대조 — 다른 서비스의 검증된 이미지로 떠 있어도 멈추고 종료 3', async () => {
    await Promise.all((['web api', 'postgres api', 'api web']).map(async (swap) => {
      const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_SWAP: swap } });
      expect(r.code, swap).toBe(3);
      expect(r.err, swap).toMatch(/서비스 \S+의 기대 이미지가 아닙니다/);
      expect(r.docker, swap).toMatch(/ stop/);
      expect(r.out, swap).not.toContain('설치 완료');
    }));
  });

  it('[I-05][TP115A-02] 플랫폼은 linux/amd64(03 §17.3) — DIGESTS와 엔진이 함께 다른 플랫폼이면 불러오기 전 종료 3 · 엔진만 다르면 기동 전 종료 3', async () => {
    const arm = rebuilt((b) => writeFileSync(join(b, 'images/DIGESTS'), digestsOf(b).replace(/linux\/amd64/g, 'linux/arm64')));
    noLoad(await run(['install', ...tlsArgs(), arm], { env: { FAKE_PLATFORM: 'linux/arm64' } }), /linux\/amd64/);
    const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_PLATFORM: 'linux/arm64' } });
    expect(r.code).toBe(3);
    expect(r.err).toMatch(/플랫폼이 명세와 다릅니다/);
    expect(r.docker).not.toMatch(/^run /m);
    expect(r.docker).not.toMatch(/ up /);
  });

  it('[I-05][TP115A-04] 기본 neodb.env 복사가 실패하면 아무것도 게시하지 않음(current · releases · neodb.env 없음) — 같은 홈에 다시 install하면 종료 0', async () => {
    const r = await run(['install', ...tlsArgs(), good], { cpFail: '.env.example' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/설치 파일을 복사하지 못했습니다\(neodb\.env/);
    for (const n of ['current', 'current-version', 'neodb.env', 'history']) expect(existsSync(join(r.home, n)), n).toBe(false);
    expect(existsSync(join(r.home, 'releases')) ? readdirSync(join(r.home, 'releases')) : []).toEqual([]);
    expect(readdirSync(r.home).filter((n) => n.startsWith('.'))).toEqual([]);
    expect(r.docker).not.toMatch(/^run /m);
    const again = await run(['install', ...tlsArgs(), good], { home: r.home });
    expect(again.err).toBe('');
    expect(again.code).toBe(0);
    expect(existsSync(join(r.home, 'neodb.env'))).toBe(true);
    expect(readdirSync(join(r.home, 'releases'))).toEqual([VERSION]);
  });

  it('[I-05][TP115A-09] 임시 공간(TMPDIR) 여유가 묶음 크기 × 2 + 64MiB보다 작으면 시작 전에 종료 1 — 아무것도 바꾸지 않음', async () => {
    const need = Math.floor(statSync(good).size / 1024) * 2 + 65536;
    const r = await run(['install', ...tlsArgs(), good], { dfAvail: String(need - 1) });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/임시 공간이 모자랍니다.*필요 \d+KiB/);
    expect(r.docker).toBe('');
    expect(existsSync(r.home)).toBe(false);
    expect(r.leftovers).toEqual([]);
    const ok = await run(['install', ...tlsArgs(), good], { dfAvail: String(need) });
    expect(ok.err).toBe('');
    expect(ok.code).toBe(0);
  });

  it('[I-05][TP115A-09] INSTALL.md는 TMPDIR에 필요한 여유 공간(묶음 크기 × 2 + 64MiB)과 근거를 적는다', async () => {
    const doc = readFileSync(join(ROOT, 'infra/release/INSTALL.md'), 'utf8');
    expect(doc).toMatch(/TMPDIR[^\n]*묶음 크기 × 2 \+ 64MiB/);
    expect(doc).toMatch(/사본[^\n]*푼 파일/);
  });

  // ───── 수정 3 — 재리뷰 2 TP115A-07(허용 경로 꼴 좁히기) · 04(기록 → 옮김 · 신호) · 10(서비스별 기대 개수) · 09(링크 묶음) ─────
  const rid = () => Math.random().toString(36).slice(2, 8);
  /** 심볼릭 링크 — 윈도우 Git Bash는 권한 없이 만드는 MSYS 링크(winsymlinks:sys)로. neodb.sh(MSYS 도구)는 이것을 링크로 다룬다(-L · readlink · cd -P · ls -L) */
  const mkLink = (target: string, link: string) => {
    const r = spawnSync(BASH, ['-c', 'ln -s "$1" "$2"', 'ln', posixPath(target), posixPath(link)], { encoding: 'utf8', env: { ...process.env, MSYS: 'winsymlinks:sys' } });
    expect(r.status, r.stderr).toBe(0);
  };
  /** 운영자 TLS 원본 — 사본과 같은 이름(neodb-tls-*)으로 두어 바꿔치기가 일어나면 바로 드러나게 한다 */
  const operatorTls = (dir: string) => {
    mkdirSync(dir, { recursive: true });
    const cert = join(dir, 'neodb-tls-cert');
    const key = join(dir, 'neodb-tls-key');
    writeFileSync(cert, 'C-ORIGINAL\n', { mode: 0o644 });
    writeFileSync(key, 'K-ORIGINAL\n', { mode: 0o600 });
    return { cert, key, args: ['--tls-cert', cert, '--tls-key', key], state: () => [fileState(cert), fileState(key), readdirSync(dir).sort().join(',')] };
  };
  const pathRule = /경로 규칙/;

  it('[I-05][I-01][TP115A-07] 경로 규칙 — 설치 홈 · 비밀 폴더 · TLS 원본에 .. · . · 빈 구성 요소 · 끝의 / · 줄바꿈 · 상대 경로 → 시작 전 종료 1 · docker 0 · 아무것도 만들지 않음', async () => {
    const base = join(work, `pr-${rid()}`);
    mkdirSync(join(base, 'cwd', 'op'), { recursive: true });
    writeFileSync(join(base, 'cwd', 'op', 'cert.pem'), 'C');
    writeFileSync(join(base, 'cwd', 'op', 'key.pem'), 'K');
    const b = posixPath(base);
    const homeCases: Array<[string, Record<string, string>]> = [
      ['설치 홈 ..', { NEODB_HOME: `${b}/a/../h` }], ['설치 홈 .', { NEODB_HOME: `${b}/./h` }], ['설치 홈 //', { NEODB_HOME: `${b}//h` }],
      ['설치 홈 끝 /', { NEODB_HOME: `${b}/h/` }], ['설치 홈 줄바꿈', { NEODB_HOME: `${b}/h\nx` }], ['설치 홈 상대 경로', { NEODB_HOME: 'h' }],
      ['비밀 폴더 없는 중간 + ..', { NEODB_HOME: `${b}/h`, NEODB_SECRETS_DIR: `${b}/h/missing/../s` }], ['비밀 폴더 상대 경로', { NEODB_HOME: `${b}/h`, NEODB_SECRETS_DIR: 's' }],
    ];
    await Promise.all((homeCases).map(async ([label, env]) => {
      const r = await run(['install', ...tlsArgs(), good], { cwd: join(base, 'cwd'), env });
      expect(r.code, label).toBe(1);
      expect(r.err, label).toMatch(pathRule);
      expect(r.docker, label).toBe('');
      expect(r.leftovers, label).toEqual([]);
      expect(readdirSync(base).sort(), label).toEqual(['cwd']);
      expect(readdirSync(join(base, 'cwd')).sort(), label).toEqual(['op']);
    }));
    const tlsCases: Array<[string, string[]]> = [
      ['TLS 상대 경로', ['--tls-cert', 'op/cert.pem', '--tls-key', 'op/key.pem']],
      ['TLS ..', ['--tls-cert', `${b}/cwd/op/../op/cert.pem`, '--tls-key', `${b}/cwd/op/key.pem`]],
      ['TLS .', ['--tls-cert', `${b}/cwd/op/cert.pem`, '--tls-key', `${b}/cwd/./op/key.pem`]],
    ];
    await Promise.all((tlsCases).map(async ([label, a]) => {
      const r = await run(['install', ...a, good], { cwd: join(base, 'cwd'), env: { NEODB_HOME: `${b}/h` } });
      expect(r.code, label).toBe(1);
      expect(r.err, label).toMatch(pathRule);
      expect(r.docker, label).toBe('');
      expect(readdirSync(base).sort(), label).toEqual(['cwd']);
    }));
  });

  it('[I-05][TP115A-07] 재리뷰 2 재현 — 비밀 폴더가 없는 중간 폴더 + ..로 TLS 원본 폴더를 가리킴 → 종료 1 · 원본(neodb-tls-*) 내용 · 소유 · 권한 · 시각 그대로', async () => {
    const w = join(work, `rv-${rid()}`);
    const op = operatorTls(join(w, 'op', 'tls'));
    const before = op.state();
    const r = await run(['install', ...op.args, good], { home: join(w, 'home'), env: { NEODB_SECRETS_DIR: `${posixPath(join(w, 'op'))}/new/../tls` } });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(pathRule);
    expect(r.docker).toBe('');
    expect(op.state()).toEqual(before);
    expect(existsSync(join(w, 'op', 'new'))).toBe(false);
    expect(existsSync(join(w, 'home'))).toBe(false);
  });

  it('[I-05][TP115A-07] 비밀 폴더를 따로 줄 때는 이미 있는 폴더여야 한다 — 없으면 시작 전 종료 1 · 아무것도 만들지 않음', async () => {
    const w = join(work, `sx-${rid()}`);
    const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'home'), secrets: join(w, 'no-such', 'secrets') });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/이미 있는 폴더/);
    expect(r.docker).toBe('');
    expect(existsSync(w)).toBe(false);
  });

  it('[I-05][TP115A-07] 링크 경유 — 비밀 폴더 · 설치 홈이 TLS 원본 폴더(또는 그 위)로 가는 링크 → 종료 1 · 원본 내용 · 소유 · 권한 · 시각 그대로', async () => {
    await Promise.all((['secrets', 'home'] as const).map(async (via) => {
      const w = join(work, `lk-${rid()}`);
      const op = operatorTls(join(w, 'op', 'tls'));
      const before = op.state();
      const link = join(w, `link-${via}`);
      mkLink(via === 'secrets' ? join(w, 'op', 'tls') : join(w, 'op'), link);
      const r = via === 'secrets' ? await run(['install', ...op.args, good], { home: join(w, 'home'), secrets: link }) : await run(['install', ...op.args, good], { home: link });
      expect(r.code, via).toBe(1);
      expect(r.err, via).toMatch(/설치 홈 · 비밀 폴더 밖/);
      expect(r.docker, via).not.toMatch(/^(load|run) /m);
      expect(op.state(), via).toEqual(before);
    }));
  });

  it('[I-05][TP115A-07] 설치 중 비밀 폴더 자리에 TLS 원본 폴더로 가는 링크가 생기면 — 만든 뒤 실제 경로로 다시 확인해 쓰기 전에 종료 1 · 비밀 도구 실행 없음 · 원본 그대로', async () => {
    const w = join(work, `lr-${rid()}`);
    const op = operatorTls(join(w, 'op', 'tls'));
    const before = op.state();
    const home = join(w, 'home');
    const hook = `[ -e "$NEODB_HOME/secrets" ] || [ -L "$NEODB_HOME/secrets" ] || ln -s '${posixPath(join(w, 'op', 'tls'))}' "$NEODB_HOME/secrets"`;
    const r = await run(['install', ...op.args, good], { home, env: { FAKE_ON_LOAD: hook, MSYS: 'winsymlinks:sys' } });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/설치 홈 · 비밀 폴더 밖/);
    expect(r.docker).toMatch(/^load /m);
    expect(r.docker).not.toMatch(/^run /m);
    expect(r.docker).not.toMatch(/ up /);
    expect(op.state()).toEqual(before);
  });

  it('[I-05][TP115A-04] 게시 단계마다 직후 신호(SIGTERM) → 기록해 둔 것만 되돌려 흔적 없음 · 같은 홈에 다시 install하면 종료 0', async () => {
    await Promise.all(([['releases 폴더 만듦', '/releases '], ['neodb.env 게시', '/neodb.env '], ['릴리스 게시', `/releases/${VERSION} `], ['current 게시', '/current ']] as const).map(async ([stage, pat]) => {
      const r = await run(['install', ...tlsArgs(), good], { sigKill: pat });
      expect(r.code, stage).toBe(143);
      expect(r.out, stage).not.toContain('설치 완료');
      for (const n of ['current', 'current-version', 'neodb.env', 'history', 'releases', '.install.lock']) expect(existsSync(join(r.home, n)), `${stage} · ${n}`).toBe(false);
      expect(readdirSync(r.home).filter((n) => n.startsWith('.')), stage).toEqual([]);
      const again = await run(['install', ...tlsArgs(), good], { home: r.home });
      expect(again.err, stage).toBe('');
      expect(again.code, stage).toBe(0);
      expect(readdirSync(join(r.home, 'releases')), stage).toEqual([VERSION]);
    }));
  });

  it('[I-05][TP115A-04] 원래 있던 빈 releases 폴더는 되돌림이 지우지 않는다 — current 게시 직후 신호 · 설치 파일 복사 실패 모두', async () => {
    await Promise.all(([['current 게시 직후 신호', { sigKill: '/current ' }], ['설치 파일 복사 실패', { cpFail: '.env.example' }]] as const).map(async ([label, o]) => {
      const home = join(work, `home-e-${rid()}`);
      mkdirSync(join(home, 'releases'), { recursive: true });
      const r = await run(['install', ...tlsArgs(), good], { home, ...o });
      expect(r.code, label).not.toBe(0);
      expect(existsSync(join(home, 'releases')), label).toBe(true);
      expect(readdirSync(join(home, 'releases')), label).toEqual([]);
      expect(readdirSync(home).sort(), label).toEqual(['releases']);
    }));
  });

  it('[I-05][TP115A-10] 서비스별 기대 개수(compose 설정 — 서비스 목록 · deploy.replicas) = 실제 컨테이너 수 — api 복제본 하나 빠짐 · web 서비스 없음 → 종료 1 · 멈춤', async () => {
    await Promise.all(([['api 복제본 하나 빠짐', '/-api-2 /d', /api 1\/2/], ['web 서비스 없음', '/-web /d', /web 0\/1/]] as const).map(async ([label, sed, want]) => {
      const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_PS_SED: sed } });
      expect(r.code, label).toBe(1);
      expect(r.err, label).toMatch(/컨테이너 수가 compose 설정/);
      expect(r.err, label).toMatch(want);
      expect(r.docker, label).toMatch(/ stop/);
      expect(r.out, label).not.toContain('설치 완료');
    }));
  });

  it('[I-05][TP115A-10] 기대 개수는 compose 설정에서 구한다 — replicas 3인 묶음에 컨테이너 2개면 종료 1 · 복제본 하나가 멈춰 있으면(exited) 준비되지 않아 종료 1 · 정상 설치 요약에 기대 개수', async () => {
    const three = rebuilt((b) => { const p = join(b, 'install/compose.prod.yml'); writeFileSync(p, readFileSync(p, 'utf8').replace('replicas: 2', 'replicas: 3')); });
    const r3 = await run(['install', ...tlsArgs(), three]);
    expect(r3.code).toBe(1);
    expect(r3.err).toMatch(/컨테이너 수가 compose 설정.*api 2\/3/);
    const stopped = await run(['install', ...tlsArgs(), good], { env: { FAKE_PS_SED: 's/-api-2 running healthy/-api-2 exited unhealthy/' } });
    expect(stopped.code).toBe(1);
    expect(stopped.err).toMatch(/준비되지 않았습니다/);
    expect(stopped.err).toMatch(/api 1\/2/);
    expect(stopped.out).not.toContain('설치 완료');
    const ok = await run(['install', ...tlsArgs(), good]);
    expect(ok.code).toBe(0);
    expect(ok.out).toMatch(/서비스별 컨테이너 수 = compose 설정: postgres 1 · db-migrate 1 · backup 1 · api 2 · erd-collab 1 · worker-install 1 · job-worker 1 · web 1/);
    // [T-P6-701] TP6701-01 — 일회성 worker-install이 성공 종료(0)면 준비로 보고(위 ok), 실패 종료면 시간 초과를 기다리지 않고 바로 종료 1
    const failed = await run(['install', ...tlsArgs(), good], { env: { FAKE_EXIT: '-worker-install 1', NEODB_READY_TIMEOUT: '600' } });
    expect(failed.code).toBe(1);
    expect(failed.err).toMatch(/worker-install가 실패했습니다\(종료 1\)/);
    expect(failed.err).not.toMatch(/준비되지 않았습니다/);
  });

  it('[I-05][TP115A-09] 묶음 인자가 링크면 링크를 따라간 일반 파일 크기로 계산 — 여유가 모자라면 종료 1 · 일반 파일이 아니면(폴더) 종료 1', async () => {
    const link = join(work, `bl-${rid()}.tar`);
    mkLink(good, link);
    const need = Math.floor(statSync(good).size / 1024) * 2 + 65536;
    const r = await run(['install', ...tlsArgs(), link], { dfAvail: String(need - 1) });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(new RegExp(`임시 공간이 모자랍니다.*필요 ${need}KiB`));
    expect(r.docker).toBe('');
    expect(existsSync(r.home)).toBe(false);
    const ok = await run(['install', ...tlsArgs(), link], { dfAvail: String(need) });
    expect(ok.err).toBe('');
    expect(ok.code).toBe(0);
    const dir = await run(['install', ...tlsArgs(), fresh('bd')]);
    expect(dir.code).toBe(1);
    expect(dir.err).toMatch(/일반 파일이 아닙니다/);
    expect(dir.docker).toBe('');
  });

  // ───── 수정 4 — 재리뷰 3 TP115A-07(신뢰 경계 — 위협 모델) · 04(게시 완료 값 하나 · 이 실행이 만든 것만 지움) · 09(복사본 기준 판정) ─────
  // 소유 · 권한은 가짜 stat(FAKE_OWN)으로 흉내 — 실제 chown · chmod 판정은 망 분리 확인(리눅스 root)이 본다
  const trustRule = /신뢰 경계/;
  /** 시작 전 거부 — 종료 1 · 신뢰 경계 문구 · docker 0 · 임시 파일 없음 · 설치 홈을 만들지 않음 */
  const trustRejected = (r: Run, label: string) => {
    expect(r.code, `${label} ${r.err}`).toBe(1);
    expect(r.err, label).toMatch(trustRule);
    expect(r.docker, label).toBe('');
    expect(r.leftovers, label).toEqual([]);
  };

  it('[I-05][TP115A-07] 신뢰 경계 — 설치 홈 · 비밀 폴더의 조상이 비root 소유 · 그룹 쓰기 · 기타 쓰기면 시작 전 종료 1 · 아무것도 만들지 않음', async () => {
    const n = `tb-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'p', 'sec'), { recursive: true });
    await Promise.all(([['조상 비root 소유', `${n}/p|1000|755`], ['조상 그룹 쓰기', `${n}/p|0|775`], ['조상 기타 쓰기', `${n}/p|0|757`], ['조상의 조상 그룹 쓰기', `${n}|0|770`]] as const).map(async ([label, own]) => {
      const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'p', 'home'), env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(/NEODB_HOME/);
      expect(readdirSync(join(w, 'p')).sort(), label).toEqual(['sec']);
    }));
    // 이미 있는 비밀 폴더(따로 줌)가 비root 소유 · 그룹 쓰기
    await Promise.all(([['비밀 폴더 비root 소유', `${n}/p/sec|1000|700`], ['비밀 폴더 그룹 쓰기', `${n}/p/sec|0|770`]] as const).map(async ([label, own]) => {
      const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'h2'), secrets: join(w, 'p', 'sec'), env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(/NEODB_SECRETS_DIR/);
      expect(existsSync(join(w, 'h2')), label).toBe(false);
      expect(readdirSync(join(w, 'p', 'sec')), label).toEqual([]);
    }));
  });

  it('[I-05][TP115A-07] 신뢰 경계 — TLS 원본이 비root 소유 · 그룹 · 기타 쓰기 · 그 폴더가 그룹 쓰기 · 일반 파일 아님이면 시작 전 종료 1 · 원본 그대로', async () => {
    const n = `tt-${rid()}`;
    const w = join(work, n);
    const op = operatorTls(join(w, 'op'));
    mkdirSync(join(w, 'op', 'dir.pem'));
    const before = op.state();
    await Promise.all(([
      ['인증서 비root 소유', `${n}/op/neodb-tls-cert|1000|644`, op.args], ['키 그룹 쓰기', `${n}/op/neodb-tls-key|0|660`, op.args],
      ['키 기타 쓰기', `${n}/op/neodb-tls-key|0|606`, op.args], ['원본 폴더 그룹 쓰기', `${n}/op|0|775`, op.args],
      ['원본이 폴더', '', ['--tls-cert', join(w, 'op', 'dir.pem'), '--tls-key', op.key]],
    ] as const).map(async ([label, own, a]) => {
      const r = await run(['install', ...a, good], { home: join(w, 'home'), env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(/--tls-(cert|key)/);
      expect(op.state(), label).toEqual(before);
      expect(existsSync(join(w, 'home')), label).toBe(false);
    }));
  });

  it('[I-05][TP115A-07] 신뢰 경계 — sticky 폴더(/tmp 꼴)는 그 아래 항목이 root 소유일 때만 지나간다 · sticky 폴더 자신 · 비root 항목은 종료 1, root 항목 · 아직 없는 꼬리는 통과', async () => {
    const n = `ts-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'st', 'mine'), { recursive: true });
    mkdirSync(join(w, 'st', 'rooted'));
    const own = `${n}/st|0|1777\n${n}/st/mine|1000|700`;
    await Promise.all(([['sticky 아래 비root 소유 항목', join(w, 'st', 'mine')], ['sticky 아래 비root 항목의 아래', join(w, 'st', 'mine', 'home')], ['sticky 폴더 자신', join(w, 'st')]] as const).map(async ([label, home]) => {
      const r = await run(['install', ...tlsArgs(), good], { home, env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(readdirSync(join(w, 'st', 'mine')), label).toEqual([]);
    }));
    // 그룹 쓰기인데 sticky가 아니면 아래 항목이 root여도 거부
    trustRejected(await run(['install', ...tlsArgs(), good], { home: join(w, 'st', 'rooted', 'home'), env: { FAKE_OWN: `${n}/st|0|0777` } }), 'sticky 아닌 기타 쓰기 폴더');
    await Promise.all(([['sticky 아래 root 항목', join(w, 'st', 'rooted', 'home')], ['sticky 아래 아직 없는 꼬리', join(w, 'st', 'new')]] as const).map(async ([label, home]) => {
      const ok = await run(['install', ...tlsArgs(), good], { home, env: { FAKE_OWN: own } });
      expect(ok.err, label).toBe('');
      expect(ok.code, label).toBe(0);
    }));
  });

  it('[I-05][TP115A-07] 신뢰 경계 — 링크는 따라간 실제 경로와 그 조상을 같은 규칙으로 본다 · 비root 소유 폴더로 가는 링크 · sticky 폴더 안 비root 소유 링크 → 종료 1, root 폴더로 가는 링크 → 통과', async () => {
    const n = `tl-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'nr'), { recursive: true });
    mkdirSync(join(w, 'st'));
    mkdirSync(join(w, 'real'));
    mkLink(join(w, 'nr'), join(w, 'link-nr'));
    mkLink(join(w, 'real'), join(w, 'st', 'lnk'));
    mkLink(join(w, 'real'), join(w, 'link-real'));
    const own = `${n}/nr|1000|755\n${n}/st|0|1777\n${n}/st/lnk|1000|777`;
    await Promise.all(([
      ['설치 홈이 비root 소유 폴더로 가는 링크', { home: join(w, 'link-nr') }], ['설치 홈이 그 링크 아래', { home: join(w, 'link-nr', 'home') }],
      ['비밀 폴더가 비root 소유 폴더로 가는 링크', { home: join(w, 'h3'), secrets: join(w, 'link-nr') }], ['sticky 폴더 안 비root 소유 링크', { home: join(w, 'st', 'lnk') }],
    ] as const).map(async ([label, o]) => {
      const r = await run(['install', ...tlsArgs(), good], { ...o, env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(readdirSync(join(w, 'nr')), label).toEqual([]);
      expect(readdirSync(join(w, 'real')), label).toEqual([]);
      expect(existsSync(join(w, 'h3')), label).toBe(false);
    }));
    const ok = await run(['install', ...tlsArgs(), good], { home: join(w, 'link-real'), env: { FAKE_OWN: own } });
    expect(ok.err).toBe('');
    expect(ok.code).toBe(0);
    expect(readdirSync(join(w, 'real'))).toContain('releases');
  });

  it('[I-05][TP115A-07] root가 아니면 install 거부(시작 전 종료 1) · 설치가 만든 폴더(설치 홈 · 비밀 폴더)는 만든 직후 소유 · 권한을 다시 확인해 어긋나면 쓰기 전에 종료 1', async () => {
    const n = `tr-${rid()}`;
    const w = join(work, n);
    mkdirSync(w);
    const nonRoot = await run(['install', ...tlsArgs(), good], { home: join(w, 'home'), env: { FAKE_UID: '1000' } });
    expect(nonRoot.code).toBe(1);
    expect(nonRoot.err).toMatch(/root로 실행/);
    expect(nonRoot.docker).toBe('');
    expect(existsSync(join(w, 'home'))).toBe(false);
    // 설치 홈 — 사전 점검 때는 없었고, 만든 뒤 보니 비root 소유(그 사이 다른 사용자가 만든 흉내) → 잠금 · 불러오기 전에 종료 1
    const home = await run(['install', ...tlsArgs(), good], { home: join(w, 'h1'), env: { FAKE_OWN: `${n}/h1|1000|700` } });
    expect(home.code).toBe(1);
    expect(home.err).toMatch(trustRule);
    expect(home.err).toMatch(/만든 뒤/);
    expect(home.docker).not.toMatch(/^load /m);
    expect(existsSync(join(w, 'h1', '.install.lock'))).toBe(false);
    // 비밀 폴더 — 만든 뒤 그룹 쓰기 → 비밀 도구 · TLS 사본 · 기동 전에 종료 1
    const sec = await run(['install', ...tlsArgs(), good], { home: join(w, 'h2'), env: { FAKE_OWN: `${n}/h2/secrets|0|770` } });
    expect(sec.code).toBe(1);
    expect(sec.err).toMatch(trustRule);
    expect(sec.docker).toMatch(/^load /m);
    expect(sec.docker).not.toMatch(/^run /m);
    expect(sec.docker).not.toMatch(/ up /);
    expect(existsSync(join(w, 'h2', 'secrets', 'neodb-tls-cert'))).toBe(false);
  });

  it('[I-05][TP115A-04] 게시 완료 표시 직전 신호(current 게시 직후) → 완전히 되돌림 · 원래 있던 빈 releases · 운영자 neodb.env 보존 / 직후 신호(비밀 폴더 만들기 직후) → 설치 상태 온전', async () => {
    const home = join(work, `home-p-${rid()}`);
    mkdirSync(join(home, 'releases'), { recursive: true });
    writeFileSync(join(home, 'neodb.env'), 'OPERATOR=1\n');
    const pre = await run(['install', ...tlsArgs(), good], { home, sigKill: '/current ' });
    expect(pre.code).toBe(143);
    expect(readdirSync(home).sort()).toEqual(['neodb.env', 'releases']);
    expect(readdirSync(join(home, 'releases'))).toEqual([]);
    expect(readFileSync(join(home, 'neodb.env'), 'utf8')).toBe('OPERATOR=1\n');
    const home2 = join(work, `home-q-${rid()}`);
    const post = await run(['install', ...tlsArgs(), good], { home: home2, sigKill: '/secrets ' });
    expect(post.code).toBe(143);
    expect(post.out).not.toContain('설치 완료');
    expect(existsSync(join(home2, 'releases', VERSION, 'install', 'compose.prod.yml'))).toBe(true);
    expect(existsSync(join(home2, 'current')) || existsSync(join(home2, 'current-version'))).toBe(true);
    expect(existsSync(join(home2, 'neodb.env'))).toBe(true);
    expect(readdirSync(home2).filter((x) => x.startsWith('.'))).toEqual([]);
  });

  it('[I-05][TP115A-04] 기록한 경로가 다른 폴더로 바뀌어 있으면 지우지 않는다(장치:inode 대조) — 경고 · 복구 안내, 이 실행이 만든 것만 지움', async () => {
    await Promise.all(([
      ['releases/<판>', `/releases/${VERSION} `, `mv "$NEODB_HOME/releases/${VERSION}" "$NEODB_HOME/moved"; mkdir "$NEODB_HOME/releases/${VERSION}"; echo keep > "$NEODB_HOME/releases/${VERSION}/precious"`],
      ['neodb.env', '/neodb.env ', 'mv "$NEODB_HOME/neodb.env" "$NEODB_HOME/moved"; mkdir "$NEODB_HOME/neodb.env"; echo keep > "$NEODB_HOME/neodb.env/precious"'],
    ] as const).map(async ([label, pat, swap]) => {
      const home = join(work, `home-s-${rid()}`);
      const r = await run(['install', ...tlsArgs(), good], { home, sigKill: pat, env: { FAKE_BEFORE_KILL: swap } });
      expect(r.code, label).toBe(143);
      expect(r.err, label).toMatch(/지우지 않았습니다/);
      const kept = label === 'neodb.env' ? join(home, 'neodb.env', 'precious') : join(home, 'releases', VERSION, 'precious');
      expect(readFileSync(kept, 'utf8'), label).toBe('keep\n');
      expect(existsSync(join(home, 'current')), label).toBe(false);
      expect(readdirSync(home).filter((x) => x.startsWith('.')), label).toEqual([]);
    }));
  });

  // ───── 수정 5 — 재리뷰 4 TP115A-07 잔여(releases · neodb.env · 한 칸씩 만들기 · 링크 대상 줄바꿈) · 11(TMPDIR) · 12(--pubkey) · 04 잔여(장치 · 지연 신호) · 09 잔여(fd 고정) ─────
  /** 쓰는 쪽 없는 FIFO에서 막혀도 120초 뒤 풀어 주는 구조자(FIFO를 읽기 · 쓰기로 열었다 닫음 — 읽는 쪽이 없으면 막히지 않음). 시험이 고아 프로세스를 남기지 않게 */
  const rescue = (p: string) => `( sleep 120; : <> '${posixPath(p)}' ) >/dev/null 2>&1 &`;

  it('[I-05][TP115A-09] 묶음은 한 번 연 fd로 고정한다 — 연 뒤 경로가 쓰는 쪽 없는 FIFO로 바뀌어도 막히지 않고 처음 연 일반 파일을 복사해 설치', async () => {
    const d = fresh('fifo');
    const b = join(d, `${TOP}.tar`);
    writeFileSync(b, readFileSync(good));
    // df(공간 점검 — 예전 코드는 경로 검사 뒤 · 복사 전, 지금은 fd를 연 뒤)에서 원본 경로를 쓰는 쪽 없는 FIFO로 바꾼다
    // 구조자는 시험에서 띄운다(df 명령 치환 안에서 띄우면 윈도우에서는 치환이 그 프로세스를 기다린다) — 실행 슬롯을 얻은 뒤 r.ms와 같은 시점에(TP2009-01)
    const hook = `rm -f '${posixPath(b)}'; mkfifo '${posixPath(b)}'`;
    const r = await run(['install', ...tlsArgs(), b], { dfAvail: '999999999', env: { FAKE_DF_HOOK: hook }, onStart: () => { spawnSync(BASH, ['-c', rescue(b)], { encoding: 'utf8' }); } });
    const took = r.ms;
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    expect(took, `${took}ms — FIFO에서 기다렸다`).toBeLessThan(110_000);
    expect(existsSync(join(r.home, 'releases', VERSION, 'install', 'compose.prod.yml'))).toBe(true);
  });

  it('[I-05][TP115A-09] 원본이 처음부터 쓰는 쪽 없는 FIFO면 막히지 않고 종료 1 · docker 0 · 아무것도 만들지 않음', async () => {
    const d = fresh('fifo0');
    const b = join(d, `${TOP}.tar`);
    const mk = spawnSync(BASH, ['-c', `mkfifo '${posixPath(b)}'`], { encoding: 'utf8' });
    expect(mk.status, mk.stderr).toBe(0);
    // 구조자는 실행 슬롯을 얻은 뒤 r.ms와 같은 시점에 띄운다(TP2009-01)
    const r = await run(['install', ...tlsArgs(), b], { onStart: () => { spawnSync(BASH, ['-c', rescue(b)], { encoding: 'utf8' }); } });
    expect(r.ms).toBeLessThan(110_000);
    expect(r.code).toBe(1);
    // 신뢰 경계(묶음 — 일반 파일만)가 먼저 거부한다. 윈도우 FIFO는 권한이 666으로 보여 쓰기 가능 문구가 먼저 나올 수 있다(리눅스 확인은 망 분리 확인)
    expect(r.err).toMatch(/신뢰 경계.*묶음.*(일반 파일이 아닙니다|쓸 수 있습니다)/);
    expect(r.docker).toBe('');
    expect(existsSync(r.home)).toBe(false);
    expect(r.leftovers).toEqual([]);
  });

  it('[I-05][TP115A-07] 신뢰 경계 인벤토리 — 이미 있는 releases(비어 있어도) · neodb.env가 비root 소유 · 그룹 쓰기면 시작 전 종료 1 · 아무것도 바꾸지 않음', async () => {
    await Promise.all(([
      ['빈 releases 비root 소유', 'releases', 'releases|1000|755', /신뢰 경계.*releases/], ['빈 releases 그룹 쓰기', 'releases', 'releases|0|775', /신뢰 경계.*releases/],
      ['neodb.env 비root 소유', 'neodb.env', 'neodb.env|1000|644', /신뢰 경계.*neodb\.env/], ['neodb.env 그룹 쓰기', 'neodb.env', 'neodb.env|0|664', /신뢰 경계.*neodb\.env/],
    ] as const).map(async ([label, mk, own, re]) => {
      const n = `ti-${rid()}`;
      const home = join(work, n);
      mkdirSync(home);
      if (mk === 'releases') mkdirSync(join(home, 'releases')); else writeFileSync(join(home, 'neodb.env'), 'OPERATOR=1\n');
      const r = await run(['install', ...tlsArgs(), good], { home, env: { FAKE_OWN: `${n}/${own}` } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(re);
      expect(readdirSync(home), label).toEqual([mk]);
      if (mk === 'neodb.env') expect(readFileSync(join(home, 'neodb.env'), 'utf8'), label).toBe('OPERATOR=1\n');
    }));
  });

  it('[I-05][TP115A-07] 없는 경로는 검증한 부모 아래 한 칸씩 만든다(mkdir -p 아님) — 사이에 비root가 먼저 만든 칸이 있으면 그 안에 아무것도 만들지 않고 종료 1', async () => {
    const n = `tm-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'st'), { recursive: true });
    // 사전 점검 때는 st/new가 없다 → 첫 docker 호출(설치 홈을 만들기 전)에 ‘다른 사용자’가 st/new를 만든다(FAKE_OWN이 UID 1000으로 보임)
    const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'st', 'new', 'a', 'b'), env: { FAKE_OWN: `${n}/st|0|1777\n${n}/st/new|1000|755`, FAKE_ON_VERSION: `mkdir '${posixPath(join(w, 'st', 'new'))}'` } });
    expect(r.code, r.err).toBe(1);
    expect(r.err).toMatch(/신뢰 경계.*root 소유가 아닙니다/);
    expect(readdirSync(join(w, 'st', 'new'))).toEqual([]);
    expect(r.docker).not.toMatch(/^load /m);
  });

  it('[I-05][TP115A-07] 링크 대상 끝의 줄바꿈 — 검사 경로와 실제 경로가 달라지지 않게 줄바꿈이 든 링크 대상은 거부(종료 1)', async () => {
    const w = join(work, `tn-${rid()}`);
    mkdirSync(join(w, 'real'), { recursive: true });
    // 끝 줄바꿈은 프로세스 인자로 넘기면 사라진다 — bash 안에서 printf로 만든다
    const ln = spawnSync(BASH, ['-c', 't=$(printf "%s\\nx" "$1"); t=${t%x}; ln -s "$t" "$2"', 'ln', posixPath(join(w, 'real')), posixPath(join(w, 'lnk'))], { encoding: 'utf8', env: { ...process.env, MSYS: 'winsymlinks:sys' } });
    expect(ln.status, ln.stderr).toBe(0);
    const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'lnk') });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/신뢰 경계.*줄바꿈/);
    expect(r.docker).toBe('');
    expect(readdirSync(join(w, 'real'))).toEqual([]);
  });

  it('[I-05][TP115A-11] TMPDIR — 실제 경로와 조상을 신뢰 경계로 본다: 비root 소유 · sticky 아닌 기타 쓰기면 작업 폴더를 만들기 전에 종료 1, root 소유 sticky 폴더는 통과', async () => {
    const n = `tx-${rid()}`;
    const w = join(work, n);
    await Promise.all(([['TMPDIR 비root 소유', `${n}/t|1000|700`], ['TMPDIR sticky 아닌 기타 쓰기', `${n}/t|0|777`], ['TMPDIR 조상 그룹 쓰기', `${n}|0|775`]] as const).map(async ([label, own]) => {
      const t = join(w, 't');
      mkdirSync(t, { recursive: true });
      const r = await run(['install', ...tlsArgs(), good], { env: { TMPDIR: posixPath(t), FAKE_OWN: own } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(/TMPDIR/);
      expect(readdirSync(t), label).toEqual([]);
      expect(existsSync(r.home), label).toBe(false);
    }));
    const t2 = join(w, 's');
    mkdirSync(t2);
    const ok = await run(['install', ...tlsArgs(), good], { env: { TMPDIR: posixPath(t2), FAKE_OWN: `${n}/s|0|1777` } });
    expect(ok.err).toBe('');
    expect(ok.code).toBe(0);
    expect(readdirSync(t2)).toEqual([]);
  });

  it('[I-05][TP115A-12] --pubkey · 묶음 원본도 신뢰 경계 — 공개 키가 비root 소유 · 그룹 쓰기 · 그 폴더 그룹 쓰기, 묶음이 비root 소유면 openssl · 풀기 전에 종료 1', async () => {
    const n = `tk-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'keys'), { recursive: true });
    const pub = join(w, 'keys', 'pub.pem');
    writeFileSync(pub, '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----\n');
    const b = join(w, `${TOP}.tar`);
    writeFileSync(b, readFileSync(good));
    await Promise.all(([
      ['공개 키 비root 소유', `${n}/keys/pub.pem|1000|644`, ['--pubkey', pub], /--pubkey/], ['공개 키 그룹 쓰기', `${n}/keys/pub.pem|0|664`, ['--pubkey', pub], /--pubkey/],
      ['공개 키 폴더 그룹 쓰기', `${n}/keys|0|775`, ['--pubkey', pub], /--pubkey/], ['묶음 비root 소유', `${n}/${TOP}.tar|1000|644`, [], /묶음/],
    ] as const).map(async ([label, own, a, re]) => {
      const r = await run(['install', ...a, ...tlsArgs(), b], { env: { FAKE_OWN: own } });
      trustRejected(r, label);
      expect(r.err, label).toMatch(re);
      expect(existsSync(r.home), label).toBe(false);
    }));
  });

  it('[I-05][TP115A-04] 게시는 같은 파일 시스템 안 이름 바꾸기만 — 이미 있는 releases가 설치 홈과 다른 장치면 불러오기 · 게시 전에 종료 1 · 아무것도 바꾸지 않음', async () => {
    const n = `td-${rid()}`;
    const home = join(work, n);
    mkdirSync(join(home, 'releases'), { recursive: true });
    const r = await run(['install', ...tlsArgs(), good], { home, env: { FAKE_DEV: `${n}/releases|987654` } });
    expect(r.code, r.err).toBe(1);
    expect(r.err).toMatch(/다른 파일 시스템/);
    expect(r.docker).not.toMatch(/^load /m);
    expect(readdirSync(home)).toEqual(['releases']);
    expect(readdirSync(join(home, 'releases'))).toEqual([]);
  });

  it('[I-05][TP115A-04] 임시 폴더를 만든 직후 · 장치:inode 기록 전 신호 → 기록이 끝난 뒤 처리(지연) — 작업 폴더 · .incoming을 남기지 않고 경고 없음 · 종료 143', async () => {
    await Promise.all(([['작업 폴더(STAGE)', '/neodb-install.'], ['게시 임시 폴더(.incoming)', '/.incoming.']] as const).map(async ([label, pat]) => {
      const r = await run(['install', ...tlsArgs(), good], { sigKill: pat });
      expect(r.code, `${label} ${r.err}`).toBe(143);
      expect(r.err, label).not.toMatch(/지우지 않았습니다/);
      expect(r.leftovers, label).toEqual([]);
      expect(existsSync(r.home) ? readdirSync(r.home).filter((x) => x.startsWith('.')) : [], label).toEqual([]);
    }));
  });

  // ───── T-P6-702 — 설치기 마무리(출시 전 필수): F-260 umask · F-261 마운트 경계 · F-262 한 번 열기 · F-337 신뢰 경계 캐시 ─────
  it('[T-P6-702][F-260] 호출자 umask가 000이어도 install은 umask 022로 일한다 — 불러오기 등 하위 명령이 보는 umask 0022 · 종료 0', async () => {
    const f = join(work, `umask-${rid()}.txt`);
    const r = await run(['install', ...tlsArgs(), good], { env: { NEODB_TEST_UMASK: '000', FAKE_ON_LOAD: `umask > '${fwd(f)}'` } });
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    expect(readFileSync(f, 'utf8').trim()).toBe('0022');
  });

  it('[T-P6-702][F-261] 장치 번호가 같아도 releases가 다른 마운트(bind mount)면 — 하드 링크 시험이 실패해 게시 전에 종료 1 · 아무것도 게시하지 않음 · 시험 링크 남기지 않음', async () => {
    const n = `bm-${rid()}`;
    const home = join(work, n);
    mkdirSync(join(home, 'releases'), { recursive: true });
    const r = await run(['install', ...tlsArgs(), good], { home, lnXdev: `${n}/releases/` });
    expect(r.code, r.err).toBe(1);
    expect(r.err).toMatch(/다른 마운트/);
    expect(r.docker).not.toMatch(/ up -d/);
    expect(readdirSync(home)).toEqual(['releases']);
    expect(readdirSync(join(home, 'releases'))).toEqual([]);
    expect(r.leftovers).toEqual([]);
  });

  it('[T-P6-702][F-261] 설치 홈이 root 소유 링크면 링크를 따라간 실제 폴더의 장치로 비교 — 링크 자체 장치가 달라도 정상 게시 · 종료 0', async () => {
    const n = `hl-${rid()}`;
    const w = join(work, n);
    mkdirSync(join(w, 'real'), { recursive: true });
    mkLink(join(w, 'real'), join(w, 'link'));
    const r = await run(['install', ...tlsArgs(), good], { home: join(w, 'link'), env: { FAKE_DEV: `${n}/link|424242` } });
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    expect(readdirSync(join(w, 'real', 'releases'))).toEqual([VERSION]);
  });

  it('[T-P6-702][F-337] 신뢰 경계 — 같은 실행 안에서 통과한 칸은 다시 stat하지 않는다(/는 한 번 · 같은 경로 두 번 없음) · 종료 0', async () => {
    const f = join(work, `statlog-${rid()}.txt`);
    const r = await run(['install', ...tlsArgs(), good], { env: { FAKE_STAT_LOG: fwd(f) } });
    expect(r.err).toBe('');
    expect(r.code).toBe(0);
    const lines = readFileSync(f, 'utf8').trim().split('\n');
    expect(lines.filter((l) => l === '/')).toHaveLength(1);
    expect(lines.filter((l, i) => lines.indexOf(l) !== i)).toEqual([]);
  });

  it('[T-P6-702][F-337] 캐시는 통과한 칸만 — 설치가 만든 칸 · 처음 없던 칸은 만든 뒤 다시 보고, 비root 칸은 그대로 거부(종료 1)', async () => {
    const n = `tc-${rid()}`;
    mkdirSync(join(work, n));
    const r = await run(['install', ...tlsArgs(), good], { home: join(work, n, 'h'), env: { FAKE_OWN: `${n}|1000|755` } });
    trustRejected(r, '비root 조상');
  });
});

// ───────────────────── 망 분리 설치 확인 판정(scripts/release-install-check-lib.mjs — TP115A-08) ─────────────────────
describe('[T-P1-15a] 망 분리 설치 확인 — 전후 비교 · 비밀 파일 소유 판정(TP115A-08)', { timeout: 60_000 }, () => {
  const D = 'a'.repeat(32);
  const res = (stdout: string, code = 0) => ({ code, stdout, stderr: '' });
  const H = 'c'.repeat(64);
  /** TLS 원본 폴더 항목 한 줄 — `T <이름> <유형 f|d|l|o> <UID:GID:권한> <내용 해시|->` */
  const tl = (name: string, kind = 'f', hash = H, own = '0:0:644') => `T ${name} ${kind} ${own} ${hash}`;
  const snapOut = (t = [tl('cert.pem'), tl('key.pem')], d = D, f = '12', h = '12') => `${t.join('\n')}\n${d} ${f} ${h}\n`;
  const okLine = snapOut();

  it('[TP115A-08] 수집 명령이 실패하면(종료 코드 ≠ 0) 결과 줄이 같아도 ‘같음’이 아니다', () => {
    expect(sameSnap(parseSnap(res(okLine)), parseSnap(res(okLine)))).toBe(true);
    const bad = parseSnap(res(okLine, 1));
    expect(bad.ok).toBe(false);
    expect(sameSnap(bad, bad)).toBe(false);
  });

  it('[TP115A-08] 결과가 불완전하면(빈 출력 · 요약 꼴 · 일반 파일 수 ≠ 내용 해시 수 · TLS 원본 이름 빠짐) ‘같음’이 아니다', () => {
    for (const out of ['', snapOut(undefined, D, '12', '11'), snapOut([tl('cert.pem')]), snapOut(undefined, 'zz'), snapOut(undefined, D, '0', '0'), snapOut(undefined, D, 'x', '12'), `${D} 12 12`]) {
      const s = parseSnap(res(out));
      expect(s.ok, out).toBe(false);
      expect(sameSnap(s, s), out).toBe(false);
    }
    expect(sameSnap(parseSnap(res(okLine)), parseSnap(res(snapOut(undefined, 'b'.repeat(32)))))).toBe(false);
  });

  it('[TP115A-08] 기대 이름마다 일반 파일 + 그 파일의 해시를 묶어 본다 — 이름 하나가 폴더 · 링크 · 해시 없음 · 목록 밖 이름이면 불완전, 소유 · 권한 · 해시가 바뀌면 같지 않음', () => {
    for (const [label, t] of [['cert.pem이 폴더', [tl('cert.pem', 'd', '-'), tl('key.pem')]], ['key.pem이 링크', [tl('cert.pem'), tl('key.pem', 'l', '-')]],
      ['cert.pem 해시 없음', [tl('cert.pem', 'f', '-'), tl('key.pem')]], ['목록 밖 이름', [tl('cert.pem'), tl('key.pem'), tl('extra.pem')]], ['소유 · 권한 꼴 아님', [tl('cert.pem', 'f', H, 'x'), tl('key.pem')]]] as const) {
      const p = parseSnap(res(snapOut([...t])));
      expect(p.ok, label).toBe(false);
      expect(p.reason, label).toMatch(/cert\.pem|key\.pem|extra\.pem/);
    }
    const base = parseSnap(res(okLine));
    expect(base.ok, base.reason).toBe(true);
    expect(sameSnap(base, parseSnap(res(snapOut([tl('cert.pem'), tl('key.pem', 'f', H, '0:0:600')]))))).toBe(false);
    expect(sameSnap(base, parseSnap(res(snapOut([tl('cert.pem'), tl('key.pem', 'f', 'd'.repeat(64))]))))).toBe(false);
  });

  it('[TP115A-08] 수집 스크립트 — 실제 sh로 돌려 docker 실패 · 폴더 없음이면 종료 ≠ 0, 정상이면 완전한 요약(일반 파일 수 = 해시 수 · TLS 이름)', () => {
    const w = fresh('snap');
    const home = join(w, 'home');
    const tlsd = join(w, 'tls');
    mkdirSync(join(home, 'secrets'), { recursive: true });
    mkdirSync(tlsd);
    writeFileSync(join(home, 'secrets', 'neodb-secret-db-app'), 'x');
    writeFileSync(join(tlsd, 'cert.pem'), 'c');
    writeFileSync(join(tlsd, 'key.pem'), 'k');
    mkdirSync(join(w, 'bin'));
    writeFileSync(join(w, 'bin', 'docker'), '#!/bin/sh\n[ "${FAKE_DOCKER_FAIL:-}" != 1 ] || exit 1\necho "id-$1"\n', { mode: 0o755 });
    const sh = (script: string, env: Record<string, string> = {}) => {
      const r = spawnSync(BASH, ['-c', `export PATH="$T_BIN:$PATH"; ${script}`], { encoding: 'utf8', env: { ...process.env, T_BIN: posixPath(join(w, 'bin')), ...env } });
      return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
    };
    const good1 = parseSnap(sh(snapScript(fwd(home), fwd(tlsd))));
    expect(good1.ok, good1.reason).toBe(true);
    expect(good1.files).toBe(3);
    expect(good1.hashed).toBe(3);
    expect(sameSnap(good1, parseSnap(sh(snapScript(fwd(home), fwd(tlsd)))))).toBe(true);
    const dockerFail = sh(snapScript(fwd(home), fwd(tlsd)), { FAKE_DOCKER_FAIL: '1' });
    expect(dockerFail.code).not.toBe(0);
    expect(parseSnap(dockerFail).ok).toBe(false);
    const noDir = sh(snapScript(fwd(join(w, 'no-such')), fwd(tlsd)));
    expect(noDir.code).not.toBe(0);
    expect(parseSnap(noDir).ok).toBe(false);
    // 기대 이름 하나(cert.pem)가 일반 파일이 아니라 폴더(안에 파일 하나 — 일반 파일 수 = 해시 수는 그대로)면 불완전
    const tlsDir = join(w, 'tls-dir');
    mkdirSync(join(tlsDir, 'cert.pem'), { recursive: true });
    writeFileSync(join(tlsDir, 'cert.pem', 'inner'), 'c');
    writeFileSync(join(tlsDir, 'key.pem'), 'k');
    const asDir = sh(snapScript(fwd(home), fwd(tlsDir)));
    expect(asDir.code, asDir.stderr).toBe(0);
    const pd = parseSnap(asDir);
    expect(pd.ok).toBe(false);
    expect(pd.reason).toMatch(/cert\.pem/);
    expect(sameSnap(pd, pd)).toBe(false);
  });

  it('[TP115A-08] TLS 원본 폴더의 직계 항목을 숨김 이름까지 모두 모은다(. · ..만 뺌) — ..x · .x 추가 항목이 있으면 불완전', () => {
    const w = fresh('snaph');
    const home = join(w, 'home');
    mkdirSync(home);
    writeFileSync(join(home, 'f'), 'x');
    mkdirSync(join(w, 'bin'));
    writeFileSync(join(w, 'bin', 'docker'), '#!/bin/sh\necho "id-$1"\n', { mode: 0o755 });
    const sh = (script: string) => {
      const r = spawnSync(BASH, ['-c', `export PATH="$T_BIN:$PATH"; ${script}`], { encoding: 'utf8', env: { ...process.env, T_BIN: posixPath(join(w, 'bin')) } });
      return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
    };
    for (const extra of ['..x', '.x', '...', '..x.pem']) {
      const t = join(w, `tls-${extra.replace(/\./g, 'd')}`);
      mkdirSync(t);
      writeFileSync(join(t, 'cert.pem'), 'c');
      writeFileSync(join(t, 'key.pem'), 'k');
      expect(parseSnap(sh(snapScript(fwd(home), fwd(t)))).ok, `${extra} 전`).toBe(true);
      writeFileSync(join(t, extra), 'hidden');
      const r = sh(snapScript(fwd(home), fwd(t)));
      expect(r.code, r.stderr).toBe(0);
      const p = parseSnap(r);
      expect(p.ok, extra).toBe(false);
      expect(p.reason, extra).toContain(extra);
    }
  });

  it('[TP115A-08][T-P6-703][F-1834] 비밀 파일 17개(운영 쓰기 역할 2 · 저장소 복호화 키 999 · 앱 비밀 3개 1000 포함) — 기대 목록은 설치가 만드는 파일(writeSecrets) · compose secrets와 같은 근원 · 이름별 기대 UID · 0400 · 수집 실패면 불합격', () => {
    expect(SECRET_UIDS['neodb-secret-backup-cipher']).toBe(999);
    // 기대 목록을 손으로 적지 않고 설치 확인과 같은 근원(설치가 실제로 만드는 비밀 파일 + TLS 사본 2, compose secrets 포함)에서 읽는다(TP6703-RR1-03 — 다시 어긋나지 않게)
    const sdir = mkdtempSync(join(tmpdir(), 'neodb-sec-'));
    let made: string[];
    try {
      writeSecrets({ dir: sdir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx: { chmodSync: () => {}, chownSync: () => {}, statSync }, platform: 'win32' });
      made = [...readdirSync(sdir), 'neodb-tls-cert', 'neodb-tls-key'].sort();
    } finally { rmSync(sdir, { recursive: true, force: true }); }
    expect(Object.keys(SECRET_UIDS).sort()).toEqual(made);
    for (const n of composeSecrets(readFileSync(join(ROOT, 'infra/compose.prod.yml'), 'utf8').replace(/\r\n/g, '\n'))) expect(made).toContain(n);
    for (const n of Object.values(APP_SECRETS) as string[]) expect(SECRET_UIDS[n]).toBe(1000);
    expect(made).toEqual([
      'neodb-secret-backup-cipher', 'neodb-secret-collab-rpc', 'neodb-secret-db-app', 'neodb-secret-db-app-scram', 'neodb-secret-db-backup', 'neodb-secret-db-backup-scram',
      // F-1834 운영 쓰기 역할(neodb_ops_worker)
      'neodb-secret-db-ops-worker', 'neodb-secret-db-ops-worker-scram', 'neodb-secret-db-owner', 'neodb-secret-db-owner-scram',
      'neodb-secret-db-ro', 'neodb-secret-db-ro-scram', 'neodb-secret-db-super', 'neodb-secret-dict-row-sig', 'neodb-secret-erd-render', 'neodb-tls-cert', 'neodb-tls-key',
    ]);
    const lines = Object.entries(SECRET_UIDS).map(([n, u]) => `400 ${u} ${n}`);
    const good2 = secretOwners(res(lines.join('\n')));
    expect(good2.ok).toBe(true);
    expect(good2.matched).toBe(made.length);
    expect(good2.matched).toBe(17);
    // 수는 11 그대로인데 이름 하나가 다름
    expect(secretOwners(res([...lines.slice(1), '400 999 neodb-secret-db-extra'].join('\n'))).ok).toBe(false);
    // 같은 이름 두 번(수 11)
    expect(secretOwners(res([...lines.slice(1), lines[1]!].join('\n'))).ok).toBe(false);
    // 이름별 UID — app을 postgres UID로(패턴이 아니라 이름별 기대값)
    expect(secretOwners(res(lines.map((l) => (l.endsWith(' neodb-secret-db-app') ? '400 999 neodb-secret-db-app' : l)).join('\n'))).ok).toBe(false);
    expect(secretOwners(res(lines.map((l) => (l.endsWith(' neodb-tls-key') ? '440 101 neodb-tls-key' : l)).join('\n'))).ok).toBe(false);
    expect(secretOwners(res(lines.join('\n'), 1)).ok).toBe(false);
  });
});
