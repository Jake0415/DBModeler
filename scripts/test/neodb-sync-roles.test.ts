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

/** 가짜 함수 — compose(인자를 LOG에), 기동 확인 · 설치 판 읽기 · 이미지 확인.
 *  FAKE_PG · FAKE_MIG(일회성 마이그레이션) · FAKE_SYNC(역할 맞춤 — 10-roles.sql) · FAKE_UP(앱 기동)
 *  FAKE_CHECK(운영 역할 확인 — ok: 'OK' · 'READ_OK' / noconf · nologin · noread: 그 판정 한 줄 / fail: 종료 1 / noread_late: 판정 OK인데 실제 읽기 실패) */
const STUBS = [
  'EXIT_FAIL=1; EXIT_USAGE=64; NEODB_PROJECT=neodb; TAG=t; VERSION=0; RESUME_HINT=""',
  'say() { printf "%s\\n" "$*"; }',
  'die() { _c=$1; shift; printf "neodb.sh: %s\\n" "$*" >&2; exit "$_c"; }',
  'usage_exit() { exit 64; }',
  'compose() {',
  '  printf "compose %s\\n" "$*" >> "$LOG"',
  '  case "$*" in',
  '    *"--wait postgres"*) [ "${FAKE_PG:-ok}" = ok ] || return 1 ;;',
  '    up*db-migrate*) [ "${FAKE_MIG:-ok}" = ok ] || return 1 ;;',
  '    exec*10-roles.sql*) [ "${FAKE_SYNC:-ok}" = ok ] || return 1 ;;',
  '    exec*) cat >/dev/null; case "${FAKE_CHECK:-ok}" in ok) printf "OK\\nREAD_OK\\n" ;; fail) return 1 ;; noread_late) printf "OK\\n"; return 3 ;; noconf) echo NOCONF ;; nologin) echo NOLOGIN ;; noread) echo NOREAD ;; esac ;;',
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
const MIG = 'compose up --pull never --no-deps --exit-code-from db-migrate db-migrate';
const isSync = (l: string) => l.startsWith('compose exec -T postgres sh -c') && l.includes('10-roles.sql');
const isCheck = (l: string) => l.startsWith('compose exec -T postgres sh -c') && !l.includes('10-roles.sql');
const stepOf = (l: string) => (l === PG_UP ? 'pg' : l === MIG ? 'mig' : isSync(l) ? 'sync' : isCheck(l) ? 'check' : l === ALL_UP ? 'up' : l);

describe('[TP6G7E-01] 역할 맞춤 · 기동(roles_then_start — install · sync-roles 같은 길)', () => {
  it('구간이 있다(# >>> roles_start)', () => {
    expect(block('roles_start')).toMatch(/roles_then_start\(\) \{/);
    expect(block('roles_start')).toMatch(/cmd_sync_roles\(\) \{/);
    expect(block('roles_start')).toMatch(/sync_roles\(\) \{/);
    expect(block('roles_start')).toMatch(/check_ops_role\(\) \{/);
  });

  it('[TP6G7E-RR1-03] 정상: DB만 먼저 → 일회성 마이그레이션 → 역할 맞춤 → 운영 역할 확인 → 그다음에야 앱 전체 기동 → 이미지 · 개수 확인 → 준비 확인', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="이어서: neodb.sh sync-roles"; roles_then_start');
    expect(r.code, r.err).toBe(0);
    expect(r.log.map(stepOf)).toEqual(['pg', 'mig', 'sync', 'check', 'up', 'verify_running', 'wait_ready']);
  }));

  it('[TP6G7E-RR1-03] 일회성 마이그레이션 실패 → 역할 맞춤 · 앱 기동 없이 종료 1 · 이어 실행 안내', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_MIG: 'fail' });
    expect(r.code).toBe(1);
    expect(r.log).toContain(MIG);
    expect(r.log.some(isSync)).toBe(false);
    expect(r.log).not.toContain(ALL_UP);
    expect(r.err).toMatch(/db-migrate/);
    expect(r.err).toMatch(/앱은 띄우지 않았습니다/);
    expect(r.err).toMatch(/neodb\.sh sync-roles로 이어서 실행합니다/);
  }));

  it('[TP6G7E-RR1-03] 마이그레이션 뒤 역할 맞춤(스키마 수준 읽기 권한 포함) 실패 → 앱 서비스 기동 명령이 나가지 않고 종료 1', () => withDir((d) => {
    const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_SYNC: 'fail' });
    expect(r.code).toBe(1);
    expect(r.log.indexOf(MIG)).toBeLessThan(r.log.findIndex(isSync));
    expect(r.log).not.toContain(ALL_UP);
    expect(r.log.some(isCheck)).toBe(false);
    expect(r.log).not.toContain('wait_ready');
    expect(r.err).toMatch(/앱은 띄우지 않았습니다/);
  }));

  for (const [mode, why] of [
    ['noconf', /이 설치 판에는 운영 역할 설정이 없습니다[\s\S]*새 판/],
    ['nologin', /로그인/],
    ['noread', /id 열/],
    ['noread_late', /id 열/],
    ['fail', /확인하지 못했습니다/],
  ] as const) {
    it(`[TP6G7E-RR1-01] 운영 역할 확인 실패(${mode}) → 앱 기동 없이 종료 1 · 이유 · 값은 출력하지 않음`, () => withDir((d) => {
      const r = run(d, 'RESUME_HINT="고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다"; roles_then_start', { FAKE_CHECK: mode });
      expect(r.code).toBe(1);
      expect(r.log.some(isCheck)).toBe(true);
      expect(r.log).not.toContain(ALL_UP);
      expect(r.err).toMatch(why);
      expect(r.err).toMatch(/neodb_ops_worker/);
      expect(r.err).toMatch(/앱은 띄우지 않았습니다/);
    }));
  }

  it('[TP6G7E-RR1-01] 운영 역할 확인 — 비밀 파일의 검증값과 로그인 역할을 SQL 안에서만 대조(값을 명령 줄 · 출력에 쓰지 않음) · 실제로 그 역할로 id 열을 읽어 본다', () => {
    const b = block('roles_start');
    const fn = b.slice(b.indexOf('check_ops_role() {'), b.indexOf('\n}\n', b.indexOf('check_ops_role() {')));
    expect(fn).toMatch(/\\getenv pw NEODB_OPS_WORKER_PASSWORD/);
    expect(fn).toMatch(/rolcanlogin/);
    expect(fn).toMatch(/rolpassword = :'pw'/);
    expect(fn).toMatch(/has_column_privilege\('neodb_ops_worker', 'drizzle\.__drizzle_migrations', 'id', 'SELECT'\)/);
    expect(fn).toMatch(/SET ROLE neodb_ops_worker/);
    expect(fn).toMatch(/SELECT count\(id\) FROM drizzle\.__drizzle_migrations/);
    expect(fn).not.toMatch(/\\echo :pw|\\echo :'pw'|\$NEODB_OPS_WORKER_PASSWORD/);
    expect(fn).toMatch(/00-neodb-role-secrets\.sh >\/dev\/null/);
  });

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

  it('[TP6G7E-RR1-03] 역할 맞춤은 마이그레이션 뒤 한 번 — 앱 기동 뒤에는 역할 맞춤을 하지 않는다(뒤늦은 실패로 서비스가 떠 있는 채 종료 1이 되지 않게)', () => withDir((d) => {
    const r = run(d, 'roles_then_start');
    expect(r.code, r.err).toBe(0);
    const up = r.log.indexOf(ALL_UP);
    expect(up).toBeGreaterThan(-1);
    expect(r.log.slice(up).some((l) => isSync(l) || isCheck(l))).toBe(false);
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

  it('[TP6G7E-RR1-01] 운영 역할 설정이 없는 설치 판(확인 NOCONF) → 완료를 기록하지 않고 종료 1 · 앱 기동 없음 · 새 판 안내', () => withDir((d) => {
    setup(d);
    const r = run(d, 'cmd_sync_roles', { FAKE_CHECK: 'noconf' });
    expect(r.code).toBe(1);
    expect(history(d)).toEqual([]);
    expect(r.log).not.toContain(ALL_UP);
    expect(r.out).not.toMatch(/역할 맞춤 · 기동 완료/);
    expect(r.err).toMatch(/이 설치 판에는 운영 역할 설정이 없습니다/);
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
    // [TP6G7E-RR1-01] 완료(history install)는 roles_then_start(운영 역할 확인 포함)가 끝난 뒤에만
    expect(body.indexOf('>> "$NEODB_HOME/history"')).toBeGreaterThan(call);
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
