// [T-P1-18] 운영 compose · Dockerfile 정책 시험 — 인프라 03 §5(네트워크 3개 · 자원 · 비루트 · 읽기 전용) · §8(비밀값 파일) · §14 I-01 · I-04.
// 실제 `docker compose -f infra/compose.prod.yml config --format json` 결과를 정책 표(scripts/prod-lib.mjs PROD_POLICY)로 검사한다.
// Docker CLI가 없으면 실패한다(건너뛰지 않음 — docs/arch/02-dev-setup.md 전제).
import { spawnSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { APP_SECRETS, DB_SECRETS, OCI_LABELS, TLS_SECRETS, PROD_POLICY, SCRAM_RE, TAG_RE, baseImages, checkComposePolicy, checkDockerfile, cleanSourceUrl, findSecretLeaks, imageTag, parseArgs, percentEncodeAll, randomPassword, scramKeys, scramVerifier, toBytes } from '../prod-lib.mjs';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COMPOSE = 'infra/compose.prod.yml';
const TAG = '0.1.0-b20261203';
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
/** 정책 검사 — 비밀 파일의 실제 경로도 NEODB_SECRETS_DIR와 견준다(TP118-04) */
const policy = (cfg: unknown): string[] => checkComposePolicy(cfg, PROD_POLICY, { secretsDir });

let secretsDir = '';
function composeConfig(env: Record<string, string | undefined>, format: 'json' | 'yaml' = 'json') {
  const full: Record<string, string | undefined> = { ...process.env, COMPOSE_PROJECT_NAME: undefined, COMPOSE_FILE: undefined, NEODB_VERSION: undefined, NEODB_SECRETS_DIR: undefined, ...env };
  for (const k of Object.keys(full)) if (full[k] === undefined) delete full[k];
  // 모든 프로필을 켠 config — 프로필 뒤에 숨긴 서비스도 정책 검사에 들어온다(TP118-04)
  return spawnSync('docker', ['compose', '-f', COMPOSE, '--profile', '*', 'config', '--format', format], { cwd: ROOT, env: full as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}
const goodEnv = () => ({ NEODB_VERSION: TAG, NEODB_SECRETS_DIR: secretsDir });
// 실제 docker 호출은 한 번만 — 시험마다 사본을 받는다(단위 시험 시간)
let cachedConfig: string | null = null;
function loadConfig(): any {
  if (cachedConfig) return JSON.parse(cachedConfig);
  const r = composeConfig(goodEnv());
  if (r.error) throw new Error(`docker CLI를 실행하지 못했습니다(시험 전제 — 02-dev-setup): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`docker compose config 실패(${r.status}): ${r.stderr}`);
  cachedConfig = r.stdout;
  return JSON.parse(r.stdout);
}
const clone = <T>(v: T): T => structuredClone(v);

beforeAll(() => {
  // 빈 임시 비밀 파일 — config는 내용을 읽지 않는다(저장소 밖 OS 임시 폴더)
  secretsDir = mkdtempSync(join(tmpdir(), 'neodb-t18-unit-'));
  for (const s of Object.values(DB_SECRETS) as Array<{ plain: string; scram?: string }>) {
    writeFileSync(join(secretsDir, s.plain), '');
    if (s.scram) writeFileSync(join(secretsDir, s.scram), '');
  }
  // T-P1-19 — neodb-web 인증서 · 키 자리
  for (const f of Object.values(TLS_SECRETS) as string[]) writeFileSync(join(secretsDir, f), '');
  // T-P6-701 — 앱 비밀(collab RPC · 공식 ERD 렌더 서명 · 사전 행 서명) 자리
  for (const f of Object.values(APP_SECRETS) as string[]) writeFileSync(join(secretsDir, f), '');
});
afterAll(() => { if (secretsDir) rmSync(secretsDir, { recursive: true, force: true }); });

describe('[T-P1-18] infra/compose.prod.yml — 실제 config 결과가 정책 표와 같다(I-01)', { timeout: 60_000 }, () => {
  it('[T-P1-18] 정책 위반 0 — 네트워크 소속 · 내부 전용 · 포트 0 · 읽기 전용 · 권한 제거 · 비루트 · 자원 · 상태 확인 · 재시작 · 로그 · 태그 · 비밀', () => {
    expect(policy(loadConfig())).toEqual([]);
  });

  it('[T-P1-18] 프로젝트 이름 neodb · 컨테이너 · 네트워크 · 볼륨의 실제 이름이 03 §5.0 · §5.1 표와 같다', () => {
    const cfg = loadConfig();
    expect(cfg.name).toBe('neodb');
    expect(cfg.services.postgres.container_name).toBe('neodb-postgres');
    expect(cfg.services['db-migrate'].container_name).toBe('neodb-db-migrate');
    // api는 2개 — compose 기본 이름 <프로젝트>-api-1 · -2 (container_name을 고정하지 않는다)
    expect(cfg.services.api.container_name).toBeUndefined();
    expect(cfg.services.api.deploy.replicas).toBe(2);
    // T-P1-19부터 neodb-web이 neodb-net-edge를 쓴다 — 네트워크 3개가 모두 config에 나온다
    expect(cfg.services.web.container_name).toBe('neodb-web');
    expect(Object.values(cfg.networks).map((n: any) => n.name).sort()).toEqual(['neodb-net-app', 'neodb-net-data', 'neodb-net-edge']);
    // T-P6-703 — 백업 저장소 · postgres 소켓 폴더(postgres · backup이 함께 붙인다)
    // F-1834 — neodb-ops-host(호스트 예약 실행기가 쓰는 호스트 요약 — job-worker는 읽기만)
    expect(Object.values(cfg.volumes).map((v: any) => v.name).sort()).toEqual(['neodb-backup-repo', 'neodb-files', 'neodb-ops-host', 'neodb-pgdata', 'neodb-pgrun']);
    expect(cfg.services.backup.container_name).toBe('neodb-backup');
  });

  it('[T-P1-18] 네트워크 소속이 03:138 ~ 140 표 그대로 — DB는 net-data에만, net-data · net-app은 internal', () => {
    const cfg = loadConfig();
    const nets = (s: string) => Object.keys(cfg.services[s].networks).sort();
    expect(nets('postgres')).toEqual(['neodb-net-data']);
    expect(nets('db-migrate')).toEqual(['neodb-net-data']);
    expect(nets('api')).toEqual(['neodb-net-app', 'neodb-net-data']);
    expect(cfg.networks['neodb-net-data'].internal).toBe(true);
    expect(cfg.networks['neodb-net-app'].internal).toBe(true);
    // 호스트 포트는 neodb-web만(T-P1-19 — 아래 시험), 나머지는 0
    for (const [name, s] of Object.entries(cfg.services) as Array<[string, any]>) if (name !== 'web') expect(s.ports ?? []).toEqual([]);
  });

  it('[T-P1-18] 자원 제한이 03 §5.2 값과 같다 — api 1 CPU · 1GB, postgres 3 CPU · 12GB', () => {
    const cfg = loadConfig();
    expect(Number(cfg.services.api.cpus)).toBe(1);
    expect(toBytes(cfg.services.api.mem_limit)).toBe(1024 ** 3);
    expect(Number(cfg.services.postgres.cpus)).toBe(3);
    expect(toBytes(cfg.services.postgres.mem_limit)).toBe(12 * 1024 ** 3);
    for (const s of Object.values(cfg.services) as any[]) expect(Number(s.pids_limit)).toBeGreaterThan(0);
  });

  it('[T-P1-18] 기동 순서 — db-migrate는 postgres healthy 뒤, api는 db-migrate 성공 종료 뒤(03:254 · 04:184)', () => {
    const cfg = loadConfig();
    expect(cfg.services['db-migrate'].depends_on.postgres.condition).toBe('service_healthy');
    expect(cfg.services.api.depends_on['db-migrate'].condition).toBe('service_completed_successfully');
    expect(cfg.services['db-migrate'].restart ?? 'no').toBe('no');
    expect(cfg.services['db-migrate'].command).toEqual(['node', 'packages/db/dist/scripts/migrate.js']);
    expect(cfg.services.api.restart).toBe('always');
    expect(cfg.services.postgres.restart).toBe('always');
  });

  it('[T-P1-18] 비밀값은 /run/secrets 파일로만 — environment에 PASSWORD · DATABASE_URL 값이 없고 SEED_ · TEST_ 값도 없다', () => {
    const cfg = loadConfig();
    for (const [name, s] of Object.entries(cfg.services) as Array<[string, any]>) {
      for (const [key, val] of Object.entries(s.environment ?? {})) {
        if (/PASSWORD|DATABASE_.*URL|SECRET/.test(key)) {
          // 파일 위치를 가리키는 이름만 허용
          expect(`${name} ${key}`).toMatch(/_FILE$/);
          expect(String(val)).toMatch(/^\/run\/secrets\//);
        }
        expect(key).not.toMatch(/^(SEED_|TEST_)/);
      }
    }
    for (const s of Object.values(cfg.secrets) as any[]) expect(String(s.file).replaceAll('\\', '/')).toContain(secretsDir.replaceAll('\\', '/'));
    expect(cfg.services.api.environment.NODE_ENV).toBe('production');
    expect(cfg.services.api.environment.API_PORT).toBe('4310');
  });

  it('[T-P1-18] 필수 변수(NEODB_VERSION · NEODB_SECRETS_DIR)가 빠지면 config가 실패한다 — 기본값 없음', () => {
    const noVersion = composeConfig({ NEODB_SECRETS_DIR: secretsDir });
    expect(noVersion.status).not.toBe(0);
    expect(noVersion.stderr).toContain('NEODB_VERSION');
    const noSecrets = composeConfig({ NEODB_VERSION: TAG });
    expect(noSecrets.status).not.toBe(0);
    expect(noSecrets.stderr).toContain('NEODB_SECRETS_DIR');
  });

  it('[T-P1-18] 프로젝트 이름을 바꾸면(-p) 컨테이너 · 네트워크 · 볼륨 이름이 함께 바뀐다 — 시험 프로젝트가 운영 이름과 겹치지 않는다', () => {
    const r = spawnSync('docker', ['compose', '-p', 'neodb-t18unit', '-f', COMPOSE, 'config', '--format', 'json'], { cwd: ROOT, env: { ...process.env, ...goodEnv() }, encoding: 'utf8' });
    expect(r.status).toBe(0);
    const cfg = JSON.parse(r.stdout);
    expect(cfg.services.postgres.container_name).toBe('neodb-t18unit-postgres');
    expect(cfg.networks['neodb-net-data'].name).toBe('neodb-t18unit-net-data');
    expect(cfg.volumes['neodb-pgdata'].name).toBe('neodb-t18unit-pgdata');
    expect(policy(cfg)).toEqual([]);
  });
});

describe('[T-P1-18] checkComposePolicy — 틀린 compose를 잡는다(정책 검사가 비어 있지 않음)', () => {
  const cases: Array<[string, (c: any) => void, RegExp]> = [
    ['postgres에 호스트 포트', (c) => { c.services.postgres.ports = [{ target: 5432, published: '5432' }]; }, /서비스 postgres: 호스트 포트/],
    ['api에 호스트 포트', (c) => { c.services.api.ports = [{ target: 4310, published: '4310' }]; }, /서비스 api: 호스트 포트/],
    ['net-data가 internal 아님', (c) => { delete c.networks['neodb-net-data'].internal; }, /네트워크 neodb-net-data: internal/],
    ['postgres가 net-app에도 붙음', (c) => { c.services.postgres.networks['neodb-net-app'] = null; }, /서비스 postgres: 네트워크 소속/],
    ['api가 net-edge에 붙음', (c) => { c.services.api.networks['neodb-net-edge'] = null; }, /서비스 api: 네트워크 소속/],
    ['네트워크 하나 빠짐', (c) => { delete c.networks['neodb-net-app']; }, /네트워크 neodb-net-app: 정의가 없습니다/],
    ['edge를 쓰는데 정의가 없음', (c) => { delete c.networks['neodb-net-edge']; }, /네트워크 neodb-net-edge: 정의가 없습니다/],
    ['edge가 internal', (c) => { c.networks['neodb-net-edge'] = { name: 'neodb-net-edge', internal: true }; }, /네트워크 neodb-net-edge: internal이 false/],
    ['읽기 전용 루트 아님', (c) => { c.services.api.read_only = false; }, /서비스 api: read_only/],
    ['cap_drop 없음', (c) => { delete c.services['db-migrate'].cap_drop; }, /서비스 db-migrate: cap_drop/],
    ['cap_add 있음', (c) => { c.services.postgres.cap_add = ['CHOWN']; }, /서비스 postgres: cap_add/],
    ['no-new-privileges 없음', (c) => { c.services.api.security_opt = []; }, /서비스 api: security_opt/],
    ['루트 사용자', (c) => { c.services.api.user = '0:0'; }, /서비스 api: user가 루트가 아닌/],
    ['user 없음', (c) => { delete c.services.postgres.user; }, /서비스 postgres: user가 루트가 아닌/],
    ['다른 UID', (c) => { c.services.api.user = '1001:1001'; }, /서비스 api: user가 1000:1000가 아닙니다/],
    ['privileged', (c) => { c.services.api.privileged = true; }, /서비스 api: privileged/],
    ['메모리 한도 다름', (c) => { c.services.api.mem_limit = String(2 * 1024 ** 3); }, /서비스 api: mem_limit/],
    ['CPU 한도 없음', (c) => { delete c.services.postgres.cpus; }, /서비스 postgres: cpus/],
    ['pids_limit 없음', (c) => { delete c.services.api.pids_limit; }, /서비스 api: pids_limit/],
    ['db-migrate 자원이 api보다 큼', (c) => { c.services['db-migrate'].cpus = 2; }, /서비스 db-migrate: cpus/],
    ['스왑 한도 다름', (c) => { c.services.api.memswap_limit = String(4 * 1024 ** 3); }, /서비스 api: memswap_limit/],
    ['healthcheck 없음', (c) => { delete c.services.api.healthcheck; }, /서비스 api: healthcheck가 없습니다/],
    ['healthcheck가 readyz를 안 봄', (c) => { c.services.api.healthcheck.test = ['CMD', 'true']; }, /서비스 api: healthcheck가 \/readyz/],
    ['healthcheck 주기 없음', (c) => { delete c.services.postgres.healthcheck.interval; }, /서비스 postgres: healthcheck interval/],
    ['api restart 아님', (c) => { c.services.api.restart = 'no'; }, /서비스 api: restart/],
    ['db-migrate가 늘 다시 뜸', (c) => { c.services['db-migrate'].restart = 'always'; }, /서비스 db-migrate: restart/],
    ['api가 마이그레이션을 기다리지 않음', (c) => { c.services.api.depends_on['db-migrate'].condition = 'service_started'; }, /서비스 api: depends_on db-migrate/],
    ['로그 드라이버 다름', (c) => { c.services.api.logging.driver = 'json-file'; }, /서비스 api: 로그 드라이버/],
    ['로그 크기 다름', (c) => { c.services.postgres.logging.options['max-size'] = '1g'; }, /서비스 postgres: 로그 max-size/],
    ['latest 태그', (c) => { c.services.api.image = 'neodb/api:latest'; }, /서비스 api: latest 태그/],
    ['태그 없음', (c) => { c.services.api.image = 'neodb/api'; }, /서비스 api: 이미지에 태그가 없습니다/],
    ['태그 꼴 다름', (c) => { c.services.postgres.image = 'neodb/postgres:18'; }, /서비스 postgres: 태그가/],
    ['다른 이미지', (c) => { c.services['db-migrate'].image = `neodb/migrate:${TAG}`; }, /서비스 db-migrate: 이미지 이름/],
    ['원격 pull 허용', (c) => { c.services.api.pull_policy = 'always'; }, /서비스 api: pull_policy/],
    ['빌드 포함', (c) => { c.services.api.build = { context: '.' }; }, /서비스 api: 운영 compose는 빌드하지 않습니다/],
    ['환경 변수에 비밀번호', (c) => { c.services.postgres.environment.POSTGRES_PASSWORD = 'x'; }, /서비스 postgres: environment에 비밀값 자리\(POSTGRES_PASSWORD\)/],
    ['환경 변수에 DB 주소', (c) => { c.services.api.environment.DATABASE_URL = 'postgres://a:b@c/d'; }, /서비스 api: environment에 비밀값 자리\(DATABASE_URL\)/],
    ['다른 이름으로 DB 주소', (c) => { c.services.api.environment.DSN = 'postgres://a:b@c/d'; }, /서비스 api: environment DSN에 DB 주소/],
    ['시드 값', (c) => { c.services.api.environment.SEED_ADMIN_ID = 'admin'; }, /서비스 api: environment에 시드 · 시험 값/],
    ['env_file', (c) => { c.services.api.env_file = [{ path: '.env' }]; }, /서비스 api: env_file/],
    ['환경 변수 비밀', (c) => { c.secrets['neodb-secret-db-app'] = { name: 'x', environment: 'PW' }; }, /비밀 neodb-secret-db-app: file 비밀이 아닙니다/],
    ['api가 소유 계정 비밀을 읽음', (c) => { c.services.api.secrets.push({ source: 'neodb-secret-db-owner' }); }, /서비스 api: 비밀이/],
    ['호스트 경로 마운트', (c) => { c.services.api.volumes.push({ type: 'bind', source: '/var/run/docker.sock', target: '/var/run/docker.sock' }); }, /서비스 api: 이름 있는 볼륨이 아닌 마운트/],
    ['tmpfs 크기 제한 없음', (c) => { c.services.api.tmpfs = ['/tmp']; }, /서비스 api: tmpfs \/tmp에 크기 제한/],
    ['api 한 개만', (c) => { c.services.api.deploy.replicas = 1; }, /서비스 api: 개수가 2가 아닙니다/],
    ['컨테이너 이름 다름', (c) => { c.services.postgres.container_name = 'db'; }, /서비스 postgres: 컨테이너 이름/],
    ['host 네트워크', (c) => { c.services.api.network_mode = 'host'; }, /서비스 api: network_mode/],
    ['init 없음', (c) => { delete c.services.api.init; }, /서비스 api: init/],
    ['표에 없는 서비스', (c) => { c.services.adminer = { image: 'adminer:latest' }; }, /서비스 adminer: 정책 표에 없는 서비스/],
    ['표에 없는 볼륨', (c) => { c.volumes.extra = { name: 'x' }; }, /볼륨 extra: 정책 표에 없는 볼륨/],
    ['서비스 빠짐', (c) => { delete c.services['db-migrate']; }, /서비스 db-migrate: 정의가 없습니다/],
    // TP118-04 — 비밀 파일의 실제 경로 · 볼륨 · 네트워크 옵션 · 프로필 · 진입점으로 정책을 비껴가는 길
    ['api가 읽는 app 비밀이 소유 계정 파일을 가리킴', (c) => { c.secrets['neodb-secret-db-app'].file = c.secrets['neodb-secret-db-owner'].file; }, /비밀 neodb-secret-db-app: 파일이 비밀 이름과 다릅니다\(지금 neodb-secret-db-owner\)/],
    ['비밀 파일이 NEODB_SECRETS_DIR 밖', (c) => { c.secrets['neodb-secret-db-super'].file = join(tmpdir(), 'elsewhere', 'neodb-secret-db-super'); }, /비밀 neodb-secret-db-super: 파일이 NEODB_SECRETS_DIR 바로 아래가 아닙니다/],
    ['비밀 파일이 NEODB_SECRETS_DIR의 하위 폴더', (c) => { c.secrets['neodb-secret-db-super'].file = join(secretsDir, 'sub', 'neodb-secret-db-super'); }, /비밀 neodb-secret-db-super: 파일이 NEODB_SECRETS_DIR 바로 아래가 아닙니다/],
    ['external 비밀', (c) => { c.secrets['neodb-secret-db-app'] = { name: 'shared-secret', external: true }; }, /비밀 neodb-secret-db-app: external 비밀은 쓰지 않습니다/],
    ['표에 없는 비밀', (c) => { c.secrets['neodb-secret-extra'] = { name: 'x', file: join(secretsDir, 'neodb-secret-extra') }; }, /비밀 neodb-secret-extra: 정책 표에 없는 비밀입니다/],
    ['비밀 정의가 빠짐', (c) => { delete c.secrets['neodb-secret-db-ro-scram']; }, /비밀 neodb-secret-db-ro-scram: 정의가 없습니다/],
    ['볼륨 driver_opts로 호스트 경로를 붙임', (c) => { c.volumes['neodb-files'].driver_opts = { type: 'none', o: 'bind', device: '/etc' }; }, /볼륨 neodb-files: driver_opts\(type, o, device\)/],
    ['볼륨 드라이버가 local이 아님', (c) => { c.volumes['neodb-pgdata'].driver = 'nfs'; }, /볼륨 neodb-pgdata: 드라이버가 local이 아닙니다/],
    ['external 볼륨', (c) => { c.volumes['neodb-pgdata'].external = true; }, /볼륨 neodb-pgdata: external 볼륨은 쓰지 않습니다/],
    ['볼륨의 하위 경로만 붙임', (c) => { c.services.api.volumes[0].volume = { subpath: 'x' }; }, /서비스 api: 볼륨 neodb-files에 옵션\(subpath\)/],
    ['네트워크 드라이버가 bridge가 아님', (c) => { c.networks['neodb-net-data'].driver = 'macvlan'; }, /네트워크 neodb-net-data: 드라이버가 bridge가 아닙니다/],
    ['네트워크 driver_opts', (c) => { c.networks['neodb-net-app'].driver_opts = { 'com.docker.network.bridge.enable_ip_masquerade': 'true' }; }, /네트워크 neodb-net-app: driver_opts/],
    ['늘 띄우는 서비스를 프로필 뒤에 둠', (c) => { c.services.api.profiles = ['manual']; }, /서비스 api: profiles\(manual\)/],
    ['프로필로만 뜨는 표 밖 서비스', (c) => { c.services.debug = { image: 'busybox:1', profiles: ['debug'], ports: [{ target: 80, published: '8080' }] }; }, /서비스 debug: 정책 표에 없는 서비스/],
    ['진입점을 바꿈(비밀 파일 권한 검사 우회)', (c) => { c.services.api.entrypoint = ['node']; }, /서비스 api: entrypoint/],
    ['security_opt에 완화 항목', (c) => { c.services.api.security_opt.push('seccomp=unconfined'); }, /서비스 api: security_opt에 다른 항목\(seccomp=unconfined\)/],
    // TP118-14 — 같은 원본 볼륨을 허용 밖 대상에 하나 더 붙인다(앞에 두면 대상 표가 뒤의 허용 마운트로 덮였다)
    ['같은 원본 볼륨을 허용 밖 대상에 추가로 붙임(앞에)', (c) => { c.services.api.volumes.unshift({ type: 'volume', source: 'neodb-files', target: '/app' }); }, /서비스 api: 볼륨이 .*neodb-files.*\/app/],
    ['같은 원본 볼륨을 허용 밖 대상에 추가로 붙임(뒤에)', (c) => { c.services.postgres.volumes.push({ type: 'volume', source: 'neodb-pgdata', target: '/etc/postgresql' }); }, /서비스 postgres: 볼륨이 .*neodb-pgdata.*\/etc\/postgresql/],
    ['다른 컨테이너의 볼륨을 통째로 붙임', (c) => { c.services.api.volumes_from = ['postgres']; }, /서비스 api: volumes_from/],
    ['장치를 붙임', (c) => { c.services.postgres.devices = [{ source: '/dev/sda', target: '/dev/sda' }]; }, /서비스 postgres: devices/],
  ];
  it.each(cases)('[T-P1-18] %s → 위반으로 잡힌다', (_title, mutate, expected) => {
    const cfg = clone(loadConfig());
    mutate(cfg);
    expect(policy(cfg).join('\n')).toMatch(expected);
  });

  it('[T-P1-18] 프로필 뒤에 숨긴 서비스는 기본 config에 나오지 않는다 — 모든 프로필을 켠 config(--profile "*")로 봐야 잡힌다(TP118-04)', { timeout: 60_000 }, () => {
    const extra = join(secretsDir, 'profile-override.yml');
    writeFileSync(extra, ['services:', '  debug:', '    image: busybox:1.36', '    profiles: [debug]', '    ports: ["8080:80"]', '    networks: [neodb-net-data]', ''].join('\n'));
    const config = (all: boolean) => spawnSync('docker', ['compose', '-f', COMPOSE, '-f', extra, ...(all ? ['--profile', '*'] : []), 'config', '--format', 'json'], { cwd: ROOT, env: { ...process.env, ...goodEnv() }, encoding: 'utf8' });
    const plain = config(false);
    const all = config(true);
    expect([plain.status, all.status]).toEqual([0, 0]);
    expect(Object.keys(JSON.parse(plain.stdout).services)).not.toContain('debug');
    expect(policy(JSON.parse(plain.stdout))).toEqual([]);
    const found = policy(JSON.parse(all.stdout)).join('\n');
    expect(found).toMatch(/서비스 debug: 정책 표에 없는 서비스/);
  });

  it('[T-P1-18] 비밀 폴더를 주지 않아도 파일 이름 · 한 폴더 규칙은 본다', () => {
    const cfg = clone(loadConfig());
    expect(checkComposePolicy(cfg)).toEqual([]);
    cfg.secrets['neodb-secret-db-app'].file = join(tmpdir(), 'other', 'neodb-secret-db-app');
    expect((checkComposePolicy(cfg) as string[]).join('\n')).toMatch(/비밀 neodb-secret-db-app: 다른 비밀 파일과 폴더가 다릅니다/);
    expect((checkComposePolicy(clone(loadConfig()), PROD_POLICY, { secretsDir: 'relative/dir' }) as string[]).join('\n')).toMatch(/NEODB_SECRETS_DIR은 절대 경로여야 합니다/);
  });

  it('[T-P1-18] 빈 compose는 통과가 아니다 — 서비스 · 네트워크 · 볼륨이 모두 없다고 나온다', () => {
    const v = policy({}).join('\n');
    expect(v).toContain('프로젝트 이름');
    for (const key of Object.keys(PROD_POLICY.services)) expect(v).toContain(`서비스 ${key}: 정의가 없습니다`);
    for (const key of ['neodb-net-app', 'neodb-net-data', 'neodb-net-edge']) expect(v).toContain(`네트워크 ${key}: 정의가 없습니다`);
  });

  it('[T-P1-18] toBytes — compose가 내는 크기 꼴', () => {
    expect(toBytes('1073741824')).toBe(1024 ** 3);
    expect(toBytes('12g')).toBe(12 * 1024 ** 3);
    expect(toBytes('64m')).toBe(64 * 1024 ** 2);
    expect(toBytes('100k')).toBe(102400);
    expect(toBytes(5)).toBe(5);
    expect(toBytes(undefined)).toBeNull();
    expect(toBytes('많이')).toBeNull();
  });
});

describe('[T-P1-18] Dockerfile 정적 검사(I-04) — 다이제스트 고정 · 비루트 · OCI 라벨', () => {
  it('[T-P1-18] api.Dockerfile — 기반 node:26.14-<배포판>-slim@sha256 고정 · USER 1000:1000 · OCI 라벨 7개', () => {
    const text = read('infra/docker/api.Dockerfile');
    expect(checkDockerfile(text, { user: '1000:1000' })).toEqual([]);
    const bases = baseImages(text) as Array<{ name: string; digest: string }>;
    expect(bases).toHaveLength(1);
    expect(bases[0]!.name).toMatch(/^node:26\.14-[a-z]+-slim$/);
    expect(text).toMatch(/NODE_ENV=production/);
    expect(text).toMatch(/npm ci/);
    expect(text).toMatch(/--omit=dev/);
  });

  it('[T-P2-010] api.Dockerfile 실행 단계가 공통표준 시드 판 파일(packages/db/seed-data)을 /app/packages/db/seed-data/로 복사한다', () => {
    const text = read('infra/docker/api.Dockerfile');
    const runtime = text.slice(text.search(/^FROM\s+base\s+AS\s+runtime\s*$/m));
    expect(runtime.startsWith('FROM base AS runtime')).toBe(true);
    // 운영 db:seed(packages/db/dist/scripts/seed.js)는 ../../seed-data/ 를 읽는다 → /app/packages/db/seed-data/
    expect(runtime).toMatch(/^COPY\s+packages\/db\/seed-data\/\s+\/app\/packages\/db\/seed-data\/\s*$/m);
  });

  it('[T-P1-18] postgres.Dockerfile — 개발 compose와 같은 postgres:18.7 다이제스트 · USER 999:999 · OCI 라벨 7개', () => {
    const text = read('infra/docker/postgres.Dockerfile');
    expect(checkDockerfile(text, { user: '999:999' })).toEqual([]);
    const dev = /image:\s*(postgres:[^\s@]+)@(sha256:[0-9a-f]{64})/.exec(read('infra/docker-compose.dev.yml'))!;
    expect(baseImages(text)).toEqual([{ name: dev[1], digest: dev[2] }]);
  });

  it('[T-P1-18] 컨테이너 안에서 읽는 파일은 저장소에서 LF — .gitattributes에 줄이 있다', () => {
    const attrs = read('.gitattributes');
    expect(attrs).toMatch(/^\*\.sh\s+text\s+eol=lf/m);
    expect(attrs).toMatch(/^infra\/docker\/\*\*\s+text\s+eol=lf/m);
    for (const f of ['infra/docker/api-entrypoint.sh', 'infra/docker/postgres/neodb-postgres-entrypoint.sh', 'infra/docker/postgres/00-neodb-role-secrets.sh', 'infra/docker/postgres/15-neodb-role-secrets-unset.sh']) {
      const sh = read(f);
      expect(sh.startsWith('#!/bin/sh\n')).toBe(true);
      // 값 출력 · 추적 금지
      expect(sh).not.toMatch(/set -[a-z]*x/);
    }
  });

  it('[T-P1-18] .dockerignore — 개발 DB 데이터 · 비밀 · 의존성 · 빌드 산출물이 빌드 문맥에 들어가지 않는다', () => {
    const ig = read('.dockerignore');
    // 허용 목록 방식: 먼저 전부 제외
    expect(ig.split(/\r?\n/).find((l) => l && !l.startsWith('#'))).toBe('*');
    for (const p of ['**/node_modules', '**/dist', '**/.env*', '**/*.tsbuildinfo']) expect(ig).toContain(p);
    for (const p of ['infra/data', 'docs', '.git', 'e2e', 'spikes']) expect(ig).not.toMatch(new RegExp(`^!${p.replace('.', '\\.')}(/|$)`, 'm'));
  });

  const bad: Array<[string, string, RegExp]> = [
    ['다이제스트 없는 FROM', 'FROM node:26.14-trixie-slim\nUSER 1000:1000', /태그@sha256/],
    ['latest', `FROM node:latest@sha256:${'a'.repeat(64)}\nUSER 1000:1000`, /latest 태그/],
    ['변수 기반 이미지', 'ARG BASE\nFROM ${BASE}\nUSER 1000:1000', /변수로 받은 기반 이미지/],
    ['USER 없음', `FROM a:1@sha256:${'a'.repeat(64)}`, /마지막 단계에 USER가 없습니다/],
    ['이름 USER', `FROM a:1@sha256:${'a'.repeat(64)}\nUSER node`, /루트가 아닌 숫자 UID/],
    ['루트 USER', `FROM a:1@sha256:${'a'.repeat(64)}\nUSER 0`, /루트가 아닌 숫자 UID/],
    ['앞 단계에만 USER', `FROM a:1@sha256:${'a'.repeat(64)} AS build\nUSER 1000:1000\nFROM build AS runtime\nRUN true`, /마지막 단계에 USER가 없습니다/],
    ['다른 UID', `FROM a:1@sha256:${'a'.repeat(64)}\nUSER 1001:1001`, /USER 1001:1001: 1000:1000가 아닙니다/],
    ['비밀 ENV', `FROM a:1@sha256:${'a'.repeat(64)}\nENV DATABASE_URL=postgres://x\nUSER 1000:1000`, /ENV DATABASE_URL/],
    ['비밀 ARG', `FROM a:1@sha256:${'a'.repeat(64)}\nARG NPM_TOKEN\nUSER 1000:1000`, /ARG NPM_TOKEN/],
    ['원격 ADD', `FROM a:1@sha256:${'a'.repeat(64)}\nADD https://example.com/x /x\nUSER 1000:1000`, /원격에서 받지 않습니다/],
    ['FROM 없음', 'RUN true', /FROM이 없습니다/],
  ];
  it.each(bad)('[T-P1-18] %s → 위반으로 잡힌다', (_title, text, expected) => {
    expect((checkDockerfile(text, { user: '1000:1000' }) as string[]).join('\n')).toMatch(expected);
  });

  it('[T-P1-18] OCI 라벨이 하나라도 없으면 그 키를 알린다 · 앞 단계 이름을 받는 FROM은 고정으로 본다', () => {
    const labels = (OCI_LABELS as string[]).filter((k) => !k.endsWith('.source')).map((k) => `LABEL ${k}="x"`).join('\n');
    const v = checkDockerfile(`FROM a:1@sha256:${'a'.repeat(64)} AS base\nFROM base AS runtime\n${labels}\nUSER 1000:1000`, { user: '1000:1000' });
    expect(v).toEqual(['OCI 라벨 org.opencontainers.image.source가 없습니다(03 §5.0)']);
  });
});

describe('[T-P1-18] 이미지 태그 · 주소 · 인자', () => {
  it('[T-P1-18] imageTag — <주.부.수정>-b<빌드일>(UTC), latest가 될 수 없다', () => {
    expect(imageTag('0.1.0', new Date('2026-12-03T15:04:05Z'))).toBe('0.1.0-b20261203');
    expect(imageTag('1.0.0', new Date('2026-11-25T23:59:59Z'))).toMatch(TAG_RE);
    expect(() => imageTag('latest')).toThrow(/주\.부\.수정/);
    expect(() => imageTag('1.0')).toThrow();
    expect(TAG_RE.test('latest')).toBe(false);
  });

  it('[T-P1-18] cleanSourceUrl — 계정 · 토큰 · .git을 뗀다', () => {
    expect(cleanSourceUrl('https://user:tok@github.com/acme/repo.git')).toBe('https://github.com/acme/repo');
    expect(cleanSourceUrl('git@github.com:acme/repo.git')).toBe('https://github.com/acme/repo');
    expect(cleanSourceUrl('')).toBe('');
    expect(cleanSourceUrl('file:///c/x')).toBe('');
    expect(cleanSourceUrl('아님')).toBe('');
  });

  it('[T-P1-18] parseArgs — 값 · 깃발 · 모르는 인자', () => {
    const spec = { dir: { type: 'string', default: null }, scan: { type: 'boolean', default: false } };
    expect(parseArgs(['--dir', 'x', '--scan'], spec)).toEqual({ dir: 'x', scan: true });
    expect(parseArgs(['--dir=y'], spec)).toEqual({ dir: 'y', scan: false });
    expect(() => parseArgs(['--nope'], spec)).toThrow(/모르는 인자/);
    expect(() => parseArgs(['--dir'], spec)).toThrow(/값이 없습니다/);
    expect(() => parseArgs(['--dir', '--scan'], spec)).toThrow(/값이 없습니다/);
  });

  it('[T-P1-18b][TP118B-07] parseArgs — 깃발에 = 값: 기본은 예전처럼 무시(다른 스크립트 그대로), rejectFlagValue면 거부', () => {
    const spec = { dir: { type: 'string', default: null }, scan: { type: 'boolean', default: false } };
    expect(parseArgs(['--scan=x'], spec)).toEqual({ dir: null, scan: true });
    expect(parseArgs(['--scan='], spec)).toEqual({ dir: null, scan: true });
    for (const a of ['--scan=', '--scan=x', '--scan=true', '--scan=0']) expect(() => parseArgs([a], spec, { rejectFlagValue: true }), a).toThrow(/값을 받지 않습니다/);
    expect(parseArgs(['--scan', '--dir=y'], spec, { rejectFlagValue: true })).toEqual({ dir: 'y', scan: true });
  });
});

describe('[T-P1-18] SCRAM-SHA-256 검증값(F-147) · 비밀 누출 찾기', () => {
  it('[T-P1-18] scramKeys — RFC 7677 §3 예시 교환(user · pencil)의 클라이언트 증명 · 서버 서명과 맞는다', () => {
    const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');
    const { storedKey, serverKey } = scramKeys('pencil', salt, 4096) as { storedKey: Buffer; serverKey: Buffer };
    const auth = 'n=user,r=rOprNGfwEbeRWgbNEkqO,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0';
    // 서버 서명 = HMAC(ServerKey, AuthMessage)
    expect(createHmac('sha256', serverKey).update(auth).digest('base64')).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=');
    // 클라이언트 증명 XOR HMAC(StoredKey, AuthMessage) = ClientKey, SHA256(ClientKey) = StoredKey
    const proof = Buffer.from('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=', 'base64');
    const sig = createHmac('sha256', storedKey).update(auth).digest();
    const clientKey = Buffer.from(proof.map((b, i) => b ^ sig[i]!));
    expect(createHash('sha256').update(clientKey).digest('base64')).toBe(storedKey.toString('base64'));
  });

  it('[T-P1-18] scramVerifier — PostgreSQL 검증값 꼴이고 scramKeys와 같은 키를 싣는다', () => {
    const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');
    const v = scramVerifier('pencil-pencil', { salt, iterations: 4096 }) as string;
    expect(v).toMatch(SCRAM_RE);
    const k = scramKeys('pencil-pencil', salt, 4096) as { storedKey: Buffer; serverKey: Buffer };
    expect(v).toBe(`SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$${k.storedKey.toString('base64')}:${k.serverKey.toString('base64')}`);
  });

  it('[T-P1-18] scramVerifier — 같은 비밀번호도 소금이 달라 값이 다르고, 평문은 들어 있지 않다', () => {
    const pw = randomPassword() as string;
    const a = scramVerifier(pw) as string;
    const b = scramVerifier(pw) as string;
    expect(a).not.toBe(b);
    expect(a).toMatch(/^SCRAM-SHA-256\$4096:/);
    expect(a).not.toContain(pw);
    expect(pw).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('[T-P1-18] scramVerifier — 공백 · 한글 · 짧은 비밀번호는 거부하고 오류에 값을 싣지 않는다', () => {
    for (const pw of ['short', 'has space in it', '한글비밀번호입니다요', 'tab\tinside-xx', '']) {
      let msg = '';
      try { scramVerifier(pw); } catch (e) { msg = (e as Error).message; }
      expect(msg).toContain('보이는 ASCII');
      if (pw) expect(msg).not.toContain(pw);
    }
  });

  it('[T-P1-18] findSecretLeaks — 원문 · URL 인코딩 · %XX · base64 꼴을 찾고 이름만 돌려준다', () => {
    const secrets = { app: 'p@ss:w/rd#1234', owner: 'Owner-Secret-9876', short: 'abc' };
    expect(findSecretLeaks('nothing here', secrets)).toEqual([]);
    expect(findSecretLeaks('x p@ss:w/rd#1234 y', secrets)).toEqual(['app']);
    expect(findSecretLeaks(`postgres://neodb_app:${encodeURIComponent(secrets.app)}@h/db`, secrets)).toEqual(['app']);
    expect(findSecretLeaks(`postgres://neodb_app:${(percentEncodeAll(secrets.app) as string).toUpperCase()}@h/db`, secrets)).toEqual(['app']);
    expect(findSecretLeaks(Buffer.from(secrets.owner).toString('base64'), secrets)).toEqual(['owner']);
    // JSON 문자열 안(docker inspect · compose config --format json)에서는 " · 역슬래시가 이스케이프된다 — 그 꼴 · Base64 URL 꼴도 찾는다(TP118-07)
    const tricky = { quoted: `Quote"and${String.fromCharCode(92)}slash-1234` };
    expect(findSecretLeaks(JSON.stringify({ Env: [`PW=${tricky.quoted}`] }), tricky)).toEqual(['quoted']);
    expect(findSecretLeaks(Buffer.from(secrets.app).toString('base64url'), secrets)).toEqual(['app']);
    expect(findSecretLeaks(`x ${encodeURIComponent(secrets.app).toLowerCase()} y`, secrets)).toEqual(['app']);
    expect(findSecretLeaks('abc abc', secrets)).toEqual([]);
    expect(findSecretLeaks(undefined, secrets)).toEqual([]);
    expect(percentEncodeAll('a@')).toBe('%61%40');
  });
});

// ───────────────────────────── T-P1-19 neodb-web(nginx) · 신뢰 프록시 ─────────────────────────────
describe('[T-P1-19] neodb-web — compose 정책(03 §4 · §5.1 · §5.2 · §17.4)', { timeout: 60_000 }, () => {
  it('[T-P1-19] web: neodb-web · edge + app · 비루트 101 · 0.5 CPU · 256MB · 호스트 443 → 8443 · 80 → 8080만 · api healthy 뒤 · TLS 비밀 파일', () => {
    const cfg = loadConfig();
    const w = cfg.services.web;
    expect(w.container_name).toBe('neodb-web');
    expect(w.image).toBe(`neodb/web:${TAG}`);
    expect(Object.keys(w.networks).sort()).toEqual(['neodb-net-app', 'neodb-net-edge']);
    expect(w.user).toBe('101:101');
    expect([Number(w.cpus), toBytes(w.mem_limit)]).toEqual([0.5, 256 * 1024 ** 2]);
    expect(w.ports.map((p: any) => `${p.published}->${p.target}/${p.protocol}`).sort()).toEqual(['443->8443/tcp', '80->8080/tcp']);
    expect(w.depends_on.api.condition).toBe('service_healthy');
    expect(w.secrets.map((x: any) => x.source).sort()).toEqual(['neodb-tls-cert', 'neodb-tls-key']);
    expect(w.read_only).toBe(true);
    expect(cfg.networks['neodb-net-edge'].internal ?? false).toBe(false);
    expect(policy(cfg)).toEqual([]);
  });

  it('[T-P1-19] api 신뢰 프록시 = neodb-web의 net-app 고정 주소 하나 — 서브넷 고정 · 주소가 서브넷 안', () => {
    const cfg = loadConfig();
    const ip = cfg.services.web.networks['neodb-net-app'].ipv4_address;
    expect(cfg.networks['neodb-net-app'].ipam.config[0].subnet).toBe('10.231.10.0/24');
    expect(ip).toBe('10.231.10.10');
    expect(cfg.services.api.environment.NEODB_TRUST_PROXY).toBe(ip);
  });

  it('[T-P1-19] 서브넷 · 주소 · 게시 포트는 변수로 바꾼다 — 신뢰 프록시 값이 web 주소를 따라간다', () => {
    const r = composeConfig({ ...goodEnv(), NEODB_NET_APP_SUBNET: '10.231.77.0/24', NEODB_WEB_APP_IP: '10.231.77.5', NEODB_HTTPS_PORT: '18443', NEODB_HTTP_PORT: '18080', NEODB_WEB_BIND: '127.0.0.1' });
    expect(r.status).toBe(0);
    const cfg = JSON.parse(r.stdout);
    expect(cfg.services.api.environment.NEODB_TRUST_PROXY).toBe('10.231.77.5');
    expect(cfg.services.web.ports.map((p: any) => `${p.host_ip}:${p.published}->${p.target}`).sort()).toEqual(['127.0.0.1:18080->8080', '127.0.0.1:18443->8443']);
    // 80 → 301 목적지 포트 = HTTPS 게시 포트(같은 변수, TP119-03)
    // 인쇄 전용 입구(8082)의 허용 범위 = net-app 서브넷(같은 변수, T-P6-701)
    expect(cfg.services.web.environment).toEqual({ NEODB_HTTPS_PORT: '18443', NEODB_NET_APP_SUBNET: '10.231.77.0/24' });
    expect(loadConfig().services.web.environment).toEqual({ NEODB_HTTPS_PORT: '443', NEODB_NET_APP_SUBNET: '10.231.10.0/24' });
    expect(policy(cfg)).toEqual([]);
  });

  const cases: Array<[string, (c: any) => void, RegExp]> = [
    ['web이 다른 컨테이너 포트를 게시', (c) => { c.services.web.ports.push({ target: 8081, published: '8081', protocol: 'tcp' }); }, /서비스 web: 게시 포트가/],
    ['web이 443을 api로 바로 게시', (c) => { c.services.web.ports[0].target = 4310; }, /서비스 web: 게시 포트가/],
    ['web이 UDP로 게시', (c) => { c.services.web.ports[0].protocol = 'udp'; }, /서비스 web: 게시 포트가/],
    ['web이 net-data에 붙음', (c) => { c.services.web.networks['neodb-net-data'] = null; }, /서비스 web: 네트워크 소속/],
    ['web이 edge에 없음', (c) => { delete c.services.web.networks['neodb-net-edge']; }, /서비스 web: 네트워크 소속/],
    ['web 루트', (c) => { c.services.web.user = '0:0'; }, /서비스 web: user가 루트가 아닌/],
    ['web 자원 초과', (c) => { c.services.web.mem_limit = String(1024 ** 3); }, /서비스 web: mem_limit/],
    ['web이 api를 기다리지 않음', (c) => { delete c.services.web.depends_on; }, /서비스 web: depends_on api/],
    ['web healthcheck가 /healthz를 안 봄', (c) => { c.services.web.healthcheck.test = ['CMD', 'true']; }, /서비스 web: healthcheck가 \/healthz/],
    ['web이 DB 비밀을 읽음', (c) => { c.services.web.secrets.push({ source: 'neodb-secret-db-app' }); }, /서비스 web: 비밀이/],
    ['TLS 키 정의가 빠짐', (c) => { delete c.secrets['neodb-tls-key']; }, /비밀 neodb-tls-key: 정의가 없습니다/],
    ['TLS 키를 다른 파일로', (c) => { c.secrets['neodb-tls-key'].file = c.secrets['neodb-tls-cert'].file; }, /비밀 neodb-tls-key: 파일이 비밀 이름과 다릅니다/],
    ['api 신뢰 프록시가 web 주소와 다름', (c) => { c.services.api.environment.NEODB_TRUST_PROXY = '10.231.10.0/24'; }, /서비스 api: NEODB_TRUST_PROXY/],
    ['api 신뢰 프록시 없음', (c) => { delete c.services.api.environment.NEODB_TRUST_PROXY; }, /서비스 api: NEODB_TRUST_PROXY/],
    ['web 주소 고정 없음', (c) => { c.services.web.networks['neodb-net-app'] = null; }, /서비스 web: neodb-net-app 고정 주소/],
    ['web 주소가 서브넷 밖', (c) => { c.services.web.networks['neodb-net-app'].ipv4_address = '10.231.11.10'; c.services.api.environment.NEODB_TRUST_PROXY = '10.231.11.10'; }, /서비스 web: neodb-net-app 고정 주소 .*서브넷/],
    ['net-app 서브넷 고정 없음', (c) => { delete c.networks['neodb-net-app'].ipam; }, /네트워크 neodb-net-app: 서브넷/],
    ['net-edge가 internal', (c) => { c.networks['neodb-net-edge'].internal = true; }, /네트워크 neodb-net-edge: internal이 false/],
  ];
  it.each(cases)('[T-P1-19] %s → 위반으로 잡힌다', (_title, mutate, expected) => {
    const cfg = clone(loadConfig());
    mutate(cfg);
    expect(policy(cfg).join('\n')).toMatch(expected);
  });

  it('[T-P1-19] web.Dockerfile — nginx:1.30-alpine@sha256 고정 · 빌드 단계는 api와 같은 node 다이제스트 · USER 101:101 · OCI 라벨 7개 · 소스 맵 지움 · 인라인 스크립트 막음', () => {
    const text = read('infra/docker/web.Dockerfile');
    expect(checkDockerfile(text, { user: '101:101' })).toEqual([]);
    const bases = baseImages(text) as Array<{ name: string; digest: string }>;
    expect(bases.map((b) => b.name)).toEqual(['node:26.14-trixie-slim', 'nginx:1.30-alpine']);
    expect(bases[0]).toEqual((baseImages(read('infra/docker/api.Dockerfile')) as unknown[])[0]);
    expect(text).not.toMatch(/^#\s*syntax=/m);
    expect(text).toMatch(/find dist -name '\*\.map' -delete/);
    expect(text).toMatch(/<script>/);
    // 진입 스크립트가 NEODB_HTTPS_PORT로 80→443 이동 조각을 /tmp에 만든 뒤 nginx로 바뀐다(exec — PID 1 = nginx, TP119-03)
    expect(text).toMatch(/COPY infra\/nginx\/web-entrypoint\.sh \/usr\/local\/bin\/neodb-web-entrypoint/);
    expect(text).toMatch(/chmod 0555 \/usr\/local\/bin\/neodb-web-entrypoint/);
    expect(text).toMatch(/ENTRYPOINT \["\/usr\/local\/bin\/neodb-web-entrypoint"\]\nCMD \["-g", "daemon off;"\]/);
    expect(read('infra/nginx/web-entrypoint.sh')).toMatch(/exec nginx "\$@"\s*$/);
    expect(text).toMatch(/COPY infra\/nginx\/nginx\.conf \/etc\/nginx\/nginx\.conf/);
  });

  it('[T-P1-19] web.Dockerfile.dockerignore — 허용 목록(먼저 전부 제외) · 비밀 · 개발 DB · 의존성 · 빌드 산출물 제외', () => {
    const ig = read('infra/docker/web.Dockerfile.dockerignore');
    expect(ig.split(/\r?\n/).find((l) => l && !l.startsWith('#'))).toBe('*');
    for (const p of ['**/node_modules', '**/dist', '**/.env*', '**/*.tsbuildinfo']) expect(ig).toContain(p);
    for (const p of ['infra/data', 'docs', '.git', 'e2e', 'spikes', 'scripts', 'infra/docker', 'infra/postgres']) expect(ig).not.toMatch(new RegExp(`^!${p.replace('.', '\\.')}(/|$)`, 'm'));
    expect(ig).toMatch(/^!infra\/nginx\/$/m);
  });
});

// [T-P6-701] 운영 compose 완성 — erd-collab · job-worker(+ 큐 설치 일회성) 서비스 · 이미지 · 설정(F-528 · F-1196 · F-494 · F-1038 · F-1024 · F-991)
describe('[T-P6-701] erd-collab · job-worker — compose 정책(03 §5.0 · §5.1 · §5.2 · §8)', { timeout: 60_000 }, () => {
  const sec = (s: any) => (s.secrets ?? []).map((x: any) => x.source).sort();
  const nets = (s: any) => Object.keys(s.networks ?? {}).sort();

  it('[T-P6-701][F-528] erd-collab: neodb-erd-collab · app + data · 비루트 1000 · 1 CPU · 2GB · /healthz(4320) · always · DB 구조 올린 뒤 · DB 앱 비밀 + collab RPC 비밀', () => {
    const cfg = loadConfig();
    const c = cfg.services['erd-collab'];
    expect(c.container_name).toBe('neodb-erd-collab');
    expect(c.image).toBe(`neodb/erd-collab:${TAG}`);
    expect(nets(c)).toEqual(['neodb-net-app', 'neodb-net-data']);
    expect(c.user).toBe('1000:1000');
    expect([Number(c.cpus), toBytes(c.mem_limit), toBytes(c.memswap_limit)]).toEqual([1, 2 * 1024 ** 3, 2 * 1024 ** 3]);
    expect(c.restart).toBe('always');
    expect(c.healthcheck.test.join(' ')).toMatch(/127\.0\.0\.1:4320\/healthz|\/healthz/);
    expect(c.healthcheck.test.join(' ')).toContain('4320');
    expect(c.depends_on.postgres.condition).toBe('service_healthy');
    expect(c.depends_on['db-migrate'].condition).toBe('service_completed_successfully');
    expect(sec(c)).toEqual([APP_SECRETS.collabRpc, DB_SECRETS.app.plain].sort());
    expect(c.ports ?? []).toEqual([]);
    expect(c.read_only).toBe(true);
    expect(c.environment).toMatchObject({
      NODE_ENV: 'production', COLLAB_PORT: '4320', COLLAB_RPC_PORT: '4321', COLLAB_RPC_SECRET_FILE: `/run/secrets/${APP_SECRETS.collabRpc}`,
      NEODB_DB_ROLE: 'app', NEODB_DB_HOST: 'neodb-postgres', SESSION_IDLE_MIN: '30',
      // F-494 — 설계에 수치가 없는 collab 기한(기본값 그대로 · 운영에서 바꿀 수 있게 목록에)
      COLLAB_DB_STATEMENT_TIMEOUT_MS: '15000', COLLAB_AUTH_VERIFY_TIMEOUT_MS: '10000',
    });
    // nginx 업스트림(erd-collab:4320 resolve)이 찾는 이름 = 서비스 이름
    expect(read('infra/nginx/nginx.conf')).toMatch(/server erd-collab:4320 resolve;/);
    expect(policy(cfg)).toEqual([]);
  });

  it('[T-P6-701][F-528][F-1038][F-991] job-worker: neodb-job-worker · app + data · 2 CPU · 4GB · 파일 볼륨(rw) · /tmp · /readyz(4330) · 큐 설치 뒤 · Chromium · 인쇄 입구 · 렌더 서명 · 행 서명 비밀', () => {
    const cfg = loadConfig();
    const w = cfg.services['job-worker'];
    expect(w.container_name).toBe('neodb-job-worker');
    expect(w.image).toBe(`neodb/job-worker:${TAG}`);
    expect(nets(w)).toEqual(['neodb-net-app', 'neodb-net-data']);
    expect(w.user).toBe('1000:1000');
    expect([Number(w.cpus), toBytes(w.mem_limit)]).toEqual([2, 4 * 1024 ** 3]);
    expect(w.restart).toBe('always');
    expect(w.healthcheck.test.join(' ')).toContain('4330');
    expect(w.healthcheck.test.join(' ')).toContain('/readyz');
    expect(w.depends_on['worker-install'].condition).toBe('service_completed_successfully');
    expect(w.depends_on.postgres.condition).toBe('service_healthy');
    // F-1834 — 호스트 요약 볼륨(읽기만) · 운영 쓰기 역할 비밀(진입 스크립트가 OPS_DATABASE_URL로)
    expect(w.volumes.map((v: any) => `${v.source}:${v.target}:${v.read_only ? 'ro' : 'rw'}`)).toEqual(['neodb-files:/data/files:rw', 'neodb-ops-host:/var/lib/neodb/ops:ro']);
    expect(w.tmpfs.map((t: string) => t.split(':')[0])).toEqual(['/tmp']);
    expect(sec(w)).toEqual([APP_SECRETS.dictRowSig, APP_SECRETS.erdRender, DB_SECRETS.app.plain, DB_SECRETS.opsWorker.plain].sort());
    expect(w.environment).toMatchObject({
      NODE_ENV: 'production', NEODB_DB_ROLE: 'app', WORKER_HEALTH_PORT: '4330', FILES_DIR: '/data/files',
      // F-1024 · F-1038 — 이미지 안 Chromium · 인쇄 화면은 neodb-web의 net-app 안 인쇄 전용 입구(8082)
      CHROMIUM_PATH: '/usr/bin/chromium', ERD_PRINT_ORIGIN: 'http://web:8082',
    });
    // 비밀값(ERD_RENDER_SECRET · DICT_ROW_SIG_KEY)은 environment에 없다 — 진입 스크립트가 /run/secrets 파일에서 이 프로세스에만 넣는다
    expect(Object.keys(w.environment)).not.toContain('ERD_RENDER_SECRET');
    expect(Object.keys(w.environment)).not.toContain('DICT_ROW_SIG_KEY');
    expect(policy(cfg)).toEqual([]);
  });

  it('[T-P6-701] worker-install: 배포 때 한 번(db-migrate 뒤) — job-worker 이미지 · 소유 계정 비밀만 · net-data만 · restart no', () => {
    const cfg = loadConfig();
    const i = cfg.services['worker-install'];
    expect(i.container_name).toBe('neodb-worker-install');
    expect(i.image).toBe(`neodb/job-worker:${TAG}`);
    expect(i.command).toEqual(['node', 'apps/worker/dist/install-cli.js']);
    expect(nets(i)).toEqual(['neodb-net-data']);
    expect(sec(i)).toEqual([DB_SECRETS.owner.plain]);
    expect(i.environment.NEODB_DB_ROLE).toBe('worker-install');
    expect(i.restart ?? 'no').toBe('no');
    expect(i.depends_on['db-migrate'].condition).toBe('service_completed_successfully');
    expect(policy(cfg)).toEqual([]);
  });

  it('[T-P6-701] api: collab 내부 RPC 주소(erd-collab:4321) · RPC 비밀 파일 · 업로드 뿌리 /data/files · 렌더 서명 · 행 서명 비밀(같은 값을 worker와 나눈다)', () => {
    const cfg = loadConfig();
    const a = cfg.services.api;
    expect(a.environment).toMatchObject({ COLLAB_RPC_URL: 'http://erd-collab:4321', COLLAB_RPC_SECRET_FILE: `/run/secrets/${APP_SECRETS.collabRpc}`, FILES_DIR: '/data/files' });
    expect(sec(a)).toEqual([APP_SECRETS.collabRpc, APP_SECRETS.dictRowSig, APP_SECRETS.erdRender, DB_SECRETS.app.plain].sort());
    // 같은 비밀 파일을 같은 UID(1000)가 읽는다 — api · erd-collab · job-worker
    for (const n of ['api', 'erd-collab', 'job-worker', 'worker-install']) expect(cfg.services[n].user).toBe('1000:1000');
  });

  it('[T-P6-701] 실제 이름 — 프로젝트 이름을 바꾸면 erd-collab · job-worker 컨테이너 이름도 따라간다', () => {
    const r = spawnSync('docker', ['compose', '-p', 'neodb-t701unit', '-f', COMPOSE, 'config', '--format', 'json'], { cwd: ROOT, env: { ...process.env, ...goodEnv() }, encoding: 'utf8' });
    expect(r.status).toBe(0);
    const cfg = JSON.parse(r.stdout);
    expect(cfg.services['erd-collab'].container_name).toBe('neodb-t701unit-erd-collab');
    expect(cfg.services['job-worker'].container_name).toBe('neodb-t701unit-job-worker');
    expect(cfg.services['worker-install'].container_name).toBe('neodb-t701unit-worker-install');
  });

  it('[T-P6-701][F-494] compose의 선택 변수(NEODB_*:-기본값)는 모두 설치 묶음 설정 예시(infra/.env.example)에 같은 기본값으로 있다', () => {
    const compose = read('infra/compose.prod.yml').split(/\r?\n/).filter((l) => !l.trimStart().startsWith('#')).join('\n');
    const vars = new Map([...compose.matchAll(/\$\{(NEODB_[A-Z_]+):-([^}]*)\}/g)].map((m) => [m[1]!, m[2]!]));
    expect([...vars.keys()]).toEqual(expect.arrayContaining(['NEODB_COLLAB_DB_STATEMENT_TIMEOUT_MS', 'NEODB_COLLAB_AUTH_VERIFY_TIMEOUT_MS', 'NEODB_WORKER_CONCURRENCY', 'NEODB_MAIL_SMTP_DEADLINE_MS']));
    const example = Object.fromEntries(read('infra/.env.example').split(/\r?\n/).filter((l) => /^NEODB_[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    for (const [k, def] of vars) expect(example[k], k).toBe(def);
  });

  const cases: Array<[string, (c: any) => void, RegExp]> = [
    ['erd-collab이 빠짐', (c) => { delete c.services['erd-collab']; }, /서비스 erd-collab: 정의가 없습니다/],
    ['job-worker가 빠짐', (c) => { delete c.services['job-worker']; }, /서비스 job-worker: 정의가 없습니다/],
    ['erd-collab이 렌더 서명 비밀을 읽음', (c) => { c.services['erd-collab'].secrets.push({ source: APP_SECRETS.erdRender }); }, /서비스 erd-collab: 비밀이/],
    ['job-worker가 collab RPC 비밀을 읽음', (c) => { c.services['job-worker'].secrets.push({ source: APP_SECRETS.collabRpc }); }, /서비스 job-worker: 비밀이/],
    ['job-worker가 edge에 붙음', (c) => { c.services['job-worker'].networks['neodb-net-edge'] = null; }, /서비스 job-worker: 네트워크 소속/],
    ['erd-collab이 호스트 포트를 엶', (c) => { c.services['erd-collab'].ports = [{ target: 4320, published: '4320', protocol: 'tcp' }]; }, /서비스 erd-collab: 호스트 포트를 열지 않습니다/],
    ['job-worker 파일 볼륨 없음', (c) => { c.services['job-worker'].volumes = []; }, /서비스 job-worker: 볼륨이/],
    ['job-worker가 큐 설치를 기다리지 않음', (c) => { delete c.services['job-worker'].depends_on['worker-install']; }, /서비스 job-worker: depends_on worker-install/],
    ['worker-install이 늘 다시 뜸', (c) => { c.services['worker-install'].restart = 'always'; }, /서비스 worker-install: restart가 no/],
    ['worker-install이 앱 계정 비밀도 읽음', (c) => { c.services['worker-install'].secrets.push({ source: DB_SECRETS.app.plain }); }, /서비스 worker-install: 비밀이/],
    ['job-worker 자원 초과', (c) => { c.services['job-worker'].mem_limit = String(8 * 1024 ** 3); c.services['job-worker'].memswap_limit = String(8 * 1024 ** 3); }, /서비스 job-worker: mem_limit/],
    ['렌더 서명을 environment로', (c) => { c.services['job-worker'].environment.ERD_RENDER_SECRET = 'x'.repeat(40); }, /서비스 job-worker: environment에 비밀값 자리\(ERD_RENDER_SECRET\)/],
    ['collab 비밀 파일 정의 없음', (c) => { delete c.secrets[APP_SECRETS.collabRpc]; }, /비밀 neodb-secret-collab-rpc: 정의가 없습니다/],
  ];
  it.each(cases)('[T-P6-701] %s → 위반으로 잡힌다', (_title, mutate, expected) => {
    const cfg = clone(loadConfig());
    mutate(cfg);
    expect(policy(cfg).join('\n')).toMatch(expected);
  });
});

describe('[T-P6-701] 이미지 — erd-collab · job-worker Dockerfile · model-doc 복사(F-1196) · Chromium · 한글 글꼴(F-1024)', () => {
  /** 모든 workspace의 package.json — npm ci가 잠금과 workspace 선언을 맞춰 보므로 이미지마다 모두 넣는다 */
  const WORKSPACES = ['packages/domain', 'packages/rules', 'packages/db', 'packages/model-doc', 'packages/api-client', 'apps/api', 'apps/web', 'apps/collab', 'apps/worker'];
  const NODE_IMAGES: Array<[string, string]> = [
    ['infra/docker/api.Dockerfile', 'apps/api'], ['infra/docker/web.Dockerfile', 'apps/web'],
    ['infra/docker/erd-collab.Dockerfile', 'apps/collab'], ['infra/docker/job-worker.Dockerfile', 'apps/worker'],
  ];

  it('[T-P6-701] 저장소의 workspace 목록이 시험의 목록과 같다(새 workspace가 생기면 Dockerfile에도 넣는다)', () => {
    const pkgs = ['packages', 'apps'].flatMap((d) => (spawnSync('git', ['ls-files', `${d}/*/package.json`], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\r?\n/)))
      .filter(Boolean).map((p) => p.replace(/\/package\.json$/, '')).filter((p) => p.split('/').length === 2);
    expect(pkgs.sort()).toEqual([...WORKSPACES].sort());
  });

  it.each(NODE_IMAGES)('[T-P6-701][F-1196] %s — 모든 workspace package.json 복사 · model-doc 소스 복사 · tsc -b에 model-doc', (file, app) => {
    const text = read(file);
    for (const w of WORKSPACES) expect(text).toContain(`COPY ${w}/package.json ${w}/`);
    expect(text).toMatch(/^COPY packages\/model-doc\/ packages\/model-doc\/$/m);
    expect(text).toMatch(new RegExp(`npx tsc -b [^\\n]*packages/model-doc[^\\n]*`));
    if (app !== 'apps/web') expect(text).toMatch(new RegExp(`COPY --from=build /app/packages/model-doc/dist/ /app/packages/model-doc/dist/`));
  });

  it.each([['infra/docker/erd-collab.Dockerfile', 'neodb/erd-collab'], ['infra/docker/job-worker.Dockerfile', 'neodb/job-worker']])(
    '[T-P6-701] %s — api와 같은 node 다이제스트 · USER 1000:1000 · OCI 라벨 7개 · 진입 스크립트(비밀 파일) · 원격 frontend 없음', (file, name) => {
      const text = read(file);
      expect(checkDockerfile(text, { user: '1000:1000' })).toEqual([]);
      expect((baseImages(text) as unknown[])[0]).toEqual((baseImages(read('infra/docker/api.Dockerfile')) as unknown[])[0]);
      expect(text).not.toMatch(/^#\s*syntax=/m);
      expect(text).toContain(`org.opencontainers.image.title="${name}"`);
      expect(text).toMatch(/COPY --chmod=0755 infra\/docker\/api-entrypoint\.sh \/usr\/local\/bin\/neodb-api-entrypoint/);
      expect(text).toMatch(/ENTRYPOINT \["neodb-api-entrypoint"\]/);
      // 실행 이미지에 개발 도구 · 패키지 관리자 없음(api와 같은 규칙)
      expect(text).toMatch(/npm ci --omit=dev --ignore-scripts --workspace=@neodb\/(collab|worker)/);
      expect(text).toMatch(/rm -rf \/usr\/local\/lib\/node_modules/);
    });

  it('[T-P6-701] erd-collab.Dockerfile — collab 실행(dist/main.js) · 4320 · 4321', () => {
    const text = read('infra/docker/erd-collab.Dockerfile');
    expect(text).toMatch(/CMD \["node", "apps\/collab\/dist\/main\.js"\]/);
    expect(text).toMatch(/EXPOSE 4320 4321/);
  });

  it('[T-P6-701][F-1024] job-worker.Dockerfile — Debian chromium · 한글 글꼴(Noto CJK) · 글꼴 캐시 · CHROMIUM_PATH · 쓰기 가능한 HOME(/tmp) · worker 실행', () => {
    const text = read('infra/docker/job-worker.Dockerfile');
    expect(text).toMatch(/apt-get install -y --no-install-recommends[^\n]*\bchromium\b/);
    expect(text).toMatch(/fonts-noto-cjk/);
    expect(text).toMatch(/fc-cache/);
    expect(text).toMatch(/CHROMIUM_PATH=\/usr\/bin\/chromium/);
    expect(text).toMatch(/HOME=\/tmp/);
    expect(text).toMatch(/CMD \["node", "apps\/worker\/dist\/main\.js"\]/);
    expect(text).toMatch(/test -x \/usr\/bin\/chromium/);
    expect(text).toMatch(/fc-list :lang=ko/);
  });

  it.each(['infra/docker/api.Dockerfile.dockerignore', 'infra/docker/erd-collab.Dockerfile.dockerignore', 'infra/docker/job-worker.Dockerfile.dockerignore', 'infra/docker/web.Dockerfile.dockerignore'])(
    '[T-P6-701][F-1196] %s — 허용 목록 · model-doc 포함 · 모든 workspace package.json · 비밀 · 의존성 · 빌드 산출물 제외', (file) => {
      const ig = read(file);
      expect(ig.split(/\r?\n/).find((l) => l && !l.startsWith('#'))).toBe('*');
      for (const p of ['**/node_modules', '**/dist', '**/.env*', '**/*.tsbuildinfo']) expect(ig).toContain(p);
      expect(ig).toMatch(/^!packages\/model-doc\/$/m);
      for (const w of WORKSPACES) expect(ig).toMatch(new RegExp(`^!(${w}/|${w}/package\\.json)$`, 'm'));
      for (const p of ['infra/data', 'docs', '.git', 'e2e', 'spikes']) expect(ig).not.toMatch(new RegExp(`^!${p.replace('.', '\\.')}(/|$)`, 'm'));
    });
});

// [T-P2-010 수정 1] INSTALL.md §7 기존 C 로캘 클러스터 전환 안내 — 순서 · 권한 고정(TP2010-01 · 02)
describe('[T-P2-010] INSTALL.md §7 로캘 전환 안내', () => {
  const sec = () => {
    const doc = read('infra/release/INSTALL.md');
    const at = doc.indexOf('## 7. 이미 C 로캘로 만든 DB 클러스터');
    expect(at).toBeGreaterThan(-1);
    return doc.slice(at);
  };
  it('쓰기 중단 → 행 수 기록 → 덤프 순서, 복원은 오류에서 멈춤, 원본 정리는 확인 뒤(TP2010-01)', () => {
    const s = sec();
    const stop = s.indexOf('stop api');
    const rows = s.indexOf('rows-before.txt');
    const dump = s.indexOf('pg_dump -U postgres');
    expect(stop).toBeGreaterThan(-1);
    expect(stop).toBeLessThan(rows);
    expect(rows).toBeLessThan(dump);
    expect(s).toContain('pg_terminate_backend');
    // 모든 복원이 오류에서 멈춘다
    const restores = s.match(/pg_restore -U postgres -d \S+[^\n`]*/g) ?? [];
    // ① 새 볼륨 · ② 새 DB · ②-후 이전 로캘 DB(T-P6-702 F-294 — 전환 뒤 덤프 옮기기)
    expect(restores.length).toBe(3);
    for (const r of restores) expect(r).toMatch(/--exit-on-error --single-transaction/);
    // ② 원본 DB 삭제는 바꿔 끼우기 뒤
    expect(s.indexOf('RENAME TO neodb_old')).toBeLessThan(s.indexOf('DROP DATABASE neodb_old'));
    // 확인 항목: 로캘 · 한글 trigram · 행 수 비교 · 되돌리기
    for (const k of ['datctype', "show_trgm('고객번')", 'diff rows-before.txt rows-after.txt', '되돌리기(①', '되돌리기(②-전', '되돌리기(②-후']) expect(s).toContain(k);
  });
  it('① 새 볼륨에 복원하고, 원본 볼륨 삭제는 복원 · 확인 뒤에만(TP2010-R01)', () => {
    const s = sec();
    const one = s.slice(s.indexOf('**① '), s.indexOf('**② '));
    expect(one).toContain('name: P-pgdata-ctype');
    const restore = one.indexOf('pg_restore -U postgres -d neodb ');
    const check = one.indexOf('**확인**을 새 볼륨');
    expect(restore).toBeGreaterThan(-1);
    expect(restore).toBeLessThan(check);
    // 원본 볼륨(P-pgdata — 뒤에 -ctype 등이 붙지 않은 것)을 지우거나 덮는 명령은 확인 뒤에만
    const rms = [...one.matchAll(/docker volume rm P-pgdata(?![-\w])/g)].map((m) => m.index ?? -1);
    expect(rms.length).toBe(1);
    for (const i of rms) expect(i).toBeGreaterThan(check);
    const writes = [...one.matchAll(/-v P-pgdata:\/to/g)].map((m) => m.index ?? -1);
    for (const i of writes) expect(i).toBeGreaterThan(check);
    // 확인 전 단계는 컨테이너만 지운다(볼륨 삭제 · -v 없음)
    expect(one.slice(0, check)).not.toMatch(/down -v|rm -sfv|volume rm P-pgdata(?![-\w])/);
  });
  it('② 되돌리기는 전환 전(후보만 삭제) · 전환 후(이름 되돌리기)로 나뉘고 그때 있는 DB 이름만 쓴다(TP2010-R02)', () => {
    const s = sec();
    const pre = s.slice(s.indexOf('- 되돌리기(②-전'), s.indexOf('- 되돌리기(②-후'));
    const post = s.slice(s.indexOf('- 되돌리기(②-후'), s.indexOf('**확인**', s.indexOf('- 되돌리기(②-후')));
    expect(pre).toContain('DROP DATABASE IF EXISTS neodb_new');
    expect(pre).not.toMatch(/RENAME|neodb_old|neodb_bad/);
    // T-P6-702 F-294 — 전환 뒤 커밋 보존: 지금 DB를 먼저 덤프 → 이전 로캘 새 DB(neodb_back)에 복원 · 확인 → 바꿔 끼우기. 원본(neodb_old)으로 그냥 돌아가지 않고 neodb_bad를 지우지 않는다
    expect(post).toMatch(/pg_dump -U postgres -d neodb -Fc > neodb-after-switch\.dump[\s\S]*pg_restore -U postgres -d neodb_back --exit-on-error --single-transaction[\s\S]*RENAME TO neodb_bad[\s\S]*neodb_back RENAME TO neodb"/);
    expect(post).not.toMatch(/neodb_old RENAME TO neodb"|DROP DATABASE/);
    expect(post).not.toContain('neodb_new');
  });
  it('compose 명령은 neodb.sh와 같은 -f · --env-file을 쓰고, 쓰기 중단 성공을 확인한 뒤 덤프(TP2010-R03)', () => {
    const s = sec();
    const sh = read('infra/neodb.sh');
    expect(sh).toContain('docker compose -p "$NEODB_PROJECT" --env-file "$ENV_FILE_PATH" -f "$COMPOSE_FILE_PATH"');
    expect(sh).toContain('COMPOSE_FILE_PATH="$REL_DIR/install/compose.prod.yml"');
    expect(sh).toContain('ENV_FILE_PATH="$NEODB_HOME/neodb.env"');
    const calls = s.match(/docker compose[^`\n]*/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c).toContain('--env-file H/neodb.env');
      expect(c).toContain('-f H/releases/V/install/compose.prod.yml');
    }
    expect(s).toContain('export COMPOSE_PROJECT_NAME=P NEODB_VERSION=TAG NEODB_SECRETS_DIR=');
    // 정지 확인(running = postgres만) · 접속 0 확인이 덤프보다 먼저
    const ps = s.indexOf('$DC ps --status running --services');
    const zero = s.indexOf("count(*) FROM pg_stat_activity WHERE datname = 'neodb'");
    const dump = s.indexOf('pg_dump -U postgres');
    expect(ps).toBeGreaterThan(-1);
    expect(ps).toBeLessThan(zero);
    expect(zero).toBeLessThan(dump);
  });
  it('② 새 DB는 neodb_owner 소유 + 20-database.sql로 DB 권한을 다시 맞추고 datacl로 확인(TP2010-02)', () => {
    const s = sec();
    expect(s).toMatch(/CREATE DATABASE neodb_new OWNER neodb_owner LC_COLLATE 'C' LC_CTYPE 'C\.utf8'/);
    const grants = s.indexOf('psql -U postgres -d neodb_new -f /docker-entrypoint-initdb.d/20-database.sql');
    expect(grants).toBeGreaterThan(-1);
    expect(grants).toBeLessThan(s.indexOf('RENAME TO neodb_old'));
    expect(s).toContain('datacl');
    // 이미지에 그 파일이 실제로 들어간다
    expect(read('infra/docker/postgres.Dockerfile')).toMatch(/COPY[^\n]*infra\/postgres\/initdb\/20-database\.sql[^\n]*\/docker-entrypoint-initdb\.d\//);
    expect(read('infra/postgres/initdb/20-database.sql')).toMatch(/REVOKE ALL ON DATABASE %I FROM PUBLIC/);
  });
});
