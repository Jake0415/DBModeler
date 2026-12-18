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
// - F-803(T-P2-G6F40): 시작 · 종료 훅 시간 제한을 실측 근거로 따로 둔다(RESET_HOOK_TIMEOUT_MS). 시작 훅이 시간 초과돼도 종료 정리는 그 초기화가
//   끝날 때까지 잠금을 쥐고, 도중에 끊긴 초기화는 한 번 다시 만든다. 회귀 시험: ./scenario-db-restart.spec.ts(작업 프로세스 재시작 재현).
//   수정 1(TPG6F40-01): 시작 지문이 있으면 시험 본문 실행 여부와 상관없이 종료 정리가 되돌리고 확인한다(다른 준비 훅이 DB 를 바꾸고 실패한 경우).
//   다시 만든 경로는 잠금을 풀기 전에 TEMPLATE(<DB>_tpl) 지문과 비교한다.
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
// 선택 시드 흔적(T-P5-952 수정 2 · TP5952-RR1-01): 시험 중에만 넣는 선택 시드 legacy 의 시스템(@neodb/db LEGACY_FIXTURE.system) — 복원 없이 남으면
// 종료 정리 · 실행 끝 확인(TEMPLATE 과 비교)이 지문 차이로 드러낸다. 기본 TEMPLATE 에는 없다.
export const LEGACY_FP_SYSTEM = 'LEGACY';
const FINGERPRINT_SQL = `
  SELECT md5(coalesce(string_agg(x, '|' ORDER BY x), '')) AS fp FROM (
    SELECT 'u' || CASE WHEN u.id = '${TEMP_PW_FP_ID}' THEN (row_to_json(u)::jsonb - 'pw_temp_until')::text ELSE row_to_json(u)::text END FROM iam.users u
    UNION ALL SELECT 'r' || row_to_json(r)::text FROM iam.user_roles r
    UNION ALL SELECT 's' || row_to_json(s)::text FROM iam.user_systems s
    UNION ALL SELECT 'x' || code FROM catalog.systems WHERE code = '${LEGACY_FP_SYSTEM}'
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
/** 이 파일의 시작 훅이 잡은 초기화 잠금 — 시험 중 DB 를 바꾸는 준비 명령(선택 시드 legacy 등)을 그 잠금의 run 으로 돌릴 때(TP5952-RR1-01) */
export const scenarioLock = (): DbLock => heldLock();

/** 시드 상태로 되돌리고(TEMPLATE에서 다시 만들기) 시작 때 지문과 같은지 확인한다 — 다르면 던진다. 종료 정리와 시나리오 본문이 같이 쓴다. */
export async function restoreSeed(): Promise<SeedState> {
  const l = heldLock();
  await resetTracked(l);
  const now = await readSeedUnder(l, targetUrl(), hookOpts.read);
  assertSeed('시드로 되돌린 뒤', now, seedState());
  return now;
}

// F-803(T-P2-G6F40): 초기화 훅 시간 제한 — 시험 시간 제한(기본 30초)과 따로 둔다.
// 근거(2026-12-10 실측, 개발 Postgres 18 · DB 176개 · 8.6GB, 여러 worktree 가 동시에 초기화): scripts/e2e-db-reset.mjs 한 번 17.8 · 32.5 · 39.6초 —
//   DROP DATABASE … WITH (FORCE) 단계만 26초(체크포인트 대기 — CHECKPOINT 한 번 9 ~ 11초), TEMPLATE 복제 7초. 시작 훅은 잠금 대기(acquireDbLock 최대 15초)
//   + 초기화 + 지문 읽기라 30초를 자주 넘겼다 → 시간 초과 · 그 파일 나머지 시험 did not run(G6F34 — dictionary-g6b09 66건).
//   실측 최대(40초) + 잠금 대기의 약 3배로 잡는다 — 넘으면 그대로 시간 초과 실패(판정은 그대로).
export const RESET_HOOK_TIMEOUT_MS = 180_000;

export interface ScenarioHookOptions {
  /** 대상 DB 주소(기본 = 이 체크아웃의 시나리오 DB) — 회귀 시험은 시험용 이름을 쓴다 */
  url?: string;
  /** 대체 초기화 명령(기본 = scripts/e2e-db-reset.mjs) — 회귀 시험용 */
  reset?: Pick<ResetOptions, 'cmd' | 'args'>;
  /** 대체 지문 읽기(기본 = readSeedState) — 회귀 시험용 */
  read?: (url: string) => Promise<SeedState>;
  /** 대체 TEMPLATE 지문 읽기(기본 = 같은 서버 <DB>_tpl 을 readSeedState) — 시작 지문 없이 다시 만든 DB 를 비교할 기준. 회귀 시험용 */
  readTemplate?: (url: string) => Promise<SeedState>;
  /** 시작 훅 시간 제한(기본 RESET_HOOK_TIMEOUT_MS). 종료 정리는 그 세 배(실행 중인 시작 초기화를 기다린 뒤 자기 초기화 + 지문 확인). */
  timeoutMs?: number;
  /** 종료 정리가 DB를 건드리기(되돌리기 · 다시 만들기) 전에 **반드시 성공해야 하는 일** — 예: 이 파일이 띄운 worker가 모두 끝난 것 확인(TP4008-R2a).
   *  던지면 DB를 되돌리지 않고 그 이유로 종료 정리를 실패시킨다(살아 있는 프로세스 옆에서 DB를 되돌리지 않는다). 넘긴 파일에만 적용된다. */
  beforeRestore?: () => Promise<void>;
}
let hookOpts: ScenarioHookOptions = {};
const targetUrl = () => hookOpts.url ?? databaseUrl();
/** 시작 훅이 돌리는 일(잠금 · 초기화 · 지문) — 시간 초과로 Playwright 가 기다리기를 멈춰도 계속 돈다. 종료 정리는 이것이 끝난 뒤에 잠금을 푼다. */
let startWork: Promise<void> | null = null;
/** 마지막 초기화가 끝까지 돌았는지 — 도중 실패 · 시간 초과면 DB 가 지워진 채(3D000)일 수 있다 */
let dbWhole = true;

/** 시작 지문 없이 다시 만든 DB 확인(TPG6F40-01) — 잠금 아래에서 TEMPLATE 지문과 지금 DB 지문을 비교한다(다르면 던짐) */
async function assertMatchesTemplate(l: DbLock): Promise<void> {
  const url = targetUrl();
  await l.assertHeld('TEMPLATE 지문 읽기');
  const tpl = await (hookOpts.readTemplate ?? ((u: string) => readSeedState(urlForDb(u, `${dbName(u)}_tpl`))))(url);
  assertSeed('종료 정리(다시 만든 DB) — TEMPLATE 과 비교', await readSeedUnder(l, url, hookOpts.read), tpl);
}

/** 잠금 아래 초기화 — 끝까지 돌았는지 dbWhole 에 적는다. 실제 초기화(대체 명령 없음)면 API 회수 표가 복원된 DB 를 다시 읽을 때까지 기다린다(T-P6-G6R3) */
async function resetTracked(l: DbLock): Promise<void> {
  dbWhole = false;
  await resetDbUnder(l, { url: targetUrl(), ...hookOpts.reset });
  dbWhole = true;
  if (!hookOpts.reset) await waitSessRevResync(targetUrl());
}

/** API 회수 알림 수신 연결의 접속 이름(apps/api/src/common/sess-rev.listener.ts SESS_REV_APP_NAME — 명시 이름이라 PGAPPNAME 이 덮지 않는다) */
export const SESS_REV_APP_NAME = 'neodb-api:sess-rev';
/**
 * 복원 뒤 기다리는 상한 — 수신 연결 다시 붙기 백오프 상한 5초(sess-rev.listener.ts DEFAULTS.retryMaxMs) + 연결 상한 10초(connectTimeoutMs)
 * + 다시 읽기 질의 상한 5초(queryTimeoutMs) = 20초에 여유를 더한다. 넘으면 분명한 오류로 실패한다(다음 시험이 옛 회수 표로 401 을 받지 않게).
 */
export const SESS_REV_RESYNC_MS = 30_000;

/** 확인 하나에 남은 시간 · 중단 신호 — 남은 시간이 지나면 signal 이 중단되고 기다림은 그 확인을 밝혀 실패한다(TP6G6R3-01) */
export interface SessRevProbe {
  /** 대상 DB 에 붙은 API 수신 연결 수(pg_stat_activity — 복원으로 새로 만든 DB 라 여기 있는 연결은 모두 복원 뒤에 붙었다) */
  listeners(url: string, signal: AbortSignal, ms: number): Promise<number>;
  /** API /readyz 의 sessRev 상태 — API 가 없으면(연결 거부) null, 그 밖의 실패는 'unknown' */
  ready(signal: AbortSignal, ms: number): Promise<string | null>;
}

const apiOrigin = (): string => {
  const port = process.env.API_PORT ?? (() => { try { return parseEnv(readFileSync(join(ROOT, '.env'), 'utf8')).API_PORT; } catch { return undefined; } })();
  return `http://localhost:${Number(port || 4310)}`;
};

const realProbe: SessRevProbe = {
  async listeners(url, signal, ms) {
    // 연결 · 질의 각각 남은 시간으로 끊고, 중단 신호면 연결을 닫아 멈춘 연결 · 질의를 끝낸다
    const t = Math.max(1, Math.ceil(ms));
    const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: t, query_timeout: t });
    const stop = () => void c.end().catch(() => {});
    signal.addEventListener('abort', stop, { once: true });
    try {
      await c.connect();
      const r = await c.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where datname = current_database() and application_name = $1', [SESS_REV_APP_NAME]);
      return r.rows[0].n;
    } finally {
      signal.removeEventListener('abort', stop);
      await c.end().catch(() => {});
    }
  },
  async ready(signal) {
    try {
      const r = await fetch(`${apiOrigin()}/readyz`, { signal });
      if (!r.ok) return 'unknown';
      return String(((await r.json()) as { sessRev?: unknown }).sessRev ?? 'unknown');
    } catch (e) {
      const code = (e as { cause?: { code?: string } }).cause?.code;
      return code === 'ECONNREFUSED' ? null : 'unknown';
    }
  },
};

/**
 * DB 복원(DROP … WITH (FORCE) → TEMPLATE 복제) 뒤 API 회수 표가 **복원된 DB** 를 다시 읽을 때까지 기다린다(T-P6-G6R3 — G6 1회차 401 SESSION_REVOKED).
 * 복원은 DB 의 sess_rev 를 시드 값으로 되돌리지만 API 메모리 표에는 앞 파일이 올린 rev 가 남는다. 수신 연결이 다시 붙어 다시 읽기(resync —
 * 표를 DB 값으로 낮춤)를 끝내기 전에 로그인하면 두 번째 요청부터 옛 값으로 빠른 거부된다(설계상 허용 — sess-rev.listener.ts 상태 표 S).
 * 끝난 판정(순서대로): ① 복원된 DB 에 수신 연결이 붙어 있다 — 수신기는 앞 연결을 정리(상태 reconnecting)한 뒤에만 새로 붙는다
 *   ② 그 뒤 읽은 readyz 가 listening — listening 은 새 연결에서 LISTEN · 다시 읽기를 끝낸 뒤에만 된다. 둘 다면 표 = 복원된 DB.
 * API 가 떠 있지 않으면(연결 거부) 기다릴 표가 없다 — 'no-api'.
 */
export async function waitSessRevResync(url: string, o: { probe?: SessRevProbe; timeoutMs?: number; pollMs?: number } = {}): Promise<'synced' | 'no-api'> {
  const probe = o.probe ?? realProbe, timeoutMs = o.timeoutMs ?? SESS_REV_RESYNC_MS, pollMs = o.pollMs ?? 200;
  const deadline = Date.now() + timeoutMs;
  let last = '아직 확인 전';
  /** waiting = 상한에서 끊긴 확인(없으면 확인은 다 돌았고 판정만 안 맞음) */
  const fail = (waiting?: string): Error =>
    new Error(`DB 복원 뒤 API 회수 표 다시 읽기를 ${timeoutMs}ms 안에 확인하지 못했습니다(${waiting ? `기다리던 것: ${waiting} · ` : ''}마지막: ${last}) — API 가 이 DB(${dbName(url)})에 붙어 있는지 확인하세요`);
  /** 확인 하나를 남은 시간 안에서만 기다린다 — 넘으면 중단 신호를 보내고 무엇을 기다렸는지 밝혀 던진다(TP6G6R3-01: 멈춘 확인이 Playwright 훅 시간 초과로 번지지 않게) */
  const within = async <T>(what: string, run: (signal: AbortSignal, ms: number) => Promise<T>): Promise<T> => {
    const ms = deadline - Date.now();
    if (ms <= 0) throw fail(); // 앞 확인 · 쉼에서 상한이 지났다 — 끊긴 확인은 없다
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        ac.abort();
        reject(fail(`${what} — 응답 없음`));
      }, ms);
    });
    const work = run(ac.signal, ms);
    work.catch(() => {}); // 상한에서 끊긴 뒤의 실패는 버린다(위 fail 이 보고)
    try {
      return await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
  };
  for (;;) {
    let n = 0, err = '';
    try {
      n = await within('복원된 DB 의 pg_stat_activity 수신 연결 읽기', (s, ms) => probe.listeners(url, s, ms));
    } catch (e) {
      if (Date.now() >= deadline) throw e;
      err = ` · pg_stat_activity 읽기 실패: ${e instanceof Error ? e.message : String(e)}`;
    }
    const state = await within('API /readyz 응답', (s, ms) => probe.ready(s, ms));
    if (state === null) return 'no-api';
    last = `복원된 DB 의 수신 연결 ${n}개 · readyz sessRev=${state}${err}`;
    // 성공도 상한 안에서만 — 상한 뒤에 본 listening 은 그 사이 다시 바뀌었을 수 있다
    if (Date.now() > deadline) throw fail('상한 안에 확인을 끝내기');
    if (n > 0 && state === 'listening') return 'synced';
    if (Date.now() + pollMs >= deadline) throw fail();
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

// 시나리오 파일 맨 위에서 한 번 등록한다. 시작 · 끝 모두 DB를 다시 만든다(같은 DB를 쓰는 묶음은 workers 1 프로젝트에서 차례로).
// F-803: 앞 시험이 실패하면 Playwright 는 그 작업 프로세스의 종료 정리(afterAll)가 끝난 뒤 새 프로세스를 띄워 이 파일의 나머지를 돌린다 —
//   새 프로세스는 시작 훅에서 잠금을 다시 잡고 · 초기화를 끝내고 · 시드 지문을 읽은 뒤에만 시험을 시작한다(시간 제한은 위 근거).
export function resetScenarioBeforeAll(opts: ScenarioHookOptions = {}): void {
  hookOpts = opts;
  const timeoutMs = opts.timeoutMs ?? RESET_HOOK_TIMEOUT_MS;
  test.beforeAll('시나리오 DB를 시드 TEMPLATE에서 복원', async ({}, info) => {
    info.setTimeout(timeoutMs);
    seedAtStart = null;
    const work = (async () => {
      const url = targetUrl();
      lock ??= await acquireDbLock({ url, db: dbName(url), owner: basename(info.file) });
      await resetTracked(lock);
      seedAtStart = await readSeedUnder(lock, url, hookOpts.read);
    })();
    startWork = work.catch(() => {}); // 오류는 아래 await 가 보고한다 — 종료 정리는 끝나기만 기다린다
    await work;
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

  test.afterAll('종료 정리 — 시드 계정 상태로 되돌리고 스스로 확인', async ({}, info) => {
    // 실행 중인 시작 초기화를 기다린 뒤 자기 초기화 + 지문 확인 — 그래서 시작 훅의 세 배
    info.setTimeout(timeoutMs * 3);
    try {
      // F-803: 시작 훅이 시간 초과로 끝났어도 그 초기화는 아직 돈다 — 끝나기 전에 잠금을 풀면 자식 명령이 끊겨(잠금 유실) DB 가 반쯤 지워진 채(3D000) 남는다
      await startWork;
      startWork = null;
      // DB를 건드리기 전 관문(넘긴 파일만) — 실패면 되돌리지 않고 분명한 오류로 끝난다(TP4008-R2a 수정 4: 별도 afterAll의 실패는 다음 afterAll을 막지 못한다)
      if (hookOpts.beforeRestore) {
        try {
          await hookOpts.beforeRestore();
        } catch (e) {
          throw new Error(`종료 정리 중단 — DB를 되돌리기 전 확인(beforeRestore)이 실패해 DB를 되돌리지 않았습니다: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
        }
      }
      if (!lock) return; // 잠금도 못 잡았다 — DB 를 건드리지 않았다(그 오류는 시작 훅이 보고)
      if (!seedAtStart) {
        // 시작 지문이 없다(초기화 · 지문 읽기 실패) — 다른 준비 훅 · 시험은 돌지 않았다. 초기화가 도중에 끊겼으면 다시 만들고,
        // 잠금을 풀기 전에 TEMPLATE 지문과 비교한다(TPG6F40-01 — 다음 파일 · 실행 끝이 시드에서 시작하게).
        if (!dbWhole) {
          await resetTracked(lock);
          await assertMatchesTemplate(lock);
        }
        return;
      }
      // TPG6F40-01: 시작 지문이 있으면 시험 본문이 돌았는지와 상관없이 되돌리고 확인한다 — 시드 초기화 뒤 다른 준비 훅(beforeAll)이
      // DB 를 바꾸고 실패하면 시험은 하나도 돌지 않지만 DB 는 더럽혀져 있다.
      await restoreSeed();
      // 되돌림과 따로: 이 파일이 다음 파일 · 실행 끝에 넘기는 DB 가 시드와 같은지 스스로 본다(다르면 afterAll 실패)
      assertSeed('종료 정리(afterAll) 뒤 DB', await readSeedUnder(heldLock(), targetUrl(), hookOpts.read), seedAtStart);
    } finally {
      const l = lock;
      lock = null;
      await l?.release();
    }
  });
}
