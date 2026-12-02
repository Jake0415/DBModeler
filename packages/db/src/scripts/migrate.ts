import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, describeDbTarget, formatDbError } from '../index.js';

/** 마이그레이션은 배포 때 한 번만 실행한다 (백엔드 구성안 §8 · §13.7) */
async function main() {
  console.log(describeDbTarget());
  const { db, pool } = createDb(undefined, 1);
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../migrations', import.meta.url)) });
  await pool.end();
  console.log('마이그레이션을 적용했습니다');
}
main().catch((e) => { console.error(formatDbError(e)); process.exit(1); });
