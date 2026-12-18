// [TP6G7E-01] 기존 설치 · 실패한 설치에 역할 맞춤(neodb_ops_worker 로그인 · 비밀)을 적용하는 길 — neodb.sh sync-roles.
//   install과 같은 함수(roles_then_start)로 DB만 먼저 띄워 역할을 맞춘 뒤 전체를 띄운다. 역할 맞춤이 실패하면 전체 기동을 하지 않고 멈춘다.
//   neodb.sh 안의 표시(# >>> roles_start ~ # <<< roles_start) 구간만 떼어 bash로 돌린다 — docker · root 검사는 가짜 함수로 바꾼다(neodb-ready.test.ts와 같은 방식).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const SH = 'infra/neodb.sh';

function findBash(): string {
  if (process.env.NEODB_TEST_BASH) return process.env.NEODB_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const ex = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  const cand = join(ex, '..', '..', '..', 'bin', 'bash.exe');
  if (!existsSync(cand)) throw new Error(`Git Bash를 찾지 못했습니다(${cand}) — NEODB_TEST_BASH로 지정`);
  return cand;
}
const BASH = findBash();
const posix = (p: string) => p.replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`).replace(/\\/g, '/');

function block(name: string): string {
  const m = new RegExp(`# >>> ${name}[^\\n]*\\n([\\s\\S]*?)# <<< ${name}`).exec(read(SH));
  return m?.[1] ?? '';
}

/** 가짜 함수 — compose(인자를 LOG에), 기동 확인 · 설치 판 읽기 · 이미지 확인. FAKE_PG · FAKE_SYNC(ok | fail | late — 기동 뒤 두 번째만 실패) · FAKE_UP */
const STUBS = [
  'EXIT_FAIL=1; EXIT_USAGE=64; NEODB_PROJECT=neodb; TAG=t; VERSION=0; RESUME_HINT=""',
  'say() { printf "%s\\n" "$*"; }',
  'die() { _c=$1; shift; printf "neodb.sh: %s\\n" "$*" >&2; exit "$_c"; }',
  'usage_exit() { exit 64; }',
  'compose() {',
  '  printf "compose %s\\n" "$*" >> "$LOG"',
  '  case "$*" in',
  '    *"--wait postgres"*) [ "${FAKE_PG:-ok}" = ok ] || return 1 ;;',
  '    exec*) case "${FAKE_SYNC:-ok}" in fail) return 1 ;; late) ! grep -q "^wait_ready" "$LOG" || return 1 ;; esac ;;',
  '    up*) [ "${FAKE_UP:-ok}" = ok ] || return 1 ;;',
  '  esac',
  '  return 0',
  '}',
  'verify_running() { echo verify_running >> "$LOG"; }',
  'wait_ready() { echo wait_ready >> "$LOG"; }',
  'load_installed() { echo "load_installed $1" >> "$LOG"; REL_DIR="$T/rel"; STAGE="$T/stage"; NEODB_HOME="$T/home"; VERSION=1.0.0; TAG=1.0.0-b1; mkdir -p "$STAGE" "$NEODB_HOME"; }',
  'verify_images() { echo "verify_images $(grep -c . "$ROWS")" >> "$LOG"; }',
  'ensure_secret_files() { echo ensure_secret_files >> "$LOG"; }',
].join('\n');

function run(dir: string, call: string, env: Record<string, string> = {}) {
  const f = join(dir, 't.sh');
  writeFileSync(f, `set -u\n${STUBS}\n${block('roles_start')}\n${call}\n`);
  const log = join(dir, 'log');
  rmSync(log, { force: true });
  writeFileSync(log, '');
  const r = spawnSync(BASH, ['--posix', f], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', LOG: posix(log), T: posix(dir), ...env }, cwd: dir });
  return { out: r.stdout.trim(), err: r.stderr.trim(), code: r.status, log: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) };
}
function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-sync-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const PG_UP = 'compose up -d --pull never --wait postgres';
const ALL_UP = 'compose up -d --pull never';
const isSync = (l: string) => l.startsWith('compose exec -T postgres sh -c');

describe('[TP6G7E-01] 역할 맞춤 · 기동(roles_then_start — install · sync-roles 같은 길)', () => {
  it('구간이 있다(# >>> roles_start)', () => {
    expect(block('roles_start')).toMatch(/roles_then_start\(\) \{/);
    expect(block('roles_start')).toMatch(/cmd_sync_roles\(\) \{/);
    expect(block('roles_start')).toMatch(/sync_roles\(\) \{/);
  });

  it('정상: DB만 먼저 → 역할 맞춤 → 전체 기동 → 이미지 · 개수 확인 → 준비 확인 → 마이그레이션 뒤 역할 맞춤 한 번 더(스키마 수준 읽기 권한)', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="이어서: neodb.sh sync-roles"; roles_then_start');
    expect(r.code, r.err).toBe(0);
    const order = r.log.map((l) => (l === PG_UP ? 'pg' : isSync(l) ? 'sync' : l === ALL_UP ? 'up' : l));
    expect(order).toEqual(['pg', 'sync', 'up', 'verify_running', 'wait_ready', 'sync']);
  }));

  it('역할 맞춤 실패 → 전체 기동 · 확인을 하지 않고 종료 1 · 이어 실행 안내(sync-roles)', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_SYNC: 'fail' });
    expect(r.code).toBe(1);
    expect(r.log).toContain(PG_UP);
    expect(r.log).not.toContain(ALL_UP);
    expect(r.log).not.toContain('verify_running');
    expect(r.log).not.toContain('wait_ready');
    expect(r.err).toMatch(/역할.*맞추지 못했습니다/);
    expect(r.err).toMatch(/앱은 띄우지 않았습니다/);
    expect(r.err).toMatch(/neodb\.sh sync-roles로 이어서 실행합니다/);
  }));

  it('DB 기동 실패 → 역할 맞춤 · 전체 기동 없이 종료 1 · 이어 실행 안내', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_PG: 'fail' });
    expect(r.code).toBe(1);
    expect(r.log.some(isSync)).toBe(false);
    expect(r.log).not.toContain(ALL_UP);
    expect(r.err).toMatch(/neodb\.sh sync-roles로 이어서 실행합니다/);
  }));

  it('전체 기동 뒤 두 번째 역할 맞춤(스키마 수준 읽기 권한) 실패 → 종료 1 · 이유와 이어 실행 안내', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_SYNC: 'late' });
    expect(r.code).toBe(1);
    expect(r.log).toContain('wait_ready');
    expect(r.err).toMatch(/스키마 수준/);
    expect(r.err).toMatch(/neodb\.sh sync-roles로 이어서 실행합니다/);
  }));
});

describe('[TP6G7E-01] neodb.sh sync-roles — 기존 설치 · 역할 맞춤에 실패한 설치를 이어서', () => {
  const setup = (d: string) => {
    mkdirSync(join(d, 'rel', 'images'), { recursive: true });
    writeFileSync(join(d, 'rel', 'images', 'DIGESTS'), `# 참조 설정 매니페스트 파일 플랫폼\n\nneodb/api:1.0.0-b1 sha256:${'a'.repeat(64)} - images/api.tar linux/amd64\nneodb/web:1.0.0-b1 sha256:${'b'.repeat(64)} - images/web.tar linux/amd64\n`);
  };
  const history = (d: string) => (existsSync(join(d, 'home', 'history')) ? readFileSync(join(d, 'home', 'history'), 'utf8').trim().split('\n') : []);

  it('설치된 판을 읽고(load_installed sync-roles) · 설치된 판의 DIGESTS로 이미지를 확인한 뒤 역할 맞춤 · 기동 · 기록', () => withDir((d) => {
    setup(d);
    const r = run(d, 'cmd_sync_roles');
    expect(r.code, r.err).toBe(0);
    expect(r.log[0]).toBe('load_installed sync-roles');
    expect(r.log).toContain('verify_images 2');
    // 이미지 확인 → 빠진 비밀 파일만 만듦(설치된 판의 prod-secrets) → DB 먼저
    expect(r.log.indexOf('verify_images 2')).toBeLessThan(r.log.indexOf('ensure_secret_files'));
    expect(r.log.indexOf('ensure_secret_files')).toBeLessThan(r.log.indexOf(PG_UP));
    expect(r.log).toContain(ALL_UP);
    expect(history(d)).toHaveLength(1);
    expect(history(d)[0]).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ sync-roles 1\.0\.0$/);
    expect(r.out).toMatch(/역할 맞춤 · 기동 완료/);
  }));

  it('역할 맞춤 실패 → 전체 기동 없음 · 기록 없음(종료 1), 원인을 고친 뒤 다시 실행하면 이어서 끝난다', () => withDir((d) => {
    setup(d);
    const bad = run(d, 'cmd_sync_roles', { FAKE_SYNC: 'fail' });
    expect(bad.code).toBe(1);
    expect(bad.log).not.toContain(ALL_UP);
    expect(history(d)).toEqual([]);
    expect(bad.err).toMatch(/neodb\.sh sync-roles/);
    const again = run(d, 'cmd_sync_roles');
    expect(again.code, again.err).toBe(0);
    expect(again.log).toContain(ALL_UP);
    expect(history(d)).toHaveLength(1);
  }));

  it('인자를 받지 않는다(사용법 오류 64)', () => withDir((d) => {
    setup(d);
    expect(run(d, 'cmd_sync_roles --force').code).toBe(64);
  }));
});

describe('[TP6G7E-01] 명령 체계 · install 연결 · 안내 문구(정적)', () => {
  const s = read(SH);
  const fnBody = (name: string) => s.slice(s.indexOf(`${name}() {`), s.indexOf('\n}\n', s.indexOf(`${name}() {`)));

  it('명령 분기 · 사용법 · 머리 설명에 sync-roles', () => {
    expect(s).toMatch(/\n {2}sync-roles\) cmd_sync_roles "\$@" ;;\n/);
    expect(fnBody('usage')).toMatch(/neodb\.sh sync-roles/);
    expect(s.slice(0, s.indexOf('set -u'))).toMatch(/# {3}neodb\.sh sync-roles/);
  });

  it('install — 게시 뒤 역할 맞춤 · 기동은 roles_then_start 하나로(직접 compose up 없음), 이어 실행 안내는 sync-roles', () => {
    const body = fnBody('cmd_install');
    expect(body).not.toMatch(/compose up/);
    const call = body.indexOf('roles_then_start');
    expect(call).toBeGreaterThan(body.lastIndexOf('verify_images'));
    expect(call).toBeGreaterThan(body.indexOf('prepare_secrets'));
    const hint = body.indexOf('RESUME_HINT=');
    expect(hint).toBeGreaterThan(body.indexOf('place_release'));
    expect(hint).toBeLessThan(call);
    expect(body.slice(hint, body.indexOf('\n', hint))).toMatch(/neodb\.sh sync-roles/);
  });

  it('이미 설치된 홈 · 같은 프로젝트로 install하면 — 거부는 그대로, 역할 맞춤 · 이어 실행은 sync-roles라고 알린다', () => {
    const pre = fnBody('preflight');
    expect(pre).toMatch(/이미 설치된 설치 홈입니다[^\n]*neodb\.sh sync-roles/);
    expect(pre).toMatch(/이미 설치돼 있습니다[^\n]*neodb\.sh sync-roles/);
  });

  it('설치 안내서(INSTALL.md)에 sync-roles — 기존 설치 반영 · 실패한 설치 이어 실행', () => {
    const doc = read('infra/release/INSTALL.md');
    expect(doc).toMatch(/neodb\.sh sync-roles/);
    expect(doc).toMatch(/sync-roles[^\n]*(이어|기존 설치)/);
  });
});
