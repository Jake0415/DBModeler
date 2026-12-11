import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P3-901 0033 — 코드 자체 규격(MD-30): 도메인이 없을 때만, 타입 · 길이는 함께
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
let pg: RolePg;
let owner: { db: Db; pool: Pool };
let app: { db: Db; pool: Pool };

async function add(id: string, o: Record<string, unknown>): Promise<string> {
  const r: Record<string, unknown> = { id, src: 'org', name: id, chosung: '', ...o };
  const k = Object.keys(r);
  try {
    await app.pool.query(`insert into dict.codes (${k.join(', ')}) values (${k.map((_x, i) => `$${i + 1}`).join(', ')})`, Object.values(r));
    return 'ok';
  } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return `${x.code} ${x.constraint}`;
  }
}

beforeAll(async () => {
  pg = await startRolePg();
  owner = createDb(pg.uri('neodb_owner'), 1);
  await migrate(owner.db, { migrationsFolder: migrations });
  app = createDb(pg.uri('neodb_app'), 2);
  await owner.pool.query(`insert into dict.domains (id, src, name, chosung, data_type) values ('D1', 'org', '코드C2', '', 'CHAR')`);
}, 300_000);
afterAll(async () => {
  for (const c of [app, owner]) await c?.pool.end();
  await pg?.container.stop();
});

describe('코드 자체 규격', () => {
  it('[MD-30] 도메인만 · 자체 규격만 · 둘 다 없음(옛 코드)은 받는다 — 앱 계정으로', async () => {
    expect([await add('C1', { domain_id: 'D1' }), await add('C2', { own_type: 'CHAR', own_length: 2 }), await add('C3', {}), await add('C4', { own_type: 'VARCHAR', own_length: 4000 })]).toEqual(['ok', 'ok', 'ok', 'ok']);
  });
  it('[MD-30] 둘 다 · 반쪽 · 모르는 타입 · 범위 밖 길이는 막는다', async () => {
    for (const o of [{ domain_id: 'D1', own_type: 'CHAR', own_length: 2 }, { own_type: 'CHAR' }, { own_length: 2 }, { own_type: 'CLOB', own_length: 2 }, { own_type: 'CHAR', own_length: 0 }, { own_type: 'CHAR', own_length: 4001 }])
      expect(await add('X1', o), JSON.stringify(o)).toBe('23514 codes_own_ck');
  });
});
