// 시나리오 DB 초기화 fixture (T-P1-11 · T-P1-13 수정 1 · T-P1-13c)
// - 파일 시작(beforeAll): 같은 DB를 다른 작업자가 쓰는지 확인(점유 표시) → TEMPLATE에서 다시 만든다 → 시드 계정 지문을 적어 둔다.
// - 파일 끝(afterAll): 성공 · 중간 실패 모두 다시 만들어 시드 상태로 되돌리고, 지문이 시작 때와 같은지 확인한 뒤 점유를 푼다(TP113-03).
// - DB를 다시 만드는 시험은 playwright.config.ts 의 workers 1 프로젝트(chromium-db)에서만 돈다. 그래도 두 작업자가 겹치면
//   조용히 깨지지 않게 ‘병렬 초기화 — 설정 확인’ 오류로 멈춘다(T-P1-13c 요구 2).
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { test } from '@playwright/test';
import pg from 'pg';

const ROOT = resolve(__dirname, '../..');

function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).DATABASE_URL;
  if (!url) throw new Error('.env에 DATABASE_URL이 필요합니다.');
  return url;
}
const dbName = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));

// ── 점유 표시: 이 DB를 지금 어느 작업자(프로세스)가 쓰는지 ──
interface Holder { pid: number; file: string; at: string }
const lockPath = () => join(tmpdir(), `neodb-scenario-db-${dbName(databaseUrl())}.lock`);
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};
function readHolder(p: string): Holder | null {
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as Holder;
  } catch {
    return null;
  }
}
/** 이 작업자가 DB를 점유한다. 살아 있는 다른 작업자가 쥐고 있으면 잠깐(앞 작업자 정리 시간) 기다린 뒤 분명한 오류로 실패한다. */
export async function claimScenarioDb(file: string, waitMs = 15_000): Promise<void> {
  const p = lockPath();
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      const fd = openSync(p, 'wx');
      writeSync(fd, JSON.stringify({ pid: process.pid, file, at: new Date().toISOString() } satisfies Holder));
      closeSync(fd);
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const h = readHolder(p);
    if (!h || h.pid === process.pid || !alive(h.pid)) {
      rmSync(p, { force: true }); // 이 작업자 것이거나 끝난 작업자가 남긴 표시
      continue;
    }
    if (Date.now() > until) {
      throw new Error(
        `병렬 초기화 — 설정 확인: 시나리오 DB ${dbName(databaseUrl())}를 다른 작업자(pid ${h.pid} · ${h.file} · ${h.at})가 쓰는 중에 ${file}이(가) 다시 만들려 했다. ` +
          'DB를 다시 만드는 시험 파일은 playwright.config.ts 의 workers 1 프로젝트(DB_RESET_DIRS 경로)에 둔다.',
      );
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}
export function releaseScenarioDb(): void {
  const p = lockPath();
  if (existsSync(p) && readHolder(p)?.pid === process.pid) rmSync(p, { force: true });
}

// ── 시드 계정 지문: 계정 · 역할 · 담당 시스템 표 전체(세션 · 감사 기록은 뺀다) ──
const FINGERPRINT_SQL = `
  SELECT md5(coalesce(string_agg(x, '|' ORDER BY x), '')) AS fp FROM (
    SELECT 'u' || row_to_json(u)::text FROM iam.users u
    UNION ALL SELECT 'r' || row_to_json(r)::text FROM iam.user_roles r
    UNION ALL SELECT 's' || row_to_json(s)::text FROM iam.user_systems s
  ) t(x)`;
export interface SeedAccount { id: string; status: string; pwTemp: boolean; roles: string[] }
export interface SeedState { fingerprint: string; accounts: Record<string, SeedAccount> }

/** 지금 DB의 시드 계정 상태 — 지문 + 계정별 요약(상태 · 임시 비밀번호 · 역할) */
export async function readSeedState(): Promise<SeedState> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const fp = (await c.query<{ fp: string }>(FINGERPRINT_SQL)).rows[0].fp;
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

async function resetDb(): Promise<void> {
  const { resetScenarioDb } = await import('../../scripts/e2e-db-reset-lib.mjs');
  await resetScenarioDb();
}

let seedAtStart: SeedState | null = null;
/** 파일 시작 때(초기화 직후) 적어 둔 시드 상태 */
export const seedState = (): SeedState => {
  if (!seedAtStart) throw new Error('resetScenarioBeforeAll()을 먼저 등록한다');
  return seedAtStart;
};

/** 시드 상태로 되돌리고(TEMPLATE에서 다시 만들기) 시작 때 지문과 같은지 확인한다 — 다르면 던진다. 종료 정리와 정리 시험이 같이 쓴다. */
export async function restoreSeed(): Promise<SeedState> {
  await resetDb();
  const now = await readSeedState();
  const start = seedState();
  if (now.fingerprint !== start.fingerprint) {
    throw new Error(`종료 정리 뒤 시드 계정 지문이 시작 때와 다르다(${now.fingerprint} ≠ ${start.fingerprint}) — 다음 시험 파일이 초기 상태를 받지 못한다`);
  }
  return now;
}

// 시나리오 파일 맨 위에서 한 번 등록한다. 시작 · 끝 모두 DB를 다시 만든다(같은 DB를 쓰는 묶음은 workers 1 프로젝트에서 차례로).
export function resetScenarioBeforeAll(): void {
  test.beforeAll('시나리오 DB를 시드 TEMPLATE에서 복원', async ({}, info) => {
    await claimScenarioDb(info.file);
    await resetDb();
    seedAtStart = await readSeedState();
  });
  test.afterAll('종료 정리 — 시드 계정 상태로 되돌림', async () => {
    try {
      if (seedAtStart) await restoreSeed();
    } finally {
      releaseScenarioDb();
    }
  });
}
