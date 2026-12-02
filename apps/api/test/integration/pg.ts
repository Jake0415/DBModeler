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

export interface TestPg { container: StartedPostgreSqlContainer; db: Db; pool: Pool; stop(): Promise<void> }

/** 새 Postgres 컨테이너를 띄우고 packages/db 마이그레이션을 적용한다 */
export async function startMigratedPg(): Promise<TestPg> {
  const image = pinnedPostgresImage();
  console.info(`통합 시험 Postgres 이미지: ${image}`);
  const container = await new PostgreSqlContainer(image)
    .withDatabase('neodb_it').withUsername('neodb').withPassword('neodb-it').start();
  const { db, pool } = createDb(container.getConnectionUri(), 4);
  await migrate(db, { migrationsFolder: `${root}packages/db/migrations` });
  return { container, db, pool, async stop() { await pool.end(); await container.stop(); } };
}
