import { hash } from '@node-rs/argon2';
import { TEMP_PASSWORD_HOURS, TEST_ACCOUNTS } from '@neodb/domain';
import { and, inArray, sql } from 'drizzle-orm';
import { createDb, describeDbTarget, ownerDbUrl } from './index.js';
import { ownerPreflight } from './roles.js';
import { users, userRoles, userSystems, sessions, auditEvents, projects } from './schema.js';
import { seedTestTypes } from './type-seed.js';

/**
 * 개발 · 시험 전용 계정을 만든다(npm run db:seed:test — 스크립트 src/scripts/seed-test.ts는 runSeedTest를 부르기만 한다).
 * 계정 정의는 @neodb/domain TEST_ACCOUNTS (docs/impl/00-orchestration-plan.md §9.1).
 * - 운영에서는 만들지 않는다: NODE_ENV=production 이면 거부, `--test-accounts` 인자가 있어야 실행(§13.6).
 * - 다시 실행하면 같은 ID의 시드 계정을 지우고 새로 만든다(세션도 끝남) — 시나리오마다 같은 출발점.
 * - 비밀번호: 환경 변수 TEST_PASSWORD(.env.example 의 시험값). 시험 계정에만 쓴다.
 * - 위임(town2 대리인)은 스키마가 생기는 P4에서 추가한다(후속 F-001).
 * - catalog 시스템 · 영역과 할당 업무 영역(iam.user_areas — TEST_ACCOUNTS areas)은 만들지 않는다(D-043): E2E가 ‘시드에 시스템 · 영역 없음’을 가정하고
 *   tadm이 API로 만들며, tbiz 할당은 E2E가 할당 저장 API로 넣는다. 계정을 다시 만들면 그 계정의 할당은 함께 지워진다(CASCADE).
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

/** 시험 계정이 속하는 사업(목업 app.js PROJ0 이름 · 용역사 · 구분 · 대상 시스템) — from · to = 오늘부터 일 수(날짜가 지나 끝난 사업처럼 보이지 않게) */
export const TEST_PROJECTS = [
  { id: 'PJ-01', name: '통합ERP 고도화 2단계', vendor: '(주)한빛정보', kind: 'out', from: -180, to: 60, systems: ['ERP'] },
  { id: 'PJ-02', name: '2026 정보시스템 감리', vendor: '(주)바른감리', kind: 'aud', from: -30, to: 60, systems: ['ERP', 'RQMS'] },
] as const;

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
      // 계정이 가리키는 사업(org.projects — T-P4-101 · 0036 외래 키). 이미 있으면 0036 자리 행(이름 = ID)만 목업 값으로 채운다
      for (const p of TEST_PROJECTS) {
        const v = { id: p.id, name: p.name, vendor: p.vendor, kind: p.kind, dateFrom: ymd(p.from), dateTo: ymd(p.to), systems: [...p.systems], createdBy: SEED_ACTOR };
        await tx.insert(projects).values(v).onConflictDoUpdate({
          target: projects.id,
          set: { name: v.name, vendor: v.vendor, kind: v.kind, dateFrom: v.dateFrom, dateTo: v.dateTo, systems: v.systems },
          setWhere: sql`${projects.name} = ${projects.id}`,
        });
      }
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
      await seedTestTypes(tx); // 길이를 받는 표준 외 타입(F-673)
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
