import { hash } from '@node-rs/argon2';
import { DEFAULT_NAMING_TEMPLATE, DEFAULT_NAMING_TEMPLATE_ID, DEFAULT_NAMING_TEMPLATE_VER, TEMP_PASSWORD_HOURS, TEST_ACCOUNTS } from '@neodb/domain';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { createDb, describeDbTarget, ownerDbUrl } from './index.js';
import type { DbTx } from './audit.js';
import { ownerPreflight } from './roles.js';
import { users, userRoles, userSystems, userAreas, sessions, auditEvents, areas, systems, namingTemplates } from './schema.js';

/**
 * 개발 · 시험 전용 계정을 만든다(npm run db:seed:test — 스크립트 src/scripts/seed-test.ts는 runSeedTest를 부르기만 한다).
 * 계정 정의는 @neodb/domain TEST_ACCOUNTS (docs/impl/00-orchestration-plan.md §9.1).
 * - 운영에서는 만들지 않는다: NODE_ENV=production 이면 거부, `--test-accounts` 인자가 있어야 실행(§13.6).
 * - 다시 실행하면 같은 ID의 시드 계정을 지우고 새로 만든다(세션도 끝남) — 시나리오마다 같은 출발점.
 * - 비밀번호: 환경 변수 TEST_PASSWORD(.env.example 의 시험값). 시험 계정에만 쓴다.
 * - 할당 업무 영역(TEST_ACCOUNTS areas — 목업 영역 id)은 TEST_AREA_REFS로 DB 영역(시스템 코드 · 이름)에 맞춰 iam.user_areas에 넣는다(T-P2-605a, FB-7 §5).
 *   영역 · 시스템이 없으면 같은 트랜잭션에서 만들고(다시 돌려도 한 행), 계정을 지울 때 할당도 함께 지워진다(CASCADE).
 * - 위임(town2 대리인)은 스키마가 생기는 P4에서 추가한다(후속 F-001).
 * 판정(runSeedTest)과 본문(seedTestAccounts)을 함수로 나눈 것은 성공 경로를 시험 컨테이너에서 돌리기 위해서다(리뷰 TP117-06) —
 * CLI 경로의 개발 DB 보호(assertDevDatabase)는 그대로다.
 */

/** 시드가 만든 계정 표시 — 이 메일 도메인인 계정만 지우고 다시 만든다 */
const TEST_MAIL_DOMAIN = '@test.localhost';
const SEED_ACTOR = 'system:seed-test';

/** 개발 DB(docker-compose.dev.yml)만 허용: localhost:55432, DB 이름 neodb 또는 neodb_* — 시험 계정 시드의 기본 대상 판정 */
export function assertDevDatabase(url: string): void {
  let u: URL;
  try { u = new URL(url); } catch { throw new Error('DATABASE_OWNER_URL 형식을 읽지 못했습니다.'); }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const okHost = ['localhost', '127.0.0.1', '::1'].includes(host);
  const okPort = u.port === '55432';
  const okDb = db === 'neodb' || /^neodb_[a-z0-9_]+$/.test(db);
  // pg 는 쿼리 매개변수(host · port · hostaddr 등)를 URL 본문보다 우선한다 — 쿼리가 붙은 주소는 받지 않는다
  if (u.search || u.hash) throw new Error('시험 계정 시드는 쿼리 매개변수가 없는 개발 DB 주소만 받습니다.');
  if (!okHost || !okPort || !okDb) {
    throw new Error(`개발 DB가 아닙니다(${host}:${u.port}/${db}). 시험 계정은 localhost:55432 의 neodb · neodb_* 에만 만듭니다.`);
  }
}

/** 시험 계정 할당 업무 영역 — 목업 영역 id → DB 영역(시스템 · 이름 고정). 시스템 값은 목업 SYS0(app.js 237줄) 그대로 */
export interface TestAreaRef {
  system: { code: string; name: string; dbms: 'Oracle'; dbmsVersion: string; schemaName: string };
  name: string;
}
export const TEST_AREA_REFS: Readonly<Record<string, TestAreaRef>> = {
  e_hr: { system: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schemaName: 'ERP' }, name: '인사관리' },
};

/** 영역 id — 살아 있는 (시스템, 이름) 영역이 있으면 그것, 없으면 시스템(없으면 기본 명명 템플릿과 함께)부터 만든다 */
export async function ensureTestArea(tx: DbTx, ref: TestAreaRef): Promise<string> {
  const live = await tx.select({ id: areas.id }).from(areas).where(and(eq(areas.systemCode, ref.system.code), eq(areas.name, ref.name), isNull(areas.deletedAt))).limit(1);
  if (live[0]) return live[0].id;
  const sys = await tx.select({ code: systems.code }).from(systems).where(eq(systems.code, ref.system.code)).limit(1);
  if (!sys[0]) {
    // 운영 시드(seedCatalogDefaults)와 같은 값 — 이미 있으면 그대로
    await tx.insert(namingTemplates).values({ id: DEFAULT_NAMING_TEMPLATE_ID, ver: DEFAULT_NAMING_TEMPLATE_VER, tablePattern: DEFAULT_NAMING_TEMPLATE.table, pkPattern: DEFAULT_NAMING_TEMPLATE.pk, fkPattern: DEFAULT_NAMING_TEMPLATE.fk, indexPattern: DEFAULT_NAMING_TEMPLATE.index, createdBy: '시스템' }).onConflictDoNothing();
    await tx.insert(systems).values({ ...ref.system, createdBy: SEED_ACTOR });
  }
  const [row] = await tx.insert(areas).values({ systemCode: ref.system.code, name: ref.name, createdBy: SEED_ACTOR }).returning({ id: areas.id });
  return row!.id;
}

function ymd(days: number): string {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export interface SeedTestAccountsOptions {
  /** 소유 계정(neodb_owner) 주소 */
  url: string;
  /** 시험 계정 비밀번호(TEST_PASSWORD) */
  password: string;
  /**
   * 대상 판정 — 붙기 전에 부른다. 기본은 개발 DB만(assertDevDatabase). CLI 경로(runSeedTest)는 바꿀 수 없고,
   * 통합 시험만 그 시험 컨테이너 주소만 받는 판정을 넣는다(리뷰 TP117-06).
   */
  assertTarget?: (url: string) => void;
}

/** 시험 계정을 한 트랜잭션으로 다시 만든다 — 만든 계정 ID 목록 */
export async function seedTestAccounts({ url, password, assertTarget = assertDevDatabase }: SeedTestAccountsOptions): Promise<string[]> {
  assertTarget(url);
  const { db, pool } = createDb(url, 1);
  try {
    await ownerPreflight(pool);
    const ids = TEST_ACCOUNTS.map((a) => a.id);
    const pwHash = await hash(password);
    const now = new Date();
    await db.transaction(async (tx) => {
      // 같은 ID인데 시드가 만든 계정이 아니면 건드리지 않고 중단
      // 행을 잠그고 확인한다(확인과 삭제 사이에 바뀌지 않게)
      const existing = await tx.select({ id: users.id, mail: users.mail }).from(users).where(inArray(users.id, ids)).for('update');
      const foreign = existing.filter((r) => !r.mail.toLowerCase().endsWith(TEST_MAIL_DOMAIN));
      if (foreign.length) throw new Error(`시험 계정과 같은 ID의 다른 계정이 있어 중단합니다: ${foreign.map((r) => r.id).join(', ')}`);
      // 삭제할 때도 시드 계정 조건을 건다 — sessions · user_roles · user_systems 는 cascade
      const seedOnly = and(inArray(users.id, ids), sql`lower(${users.mail}) like ${'%' + TEST_MAIL_DOMAIN}`);
      await tx.delete(sessions).where(inArray(sessions.userId, tx.select({ id: users.id }).from(users).where(seedOnly)));
      await tx.delete(users).where(seedOnly);
      // 그 사이 같은 ID로 다른 계정이 생겼다면 아래 insert 가 기본 키 충돌로 실패해 전체가 되돌려진다
      for (const a of TEST_ACCOUNTS) {
        await tx.insert(users).values({
          id: a.id,
          name: a.name,
          company: a.kind === 'out' ? '(주)시험정보' : a.kind === 'aud' ? '(주)시험감리' : '시험기관',
          org: '시험',
          phone: a.phone,
          mail: `${a.id}${TEST_MAIL_DOMAIN}`,
          status: a.status ?? 'active',
          kind: a.kind ?? 'in',
          projectId: a.project ?? null,
          until: a.untilDays === undefined ? null : ymd(a.untilDays),
          pwHash,
          pwTemp: a.pwTemp ?? false,
          pwTempUntil: a.pwTemp ? new Date(now.getTime() + TEMP_PASSWORD_HOURS * 3600 * 1000) : null, // 사양: TEMP_PASSWORD_HOURS(24시간)
          pwAt: now,
        });
        if (a.roles.length) await tx.insert(userRoles).values(a.roles.map((role) => ({ userId: a.id, role })));
        if (a.systems.length) await tx.insert(userSystems).values(a.systems.map((systemCode) => ({ userId: a.id, systemCode })));
      }
      // 할당 업무 영역 — 목업 영역 id를 DB 영역 id로(FB-7 §5)
      for (const a of TEST_ACCOUNTS) {
        if (!a.areas?.length) continue;
        const areaIds: string[] = [];
        for (const key of a.areas) {
          const ref = TEST_AREA_REFS[key];
          if (!ref) throw new Error(`시험 계정 ${a.id}의 할당 영역 ${key}에 대응하는 DB 영역(TEST_AREA_REFS)이 없습니다.`);
          areaIds.push(await ensureTestArea(tx, ref));
        }
        await tx.insert(userAreas).values([...new Set(areaIds)].map((areaId) => ({ userId: a.id, areaId, by: SEED_ACTOR })));
      }
      await tx.insert(auditEvents).values({ actorId: SEED_ACTOR, actorName: '시험 시드', act: '시험 계정 재생성', target: ids.join(','), why: '개발 · 시험 전용 계정 초기화(db:seed:test)', kind: 'admin' });
    });
    return ids;
  } finally {
    await pool.end();
  }
}

/** npm run db:seed:test 판정 — 운영 · 인자 · 비밀번호 · 소유 주소를 확인하고 대상을 알린 뒤, 개발 DB에만 만든다 */
export async function runSeedTest(argv: readonly string[], env: Record<string, string | undefined>, log: (line: string) => void = console.log): Promise<void> {
  if (env.NODE_ENV === 'production') throw new Error('운영(NODE_ENV=production)에서는 시험 계정을 만들지 않습니다.');
  if (!argv.includes('--test-accounts')) throw new Error('시험 계정 시드는 --test-accounts 인자가 있어야 실행합니다(npm run db:seed:test).');
  const pw = env.TEST_PASSWORD;
  if (!pw || pw.length < 12) throw new Error('TEST_PASSWORD(12자 이상)가 없습니다. .env.example 을 참고해 .env 에 넣으세요.');
  const url = ownerDbUrl(env); // 소유 계정 주소만 — 없으면 이유를 보이며 실패(T-P1-17)
  log(describeDbTarget(env, 'DATABASE_OWNER_URL'));
  const ids = await seedTestAccounts({ url, password: pw }); // 대상 판정은 기본값(개발 DB만) 그대로
  log(`시험 계정 ${ids.length}개를 만들었습니다: ${ids.join(', ')} (비밀번호 = TEST_PASSWORD)`);
}
