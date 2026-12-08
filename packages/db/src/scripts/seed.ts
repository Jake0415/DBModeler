import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hash } from '@node-rs/argon2';
import { TEMP_PASSWORD_HOURS } from '@neodb/domain';
import { eq } from 'drizzle-orm';
import { createDb, describeDbTarget, formatDbError, ownerDbUrl, type Db } from '../index.js';
import { describeLoad, editionFiles, loadCommonEdition, unpackEdition, type PackedEdition } from '../dict-seed.js';
import { ownerPreflight } from '../roles.js';
import { seedCatalogDefaults } from '../catalog-seed.js';
import { users, userRoles, userSystems, auditEvents } from '../schema.js';

/**
 * 운영 시드(npm run db:seed) — 개발 · 시험 계정(db:seed:test)과 섞지 않는다. 다시 실행해도 안전하다.
 *  1) 최초 관리자 한 명만 — 운영 설치에서 목업 계정은 만들지 않는다 (§13.6).
 *     임시 비밀번호는 한 번만 출력하고, 첫 로그인에서 바꾸기 전에는 비밀번호 변경만 할 수 있다.
 *  2) 공통표준 판(packages/db/seed-data/common-<판>.json — T-P2-101). 같은 판 · 같은 원본이면 건너뛴다.
 *  3) 기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 템플릿(T-P2-401). 있는 행은 그대로.
 */
async function seedAdmin(db: Db): Promise<void> {
  const id = (process.env.SEED_ADMIN_ID ?? 'admin').toLowerCase();
  const name = process.env.SEED_ADMIN_NAME ?? '시스템 관리자';
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.id, id));
  if (exists.length) { console.log(`최초 관리자: 이미 있습니다: ${id} — 아무것도 바꾸지 않았습니다`); return; }
  const temp = randomBytes(9).toString('base64url') + '!7';
  await db.transaction(async (tx) => {
    await tx.insert(users).values({ id, name, mail: `${id}@localhost`, pwHash: await hash(temp), pwTemp: true, pwTempUntil: new Date(Date.now() + TEMP_PASSWORD_HOURS * 3600 * 1000), pwAt: new Date() });
    await tx.insert(userRoles).values({ userId: id, role: 'admin' });
    await tx.insert(userSystems).values({ userId: id, systemCode: '전체' });
    await tx.insert(auditEvents).values({ actorId: null, actorName: '설치', act: '최초 관리자 발급', target: id, kind: 'admin' });
  });
  console.log(`최초 관리자 ${id}를 만들었습니다. 임시 비밀번호(${TEMP_PASSWORD_HOURS}시간, 한 번만 표시): ${temp}`);
}

async function seedCommonEditions(db: Db): Promise<void> {
  const dir = fileURLToPath(new URL('../../seed-data/', import.meta.url));
  const files = editionFiles(readdirSync(dir));
  if (!files.length) throw new Error(`공통표준 판 파일이 없습니다: ${dir}common-<판>.json`);
  for (const f of files) {
    const data = unpackEdition(JSON.parse(readFileSync(dir + f, 'utf8')) as PackedEdition);
    console.log(describeLoad(await loadCommonEdition(db, data)));
  }
}

async function main() {
  const url = ownerDbUrl(); // 소유 계정 주소만 — 없으면 이유를 보이며 실패(T-P1-17)
  console.log(describeDbTarget(process.env, 'DATABASE_OWNER_URL'));
  const { db, pool } = createDb(url, 1, { queryTimeoutMs: 0 }); // 관리 스크립트 — 긴 DDL · 적재가 질의 제한에 끊기지 않게(F-493)
  try {
    await ownerPreflight(pool);
    await seedAdmin(db);
    await seedCommonEditions(db);
    // 기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 템플릿(T-P2-401) — 다시 실행 안전, 관리자가 이미 있어도 돈다(공통표준 판 다음)
    const cat = await seedCatalogDefaults(db);
    console.log(`기본 타입 · 매핑 · 명명 템플릿: 논리 타입 ${cat.logicalTypes} · DBMS 매핑 ${cat.defaultTypeMaps} · 템플릿 ${cat.namingTemplates}건 추가(있는 행은 그대로)`);
  } finally { await pool.end(); }
}
main().catch((e) => { console.error(formatDbError(e)); process.exit(1); });
