// DB 안전 — 스파이크는 이 worktree에 배정된 DB의 스키마 spike_collab만 만들고 지운다.
// 확인: (1) `.env`가 가리키는 DB가 이 worktree의 배정 기록과 같을 때만 쓴다(다른 worktree DB · 개발 DB neodb 거부)
//       (2) DDL 전에 그 연결의 current_database()를 배정과 대조한다 — 대조할 이름은 DDL 함수가 배정 기록에서 직접 읽는다(호출자가 넘길 수 없다)
//       (3) 정리는 RESTRICT — 남의 것이 딸려 지워지지 않는다.
// 다른 DB에는 접속하지 않는다: '다른 DB' 사례는 판정 함수의 입력, 연결이 답하는 current_database() 값, 이 시험 프로세스가 읽는 배정 기록의 내용으로 만든다
// (배정 기록 파일 · .env는 건드리지 않는다 — 배정 기록은 모든 worktree가 함께 쓰는 파일이다).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import pg from 'pg';
import { assertAssignedDatabase, createSchema, dropSchema, makePool, schemaExists } from '../src/db.ts';
import { SCHEMA, WORKTREE_ROOT, assignment, registryKey, resolveAssignment } from '../src/env.ts';

// 가상 이름(모양만 — 접속하지 않는다)
const MINE = 'neodb_dev_t_p1_14_0123456789ab';
const OTHERS = 'neodb_dev_t_p1_02_ba9876543210'; // 다른 worktree에 배정된 DB 이름
const ROOT = path.resolve(os.tmpdir(), 'wt', 't-p1-14');
const OTHER_ROOT = path.resolve(os.tmpdir(), 'wt', 't-p1-02');

const env = (db: string) => `# 개발 기본값\nDATABASE_URL=postgres://neodb:pw@localhost:55432/${db}\nAPI_PORT=4433\n`;
const registry = (entries: Record<string, string>) =>
  JSON.stringify(Object.fromEntries(Object.entries(entries).map(([root, db]) => [registryKey(root), { name: `dev/${path.basename(root)}`, db, apiPort: 4433, webPort: 5433 }])));
const BOTH = registry({ [ROOT]: MINE, [OTHER_ROOT]: OTHERS });

describe('배정 판정(resolveAssignment) — .env의 DB = 이 worktree의 배정 기록', () => {
  test('.env의 DB가 이 worktree 배정 기록과 같으면 그 DB를 쓴다', () => {
    expect(resolveAssignment({ root: ROOT, envText: env(MINE), registryText: BOTH })).toEqual({ db: MINE, url: `postgres://neodb:pw@localhost:55432/${MINE}` });
  });

  test('.env가 다른 worktree의 DB(neodb_…)를 가리키면 거부한다 — 이름 앞머리만 보고 통과시키지 않는다', () => {
    expect(() => resolveAssignment({ root: ROOT, envText: env(OTHERS), registryText: BOTH })).toThrow(/배정/);
  });

  test('.env가 개발 DB(neodb)를 가리키면 거부한다', () => {
    expect(() => resolveAssignment({ root: ROOT, envText: env('neodb'), registryText: BOTH })).toThrow(/전용 DB가 아니다/);
    expect(() => resolveAssignment({ root: ROOT, envText: env('postgres'), registryText: BOTH })).toThrow(/전용 DB가 아니다/);
  });

  test('이 worktree의 배정 기록이 없으면(기록 파일 없음 · 이 경로 없음) 거부한다 — 이 worktree의 DB라는 근거가 없다', () => {
    expect(() => resolveAssignment({ root: ROOT, envText: env(MINE), registryText: null })).toThrow(/배정 기록/);
    expect(() => resolveAssignment({ root: ROOT, envText: env(MINE), registryText: registry({ [OTHER_ROOT]: OTHERS }) })).toThrow(/배정 기록/);
  });

  test('같은 DB가 다른 worktree에도 배정돼 있으면 거부한다', () => {
    expect(() => resolveAssignment({ root: ROOT, envText: env(MINE), registryText: registry({ [ROOT]: MINE, [OTHER_ROOT]: MINE }) })).toThrow(/다른 worktree/);
  });

  test('.env가 없거나 DATABASE_URL · DB 이름이 없으면 거부한다', () => {
    expect(() => resolveAssignment({ root: ROOT, envText: null, registryText: BOTH })).toThrow(/\.env/);
    expect(() => resolveAssignment({ root: ROOT, envText: 'API_PORT=4433\n', registryText: BOTH })).toThrow(/DATABASE_URL/);
    // DB 이름이 빠진 URL은 pg가 환경 변수(PGDATABASE)나 사용자 이름의 DB로 붙는다
    expect(() => resolveAssignment({ root: ROOT, envText: 'DATABASE_URL=postgres://neodb:pw@localhost:55432/\n', registryText: BOTH })).toThrow(/전용 DB가 아니다/);
  });

  test('실제 이 worktree: .env · 배정 기록(git 공용 디렉터리의 neodb-worktrees.json)이 같은 DB를 가리킨다', () => {
    const a = assignment();
    expect(a.db).toMatch(/^neodb_[a-z0-9_]+$/);
    expect(a.url.endsWith(`/${a.db}`)).toBe(true);
    expect(a.registryFile).toMatch(/neodb-worktrees\.json$/);
  });
});

describe('DDL 전 확인 · RESTRICT 정리', () => {
  let pool: pg.Pool;
  /** 이 worktree의 실제 배정(.env · 배정 기록) — 시험이 기록을 바꿔 읽게 하기 전에 읽어 둔다 */
  let real: ReturnType<typeof assignment>;
  const mine = (): string => real.db;
  const DDL = /^(DROP|CREATE|ALTER|TRUNCATE)/i;
  /** 호출자가 대조할 이름을 넘기려는 호출(둘째 인자) — 타입은 받지 않으므로 타입을 지우고 부른다 */
  type WithName = (target: pg.Pool, expectedDb: string) => Promise<void>;

  beforeAll(() => {
    real = assignment();
    pool = makePool(2);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(async () => {
    // 앞 시험이 실패해 스키마가 없어졌어도 다음 시험 · 다음 파일이 깨지지 않게
    if (!(await schemaExists(pool))) await createSchema(pool);
  });
  afterAll(async () => {
    await pool?.end();
  });

  /**
   * 이 시험 프로세스가 읽는 `.env` · 배정 기록의 내용을 바꾼다(null = 파일 없음). 파일은 건드리지 않는다.
   * 배정 판정(assignment)은 부를 때마다 두 파일을 다시 읽으므로, 그 뒤의 DDL 함수는 바뀐 내용으로 판정한다.
   */
  function recordReads(over: { env?: string | null; registry?: string | null }): void {
    const which = (file: unknown): 'env' | 'registry' | null => {
      const p = path.resolve(String(file));
      return p === path.resolve(real.envFile) ? 'env' : p === path.resolve(real.registryFile) ? 'registry' : null;
    };
    const exists = fs.existsSync.bind(fs);
    const read = fs.readFileSync.bind(fs) as (...a: unknown[]) => unknown;
    vi.spyOn(fs, 'existsSync').mockImplementation((file) => {
      const k = which(file);
      return k !== null && k in over ? over[k] !== null : exists(file);
    });
    vi.spyOn(fs, 'readFileSync').mockImplementation(((file: unknown, ...rest: unknown[]) => {
      const k = which(file);
      return k !== null && typeof over[k] === 'string' ? over[k] : read(file, ...rest);
    }) as never);
  }
  /** 이 worktree의 배정이 db라고 적힌 기록(.env도 같은 DB를 가리킨다 — 판정은 통과하고 대조 대상만 바뀐다) */
  const reassignedTo = (db: string) => ({ env: `DATABASE_URL=${real.url.slice(0, real.url.lastIndexOf('/') + 1)}${db}\n`, registry: registry({ [WORKTREE_ROOT]: db }) });

  /** current_database()에 name으로 답하는 연결 — 그 뒤에 온 문장을 모두 적는다(다른 DB에 붙지 않고 '다른 DB에 붙은 연결'을 만든다) */
  function connectionTo(name: string): { pool: pg.Pool; statements: string[] } {
    const statements: string[] = [];
    const query = async (sql: string) => {
      if (/current_database\(\)/i.test(sql)) return { rows: [{ db: name }], rowCount: 1 };
      statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      return { rows: [], rowCount: 0 };
    };
    const client = { query, release: () => undefined };
    return { pool: { query, connect: async () => client } as unknown as pg.Pool, statements };
  }

  test('연결이 다른 DB에 붙어 있으면(current_database() ≠ 배정) DDL을 한 줄도 보내지 않고 멈춘다 — 다른 worktree DB · neodb', async () => {
    for (const name of [OTHERS, 'neodb']) {
      for (const run of [dropSchema, createSchema]) {
        const c = connectionTo(name);
        const outcome = await run(c.pool).then(
          () => '실행됨',
          (e: Error) => e.message,
        );
        expect({ db: name, run: run.name, ddl: c.statements.filter((s) => DDL.test(s)), outcome }).toEqual({
          db: name,
          run: run.name,
          ddl: [],
          outcome: expect.stringContaining(`current_database() = ${name}`),
        });
      }
    }
  });

  test('호출자가 대조할 DB 이름을 넘겨도 쓰지 않는다 — 연결이 답하는 이름과 같은 값을 넘겨 대조를 통과시키려 해도 DDL을 한 줄도 보내지 않는다', async () => {
    for (const name of [OTHERS, 'neodb']) {
      for (const run of [dropSchema, createSchema]) {
        const c = connectionTo(name);
        const outcome = await (run as unknown as WithName)(c.pool, name).then(
          () => '실행됨',
          (e: Error) => e.message,
        );
        expect({ db: name, run: run.name, ddl: c.statements.filter((s) => DDL.test(s)), outcome }).toEqual({
          db: name,
          run: run.name,
          ddl: [],
          outcome: expect.stringContaining(`current_database() = ${name}, 배정 = ${mine()}`),
        });
      }
    }
    // 단독 확인 함수도 같다 — 넘긴 이름이 아니라 배정 기록과 대조한다
    const check = assertAssignedDatabase as unknown as (c: pg.Pool, expectedDb: string) => Promise<void>;
    await expect(check(connectionTo(OTHERS).pool, OTHERS)).rejects.toThrow(`current_database() = ${OTHERS}, 배정 = ${mine()}`);
    await expect(check(connectionTo(mine()).pool, OTHERS)).resolves.toBeUndefined();
  });

  test('배정 기록이 바뀌면 바뀐 기록과 대조한다 — 연결이 예전 DB에 붙어 있으면, 호출자가 그 예전 이름을 넘겨도 멈춘다', async () => {
    recordReads(reassignedTo(OTHERS));
    expect(assignment().db).toBe(OTHERS); // 자체 확인: 이 시험 프로세스가 읽는 배정이 바뀌었다
    for (const run of [dropSchema, createSchema]) {
      for (const args of [[], [mine()]] as string[][]) {
        const c = connectionTo(mine());
        const outcome = await (run as unknown as (target: pg.Pool, ...rest: string[]) => Promise<void>)(c.pool, ...args).then(
          () => '실행됨',
          (e: Error) => e.message,
        );
        expect({ run: run.name, args, ddl: c.statements.filter((s) => DDL.test(s)), outcome }).toEqual({
          run: run.name,
          args,
          ddl: [],
          outcome: expect.stringContaining(`current_database() = ${mine()}, 배정 = ${OTHERS}`),
        });
      }
    }
    // 바뀐 배정과 같은 DB에 붙은 연결이면 통과한다(대조가 기록을 따라간다는 대조군)
    const ok = connectionTo(OTHERS);
    await dropSchema(ok.pool);
    expect(ok.statements).toContain('BEGIN');
  });

  test('배정 기록을 읽지 못하면(기록 없음 · .env와 기록이 다름 · 개발 DB) 호출자가 이름을 넘겨도 DDL을 보내지 않는다', async () => {
    const cases: [string, Parameters<typeof recordReads>[0], RegExp][] = [
      ['배정 기록 파일 없음', { registry: null }, /배정 기록/],
      ['이 worktree가 기록에 없음', { registry: registry({ [OTHER_ROOT]: OTHERS }) }, /배정 기록/],
      ['.env의 DB와 기록의 배정이 다름', { registry: registry({ [WORKTREE_ROOT]: OTHERS }) }, /배정/],
      ['.env가 개발 DB를 가리킴', { env: 'DATABASE_URL=postgres://neodb:pw@localhost:55432/neodb\n' }, /전용 DB가 아니다/],
      ['.env 없음', { env: null }, /\.env/],
    ];
    for (const [name, over, why] of cases) {
      recordReads(over);
      for (const run of [dropSchema, createSchema]) {
        // 연결은 호출자가 넘긴 이름으로 답한다 — 호출자 값만 대조하면 통과해 버리는 조합
        const c = connectionTo(mine());
        const outcome = await (run as unknown as WithName)(c.pool, mine()).then(
          () => '실행됨',
          (e: Error) => e.message,
        );
        expect({ name, run: run.name, ddl: c.statements.filter((s) => DDL.test(s)), outcome }).toEqual({ name, run: run.name, ddl: [], outcome: expect.stringMatching(why) });
      }
      vi.restoreAllMocks();
    }
  });

  test('실제 연결: 배정 기록이 다른 DB를 가리키면(대조 불일치) 스키마 · 표 · 행을 건드리지 않고 멈춘다', async () => {
    const token = `guard_${process.pid}`;
    await pool.query(`INSERT INTO ${SCHEMA}.sessions (token, user_id, expires_at) VALUES ($1, 'guard', now())`, [token]);
    try {
      recordReads(reassignedTo(OTHERS));
      await expect(dropSchema(pool)).rejects.toThrow(`current_database() = ${mine()}, 배정 = ${OTHERS}`);
      await expect(createSchema(pool)).rejects.toThrow(`current_database() = ${mine()}, 배정 = ${OTHERS}`);
      vi.restoreAllMocks();
      recordReads({ env: 'DATABASE_URL=postgres://neodb:pw@localhost:55432/neodb\n' });
      await expect(dropSchema(pool)).rejects.toThrow(/전용 DB가 아니다/);
      await expect(createSchema(pool)).rejects.toThrow(/전용 DB가 아니다/);
      vi.restoreAllMocks();
      expect(await schemaExists(pool)).toBe(true);
      expect((await pool.query(`SELECT 1 FROM ${SCHEMA}.sessions WHERE token = $1`, [token])).rowCount).toBe(1);
      expect((await pool.query('SELECT current_database() AS db')).rows[0].db).toBe(mine());
    } finally {
      vi.restoreAllMocks();
      await pool.query(`DELETE FROM ${SCHEMA}.sessions WHERE token = $1`, [token]).catch(() => undefined);
    }
  });

  test('다른 스키마의 개체가 기대고 있으면 정리를 멈춘다(RESTRICT) — CASCADE처럼 남의 개체를 같이 지우지 않는다', async () => {
    // 다른 세션의 임시 뷰(pg_temp_n 스키마)가 스파이크 표에 기댄다. 영구 개체는 어느 스키마에도 만들지 않는다.
    const other = await pool.connect();
    try {
      await other.query(`CREATE TEMP VIEW spike_guard_view AS SELECT token FROM ${SCHEMA}.sessions`);
      await expect(dropSchema(pool)).rejects.toThrow(/기대는 개체|depends? on/);
      expect(await schemaExists(pool)).toBe(true);
      // 전용 표는 하나도 지워지지 않았고(한 트랜잭션 — 중간에 멈추면 모두 되돌린다), 남의 뷰도 살아 있다
      const tables = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY 1`, [SCHEMA]);
      expect(tables.rows.map((r) => r.table_name)).toEqual(['access', 'doc_state', 'sessions', 'ydoc_checkpoints', 'ydoc_updates']);
      expect((await other.query('SELECT count(*)::int AS n FROM spike_guard_view')).rows[0].n).toBeGreaterThanOrEqual(0);
    } finally {
      await other.query('DROP VIEW IF EXISTS spike_guard_view').catch(() => undefined);
      other.release();
    }
  });

  test('스파이크가 만들지 않은 개체가 스키마 안에 있으면 정리를 멈춘다 — 모르는 것은 지우지 않는다', async () => {
    await pool.query(`CREATE TABLE ${SCHEMA}.not_ours (id int)`);
    try {
      await expect(dropSchema(pool)).rejects.toThrow(/not_ours|기대는 개체|남아/);
      expect(await schemaExists(pool)).toBe(true);
      expect((await pool.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = $1`, [SCHEMA])).rows[0].n).toBe(6);
    } finally {
      if (await schemaExists(pool)) await pool.query(`DROP TABLE IF EXISTS ${SCHEMA}.not_ours`);
    }
  });
});
