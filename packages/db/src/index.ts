import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export * as schema from './schema.js';
export type Db = NodePgDatabase<typeof schema>;

export const DEFAULT_DATABASE_URL = 'postgres://neodb:neodb-dev@localhost:55432/neodb';

/**
 * 마이그레이션 · 시드가 붙을 DB를 한 줄로 알린다(비밀번호 없이). DATABASE_URL이 없으면 기본값(개발 DB)이라 경고한다.
 * 작업 worktree에서 .env를 못 읽어 개발 DB neodb에 붙은 사고(T-P1-03b)의 재발 방지.
 */
export function describeDbTarget(env: { DATABASE_URL?: string } = process.env): string {
  const u = new URL(env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  const where = `${u.hostname}:${u.port || '5432'}`;
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const how = env.DATABASE_URL ? 'DATABASE_URL' : 'DATABASE_URL 없음 — 기본값인 개발 DB입니다. 작업 worktree라면 .env를 확인하세요';
  return `대상 DB: ${db} (${where}, ${how})`;
}

/** 연결 풀 하나 — API · worker · collab가 각자 하나씩 만든다 (풀 크기 상한은 운영에서 조정) */
export function createDb(url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL, max = 10): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: url, max });
  return { db: drizzle(pool, { schema }), pool };
}
export * from './audit.js';
