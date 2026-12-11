import { Client } from 'pg';

/**
 * DB 역할 4개(인프라 03 §6.1 역할 분리 표) — 초기화 SQL(infra/postgres/initdb)과 개발 스크립트(npm run db:roles)가 같은 이름을 쓴다.
 *   neodb_owner  스키마 소유 · DDL — 마이그레이션 · 시드만(DATABASE_OWNER_URL)
 *   neodb_app    업무 스키마 SELECT/INSERT/UPDATE/DELETE, audit 스키마 INSERT · SELECT만 — api · collab · worker(DATABASE_URL)
 *   neodb_ro     읽기 전용 — 운영 점검 · 보고
 *   neodb_backup 복제 · 백업 — 백업 컨테이너
 */
export const DB_ROLES = ['neodb_owner', 'neodb_app', 'neodb_ro', 'neodb_backup'] as const;
export type DbRole = (typeof DB_ROLES)[number];

/**
 * 역할 비밀번호를 초기화 SQL(psql \getenv)에 넘기는 환경 변수 이름. 비밀번호는 파일에 쓰지 않는다:
 * 개발은 compose 환경 변수(개발 전용 값), 운영은 비밀 파일을 읽어 이 이름의 환경 변수로 psql 한 번에만 넘긴다(값 · 배포 스크립트는 I-05).
 */
export const ROLE_PASSWORD_ENV: Record<DbRole, string> = {
  neodb_owner: 'NEODB_OWNER_PASSWORD',
  neodb_app: 'NEODB_APP_PASSWORD',
  neodb_ro: 'NEODB_RO_PASSWORD',
  neodb_backup: 'NEODB_BACKUP_PASSWORD',
};

/** 초기화 SQL 파일(저장소 기준 경로) — 순서대로: 클러스터 역할 → 현재 DB 소유 · 접속 */
export const ROLE_SQL_FILES = ['infra/postgres/initdb/10-roles.sql', 'infra/postgres/initdb/20-database.sql'] as const;

type RolesEnv = Record<string, string | undefined>;

export interface RolesPlan {
  /** 대상 DB 이름 */
  db: string;
  /** 개발 DB 컨테이너 이름(기본 neodb-dev-postgres — 시험은 NEODB_PG_CONTAINER로 바꾼다) */
  container: string;
  /** 초기화 SQL을 실행할 슈퍼유저(기본 neodb = compose POSTGRES_USER) */
  superuser: string;
  /** docker 프로세스 환경으로 넘길 비밀번호(환경 변수 이름 → 값). 명령 인자에는 이름만 쓴다. 새로 만드는 역할에만 쓰인다 */
  passwords: Record<string, string>;
  /** 있는 역할의 비밀번호도 다시 맞출지(--reset-passwords, 리뷰 TP117-02) — 기본은 있는 역할의 비밀번호를 건드리지 않는다 */
  resetPasswords: boolean;
  /**
   * 대상 DB를 어디서 정했는지 — 주소에서 읽었으면 그 호스트 · 포트(첫 SQL 전에 컨테이너 공개 포트와 대조한다, 리뷰 TP117-03).
   * 호스트 · 포트 · DB는 실제 연결(node-postgres)이 읽는 값이다(리뷰 TP117-07).
   */
  target: { from: '--db' } | { from: 'DATABASE_OWNER_URL'; host: string; port: string };
  /** 컨테이너 안 SQL 파일 하나를 실행하는 docker 인자 */
  psqlArgs(fileInContainer: string): string[];
}

const DB_NAME = /^[A-Za-z0-9_]+$/;
/** 역할 맞추기 대상이 될 수 없는 DB — 20-database.sql도 거부하지만 그 전에 10-roles.sql이 돌므로 첫 SQL 전에 막는다(리뷰 TP117-03) */
const SYSTEM_DBS = ['postgres', 'template0', 'template1'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/**
 * 주소 쿼리 매개변수 가운데 접속 대상 · 세션을 바꾸지 않는 것 — 이 밖은(모르는 것도) 모두 거부한다(리뷰 TP117-07).
 * 거부 예: host · port · hostaddr(다른 서버) · dbname · database · db(다른 DB) · user · password · options(-c role= · search_path= 등 세션 변경) · service.
 */
const SAFE_URL_PARAMS = ['sslmode', 'ssl', 'application_name', 'connect_timeout'];

/**
 * DATABASE_OWNER_URL이 가리키는 대상 — migrate · seed가 실제로 붙는 드라이버(node-postgres)와 같은 해석으로 읽는다(리뷰 TP117-07).
 * node-postgres(pg-connection-string)는 쿼리 매개변수 host · port와 소켓 경로를 주소 본문보다 우선하고, 포트가 없으면 PGPORT를 쓴다 —
 * 본문만 보고 대조하면 다른 서버를 가리키는 주소가 대조를 통과한다. 그래서 드라이버가 읽은 host · port · database를 쓰고(연결은 하지 않는다),
 * 소켓 경로 · 허용 목록 밖 쿼리 매개변수는 이유를 보이며 거부한다. 읽지 못하는 주소는 undefined(부르는 쪽이 ‘대상 DB를 정할 수 없습니다’).
 * 이유에는 매개변수 이름만 넣는다(값 · 주소 원문 · 비밀번호 없음).
 */
function ownerUrlTarget(raw: string): { db: string; host: string; port: string } | undefined {
  const stop = (why: string): never => {
    throw new Error(`DATABASE_OWNER_URL${why} — 아무것도 바꾸지 않았습니다. 주소를 고치거나, 컨테이너 안 DB를 직접 고르세요: --db <이름>`);
  };
  let real: Client;
  try { real = new Client({ connectionString: raw }); } catch { return undefined; }
  // 소켓 경로를 먼저 본다 — 호스트 칸이 빈 주소(…@/db?host=/소켓)는 드라이버만 읽는다(new URL은 거부)
  if (real.host.startsWith('/')) stop('이 소켓 경로를 가리킵니다 — 개발 컨테이너의 공개 포트(localhost:<포트>)와 대조할 수 없습니다');
  let keys: string[];
  try { keys = [...new Set(new URL(raw).searchParams.keys())]; } catch { return undefined; }
  const changing = keys.filter((k) => !SAFE_URL_PARAMS.includes(k));
  if (changing.length) {
    stop(`에 접속 대상 · 세션을 바꿀 수 있는 쿼리 매개변수(${changing.join(' · ')})가 있습니다 — 실제 연결은 쿼리 값을 주소 본문보다 우선합니다`);
  }
  return { db: real.database ?? '', host: real.host, port: String(real.port) };
}

/** 주소의 사용자가 그 역할일 때만 비밀번호를 꺼낸다(슈퍼유저 주소의 비밀번호를 역할에 넣지 않게) */
function passwordFrom(url: string | undefined, role: DbRole): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return decodeURIComponent(u.username) === role && u.password ? decodeURIComponent(u.password) : undefined;
  } catch { return undefined; }
}

/**
 * npm run db:roles 의 계획 — 대상 DB: `--db <이름>` > DATABASE_OWNER_URL의 DB. 둘 다 없으면 실패(DATABASE_URL로 짐작하지 않는다).
 * 주소에서 읽을 때는 실제 연결과 같은 해석으로 읽고, 소켓 경로 · 접속 대상 · 세션을 바꾸는 쿼리 매개변수가 있으면 여기서 멈춘다(ownerUrlTarget, 리뷰 TP117-07).
 * 비밀번호: NEODB_*_PASSWORD 환경 변수 > (owner) DATABASE_OWNER_URL · (app) DATABASE_URL 의 비밀번호(주소 사용자가 그 역할일 때만).
 * 비밀번호는 새로 만드는 역할에만 쓴다 — 있는 역할(클러스터 공용: main · 모든 worktree가 같이 쓴다)의 비밀번호는 `--reset-passwords`일 때만 바꾼다(리뷰 TP117-02).
 * 없는 역할 비밀번호는 넘기지 않는다 — 새 역할은 비밀번호 없이(로그인 불가) 만든다.
 */
export function planRoles(argv: readonly string[], env: RolesEnv): RolesPlan {
  let db: string | undefined;
  let resetPasswords = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--db') {
      db = argv[++i];
      if (!db) throw new Error('--db 뒤에 DB 이름을 주세요(예: npm run db:roles -- --db neodb)');
    } else if (argv[i] === '--reset-passwords') {
      resetPasswords = true;
    } else {
      throw new Error(`알 수 없는 인자입니다: ${argv[i]} (쓸 수 있는 것: --db <이름> · --reset-passwords)`);
    }
  }
  let target: RolesPlan['target'] = { from: '--db' };
  if (!db && env.DATABASE_OWNER_URL) {
    const t = ownerUrlTarget(env.DATABASE_OWNER_URL); // 읽지 못하면 아래에서 실패
    if (t) {
      db = t.db;
      target = { from: 'DATABASE_OWNER_URL', host: t.host, port: t.port };
    }
  }
  if (!db) throw new Error('대상 DB를 정할 수 없습니다 — --db <이름>을 주거나 .env에 DATABASE_OWNER_URL을 넣으세요(DATABASE_URL로 짐작하지 않습니다)');
  if (!DB_NAME.test(db)) throw new Error(`DB 이름이 올바르지 않습니다: ${db} (영문 · 숫자 · _ 만)`);
  if (SYSTEM_DBS.includes(db.toLowerCase())) {
    throw new Error(`시스템 DB(${db})는 대상이 될 수 없습니다 — 아무것도 바꾸지 않았습니다. 업무 DB 이름을 주세요(예: --db neodb)`);
  }

  const passwords: Record<string, string> = {};
  for (const role of DB_ROLES) {
    const name = ROLE_PASSWORD_ENV[role];
    const fromUrl = role === 'neodb_owner' ? passwordFrom(env.DATABASE_OWNER_URL, role)
      : role === 'neodb_app' ? passwordFrom(env.DATABASE_URL, role) : undefined;
    const v = env[name] || fromUrl;
    if (v) passwords[name] = v;
  }
  const container = env.NEODB_PG_CONTAINER || 'neodb-dev-postgres';
  const superuser = env.NEODB_PG_SUPERUSER || 'neodb';
  const name = db;
  return {
    db: name, container, superuser, passwords, resetPasswords, target,
    psqlArgs: (file) => [
      'exec', '-e', 'PGCLIENTENCODING=UTF8', ...Object.keys(passwords).flatMap((k) => ['-e', k]),
      ...(resetPasswords ? ['-e', 'NEODB_RESET_ROLE_PASSWORDS=1'] : []),
      container, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', superuser, '-d', name, '-f', file,
    ],
  };
}

/**
 * db:roles 대상 대조 — 첫 SQL(10-roles.sql) 전에 부른다(리뷰 TP117-03). 어긋나면 아무것도 바꾸지 않고 멈춘다.
 *  - 대상 DB를 DATABASE_OWNER_URL에서 읽었으면 그 주소가 이 컨테이너를 가리켜야 한다: (실제 연결이 읽는) 호스트가 이 PC(localhost · 127.0.0.1 · ::1)이고
 *    포트가 컨테이너의 5432 공개 포트(`docker port` — 개발 compose는 55432) 중 하나. 다른 서버를 가리키는 주소로 로컬 컨테이너의 같은 이름 DB를 바꾸지 않는다.
 *  - `--db`는 컨테이너 안 DB를 직접 고른 것이라 주소 대조는 하지 않는다.
 *  - DB가 컨테이너에 실제로 있어야 한다.
 * @param found.published `docker port <컨테이너> 5432/tcp` 줄(예 0.0.0.0:55432 · [::]:55432)
 */
export function checkRolesTarget(plan: Pick<RolesPlan, 'db' | 'container' | 'target'>, found: { published: readonly string[]; dbExists: boolean }): void {
  const stop = (why: string): never => { throw new Error(`${why} — 아무것도 바꾸지 않았습니다`); };
  if (plan.target.from === 'DATABASE_OWNER_URL') {
    const { host, port } = plan.target;
    const ports = [...new Set(found.published.map((b) => /:(\d+)\s*$/.exec(b)?.[1]).filter((p): p is string => Boolean(p)))];
    if (!LOCAL_HOSTS.includes(host) || !ports.includes(port)) {
      const shown = ports.length ? ports.map((p) => `localhost:${p}`).join(' · ') : '공개 포트 없음';
      stop(`DATABASE_OWNER_URL이 가리키는 서버(${host}:${port})가 개발 컨테이너 ${plan.container}(${shown})가 아닙니다. `
        + '다른 서버의 역할 · 권한은 이 스크립트로 바꾸지 않습니다 — 컨테이너 안 DB를 직접 고르려면 --db <이름>');
    }
  }
  if (!found.dbExists) stop(`DB ${plan.db}이(가) 컨테이너 ${plan.container}에 없습니다 — 이름을 확인하세요(worktree DB는 scripts/worktree-env.ps1이 만든다)`);
}

/** 사전 점검 질의가 읽는 최소 모양(pg Pool · PoolClient 둘 다) */
interface Queryable { query<R>(text: string): Promise<{ rows: R[] }> }

/**
 * migrate · seed · seed:test 사전 점검 — 소유 주소로 붙은 뒤, 일을 시작하기 전에 이유가 보이게 멈춘다(T-P1-17).
 *   역할이 없는 DB(역할 없이 띄운 컨테이너) · 소유 계정이 아닌 접속 · 슈퍼유저로 마이그레이션돼 소유가 안 옮겨진 기존 DB.
 * 마이그레이션 0002도 같은 것을 검사한다 — 이 점검은 drizzle이 자기 기록 표에 손대기 전에(권한 오류보다 먼저) 알려 준다.
 */
export async function ownerPreflight(db: Queryable): Promise<void> {
  const { rows } = await db.query<{ me: string; missing: string | null; foreign: string | null }>(
    `select current_user as me,
       (select string_agg(x, ', ' order by i) from unnest(array['neodb_owner','neodb_app','neodb_ro','neodb_backup']) with ordinality as t(x, i)
         where not exists (select 1 from pg_roles where rolname = x)) as missing,
       (select string_agg(nspname, ', ' order by nspname) from pg_namespace
         where nspname in ('drizzle','iam','audit','dict','catalog','types','model','appr','outbox','api','intake','outputs','notify','policy') and nspowner <> (select oid from pg_roles where rolname = current_user)) as foreign`);
  const r = rows[0];
  if (!r) throw new Error('사전 점검 결과가 비었습니다');
  if (r.missing) {
    throw new Error(`DB 역할이 없습니다(${r.missing}) — 먼저 역할 초기화를 하세요: 개발 DB = npm run db:roles, 새 컨테이너 = infra/postgres/initdb(자동), worktree = scripts/worktree-env.ps1`);
  }
  if (r.me !== 'neodb_owner') {
    throw new Error(`소유 계정 neodb_owner로 붙어야 합니다(지금 ${r.me}) — DATABASE_OWNER_URL의 사용자를 확인하세요`);
  }
  if (r.foreign) {
    throw new Error(`스키마(${r.foreign})의 소유가 neodb_owner가 아닙니다 — 슈퍼유저로 마이그레이션된 기존 DB입니다. npm run db:roles로 소유를 옮긴 뒤 다시 실행하세요(행은 그대로)`);
  }
}
