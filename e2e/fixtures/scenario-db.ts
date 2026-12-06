// 시나리오 DB 초기화 fixture (T-P1-11 · T-P1-13 수정 1 ~ 3 · T-P1-13c)
// - 파일 시작(beforeAll): 이 DB의 초기화 잠금을 잡는다(Postgres 세션 advisory lock — ./db-lock.ts, TP113-06) → TEMPLATE에서 다시 만든다
//   → 시드 계정 지문을 적어 둔다. 잠금은 파일 끝(afterAll)까지 쥔다 — 같은 DB를 다른 작업자가 겹쳐 쓰면 ‘병렬 초기화 — 설정 확인’으로 멈춘다.
// - 파일 끝(afterAll, TP113-03 수정 3): 성공 · 중간 실패 모두 시드로 되돌린 뒤(restoreSeed) **스스로** 지금 DB 지문을 시작 때 시드와 비교하고
//   다르면 던진다(Playwright 가 afterAll 오류를 실패로 보고한다). 실행 끝에는 globalTeardown(./seed-teardown.ts)이 DB 를 TEMPLATE 과 한 번 더 비교한다.
// - 확인용 강제 실패(로컬 확인 실행 전용 — 관문 실행은 playwright.config.ts 가 시작 전에 거부, ./e2e-guard.ts):
//   NEODB_E2E_FAIL_AT=<파일 이름 일부>:<시험 제목 일부> — 그 시험이 끝난 뒤 afterEach 에서 일부러 실패시킨다(본문 정리 전에 끊긴 중간 실패).
// - DB를 다시 만드는 시험은 playwright.config.ts 의 workers 1 프로젝트(chromium-db)에서만 돈다(T-P1-13c 요구 1 · 2).
// - 잠금 유실(TP113-06 수정 4): 초기화 · 지문 읽기는 모두 잠금 아래(resetDbUnder · readSeedUnder)에서만 — 직전마다 잠금이 아직 내 것인지
//   확인하고(./db-lock.ts assertHeld), 초기화 명령은 자식 프로세스(scripts/e2e-db-reset.mjs)로 돌려 실행 중 유실되면 프로세스 트리째 끝낸다.
//   시험마다 시작 전(beforeEach)에도 확인한다 — 잃었으면 그 파일의 나머지 시험 · 종료 정리는 DB 를 건드리지 않고 실패한다.
// - 수정 5(TP113-10 · 06): 초기화 · 지문 읽기는 대상 DB 이름이 잠근 DB(키)와 같아야 한다(다르면 실행 전에 던짐 — ./db-lock.ts assertLockTarget).
//   지문은 읽은 뒤에도 잠금을 확인한다 — 읽는 사이 잃었으면 그 지문을 믿지 않고 던진다(afterAll 실패). 남는 한계는 ./db-lock.ts 머리 주석(D-013).
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { test } from '@playwright/test';
import pg from 'pg';
import { acquireDbLock, assertLockTarget, type DbLock } from './db-lock';

const ROOT = resolve(__dirname, '../..');

/** 이 체크아웃의 시나리오 DB 주소(.env DATABASE_URL — 환경 값이 먼저) */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).DATABASE_URL;
  if (!url) throw new Error('.env에 DATABASE_URL이 필요합니다.');
  return url;
}
export const dbName = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));
/** 같은 서버 · 계정으로 다른 DB 주소 */
export function urlForDb(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${encodeURIComponent(db)}`;
  return u.toString();
}

// ── 시드 계정 지문: 계정 · 역할 · 담당 시스템 표 전체(세션 · 감사 기록은 뺀다) ──
// 예외 한 칸(D-014 통합 고침): 임시 비밀번호 계정(TEMP_PW_FP_ID)의 pw_temp_until — T-P1-13s 초기화가 복제마다 ‘지금 + 기한’으로 새로 고치는 열이라
// 지문에서 뺀다(그 기한은 e2e/auth/temp-pw-template-expired.spec.ts 가 따로 검사). 다른 계정의 기한 · 그 계정의 다른 열은 그대로 든다.
const TEMP_PW_FP_ID = 'tdatmp';
const FINGERPRINT_SQL = `
  SELECT md5(coalesce(string_agg(x, '|' ORDER BY x), '')) AS fp FROM (
    SELECT 'u' || CASE WHEN u.id = '${TEMP_PW_FP_ID}' THEN (row_to_json(u)::jsonb - 'pw_temp_until')::text ELSE row_to_json(u)::text END FROM iam.users u
    UNION ALL SELECT 'r' || row_to_json(r)::text FROM iam.user_roles r
    UNION ALL SELECT 's' || row_to_json(s)::text FROM iam.user_systems s
  ) t(x)`;
/** 이 접속(트랜잭션 안이면 그 안)에서 본 시드 계정 지문 */
export async function seedFingerprint(c: pg.ClientBase): Promise<string> {
  return (await c.query<{ fp: string }>(FINGERPRINT_SQL)).rows[0].fp;
}
export interface SeedAccount { id: string; status: string; pwTemp: boolean; roles: string[] }
export interface SeedState { fingerprint: string; accounts: Record<string, SeedAccount> }

/** 그 DB(기본 = 시나리오 DB)의 시드 계정 상태 — 지문 + 계정별 요약(상태 · 임시 비밀번호 · 역할) */
export async function readSeedState(url = databaseUrl()): Promise<SeedState> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const fp = await seedFingerprint(c);
    const rows = (
      await c.query<{ id: string; status: string; pw_temp: boolean; roles: string[] }>(
        `SELECT u.id, u.status, u.pw_temp, coalesce(array_agg(r.role ORDER BY r.role) FILTER (WHERE r.role IS NOT NULL), '{}') AS roles
           FROM iam.users u LEFT JOIN iam.user_roles r ON r.user_id = u.id GROUP BY u.id`,
      )
    ).rows;
    return { fingerprint: fp, accounts: Object.fromEntries(rows.map((r) => [r.id, { id: r.id, status: r.status, pwTemp: r.pw_temp, roles: r.roles }])) };
  } finally {
    await c.end();
  }
}

/** 시드와 다른 계정 요약(상태 · 임시 비밀번호 · 역할) — 실패 문구용 */
export function seedDiff(now: SeedState, seed: SeedState): string[] {
  const ids = [...new Set([...Object.keys(now.accounts), ...Object.keys(seed.accounts)])].sort();
  const out: string[] = [];
  for (const id of ids) {
    const a = now.accounts[id], b = seed.accounts[id];
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${id}: ${JSON.stringify(a ?? null)} ≠ 시드 ${JSON.stringify(b ?? null)}`);
  }
  return out;
}

/** 지금 상태가 시드와 다르면 던진다 — 지문 · 계정 요약 */
export function assertSeed(label: string, now: SeedState, seed: SeedState): void {
  if (now.fingerprint === seed.fingerprint) return;
  throw new Error(`${label}: 시드 계정 지문이 다르다(${now.fingerprint} ≠ 시드 ${seed.fingerprint}) — ${seedDiff(now, seed).join(' / ') || '계정 요약은 같고 지문만 다름'}`);
}

const RESET_SCRIPT = join(ROOT, 'scripts', 'e2e-db-reset.mjs');

export interface ResetOptions {
  /** 초기화 대상 DB 주소(기본 = 이 체크아웃의 시나리오 DB) — 자식 환경 DATABASE_URL 로도 넘긴다(초기화 스크립트는 .env 와 다르면 거부) */
  url?: string;
  /** 시험용 대체 명령(기본 = node scripts/e2e-db-reset.mjs) — 실제 DB 를 건드리지 않는 회귀 시험용 */
  cmd?: string;
  args?: string[];
}

/** 잠금 아래에서 시나리오 DB 를 TEMPLATE 에서 다시 만든다 — 대상이 잠근 DB 와 다르거나 잠금을 잃었으면 DB 를 건드리기 전에 던지고, 실행 중에 잃으면 명령을 끝내고 던진다 */
export async function resetDbUnder(l: DbLock, { url = databaseUrl(), cmd = process.execPath, args = [RESET_SCRIPT] }: ResetOptions = {}): Promise<void> {
  const r = await l.run('시나리오 DB 초기화(TEMPLATE 에서 다시 만들기)', cmd, args, { targetDb: dbName(url), cwd: ROOT, env: { ...process.env, DATABASE_URL: url } });
  if (r.code !== 0) throw new Error(`시나리오 DB 초기화 실패(종료 코드 ${r.code}) — ${r.stderr.trim() || r.stdout.trim()}`);
}

/** 잠금 아래에서 시드 계정 상태를 읽는다(지문 비교 직전) — 대상이 잠근 DB 와 다르거나 잠금을 잃었으면 읽지 않고, 읽는 사이 잃었으면 결과를 버리고 던진다 */
export async function readSeedUnder(l: DbLock, url = databaseUrl(), read: (url: string) => Promise<SeedState> = readSeedState): Promise<SeedState> {
  assertLockTarget(l, dbName(url));
  await l.assertHeld('시드 계정 지문 읽기');
  const state = await read(url);
  // TP113-06 수정 5: 읽은 뒤에도 — 읽는 사이 잠금을 잃었으면 그 지문은 다른 작업자가 바꾸는 중인 DB 일 수 있다
  await l.assertHeld('시드 계정 지문 읽은 뒤');
  return state;
}

let seedAtStart: SeedState | null = null;
let lock: DbLock | null = null;
/** 파일 시작 때(초기화 직후) 적어 둔 시드 상태 */
export const seedState = (): SeedState => {
  if (!seedAtStart) throw new Error('resetScenarioBeforeAll()을 먼저 등록한다');
  return seedAtStart;
};

const heldLock = (): DbLock => {
  if (!lock) throw new Error('초기화 잠금 없이 DB 를 다시 만들지 않는다 — resetScenarioBeforeAll()을 먼저 등록한다');
  return lock;
};

/** 시드 상태로 되돌리고(TEMPLATE에서 다시 만들기) 시작 때 지문과 같은지 확인한다 — 다르면 던진다. 종료 정리와 시나리오 본문이 같이 쓴다. */
export async function restoreSeed(): Promise<SeedState> {
  const l = heldLock();
  await resetDbUnder(l);
  const now = await readSeedUnder(l);
  assertSeed('시드로 되돌린 뒤', now, seedState());
  return now;
}

// 시나리오 파일 맨 위에서 한 번 등록한다. 시작 · 끝 모두 DB를 다시 만든다(같은 DB를 쓰는 묶음은 workers 1 프로젝트에서 차례로).
export function resetScenarioBeforeAll(): void {
  test.beforeAll('시나리오 DB를 시드 TEMPLATE에서 복원', async ({}, info) => {
    seedAtStart = null;
    const url = databaseUrl();
    lock ??= await acquireDbLock({ url, db: dbName(url), owner: basename(info.file) });
    await resetDbUnder(lock);
    seedAtStart = await readSeedUnder(lock);
  });

  test.beforeEach('초기화 잠금이 아직 내 것인지(TP113-06)', async () => {
    await heldLock().assertHeld('시험 시작');
  });

  const failAt = process.env.NEODB_E2E_FAIL_AT;
  if (failAt) {
    const cut = failAt.indexOf(':');
    const [file, title] = cut < 0 ? [failAt, ''] : [failAt.slice(0, cut), failAt.slice(cut + 1)];
    test.afterEach('확인용 강제 실패(NEODB_E2E_FAIL_AT)', async ({}, info) => {
      if (!title || !basename(info.file).includes(file) || !info.title.includes(title)) return;
      throw new Error(`확인용 강제 실패: ${basename(info.file)} ‘${info.title}’ 뒤(NEODB_E2E_FAIL_AT=${failAt}) — 관문 실행에서는 거부된다`);
    });
  }

  test.afterAll('종료 정리 — 시드 계정 상태로 되돌리고 스스로 확인', async () => {
    try {
      if (!seedAtStart) return; // 시작 초기화가 실패했다 — 그 오류가 이미 보고됐다
      await restoreSeed();
      // 되돌림과 따로: 이 파일이 다음 파일 · 실행 끝에 넘기는 DB 가 시드와 같은지 스스로 본다(다르면 afterAll 실패)
      assertSeed('종료 정리(afterAll) 뒤 DB', await readSeedUnder(heldLock()), seedAtStart);
    } finally {
      const l = lock;
      lock = null;
      await l?.release();
    }
  });
}
