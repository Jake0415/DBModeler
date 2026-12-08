import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, describeDbTarget, formatDbError, ownerDbUrl } from '../index.js';
import { ownerPreflight } from '../roles.js';

/**
 * 마이그레이션은 배포 때 한 번만 실행한다 (백엔드 구성안 §8 · §13.7).
 * 소유 계정(neodb_owner) 주소 DATABASE_OWNER_URL로만 — 없으면 DATABASE_URL(앱 계정)로 넘어가지 않고 실패한다(T-P1-17).
 */
async function main() {
  const url = ownerDbUrl();
  console.log(describeDbTarget(process.env, 'DATABASE_OWNER_URL'));
  const { db, pool } = createDb(url, 1, { queryTimeoutMs: 0 }); // 관리 스크립트 — 긴 DDL · 적재가 질의 제한에 끊기지 않게(F-493)
  try {
    await ownerPreflight(pool);
    await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../migrations', import.meta.url)) });
  } finally { await pool.end(); }
  console.log('마이그레이션을 적용했습니다');
}
main().catch((e) => { console.error(formatDbError(e)); process.exit(1); });
