// DB 안전 — 스파이크는 이 worktree에 배정된 DB의 스키마 spike_collab만 만들고 지운다.
// 확인: (1) `.env`가 가리키는 DB가 이 worktree의 배정 기록과 같을 때만 쓴다(다른 worktree DB · 개발 DB neodb 거부)
//       (2) DDL 전에 그 연결의 current_database()를 배정과 대조한다 (3) 정리는 RESTRICT — 남의 것이 딸려 지워지지 않는다.
// 다른 DB에는 접속하지 않는다: '다른 DB' 사례는 판정 함수의 입력과, 연결이 답하는 current_database() 값으로 만든다.
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import path from 'node:path';
import os from 'node:os';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import pg from 'pg';
import { createSchema, dropSchema, makePool, schemaExists } from '../src/db.ts';
import { SCHEMA, assignment, registryKey, resolveAssignment } from '../src/env.ts';

const MINE = 'neodb_jake0415_t_p1_14_d2dc23767be4';
const OTHERS = 'neodb_jake0415_t_p1_02_4716a28a0dd5'; // 다른 worktree에 배정된 DB 이름(모양만 — 접속하지 않는다)
const ROOT = path.resolve(os.tmpdir(), 'wt', 't-p1-14');
const OTHER_ROOT = path.resolve(os.tmpdir(), 'wt', 't-p1-02');

const env = (db: string) => `# 개발 기본값\nDATABASE_URL=postgres://neodb:pw@localhost:55432/${db}\nAPI_PORT=4433\n`;
const registry = (entries: Record<string, string>) =>
  JSON.stringify(Object.fromEntries(Object.entries(entries).map(([root, db]) => [registryKey(root), { name: `Jake0415/${path.basename(root)}`, db, apiPort: 4433, webPort: 5433 }])));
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
  const mine = (): string => assignment().db;

  beforeAll(() => {
    pool = makePool(2);
  });
  beforeEach(async () => {
    // 앞 시험이 실패해 스키마가 없어졌어도 다음 시험 · 다음 파일이 깨지지 않게
    if (!(await schemaExists(pool))) await createSchema(pool);
  });
  afterAll(async () => {
    await pool?.end();
  });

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
        expect({ db: name, run: run.name, ddl: c.statements.filter((s) => /^(DROP|CREATE|ALTER|TRUNCATE)/i.test(s)), outcome }).toEqual({
          db: name,
          run: run.name,
          ddl: [],
          outcome: expect.stringContaining(`current_database() = ${name}`),
        });
      }
    }
  });

  test('실제 연결: 배정이 다른 DB를 가리키면(대조 불일치) 스키마 · 표 · 행을 건드리지 않고 멈춘다', async () => {
    const token = `guard_${process.pid}`;
    await pool.query(`INSERT INTO ${SCHEMA}.sessions (token, user_id, expires_at) VALUES ($1, 'guard', now())`, [token]);
    try {
      await expect(dropSchema(pool, OTHERS)).rejects.toThrow(/current_database\(\)/);
      await expect(createSchema(pool, 'neodb')).rejects.toThrow(/current_database\(\)/);
      expect(await schemaExists(pool)).toBe(true);
      expect((await pool.query(`SELECT 1 FROM ${SCHEMA}.sessions WHERE token = $1`, [token])).rowCount).toBe(1);
      expect((await pool.query('SELECT current_database() AS db')).rows[0].db).toBe(mine());
    } finally {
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
