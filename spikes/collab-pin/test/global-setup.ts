// 시험 전체의 앞뒤 — 스키마 spike_collab을 만들고, 끝나면 지우고 지워졌는지 확인한다.
import { createSchema, dropSchema, makePool, schemaExists } from '../src/db.ts';

export async function setup(): Promise<void> {
  const pool = makePool(1);
  try {
    await createSchema(pool);
  } finally {
    await pool.end();
  }
}

export async function teardown(): Promise<void> {
  const pool = makePool(1);
  try {
    await dropSchema(pool);
    if (await schemaExists(pool)) throw new Error('spike_collab 스키마가 지워지지 않았다');
  } finally {
    await pool.end();
  }
}
