// 내구 저장 = worktree 전용 DB의 별도 스키마 spike_collab. 스파이크가 만들고 시험 끝에 지운다.
// 표는 설계 §13.1 표(model.ydoc_updates · ydoc_checkpoints)와 버전 상태(고정 · review)를 흉내 낸다.
import pg from 'pg';
import { SCHEMA, assignment, databaseUrl } from './env.ts';

// seq는 bigint — 스파이크 범위(2^53 미만)에서는 숫자로 읽는다.
pg.types.setTypeParser(20, (v: string) => Number(v));

export function makePool(max = 4): pg.Pool {
  // lock_timeout: 고정 커밋이 잠금에 막히면 기다리지 않고 실패 → 고정 해제(§13.1-3) 경로를 실제 DB 오류로 시험한다.
  return new pg.Pool({ connectionString: databaseUrl(), max, options: '-c lock_timeout=1500' });
}

/** 스파이크가 만드는 개체 전부 — 정리할 때 이것만 하나씩 지운다 */
export const SPIKE_TABLES = ['ydoc_updates', 'ydoc_checkpoints', 'doc_state', 'sessions', 'access'] as const;

type Conn = Pick<pg.PoolClient, 'query'>;

/**
 * 이 연결이 붙은 DB가 이 worktree에 배정된 DB인지 확인한다. 다르면 던진다 — DDL · 쓰기 전에 부른다.
 * .env에서 만든 연결이라도 붙은 곳은 직접 물어 본다(URL에 DB 이름이 없으면 PGDATABASE로 붙는 것처럼, 주소와 실제가 다를 수 있다).
 * 대조할 이름은 **여기서** 배정 기록(.env · neodb-worktrees.json)을 읽어 정한다 — 호출자가 넘길 수 없다(넘겨도 쓰지 않는다).
 * 배정을 판정하지 못하면(기록 없음 · .env와 다름 · worktree 전용 DB가 아님) 연결에 묻기도 전에 던진다.
 */
export async function assertAssignedDatabase(c: Conn): Promise<void> {
  const assigned = assignment().db;
  const r = await c.query('SELECT current_database() AS db');
  const actual: unknown = r.rows[0]?.db;
  if (actual !== assigned) throw new Error(`이 연결은 이 worktree에 배정된 DB가 아니다: current_database() = ${String(actual)}, 배정 = ${assigned} — 아무것도 바꾸지 않았다`);
}

/** DDL 묶음: 한 연결 · 한 트랜잭션에서 먼저 DB를 확인하고(배정 기록과 대조) 실행한다. 중간에 멈추면 모두 되돌린다. */
async function ddl(pool: pg.Pool, run: (c: Conn) => Promise<void>): Promise<void> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await assertAssignedDatabase(c);
    await run(c);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/**
 * 정리 — 스파이크가 만든 표를 하나씩 지운 뒤 빈 스키마를 지운다. 모두 RESTRICT:
 * 다른 스키마의 개체가 기대고 있거나 스파이크가 만들지 않은 개체가 스키마 안에 있으면 멈추고 아무것도 지우지 않는다(CASCADE를 쓰지 않는다).
 */
export async function dropSchema(pool: pg.Pool): Promise<void> {
  await ddl(pool, async (c) => {
    const exists = await c.query('SELECT 1 FROM information_schema.schemata WHERE schema_name = $1', [SCHEMA]);
    if (exists.rowCount !== 1) return;
    try {
      for (const t of SPIKE_TABLES) await c.query(`DROP TABLE IF EXISTS ${SCHEMA}.${t} RESTRICT`);
      await c.query(`DROP SCHEMA ${SCHEMA} RESTRICT`);
    } catch (e) {
      const pgErr = e as { code?: string; message: string; detail?: string };
      // 2BP01 = dependent_objects_still_exist
      if (pgErr.code === '2BP01') throw new Error(`스키마 ${SCHEMA}에 기대는 개체(또는 스파이크가 만들지 않은 개체)가 남아 있어 정리를 멈췄다 — 아무것도 지우지 않았다: ${pgErr.message} / ${pgErr.detail ?? ''}`);
      throw e;
    }
  });
}

export async function createSchema(pool: pg.Pool): Promise<void> {
  await dropSchema(pool);
  await ddl(pool, async (c) => {
    await c.query(`
    CREATE SCHEMA ${SCHEMA};
    -- 모든 갱신: 문서(업무 영역 · 버전)마다 증가 순번. PK가 순번 중복(쓰기 주인 둘)을 막는다.
    CREATE TABLE ${SCHEMA}.ydoc_updates (
      doc text NOT NULL, seq bigint NOT NULL, user_id text, at timestamptz NOT NULL DEFAULT now(), update bytea NOT NULL,
      PRIMARY KEY (doc, seq)
    );
    -- 체크포인트: periodic(재시작 재생용) · submit(제출 고정). state는 정확히 seq까지의 상태.
    CREATE TABLE ${SCHEMA}.ydoc_checkpoints (
      doc text NOT NULL, seq bigint NOT NULL, kind text NOT NULL CHECK (kind IN ('periodic','submit')),
      at timestamptz NOT NULL DEFAULT now(), state bytea NOT NULL, schema_ver int NOT NULL,
      PRIMARY KEY (doc, seq, kind)
    );
    -- 버전 상태: edit → pinned(고정, 검증 중) → review(결재 중). 고정은 이 행으로 복구된다(재시작 안전).
    CREATE TABLE ${SCHEMA}.doc_state (
      doc text PRIMARY KEY,
      status text NOT NULL DEFAULT 'edit' CHECK (status IN ('edit','pinned','review')),
      pin_seq bigint, pin_hash text, pin_key text, pinned_at timestamptz,
      applicant text, approvers text[] NOT NULL DEFAULT '{}'
    );
    -- 세션 흉내(iam): 유효 · 만료 · 회수
    CREATE TABLE ${SCHEMA}.sessions (
      token text PRIMARY KEY, user_id text NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz
    );
    -- 열람 범위 흉내: 행 없음 = 볼 수 없음, view = 조회, edit = 편집
    CREATE TABLE ${SCHEMA}.access (
      user_id text NOT NULL, doc text NOT NULL, scope text NOT NULL CHECK (scope IN ('view','edit')),
      PRIMARY KEY (user_id, doc)
    );
  `);
  });
}

export async function schemaExists(pool: pg.Pool): Promise<boolean> {
  const r = await pool.query(`SELECT 1 FROM information_schema.schemata WHERE schema_name = $1`, [SCHEMA]);
  return r.rowCount === 1;
}
