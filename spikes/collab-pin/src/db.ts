// 내구 저장 = worktree 전용 DB의 별도 스키마 spike_collab. 스파이크가 만들고 시험 끝에 지운다.
// 표는 설계 §13.1 표(model.ydoc_updates · ydoc_checkpoints)와 버전 상태(고정 · review)를 흉내 낸다.
import pg from 'pg';
import { SCHEMA, databaseUrl } from './env.ts';

// seq는 bigint — 스파이크 범위(2^53 미만)에서는 숫자로 읽는다.
pg.types.setTypeParser(20, (v: string) => Number(v));

export function makePool(max = 4): pg.Pool {
  // lock_timeout: 고정 커밋이 잠금에 막히면 기다리지 않고 실패 → 고정 해제(§13.1-3) 경로를 실제 DB 오류로 시험한다.
  return new pg.Pool({ connectionString: databaseUrl(), max, options: '-c lock_timeout=1500' });
}

export async function dropSchema(pool: pg.Pool): Promise<void> {
  await pool.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
}

export async function createSchema(pool: pg.Pool): Promise<void> {
  await dropSchema(pool);
  await pool.query(`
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
}

export async function schemaExists(pool: pg.Pool): Promise<boolean> {
  const r = await pool.query(`SELECT 1 FROM information_schema.schemata WHERE schema_name = $1`, [SCHEMA]);
  return r.rowCount === 1;
}
