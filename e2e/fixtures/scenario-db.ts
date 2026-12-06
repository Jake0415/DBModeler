// 시나리오 DB 초기화 fixture (T-P1-11 · T-P1-13 수정 1 · T-P1-13c)
// - 파일 시작(beforeAll): 같은 DB를 다른 작업자가 쓰는지 확인(점유 표시) → TEMPLATE에서 다시 만든다 → 시드 계정 지문을 적어 둔다.
// - 파일 끝(afterAll): 성공 · 중간 실패 모두 다시 만들어 시드 상태로 되돌리고, 지문이 시작 때와 같은지 확인한 뒤 점유를 푼다(TP113-03).
// - 넘겨받기 확인(TP113-03 · 수정 2): 다음 파일이 자기 초기화 ‘전’ DB(iam.users · user_roles · user_systems 지문 · 계정 상태 · 임시 비밀번호 · 역할)를
//   초기화 직후 시드와 비교한다 — 앞 파일 afterAll 의 결과를 그 파일과 따로 확인한다. 결과는 파일마다 붙는 시험
//   ‘[TP113-03] 앞 시험 파일의 종료 정리 …’가 판정한다. 같은 실행(NEODB_E2E_RUN — playwright.config.ts)의 앞 파일이 있을 때만 비교한다.
// - 확인용 강제 실패(관문 실행에는 쓰지 않음): NEODB_E2E_FAIL_AT=<파일 이름 일부>:<n> — 그 파일의 n번째 시험 뒤 afterEach 에서 일부러 실패시킨다
//   (중간 실패에도 afterAll 이 시드로 되돌리는지 다음 파일의 넘겨받기 확인으로 본다).
// - DB를 다시 만드는 시험은 playwright.config.ts 의 workers 1 프로젝트(chromium-db)에서만 돈다. 그래도 두 작업자가 겹치면
//   조용히 깨지지 않게 ‘병렬 초기화 — 설정 확인’ 오류로 멈춘다(T-P1-13c 요구 2).
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { claimDb, releaseDb } from './db-claim';

const ROOT = resolve(__dirname, '../..');

function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).DATABASE_URL;
  if (!url) throw new Error('.env에 DATABASE_URL이 필요합니다.');
  return url;
}
const dbName = (url: string) => decodeURIComponent(new URL(url).pathname.slice(1));

// ── 점유 표시: 이 DB를 지금 어느 작업자(프로세스)가 쓰는지 — 원자적 게시 · 거두기는 ./db-claim.ts(TP113-06) ──
const lockPath = () => join(tmpdir(), `neodb-scenario-db-${dbName(databaseUrl())}.lock`);
export const claimScenarioDb = (file: string, waitMs = 15_000) => claimDb({ lockFile: lockPath(), file, waitMs, db: dbName(databaseUrl()) });
export const releaseScenarioDb = () => releaseDb(lockPath());

// ── 넘겨받기 기록: 이 DB를 마지막으로 쓴 파일과 그 파일의 종료 정리 단계(같은 실행 안에서만 비교) ──
interface Handoff { run: string; file: string; phase: 'started' | 'restored'; at: string }
const handoffPath = () => join(tmpdir(), `neodb-scenario-db-${dbName(databaseUrl())}.handoff.json`);
function readHandoff(): Handoff | null {
  try {
    return JSON.parse(readFileSync(handoffPath(), 'utf8')) as Handoff;
  } catch {
    return null;
  }
}
function writeHandoff(file: string, phase: Handoff['phase']): void {
  const run = process.env.NEODB_E2E_RUN;
  if (!run) return;
  writeFileSync(handoffPath(), JSON.stringify({ run, file: basename(file), phase, at: new Date().toISOString() } satisfies Handoff));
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

export interface HandoffCheck {
  /** 같은 실행의 앞 파일 — 없으면 이 실행의 첫 파일 */
  prev: Handoff | null;
  /** 이 파일이 초기화하기 전 DB */
  before: SeedState;
  /** 초기화 직후(시드) */
  seed: SeedState;
}
let handoff: HandoffCheck | null = null;

/** 시드와 다른 계정 요약(상태 · 임시 비밀번호 · 역할) — 실패 문구용 */
export function seedDiff(before: SeedState, seed: SeedState): string[] {
  const ids = [...new Set([...Object.keys(before.accounts), ...Object.keys(seed.accounts)])].sort();
  const out: string[] = [];
  for (const id of ids) {
    const a = before.accounts[id], b = seed.accounts[id];
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${id}: ${JSON.stringify(a ?? null)} ≠ 시드 ${JSON.stringify(b ?? null)}`);
  }
  return out;
}

// 시나리오 파일 맨 위에서 한 번 등록한다. 시작 · 끝 모두 DB를 다시 만든다(같은 DB를 쓰는 묶음은 workers 1 프로젝트에서 차례로).
export function resetScenarioBeforeAll(): void {
  test.beforeAll('시나리오 DB를 시드 TEMPLATE에서 복원', async ({}, info) => {
    await claimScenarioDb(info.file);
    const last = readHandoff();
    const prev = last && last.run === process.env.NEODB_E2E_RUN ? last : null;
    const before = await readSeedState(); // 이 파일의 초기화 전 — 앞 파일 afterAll 이 남긴 상태
    await resetDb();
    seedAtStart = await readSeedState();
    handoff = { prev, before, seed: seedAtStart };
    writeHandoff(info.file, 'started');
  });

  // TP113-03: 앞 파일의 afterAll 결과를 이 파일에서 따로 확인한다(앞 파일이 성공했든 중간에 실패했든).
  test('[TP113-03][T-P1-13c] 앞 시험 파일의 종료 정리(afterAll) 결과: 이 파일이 초기화하기 전 DB가 시드와 같다(계정 지문 · 상태 · 임시 비밀번호 · 역할)', async ({}, info) => {
    expect(handoff, 'beforeAll 이 넘겨받기 상태를 적지 않았다').not.toBeNull();
    const { prev, before, seed } = handoff!;
    if (!prev) {
      info.annotations.push({ type: '넘겨받기', description: '이 실행에서 이 DB를 쓴 앞 파일 없음(첫 파일 또는 단독 실행) — 비교하지 않음' });
      expect(process.env.NEODB_E2E_RUN, 'playwright.config.ts 가 실행 표시(NEODB_E2E_RUN)를 둔다').toBeTruthy();
      return;
    }
    info.annotations.push({ type: '넘겨받기', description: `앞 파일 ${prev.file} · 종료 정리 단계 ${prev.phase}` });
    const label = `앞 파일 ${prev.file}(종료 정리 단계 ${prev.phase})이 남긴 DB가 시드와 다르다 — ${seedDiff(before, seed).join(' / ') || '계정 요약은 같고 지문만 다름'}`;
    expect(before.fingerprint, label).toBe(seed.fingerprint);
    expect(before.accounts, label).toEqual(seed.accounts);
  });

  const failAt = process.env.NEODB_E2E_FAIL_AT;
  if (failAt) {
    let n = 0;
    test.afterEach('확인용 강제 실패(NEODB_E2E_FAIL_AT)', async ({}, info) => {
      const [name = '', at] = failAt.split(':');
      if (!basename(info.file).includes(name)) return;
      n += 1;
      if (n === Number(at)) throw new Error(`확인용 강제 실패: ${basename(info.file)} ${n}번째 시험 뒤(NEODB_E2E_FAIL_AT=${failAt}) — 관문 실행에는 쓰지 않는다`);
    });
  }

  test.afterAll('종료 정리 — 시드 계정 상태로 되돌림', async ({}, info) => {
    try {
      if (seedAtStart) {
        await restoreSeed();
        writeHandoff(info.file, 'restored');
      }
    } finally {
      releaseScenarioDb();
    }
  });
}
