// [T-P1-18] 진입 스크립트(sh)를 실제로 실행하는 시험 — infra/docker/api-entrypoint.sh · infra/docker/postgres/neodb-postgres-entrypoint.sh.
// 비밀 파일 권한(소유자 = 컨테이너 UID · 모드 정확히 0400 · 매 기동, 리뷰 TP118-05)과 값 풀이(끝의 LF 하나만 · CR 거부, TP118-08)를 본다.
// 리눅스 컨테이너를 한 번만 띄워(개발 compose와 같은 postgres 이미지 — dash · coreutils · setpriv · 공식 진입점이 들어 있다) 모든 장면을 돌린다:
// 루트로 장면별 비밀 파일(내용 · 소유자 · 모드)을 만들고, 장면이 정한 UID로 내려가 스크립트를 실행해 종료 코드 · 출력을 받는다.
// 호스트 파일을 마운트하지 않는다(Docker Desktop 마운트는 권한 · 소유를 싣지 못한다) — 스크립트와 장면은 표준 입력으로 넘긴다.
// Docker CLI가 없으면 실패한다(건너뛰지 않음 — docs/arch/02-dev-setup.md 전제).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { findSecretLeaks, percentEncodeAll, scramVerifier } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { verifyScram, writeSecrets } from '../prod-run-lib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p));
/** 개발 compose가 고정한 postgres 이미지(다이제스트) — postgres.Dockerfile의 기반과 같다 */
const IMAGE = /image:\s*(postgres:[^\s@]+@sha256:[0-9a-f]{64})/.exec(read('infra/docker-compose.dev.yml').toString('utf8'))![1]!;

/** 주소를 깨뜨리는 글자를 일부러 넣은 비밀번호(보이는 ASCII) */
const PW = 'Abc-123_xyz~!@:/#%';
const OWNER_PW = 'Owner-Pass_9876+=?';
const SCRAM_PW = 'Scram-Password-1234';
const VERIFIER = scramVerifier(SCRAM_PW) as string;
const urlOf = (user: string, pw: string) => `postgres://${user}:${percentEncodeAll(pw) as string}@neodb-postgres:5432/neodb`;
const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64');

type FileSpec = { name: string; content: string | Buffer; mode: string; owner: number };
type Scene = { id: string; entry: 'api' | 'pg'; uid: number; files: FileSpec[]; env: Record<string, string>; args: string; data: 'empty' | 'existing' };
type Result = { code: number; out: string; err: string };
const scenes: Scene[] = [];

/** api 진입 스크립트 장면 — 기본: UID 1000 · neodb-secret-db-app(소유 1000 · 0400 · 내용 PW) · NEODB_DB_ROLE=app */
function apiScene(id: string, o: { content?: string | Buffer | null; mode?: string; owner?: number; uid?: number; role?: string | null; env?: Record<string, string>; args?: string; extra?: FileSpec[] } = {}) {
  const role = o.role === undefined ? 'app' : o.role;
  const name = `neodb-secret-db-${role === 'owner' || role === 'worker-install' ? 'owner' : 'app'}`;
  scenes.push({ id, entry: 'api', uid: o.uid ?? 1000, data: 'empty',
    files: [...(o.content === null ? [] : [{ name, content: o.content ?? PW, mode: o.mode ?? '0400', owner: o.owner ?? 1000 }]), ...(o.extra ?? [])],
    env: { ...(role ? { NEODB_DB_ROLE: role } : {}), ...o.env }, args: o.args ?? '/w/bin/show-url' });
}
/** postgres 진입 스크립트 장면 — 기본: UID 999 · 비밀 5개(소유 999 · 0400) · 빈 데이터 폴더(첫 기동) · `postgres --version` */
function pgScene(id: string, o: { mode?: string; owner?: number; uid?: number; data?: 'empty' | 'existing'; env?: Record<string, string>; args?: string; over?: Record<string, string | Buffer>; drop?: string[] } = {}) {
  // F-1834 — 운영 쓰기 역할(neodb_ops_worker) 검증값도 postgres가 받는다(비밀 6개)
  const contents: Record<string, string | Buffer> = { 'neodb-secret-db-super': PW,
    ...Object.fromEntries(['owner', 'app', 'ro', 'backup', 'ops-worker'].map((r) => [`neodb-secret-db-${r}-scram`, VERIFIER])), ...o.over };
  for (const n of o.drop ?? []) delete contents[n];
  scenes.push({ id, entry: 'pg', uid: o.uid ?? 999, data: o.data ?? 'empty', env: o.env ?? {}, args: o.args ?? 'postgres --version',
    files: Object.entries(contents).map(([name, content]) => ({ name, content, mode: o.mode ?? '0400', owner: o.owner ?? 999 })) });
}

/** 비밀 파일 내용 → 받아들이면 그 값, 거부면 null. 만드는 쪽(scripts/prod-secrets.mjs)과 읽는 쪽(진입 스크립트)이 같아야 한다(TP118-08) */
const plainVariants: Array<[string, string, string | Buffer, string | null]> = [
  ['raw', '줄바꿈 없음', PW, PW],
  ['lf', '끝에 LF 하나', `${PW}\n`, PW],
  ['crlf', '끝에 CRLF', `${PW}\r\n`, null],
  ['lflf', '끝에 LF 둘', `${PW}\n\n`, null],
  ['cr', '끝에 CR만', `${PW}\r`, null],
  ['crmid', '가운데 CR', 'Abcd\refgh-1234', null],
  ['lfmid', '가운데 LF(두 줄)', 'Abcd\nefgh-1234', null],
  ['lead', '앞에 공백', ` ${PW}`, null],
  ['space', '가운데 공백', 'Abcd efgh-1234', null],
  ['tab', '탭', 'Abcd\tefgh-1234', null],
  ['utf8', '한글(ASCII 밖)', '비밀번호-12345678', null],
  ['empty', '빈 파일', '', null],
  ['onlylf', 'LF만', '\n', null],
];
const scramVariants: Array<[string, string, string, boolean]> = [
  ['raw', '줄바꿈 없음', VERIFIER, true],
  ['lf', '끝에 LF 하나', `${VERIFIER}\n`, true],
  ['crlf', '끝에 CRLF', `${VERIFIER}\r\n`, false],
  ['lflf', '끝에 LF 둘', `${VERIFIER}\n\n`, false],
  ['twolines', '검증값 뒤에 다른 줄', `${VERIFIER}\nGARBAGE`, false],
  ['plain', '검증값 자리에 평문', SCRAM_PW, false],
];

// ── 권한 장면(TP118-05) ──
apiScene('a-400');
apiScene('a-600', { mode: '0600' });
apiScene('a-700', { mode: '0700' });
apiScene('a-440', { mode: '0440' });
apiScene('a-444', { mode: '0444' });
apiScene('a-owner', { uid: 0 }); // 파일은 1000 소유 · 0400, 실행은 루트 — 읽을 수는 있지만 이 컨테이너 UID의 파일이 아니다
apiScene('a-warn-600', { mode: '0600', env: { NEODB_PERMS_CHECK: 'warn' } });
apiScene('a-warn-owner', { uid: 0, env: { NEODB_PERMS_CHECK: 'warn' } });
apiScene('a-perms-bogus', { env: { NEODB_PERMS_CHECK: 'off' } });
apiScene('a-owner-role', { role: 'owner', content: OWNER_PW });
apiScene('a-missing', { content: null });
apiScene('a-norole', { role: null });
apiScene('a-badhost', { env: { NEODB_DB_HOST: 'db;rm' } });
apiScene('a-nocmd', { args: '' });
for (const [key, , content] of plainVariants) apiScene(`a-v-${key}`, { content });

// ── T-P6-701 — 큐 설치 역할 · 앱 비밀(렌더 서명 · 행 서명 · collab RPC) ──
const ERD_KEY = 'Erd-Render-Secret_0123456789abcdefXYZ'; // 37자
const ROW_KEY = 'Dict-Row-Sig-Key_42';
const app = (name: string, content: string | Buffer, mode = '0400', owner = 1000): FileSpec => ({ name: `neodb-secret-${name}`, content, mode, owner });
const SHOW_KEYS = '/w/bin/show-keys';
apiScene('k-wi', { role: 'worker-install', content: OWNER_PW });
apiScene('k-both', { args: SHOW_KEYS, extra: [app('erd-render', `${ERD_KEY}\n`), app('dict-row-sig', ROW_KEY), app('collab-rpc', 'new-rpc-secret\nold-rpc-secret\n')] });
apiScene('k-none', { args: SHOW_KEYS, env: { ERD_RENDER_SECRET: 'from-env-should-not-pass', DICT_ROW_SIG_KEY: 'from-env' } });
apiScene('k-short', { args: SHOW_KEYS, extra: [app('erd-render', 'x'.repeat(31))] });
apiScene('k-erd-600', { args: SHOW_KEYS, extra: [app('erd-render', ERD_KEY, '0600')] });
apiScene('k-row-owner', { args: SHOW_KEYS, extra: [app('dict-row-sig', ROW_KEY, '0400', 999)] });
apiScene('k-row-crlf', { args: SHOW_KEYS, extra: [app('dict-row-sig', `${ROW_KEY}\r\n`)] });
apiScene('k-row-empty', { args: SHOW_KEYS, extra: [app('dict-row-sig', '')] });
apiScene('k-rpc-600', { args: SHOW_KEYS, extra: [app('collab-rpc', 'rpc-secret', '0600')] });
apiScene('k-rpc-empty', { args: SHOW_KEYS, extra: [app('collab-rpc', '')] });
apiScene('k-warn', { args: SHOW_KEYS, env: { NEODB_PERMS_CHECK: 'warn' }, extra: [app('erd-render', ERD_KEY, '0644'), app('collab-rpc', 'rpc', '0644')] });

// ── F-1834 — 운영 쓰기 역할(neodb_ops_worker) 로그인: job-worker는 비밀 파일 neodb-secret-db-ops-worker → OPS_DATABASE_URL,
//    postgres 초기화(00)는 neodb-secret-db-ops-worker-scram → NEODB_OPS_WORKER_PASSWORD(10-roles.sql이 LOGIN · 비밀번호), 15가 지운다
const OPS_PW = 'Ops-Worker_Pw~42!@:/';
const SHOW_OPS = '/w/bin/show-ops';
apiScene('o-ops', { args: SHOW_OPS, extra: [app('db-ops-worker', `${OPS_PW}\n`)] });
apiScene('o-none', { args: SHOW_OPS, env: { OPS_DATABASE_URL: 'postgres://neodb_owner:from-env@h/d', OPS_DATABASE_ROLE: 'neodb_ops_worker' } });
apiScene('o-600', { args: SHOW_OPS, extra: [app('db-ops-worker', OPS_PW, '0600')] });
apiScene('o-crlf', { args: SHOW_OPS, extra: [app('db-ops-worker', `${OPS_PW}\r\n`)] });
apiScene('o-empty', { args: SHOW_OPS, extra: [app('db-ops-worker', '')] });
apiScene('o-owner-role', { role: 'owner', content: OWNER_PW, args: SHOW_OPS, extra: [app('db-ops-worker', OPS_PW)] });
pgScene('p-ops-missing', { drop: ['neodb-secret-db-ops-worker-scram'] });
pgScene('p-ops-plain', { over: { 'neodb-secret-db-ops-worker-scram': 'plain-not-a-verifier' } });
pgScene('p-ops-restart-missing', { data: 'existing', drop: ['neodb-secret-db-ops-worker-scram'] });
pgScene('p-pw', { args: '/w/bin/show-pgpw' });

pgScene('p-first-400');
pgScene('p-first-600', { mode: '0600' });
pgScene('p-first-444', { mode: '0444' });
pgScene('p-restart-400', { data: 'existing' });
pgScene('p-restart-444', { data: 'existing', mode: '0444' });
pgScene('p-restart-600', { data: 'existing', mode: '0600' });
pgScene('p-restart-owner', { data: 'existing', uid: 0 });
pgScene('p-restart-flag', { data: 'existing', mode: '0444', args: '--version' }); // 공식 진입점은 -로 시작하면 postgres를 앞에 붙인다
pgScene('p-restart-warn', { data: 'existing', mode: '0444', env: { NEODB_PERMS_CHECK: 'warn' } });
pgScene('p-restart-stale', { data: 'existing', over: { 'neodb-secret-db-app-scram': 'stale-not-a-verifier' } });
pgScene('p-perms-bogus', { env: { NEODB_PERMS_CHECK: 'off' } });
pgScene('p-other-cmd', { mode: '0444', args: 'psql --version' });
for (const [key, , content] of plainVariants) pgScene(`p-super-${key}`, { over: { 'neodb-secret-db-super': content } });
for (const [key, , content] of scramVariants) pgScene(`p-scram-${key}`, { over: { 'neodb-secret-db-app-scram': content } });

/** 컨테이너 안에서 도는 sh — 장면마다 `CASE <id> <종료 코드> <stdout base64> <stderr base64>` 한 줄 */
function driver(): string {
  const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
  const lines = ['set -u', 'umask 022', 'mkdir -p /w/bin /w/s /w/data/empty /w/data/existing',
    // 이미지 빌드(Dockerfile의 sed)와 같이 CR을 떼고 넣는다 — 체크아웃 줄 끝과 무관
    `echo ${b64(read('infra/docker/api-entrypoint.sh'))} | base64 -d | sed 's/\\r$//' > /w/bin/neodb-api-entrypoint`,
    `echo ${b64(read('infra/docker/postgres/neodb-postgres-entrypoint.sh'))} | base64 -d | sed 's/\\r$//' > /w/bin/neodb-postgres-entrypoint`,
    `printf '%s\\n' '#!/bin/sh' 'printf "%s|%s" "\${DATABASE_URL-unset}" "\${DATABASE_OWNER_URL-unset}"' > /w/bin/show-url`,
    `printf '%s\\n' '#!/bin/sh' 'printf "%s|%s|%s" "\${DATABASE_URL-unset}" "\${ERD_RENDER_SECRET-unset}" "\${DICT_ROW_SIG_KEY-unset}"' > /w/bin/show-keys`,
    // F-1834 — job-worker의 운영 쓰기 주소 · postgres 초기화 보조(00 · 15)가 넘기는 검증값
    `printf '%s\\n' '#!/bin/sh' 'printf "%s|%s|%s" "\${OPS_DATABASE_URL-unset}" "\${OPS_DATABASE_ROLE-unset}" "\${DATABASE_URL-unset}"' > /w/bin/show-ops`,
    `echo ${b64(read('infra/docker/postgres/00-neodb-role-secrets.sh'))} | base64 -d | sed 's/\\r$//' > /w/bin/role-secrets.sh`,
    `echo ${b64(read('infra/docker/postgres/15-neodb-role-secrets-unset.sh'))} | base64 -d | sed 's/\\r$//' > /w/bin/role-secrets-unset.sh`,
    `printf '%s\\n' '#!/bin/sh' '. /w/bin/role-secrets.sh >/dev/null' 'printf "%s|%s" "\${NEODB_APP_PASSWORD-unset}" "\${NEODB_OPS_WORKER_PASSWORD-unset}"' '. /w/bin/role-secrets-unset.sh >/dev/null' 'printf "|%s" "\${NEODB_OPS_WORKER_PASSWORD-unset}"' > /w/bin/show-pgpw`,
    'chmod 755 /w/bin/*','echo 18 > /w/data/existing/PG_VERSION', 'chown -R 999:999 /w/data'];
  for (const s of scenes) {
    const dir = `/w/s/${s.id}`;
    lines.push(`mkdir -p ${dir}`);
    for (const f of s.files) {
      const body = Buffer.from(f.content);
      lines.push(body.length ? `echo ${b64(body)} | base64 -d > ${dir}/${f.name}` : `: > ${dir}/${f.name}`, `chown ${f.owner}:${f.owner} ${dir}/${f.name}`, `chmod ${f.mode} ${dir}/${f.name}`);
    }
    const env = { NEODB_SECRETS_PATH: dir, ...(s.entry === 'pg' ? { PGDATA: `/w/data/${s.data}` } : {}), ...s.env };
    const bin = s.entry === 'api' ? '/w/bin/neodb-api-entrypoint' : '/w/bin/neodb-postgres-entrypoint';
    lines.push(`out=$(setpriv --reuid=${s.uid} --regid=${s.uid} --clear-groups env -i PATH="$PATH" ${Object.entries(env).map(([k, v]) => `${k}=${q(v)}`).join(' ')} ${bin} ${s.args} 2>/w/err); code=$?`,
      `printf 'CASE %s %s %s %s\\n' ${s.id} "$code" "$(printf '%s' "$out" | base64 -w0)" "$(base64 -w0 < /w/err)"`);
  }
  return `${lines.join('\n')}\n`;
}

const results = new Map<string, Result>();
const got = (id: string): Result => {
  const r = results.get(id);
  if (!r) throw new Error(`장면 ${id}의 결과가 없습니다 — 컨테이너 실행을 확인하세요`);
  return r;
};
let tmp = '';

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), 'neodb-t18-entry-'));
  const r = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', '--read-only', '--tmpfs', '/w:exec,mode=0755', '--entrypoint', 'sh', IMAGE, '-s'],
    { input: driver(), encoding: 'utf8', timeout: 150_000, maxBuffer: 32 * 1024 * 1024 });
  if (r.error) throw new Error(`docker CLI를 실행하지 못했습니다(시험 전제 — 02-dev-setup): ${r.error.message}`);
  for (const line of r.stdout.split(/\r?\n/)) {
    const m = /^CASE (\S+) (\d+) (\S*) (\S*)$/.exec(line);
    if (m) results.set(m[1]!, { code: Number(m[2]), out: Buffer.from(m[3]!, 'base64').toString('utf8'), err: Buffer.from(m[4]!, 'base64').toString('utf8') });
  }
  if (results.size !== scenes.length) throw new Error(`장면 ${scenes.length}개 가운데 ${results.size}개만 돌았습니다(종료 ${r.status}): ${r.stderr.slice(-600)}`);
}, 180_000);
afterAll(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });

describe('[T-P1-18] api 진입 스크립트 — 비밀 파일은 이 컨테이너 UID 소유 · 정확히 0400(TP118-05)', () => {
  it('[T-P1-18] 0400 · 소유 = 실행 UID → 실행하고 DATABASE_URL만 넣는다(모든 바이트 %XX)', () => {
    expect(got('a-400')).toEqual({ code: 0, out: `${urlOf('neodb_app', PW)}|unset`, err: '' });
  });

  it('[T-P1-18] NEODB_DB_ROLE=owner → DATABASE_OWNER_URL만 넣는다(앱 주소 없음)', () => {
    expect(got('a-owner-role')).toEqual({ code: 0, out: `unset|${urlOf('neodb_owner', OWNER_PW)}`, err: '' });
  });

  it.each([['a-600', '0600'], ['a-700', '0700'], ['a-440', '0440'], ['a-444', '0444']])('[T-P1-18] %s — 모드 %s는 enforce에서 종료 78(0400만 통과)', (id, mode) => {
    const r = got(id);
    expect(r.code).toBe(78);
    expect(r.out).toBe('');
    expect(r.err).toMatch(/비밀 파일 권한이 맞지 않습니다/);
    expect(r.err).toContain(`모드 ${mode.slice(1)}`);
  });

  it('[T-P1-18] 0400이어도 소유자가 이 컨테이너 UID가 아니면 enforce에서 종료 78', () => {
    const r = got('a-owner');
    expect(r.code).toBe(78);
    expect(r.out).toBe('');
    expect(r.err).toMatch(/비밀 파일 권한이 맞지 않습니다/);
    expect(r.err).toContain('소유 UID 1000');
  });

  it('[T-P1-18] warn이면 경고만 하고 실행한다 — 0600 · 소유자 다름 모두 경고가 나온다', () => {
    for (const id of ['a-warn-600', 'a-warn-owner']) {
      const r = got(id);
      expect(r.code).toBe(0);
      expect(r.out).toBe(`${urlOf('neodb_app', PW)}|unset`);
      expect(r.err).toMatch(/경고 — 비밀 파일 권한이 맞지 않습니다/);
    }
  });

  it('[T-P1-18] NEODB_PERMS_CHECK가 enforce · warn이 아니면 권한이 맞아도 종료 78(오타로 검사가 꺼지지 않는다)', () => {
    const r = got('a-perms-bogus');
    expect(r.code).toBe(78);
    expect(r.err).toMatch(/NEODB_PERMS_CHECK는 enforce 또는 warn/);
  });

  it('[T-P1-18] 비밀 파일 없음 · 역할 없음 · 주소 글자 오류 · 명령 없음 → 종료 78', () => {
    expect(got('a-missing')).toMatchObject({ code: 78, out: '' });
    expect(got('a-missing').err).toMatch(/비밀 파일이 없습니다/);
    expect(got('a-norole')).toMatchObject({ code: 78, out: '' });
    expect(got('a-badhost')).toMatchObject({ code: 78, out: '' });
    expect(got('a-nocmd')).toMatchObject({ code: 78, out: '' });
  });
});

describe('[T-P1-18] 비밀 파일 값 풀이 — 만드는 쪽과 읽는 쪽이 같다: 끝의 LF 하나만 떼고 CR은 거부(TP118-08)', () => {
  it.each(plainVariants)('[T-P1-18] 평문 %s(%s) — api 진입 스크립트 · postgres 진입 스크립트(슈퍼유저 파일) · prod-secrets가 같은 판정', (key, _title, content, value) => {
    const api = got(`a-v-${key}`);
    const pg = got(`p-super-${key}`);
    // 만드는 쪽: 먼저 넣어 둔 평문으로 검증값을 만든다 — 받아들인 값은 그 검증값이 맞는 비밀번호다
    const dir = mkdtempSync(join(tmp, `v-${key}-`));
    writeFileSync(join(dir, 'neodb-secret-db-app'), content);
    let made: string | null = null;
    let message = '';
    try { writeSecrets({ dir, root: ROOT }); made = readFileSync(join(dir, 'neodb-secret-db-app-scram'), 'utf8'); } catch (e) { message = (e as Error).message; }
    if (value === null) {
      expect(api.code).toBe(78);
      expect(api.out).toBe('');
      expect(pg.code).toBe(78);
      expect(made).toBeNull();
      expect(message).toContain('neodb-secret-db-app: ');
    } else {
      expect(api).toEqual({ code: 0, out: `${urlOf('neodb_app', value)}|unset`, err: '' });
      expect(pg.code).toBe(0);
      expect(pg.out).toMatch(/PostgreSQL/);
      expect(verifyScram(value, made)).toBe(true);
    }
  });

  it('[T-P1-18] CR이 있는 평문은 이유(CRLF)를 알려 준다 — 값은 싣지 않는다', () => {
    for (const id of ['a-v-crlf', 'a-v-cr', 'a-v-crmid', 'p-super-crlf']) expect(got(id).err).toMatch(/CR\(CRLF 줄 끝\)/);
    expect(got('a-v-empty').err).toMatch(/비어 있습니다/);
    expect(got('a-v-onlylf').err).toMatch(/비어 있습니다/);
    expect(got('a-v-space').err).toMatch(/보이는 ASCII/);
  });

  it.each(scramVariants)('[T-P1-18] 검증값 %s(%s) — postgres 진입 스크립트(첫 기동)와 prod-secrets가 같은 판정', (key, _title, content, ok) => {
    const pg = got(`p-scram-${key}`);
    const dir = mkdtempSync(join(tmp, `s-${key}-`));
    writeFileSync(join(dir, 'neodb-secret-db-app'), SCRAM_PW);
    writeFileSync(join(dir, 'neodb-secret-db-app-scram'), content);
    let accepted = true;
    try { writeSecrets({ dir, root: ROOT }); } catch { accepted = false; }
    expect(pg.code).toBe(ok ? 0 : 78);
    expect(accepted).toBe(ok);
    // 있는 검증값 파일은 고치지 않는다
    expect(readFileSync(join(dir, 'neodb-secret-db-app-scram'), 'utf8')).toBe(content);
  });

  it('[T-P1-18] prod-secrets가 새로 만드는 파일에는 줄바꿈이 없다', () => {
    const dir = mkdtempSync(join(tmp, 'new-'));
    const made = writeSecrets({ dir, root: ROOT }) as Array<{ file: string }>;
    expect(made).toHaveLength(15); // T-P6-703 백업 저장소 키 · F-1834 운영 쓰기 역할 2개 포함
    for (const m of made) expect(readFileSync(join(dir, m.file), 'utf8')).toMatch(/^[\x21-\x7e]+$/);
  });
});

describe('[T-P1-18] postgres 진입 스크립트 — 비밀 파일 권한을 매 기동마다 본다(TP118-05)', () => {
  it('[T-P1-18] 첫 기동 · 다시 기동 모두 0400 · 소유 999면 공식 진입점으로 넘어간다', () => {
    for (const id of ['p-first-400', 'p-restart-400']) {
      expect(got(id).code).toBe(0);
      expect(got(id).out).toMatch(/PostgreSQL\) 18\./);
      expect(got(id).err).toBe('');
    }
  });

  it.each([['p-first-600', '첫 기동 0600'], ['p-first-444', '첫 기동 0444'], ['p-restart-444', '데이터가 있는 볼륨으로 다시 기동 0444'], ['p-restart-600', '다시 기동 0600'],
    ['p-restart-flag', '다시 기동 0444 · 명령이 -로 시작']])('[T-P1-18] %s(%s) → enforce에서 종료 78 · 서버를 띄우지 않는다', (id) => {
    const r = got(id);
    expect(r.code).toBe(78);
    expect(r.out).toBe('');
    expect(r.err).toMatch(/비밀 파일 권한이 맞지 않습니다/);
  });

  it('[T-P1-18] 다시 기동 — 0400이어도 소유자가 이 컨테이너 UID가 아니면 종료 78', () => {
    const r = got('p-restart-owner');
    expect(r.code).toBe(78);
    expect(r.err).toMatch(/비밀 파일 권한이 맞지 않습니다/);
    expect(r.err).toContain('소유 UID 999');
  });

  it('[T-P1-18] warn이면 다시 기동 때도 경고를 내고 넘어간다 · 모르는 NEODB_PERMS_CHECK 값은 종료 78', () => {
    expect(got('p-restart-warn').code).toBe(0);
    expect(got('p-restart-warn').err).toMatch(/경고 — 비밀 파일 권한이 맞지 않습니다/);
    expect(got('p-perms-bogus').code).toBe(78);
    expect(got('p-perms-bogus').err).toMatch(/NEODB_PERMS_CHECK는 enforce 또는 warn/);
  });

  it('[T-P1-18] 내용(검증값 꼴) 검사는 첫 기동 전에만 — 다시 기동은 권한만 본다 · 서버가 아닌 명령(psql)은 검사하지 않는다', () => {
    expect(got('p-scram-plain').err).toMatch(/SCRAM-SHA-256 검증값 꼴이 아닙니다/);
    expect(got('p-restart-stale').code).toBe(0);
    expect(got('p-other-cmd').code).toBe(0);
    expect(got('p-other-cmd').out).toMatch(/psql \(PostgreSQL\) 18\./);
  });
});

describe('[T-P6-701] api 진입 스크립트 — 큐 설치 역할 · 앱 비밀(erd-collab · job-worker도 같은 스크립트)', () => {
  it('[T-P6-701] NEODB_DB_ROLE=worker-install → 소유 계정 주소 + 앱 계정 이름만 든 DATABASE_URL(비밀번호 없음)', () => {
    expect(got('k-wi')).toEqual({ code: 0, out: `postgres://neodb_app@neodb-postgres:5432/neodb|${urlOf('neodb_owner', OWNER_PW)}`, err: '' });
  });

  it('[T-P6-701][F-1038][F-991] 렌더 서명 · 행 서명 비밀 파일 → ERD_RENDER_SECRET · DICT_ROW_SIG_KEY를 이 프로세스에만(끝의 LF 하나 뗌) · collab RPC 두 줄 파일은 통과', () => {
    expect(got('k-both')).toEqual({ code: 0, out: `${urlOf('neodb_app', PW)}|${ERD_KEY}|${ROW_KEY}`, err: '' });
  });

  it('[T-P6-701] 비밀 파일이 붙지 않았으면 두 값 모두 없다 — environment로 들어온 값도 지운다(파일로만)', () => {
    expect(got('k-none')).toEqual({ code: 0, out: `${urlOf('neodb_app', PW)}|unset|unset`, err: '' });
  });

  it.each([
    ['k-short', /32자보다 짧습니다/], ['k-erd-600', /비밀 파일 권한이 맞지 않습니다\(지금 모드 600/], ['k-row-owner', /읽을 수 없습니다[^\n]*neodb-secret-dict-row-sig/],
    ['k-row-crlf', /CR\(CRLF 줄 끝\)/], ['k-row-empty', /비어 있습니다/], ['k-rpc-600', /권한이 맞지 않습니다[^\n]*neodb-secret-collab-rpc/], ['k-rpc-empty', /비어 있습니다[^\n]*neodb-secret-collab-rpc/],
  ])('[T-P6-701] %s → 종료 78 · 실행하지 않음', (id, msg) => {
    const r = got(id);
    expect(r.code).toBe(78);
    expect(r.out).toBe('');
    expect(r.err).toMatch(msg);
  });

  it('[T-P6-701] warn이면 앱 비밀 권한도 경고만 하고 넣는다', () => {
    const r = got('k-warn');
    expect(r.code).toBe(0);
    expect(r.out).toBe(`${urlOf('neodb_app', PW)}|${ERD_KEY}|unset`);
    expect(r.err.match(/경고 — 비밀 파일 권한이 맞지 않습니다/g)?.length).toBe(2);
  });
});

describe('[F-1834] 운영 쓰기 역할(neodb_ops_worker) 로그인 — 비밀 파일로만', () => {
  it('[F-1834] job-worker: neodb-secret-db-ops-worker가 붙어 있으면 OPS_DATABASE_URL(neodb_ops_worker · 모든 바이트 %XX)을 이 프로세스에만 · OPS_DATABASE_ROLE은 없다', () => {
    expect(got('o-ops')).toEqual({ code: 0, out: `${urlOf('neodb_ops_worker', OPS_PW)}|unset|${urlOf('neodb_app', PW)}`, err: '' });
  });

  it('[F-1834] 비밀 파일이 없으면 두 값 모두 없다 — environment로 들어온 OPS_DATABASE_URL · OPS_DATABASE_ROLE도 지운다(주소는 파일로만)', () => {
    expect(got('o-none')).toEqual({ code: 0, out: `unset|unset|${urlOf('neodb_app', PW)}`, err: '' });
  });

  it('[F-1834] 운영 쓰기 주소는 앱 계정 역할(app)일 때만 — 소유 계정(db-migrate)에는 붙어 있어도 넣지 않는다', () => {
    expect(got('o-owner-role')).toEqual({ code: 0, out: 'unset|unset|unset', err: '' });
  });

  it.each([['o-600', /비밀 파일 권한이 맞지 않습니다\(지금 모드 600[^\n]*neodb-secret-db-ops-worker/], ['o-crlf', /CR\(CRLF 줄 끝\)[^\n]*neodb-secret-db-ops-worker/],
    ['o-empty', /비어 있습니다[^\n]*neodb-secret-db-ops-worker/]])('[F-1834] %s → 종료 78 · 실행하지 않음', (id, msg) => {
    const r = got(id);
    expect(r.code).toBe(78);
    expect(r.out).toBe('');
    expect(r.err).toMatch(msg);
  });

  it('[F-1834] postgres: 검증값 파일 neodb-secret-db-ops-worker-scram도 매 기동 권한 · 첫 기동 꼴을 본다(없으면 종료 78)', () => {
    for (const id of ['p-ops-missing', 'p-ops-restart-missing']) {
      expect(got(id).code).toBe(78);
      expect(got(id).err).toMatch(/비밀 파일이 없습니다[^\n]*neodb-secret-db-ops-worker-scram/);
    }
    expect(got('p-ops-plain').code).toBe(78);
    expect(got('p-ops-plain').err).toMatch(/SCRAM-SHA-256 검증값 꼴이 아닙니다[^\n]*neodb-secret-db-ops-worker-scram/);
  });

  it('[F-1834] 초기화 보조 00이 검증값을 NEODB_OPS_WORKER_PASSWORD로 넘기고 15가 지운다(평문 아님)', () => {
    expect(got('p-pw')).toEqual({ code: 0, out: `${VERIFIER}|${VERIFIER}|unset`, err: '' });
  });
});

describe('[T-P1-18] 진입 스크립트 출력에 비밀값이 없다', () => {
  it('[T-P1-18] 실패 · 경고 장면의 stdout · stderr에 비밀번호 · 검증값이 어떤 꼴로도 나오지 않는다', () => {
    const secrets = { PW, OWNER_PW, SCRAM_PW, VERIFIER, ERD_KEY, ROW_KEY, OPS_PW };
    for (const s of scenes) {
      const r = got(s.id);
      expect(findSecretLeaks(r.err, secrets), `${s.id} stderr`).toEqual([]);
      if (r.code !== 0) expect(findSecretLeaks(r.out, secrets), `${s.id} stdout`).toEqual([]);
    }
  });
});
