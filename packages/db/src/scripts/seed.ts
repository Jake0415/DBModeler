import { randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { TEMP_PASSWORD_HOURS } from '@neodb/domain';
import { eq } from 'drizzle-orm';
import { createDb, describeDbTarget, formatDbError, ownerDbUrl } from '../index.js';
import { ownerPreflight } from '../roles.js';
import { seedCatalogDefaults } from '../catalog-seed.js';
import { users, userRoles, userSystems, auditEvents } from '../schema.js';

/**
 * 최초 관리자 한 명만 만든다 — 운영 설치에서 목업 계정은 만들지 않는다 (§13.6).
 * 임시 비밀번호는 한 번만 출력하고, 첫 로그인에서 바꾸기 전에는 비밀번호 변경만 할 수 있다.
 */
async function main() {
  const url = ownerDbUrl(); // 소유 계정 주소만 — 없으면 이유를 보이며 실패(T-P1-17)
  console.log(describeDbTarget(process.env, 'DATABASE_OWNER_URL'));
  const id = (process.env.SEED_ADMIN_ID ?? 'admin').toLowerCase();
  const name = process.env.SEED_ADMIN_NAME ?? '시스템 관리자';
  const { db, pool } = createDb(url, 1);
  await ownerPreflight(pool);
  // 기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 템플릿(T-P2-401) — 다시 실행 안전, 관리자가 이미 있어도 돈다
  const cat = await seedCatalogDefaults(db);
  console.log(`기본 타입 · 매핑 · 명명 템플릿: 논리 타입 ${cat.logicalTypes} · DBMS 매핑 ${cat.defaultTypeMaps} · 템플릿 ${cat.namingTemplates}건 추가(있는 행은 그대로)`);
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.id, id));
  if (exists.length) { console.log(`이미 있습니다: ${id} — 아무것도 바꾸지 않았습니다`); await pool.end(); return; }
  const temp = randomBytes(9).toString('base64url') + '!7';
  await db.transaction(async (tx) => {
    await tx.insert(users).values({ id, name, mail: `${id}@localhost`, pwHash: await hash(temp), pwTemp: true, pwTempUntil: new Date(Date.now() + TEMP_PASSWORD_HOURS * 3600 * 1000), pwAt: new Date() });
    await tx.insert(userRoles).values({ userId: id, role: 'admin' });
    await tx.insert(userSystems).values({ userId: id, systemCode: '전체' });
    await tx.insert(auditEvents).values({ actorId: null, actorName: '설치', act: '최초 관리자 발급', target: id, kind: 'admin' });
  });
  await pool.end();
  console.log(`최초 관리자 ${id}를 만들었습니다. 임시 비밀번호(${TEMP_PASSWORD_HOURS}시간, 한 번만 표시): ${temp}`);
}
main().catch((e) => { console.error(formatDbError(e)); process.exit(1); });
