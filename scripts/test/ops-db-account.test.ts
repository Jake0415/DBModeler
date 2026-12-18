// [F-1834] 운영 DB 계정 연결(T-P6-201 보고 infra 할 일 · D-198) — 정적 시험(값 없음).
//   ① 비밀 파일: neodb-secret-db-ops-worker(평문 — job-worker UID 1000) · neodb-secret-db-ops-worker-scram(검증값 — postgres UID 999), 다른 DB 역할과 같은 모양
//   ② compose: postgres ← 검증값 · job-worker ← 평문(진입 스크립트가 OPS_DATABASE_URL로) · 운영 점검 설정(OPS_HOST_SUMMARY · OPS_TLS_URL · OPS_RELEASE_MANIFEST) ·
//      api ← OPS_READYZ_URLS(서비스 이름 → /readyz 주소)
//   ③ postgres 초기화(00 → 10-roles.sql → 15)와 설치(neodb.sh install — 있는 설치를 올릴 때도 역할 맞춤을 앱보다 먼저) · 복원(⑦-2)
//   ④ 큐: job-worker 작업 목록에 ops.check · ops.retention(설치 worker-install이 목록 그대로 큐 · 예약을 만든다)
//   ⑤ 설치 매니페스트: job-worker 이미지가 /app/ops-release.json을 만든다 · ⑥ 연결 예산 문서 수치 = worker 코드
// 실제 compose config는 docker CLI로 만든다(compose-prod.test.ts와 같은 전제 — 없으면 실패).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { APP_SECRETS, BACKUP_SECRET, DB_SECRETS, PROD_POLICY, TLS_SECRETS, checkComposePolicy } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { writeSecrets } from '../prod-run-lib.mjs';
import { OPS_SERVICES } from '../../packages/domain/src/ops.js';
import { WORKER_CONN_BUDGET_DEFAULT, WORKER_DEFAULTS, workerDbConnections } from '../../apps/worker/src/config.js';
import { OPS_CHECK_CRON, OPS_CHECK_JOB, OPS_RETENTION_CRON, OPS_RETENTION_JOB } from '../../apps/worker/src/ops/ops-jobs.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const TAG = '0.1.0-b20261219';
const OPS = { plain: 'neodb-secret-db-ops-worker', scram: 'neodb-secret-db-ops-worker-scram' };

let secretsDir = '';
let cfg: any = null;
beforeAll(() => {
  secretsDir = mkdtempSync(join(tmpdir(), 'neodb-f1834-'));
  const names = [...(Object.values(DB_SECRETS) as Array<{ plain: string; scram?: string }>).flatMap((s) => [s.plain, ...(s.scram ? [s.scram] : [])]),
    ...(Object.values(TLS_SECRETS) as string[]), ...(Object.values(APP_SECRETS) as string[]), BACKUP_SECRET as string];
  for (const n of names) writeFileSync(join(secretsDir, n), '');
  const env: Record<string, string | undefined> = { ...process.env, COMPOSE_PROJECT_NAME: undefined, COMPOSE_FILE: undefined, NEODB_VERSION: TAG, NEODB_SECRETS_DIR: secretsDir };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const r = spawnSync('docker', ['compose', '-f', 'infra/compose.prod.yml', '--profile', '*', 'config', '--format', 'json'], { cwd: ROOT, env: env as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw new Error(`docker CLI를 실행하지 못했습니다(시험 전제 — 02-dev-setup): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`docker compose config 실패(${r.status}): ${r.stderr}`);
  cfg = JSON.parse(r.stdout);
}, 60_000);
afterAll(() => { if (secretsDir) rmSync(secretsDir, { recursive: true, force: true }); });

const sec = (s: any) => (s.secrets ?? []).map((x: any) => x.source).sort();

describe('[F-1834] ① 비밀 파일 — 운영 쓰기 역할도 다른 DB 역할과 같은 모양(평문 + SCRAM 검증값)', () => {
  it('[F-1834] DB_SECRETS에 opsWorker — 평문 · 검증값 파일 이름', () => {
    expect(DB_SECRETS.opsWorker).toEqual(OPS);
  });

  it('[F-1834] prod-secrets(writeSecrets)가 두 파일을 만들고 평문은 job-worker(UID 1000) · 검증값은 postgres(UID 999) 소유 · 0400, 다시 돌리면 그대로', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-f1834-sec-'));
    try {
      const owners: Array<[string, number]> = [];
      const modes: Array<[string, number]> = [];
      const fsx = { chmodSync: (f: string, m: number) => modes.push([f.split(/[\\/]/).pop() as string, m]), chownSync: (f: string, u: number) => owners.push([f.split(/[\\/]/).pop() as string, u]), statSync: () => ({}) };
      const made = writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx, platform: 'win32' }) as Array<{ file: string; action: string }>;
      expect(made).toContainEqual({ file: OPS.plain, action: '새로 만듦' });
      expect(made).toContainEqual({ file: OPS.scram, action: '새로 만듦' });
      expect(owners).toContainEqual([OPS.plain, 1000]);
      expect(owners).toContainEqual([OPS.scram, 999]);
      expect(modes).toContainEqual([OPS.plain, 0o400]);
      expect(modes).toContainEqual([OPS.scram, 0o400]);
      expect(readFileSync(join(dir, OPS.scram), 'utf8')).toMatch(/^SCRAM-SHA-256\$/);
      const again = writeSecrets({ dir, root: ROOT, fsx, platform: 'win32' }) as Array<{ file: string; action: string }>;
      expect(again).toContainEqual({ file: OPS.plain, action: '있음 — 그대로' });
      expect(again).toContainEqual({ file: OPS.scram, action: '있음 — 비밀번호와 맞음' });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('[F-1834] prod-secrets 안내(chown)에도 두 파일이 맞는 UID로 나온다', () => {
    const s = read('scripts/prod-secrets.mjs');
    expect(s).toMatch(/chown 1000:1000 [^\n']*neodb-secret-db-ops-worker[ '&]/);
    expect(s).toMatch(/chown 999:999 [^\n']*neodb-secret-db-\*-scram/);
  });
});

describe('[F-1834] ② compose — 비밀 파일 연결 · 운영 점검 설정', () => {
  it('[F-1834] postgres는 검증값 · job-worker는 평문만 — 정책 표와 같고 정책 검사 통과', () => {
    expect(sec(cfg.services.postgres)).toContain(OPS.scram);
    expect(sec(cfg.services.postgres)).not.toContain(OPS.plain);
    expect(sec(cfg.services['job-worker'])).toContain(OPS.plain);
    expect(sec(cfg.services['job-worker'])).not.toContain(OPS.scram);
    for (const n of ['api', 'erd-collab', 'worker-install', 'db-migrate', 'web', 'backup']) expect(sec(cfg.services[n] ?? {})).not.toContain(OPS.plain);
    expect(PROD_POLICY.services.postgres.secrets).toContain(OPS.scram);
    expect(PROD_POLICY.services['job-worker'].secrets).toContain(OPS.plain);
    const slash = (p: string) => p.replace(/\\/g, '/');
    for (const n of [OPS.plain, OPS.scram]) expect(slash(cfg.secrets[n].file)).toBe(slash(join(secretsDir, n)));
    expect(checkComposePolicy(cfg, PROD_POLICY, { secretsDir })).toEqual([]);
  });

  it('[F-1834] job-worker environment — 운영 쓰기 주소는 없다(진입 스크립트가 비밀 파일로) · 호스트 요약 · TLS 주소 · 설치 매니페스트 경로', () => {
    const w = cfg.services['job-worker'];
    expect(Object.keys(w.environment)).not.toContain('OPS_DATABASE_URL');
    expect(Object.keys(w.environment)).not.toContain('OPS_DATABASE_ROLE');
    expect(w.environment).toMatchObject({
      OPS_HOST_SUMMARY: '/var/lib/neodb/ops/host-summary.json',
      OPS_TLS_URL: 'https://web:8443',
      OPS_RELEASE_MANIFEST: '/app/ops-release.json',
    });
    // 호스트 요약은 이름 있는 볼륨(호스트 경로 마운트 금지 — 정책)에서 읽기만
    expect(w.volumes.map((v: any) => `${v.source}:${v.target}:${v.read_only ? 'ro' : 'rw'}`).sort()).toEqual(['neodb-files:/data/files:rw', 'neodb-ops-host:/var/lib/neodb/ops:ro']);
    expect(PROD_POLICY.volumes).toContain('neodb-ops-host');
    expect(cfg.volumes['neodb-ops-host'].name).toBe('neodb-ops-host');
  });

  it('[F-1834] api OPS_READYZ_URLS — DB를 뺀 운영 서비스 모두에 주소(같은 net-app 안 이름 · 포트 · 상태 경로)', () => {
    const raw = String(cfg.services.api.environment.OPS_READYZ_URLS);
    const urls = Object.fromEntries(raw.split(',').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
    expect(Object.keys(urls).sort()).toEqual(OPS_SERVICES.map((s) => s.name).filter((n) => n !== 'neodb-postgres').sort());
    expect(urls).toEqual({
      'neodb-web': 'http://web:8082/index.html',
      'neodb-api-1': 'http://neodb-api-1:4310/readyz',
      'neodb-api-2': 'http://neodb-api-2:4310/readyz',
      'neodb-erd-collab': 'http://erd-collab:4320/healthz',
      'neodb-job-worker': 'http://job-worker:4330/readyz',
    });
    // web 인쇄 입구(8082)는 net-app 서브넷만 받는다 — api도 net-app에 있다
    expect(Object.keys(cfg.services.api.networks)).toContain('neodb-net-app');
    expect(read('infra/nginx/nginx.conf')).toMatch(/listen 8082;/);
  });
});

describe('[F-1834] ③ postgres 초기화 · 설치 · 복원 — neodb_ops_worker 로그인 · 비밀번호', () => {
  it('[F-1834] 00이 검증값을 NEODB_OPS_WORKER_PASSWORD로 넘기고 15가 지운다 · postgres 진입 스크립트가 권한 · 꼴을 본다', () => {
    expect(read('infra/docker/postgres/00-neodb-role-secrets.sh')).toMatch(/NEODB_OPS_WORKER_PASSWORD=\$\(cat "\$_neodb_dir\/neodb-secret-db-ops-worker-scram"\)/);
    expect(read('infra/docker/postgres/15-neodb-role-secrets-unset.sh')).toMatch(/unset [^\n]*NEODB_OPS_WORKER_PASSWORD/);
    expect(read('infra/docker/postgres/neodb-postgres-entrypoint.sh')).toMatch(/for role in owner app ro backup ops-worker; do/);
  });

  it('[F-1834] 10-roles.sql — 변수가 있을 때만 LOGIN + 비밀번호(새로 · 비밀번호 없는 역할 · 다시 맞춤), 없으면 로그인 여부를 건드리지 않는다 · 세션 설정을 지운다', () => {
    const s = read('infra/postgres/initdb/10-roles.sql');
    expect(s).toMatch(/\\getenv pw_ops_worker NEODB_OPS_WORKER_PASSWORD/);
    expect(s).toMatch(/set_config\('neodb\.pw_neodb_ops_worker', :'pw_ops_worker', false\)/);
    expect(s).toMatch(/ALTER ROLE neodb_ops_worker WITH LOGIN PASSWORD %L/);
    expect(s).toMatch(/set_config\('neodb\.pw_neodb_ops_worker', '', false\)/);
    // 위험한 속성은 그대로 막는다(권한을 넓히지 않는다)
    expect(s).toMatch(/ALTER ROLE %I WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION INHERIT/);
    // neodb_ops_writer(호스트 예약 실행기)는 이번 범위 밖 — 로그인을 붙이지 않는다
    expect(s).not.toMatch(/ALTER ROLE neodb_ops_writer WITH LOGIN/);
  });

  it('[F-1834] neodb.sh install — DB만 먼저 띄워 역할을 맞춘 뒤(있는 설치를 올릴 때 neodb_ops_worker LOGIN) 전체를 띄운다 · 값 · 문장은 출력하지 않는다', () => {
    const s = read('infra/neodb.sh');
    const body = s.slice(s.indexOf('cmd_install() {'), s.indexOf('\n}\n', s.indexOf('cmd_install() {')));
    // TP6G7E-01 — 순서는 install · sync-roles가 함께 쓰는 roles_then_start 안에(동작 시험은 neodb-sync-roles.test.ts)
    expect(body.indexOf('roles_then_start')).toBeGreaterThan(body.indexOf('prepare_secrets'));
    const start = s.slice(s.indexOf('roles_then_start() {'), s.indexOf('\n}\n', s.indexOf('roles_then_start() {')));
    const pgUp = start.indexOf('compose up -d --pull never --wait postgres');
    const sync = start.indexOf('sync_roles');
    const allUp = start.indexOf('compose up -d --pull never </dev/null ||');
    expect(pgUp).toBeGreaterThan(-1);
    expect(sync).toBeGreaterThan(pgUp);
    expect(allUp).toBeGreaterThan(sync);
    const fn = s.slice(s.indexOf('sync_roles() {'), s.indexOf('\n}\n', s.indexOf('sync_roles() {')));
    expect(fn).toMatch(/\. \/docker-entrypoint-initdb\.d\/00-neodb-role-secrets\.sh && exec psql -X -q -v ON_ERROR_STOP=1 -U postgres -d neodb -f \/docker-entrypoint-initdb\.d\/10-roles\.sql/);
    expect(fn).toMatch(/<\/dev\/null >\/dev\/null 2>&1/);
    expect(fn).not.toMatch(/NEODB_RESET_ROLE_PASSWORDS/);
    // 복원(⑦-2)은 같은 길에 다시 맞춤 — 운영 쓰기 역할도 이 서버의 비밀 파일 값으로
    expect(s).toMatch(/⑦-2 역할 비밀번호\(neodb_owner · app · ro · backup · ops_worker\)/);
  });

  it('[TP6G7E-02] 10-roles.sql — 운영 점검 역할(neodb_ops_worker)에 마이그레이션 기록의 id 열 읽기만(적용 수준 — 행 수), 기록이 있을 때만 · 다른 역할 · 다른 열 · 쓰기는 주지 않는다', () => {
    const s = read('infra/postgres/initdb/10-roles.sql');
    const at = s.indexOf('DO $ops_schema_level$');
    expect(at).toBeGreaterThan(-1);
    const blk = s.slice(at, s.indexOf('$ops_schema_level$;', at));
    expect(blk).toMatch(/IF to_regclass\('drizzle\.__drizzle_migrations'\) IS NULL THEN[\s\S]*RETURN;/);
    expect(blk).toMatch(/REVOKE ALL ON drizzle\.__drizzle_migrations FROM neodb_ops_worker;/);
    expect(blk).toMatch(/GRANT USAGE ON SCHEMA drizzle TO neodb_ops_worker;/);
    expect(blk).toMatch(/GRANT SELECT \(id\) ON drizzle\.__drizzle_migrations TO neodb_ops_worker;/);
    // 그 밖의 권한 문장은 없다(다른 역할 · 다른 열 · 쓰기 · 다른 drizzle 개체)
    expect(blk.match(/\bGRANT\b/g)).toHaveLength(2);
    expect(blk).not.toMatch(/neodb_app|neodb_ro|neodb_backup|PUBLIC|INSERT|UPDATE|DELETE|ALL TABLES/);
  });
});

describe('[F-1834] ④ ⑤ ⑥ 큐 · 설치 매니페스트 · 연결 예산', () => {
  it('[F-1834] 운영 작업 큐 — 제품 작업 목록에 ops.check(5분) · ops.retention이 있고, worker-install이 그 목록으로 큐 · 예약을 만든다', () => {
    const idx = read('apps/worker/src/jobs/index.ts');
    expect(idx).toMatch(/\.\.\.\(opsJobs as JobDefinition<never>\[\]\)/);
    expect([OPS_CHECK_JOB, OPS_RETENTION_JOB]).toEqual(['ops.check', 'ops.retention']);
    expect(OPS_CHECK_CRON).toMatch(/\*\/5/);
    expect(OPS_RETENTION_CRON).toBeTruthy();
    expect(cfg.services['worker-install'].command).toEqual(['node', 'apps/worker/dist/install-cli.js']);
  });

  it('[F-1834][TP6201-09] job-worker 이미지 — 빌드 때 이미지 태그(VERSION) · 마이그레이션 저널로 /app/ops-release.json을 만들어 둔다', () => {
    const d = read('infra/docker/job-worker.Dockerfile');
    const build = d.slice(d.indexOf('AS build'), d.indexOf('AS deps'));
    expect(build).toMatch(/ARG VERSION=0\.0\.0-b00000000/);
    expect(build).toMatch(/RUN node apps\/worker\/dist\/ops\/release-manifest-cli\.js --version "\$VERSION" --journal packages\/db\/migrations\/meta\/_journal\.json --out \/app\/ops-release\.json/);
    expect(d.slice(d.indexOf('AS runtime'))).toMatch(/COPY --from=build \/app\/ops-release\.json \/app\/ops-release\.json/);
    // 빌드 문맥에 저널이 들어간다(허용 목록 — packages/db 통째, migrations를 빼지 않는다)
    expect(read('infra/docker/job-worker.Dockerfile.dockerignore')).not.toMatch(/packages\/db\/migrations/);
  });

  it('[F-1834] 연결 예산 문서 수치 = worker 코드(기본 동시성 연결 수 · 예산) — postgresql.conf · 설계 03', () => {
    const need = workerDbConnections(WORKER_DEFAULTS.concurrency);
    const want = `worker 최대 ${WORKER_CONN_BUDGET_DEFAULT}(기본 동시성 ${WORKER_DEFAULTS.concurrency} = ${need})`;
    expect(read('infra/postgres/postgresql.conf')).toContain(want);
    expect(read('docs/arch/03-infrastructure-design-v1.md')).toContain(want);
  });
});
