import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, type Db } from '@neodb/db';
import type { Pool } from 'pg';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

/** 개발 DB와 같은 고정 이미지(이름@sha256) — infra/docker-compose.dev.yml 한 곳에서 읽는다 */
export function pinnedPostgresImage(composeText = readFileSync(`${root}infra/docker-compose.dev.yml`, 'utf8')): string {
  const m = /^\s*image:\s*(postgres:[^\s#]+@sha256:[0-9a-f]{64})\s*$/m.exec(composeText);
  if (!m) throw new Error('infra/docker-compose.dev.yml에서 고정된 postgres 이미지(이름@sha256)를 찾지 못했습니다');
  return m[1];
}

/** 시험 컨테이너 역할 비밀번호(시험 전용 — 개발 compose 값과 일부러 다르게) */
export const IT_ROLE_PASSWORDS = {
  neodb_owner: 'owner-it-pw',
  neodb_app: 'app-it-pw',
  neodb_ro: 'ro-it-pw',
  neodb_backup: 'backup-it-pw',
} as const;
export type ItRole = keyof typeof IT_ROLE_PASSWORDS;
export const IT_SUPERUSER = { user: 'neodb', password: 'neodb-it' } as const;

/** 컨테이너 안 초기화 SQL 경로(docker-entrypoint-initdb.d — 개발 compose와 같은 자리) */
export const INITDB_SQL = ['/docker-entrypoint-initdb.d/10-roles.sql', '/docker-entrypoint-initdb.d/20-database.sql'] as const;

export interface RolePg {
  container: StartedPostgreSqlContainer;
  database: string;
  /** 컨테이너 이름(앞 / 없이) — npm run db:roles 시험용 NEODB_PG_CONTAINER */
  name: string;
  /** 슈퍼유저 주소 */
  superUri(database?: string): string;
  /** 역할 주소 */
  uri(role: ItRole, database?: string): string;
  /** 컨테이너 안에서 슈퍼유저 psql로 SQL 파일을 실행한다 — 종료 코드 · 출력. env는 그 실행에만 더하는 환경 변수(docker exec -e와 같다) */
  psqlFile(file: string, database?: string, env?: Record<string, string>): Promise<{ exitCode: number; output: string }>;
}

/**
 * 개발 compose와 같은 방식으로 역할을 만든 Postgres 컨테이너(T-P1-17) — infra/postgres/initdb SQL을 docker-entrypoint-initdb.d로,
 * 개발 설정 파일(postgresql.dev.conf)을 config_file로 넣는다. 역할 비밀번호는 환경 변수(NEODB_*_PASSWORD)로.
 */
export async function startRolePg(database = 'neodb_it'): Promise<RolePg> {
  const image = pinnedPostgresImage();
  const container = await new PostgreSqlContainer(image)
    .withDatabase(database).withUsername(IT_SUPERUSER.user).withPassword(IT_SUPERUSER.password)
    .withEnvironment({
      NEODB_OWNER_PASSWORD: IT_ROLE_PASSWORDS.neodb_owner,
      NEODB_APP_PASSWORD: IT_ROLE_PASSWORDS.neodb_app,
      NEODB_RO_PASSWORD: IT_ROLE_PASSWORDS.neodb_ro,
      NEODB_BACKUP_PASSWORD: IT_ROLE_PASSWORDS.neodb_backup,
    })
    .withCopyFilesToContainer([
      { source: `${root}infra/postgres/initdb/10-roles.sql`, target: INITDB_SQL[0] },
      { source: `${root}infra/postgres/initdb/20-database.sql`, target: INITDB_SQL[1] },
      { source: `${root}infra/postgres/postgresql.dev.conf`, target: '/etc/postgresql/postgresql.conf' },
    ])
    .withCommand(['postgres', '-c', 'config_file=/etc/postgresql/postgresql.conf'])
    .start();
  const at = (u: string, p: string, d: string) => `postgres://${u}:${p}@${container.getHost()}:${container.getPort()}/${d}`;
  return {
    container,
    database,
    name: container.getName().replace(/^\//, ''),
    superUri: (d = database) => at(IT_SUPERUSER.user, IT_SUPERUSER.password, d),
    uri: (role, d = database) => at(role, IT_ROLE_PASSWORDS[role], d),
    async psqlFile(file, d = database, env = {}) {
      const vars = Object.entries(env).map(([k, v]) => `${k}=${v}`);
      const r = await container.exec([...(vars.length ? ['env', ...vars] : []), 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', IT_SUPERUSER.user, '-d', d, '-f', file]);
      return { exitCode: r.exitCode, output: r.output };
    },
  };
}

export interface TestPg {
  container: StartedPostgreSqlContainer;
  /** 앱 계정(neodb_app) 연결 — 운영과 같은 권한으로 시험한다 */
  db: Db;
  pool: Pool;
  /** 소유 계정(neodb_owner) 연결 — 마이그레이션 · 마이그레이션 기록 확인용 */
  owner: { db: Db; pool: Pool };
  stop(): Promise<void>;
}

/** 역할을 만든 새 Postgres 컨테이너에 소유 계정으로 packages/db 마이그레이션을 적용하고, 앱 계정 연결을 돌려준다 */
export async function startMigratedPg(): Promise<TestPg> {
  console.info(`통합 시험 Postgres 이미지: ${pinnedPostgresImage()}`);
  const pg = await startRolePg();
  const owner = createDb(pg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  const { db, pool } = createDb(pg.uri('neodb_app'), 4);
  return {
    container: pg.container, db, pool, owner,
    async stop() { await pool.end(); await owner.pool.end(); await pg.container.stop(); },
  };
}
