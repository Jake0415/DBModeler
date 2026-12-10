import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P3-004 수정 3(TP3004-R2-01) 마이그레이션 0026 — 결정 행(approve · reject)의 처리 id(op_id)는 문서마다 한 번.
// 0025까지 쓰던 DB를 올려도 기존 행은 그대로(지우는 변경 없음 — 부분 유일 색인 하나만 추가). 서버는 위반(23505 doc_history_op_uq)을 409 CONFLICT_STATE · OP_ID_USED로 낸다(T-P3-005).
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

function upTo(n: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-00${n}-`));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > n)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= n);
  writeFileSync(journalFile, JSON.stringify(j));
  return dir;
}

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

describe('0025 → 0026 결정 행 처리 id 한 번', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  const hist = (doc: string, act: string, op: string | null, who = 'tmulti', step = 'da') =>
    app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, items, op_id) values ($1, $2, $3, $4, $5, $6)`, [
      doc, step, act, who, act === 'reject_items' ? ['i1'] : [], op,
    ]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo(25);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    for (const d of ['D-OP1', 'D-OP2']) {
      await app.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ($1, 'dict', '{da,final}', 'tmod', $2, '시험')`, [d, `dict:${d}`]);
    }
    // 0025 기간 이력 — 같은 처리(반려 표시 + 승인), 같은 처리 id의 반려 표시 여러 줄, 다른 문서의 같은 처리 id, 처리 id 없는 결정 여러 줄. 0026 색인을 어기지 않는다.
    for (const [doc, act, op] of [
      ['D-OP1', 'reject_items', P1], ['D-OP1', 'reject_items', P1], ['D-OP1', 'approve', P1], ['D-OP1', 'undo', null],
      ['D-OP1', 'approve', null], ['D-OP1', 'reject', null], ['D-OP2', 'approve', P1],
    ] as const) expect(await pgErr(hist(doc, act, op))).toBe('ok');
    await migrate(owner.db, { migrationsFolder: migrations });
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-approvals-131] 올린 뒤 기존 행은 그대로', async () => {
    const r = await app.pool.query<{ n: string }>(`select count(*) n from appr.doc_history where doc_id in ('D-OP1', 'D-OP2')`);
    expect(Number(r.rows[0]!.n)).toBe(7);
  });

  it('[BH-approvals-131] 같은 문서 · 이미 쓴 처리 id의 결정(승인 · 반려)은 거부 — 23505 doc_history_op_uq', async () => {
    expect(await pgErr(hist('D-OP1', 'approve', P1))).toBe('23505 doc_history_op_uq');
    expect(await pgErr(hist('D-OP1', 'reject', P1))).toBe('23505 doc_history_op_uq');
    expect(await pgErr(hist('D-OP1', 'approve', P1, 'tda', 'final'))).toBe('23505 doc_history_op_uq');
  });

  it('[BH-approvals-131] 색인 밖 — 반려 표시 · 실행 취소 행, 처리 id 없는 결정, 다른 문서, 새 처리 id는 받는다', async () => {
    expect(await pgErr(hist('D-OP1', 'reject_items', P1))).toBe('ok');
    expect(await pgErr(hist('D-OP1', 'undo', null))).toBe('ok');
    expect(await pgErr(hist('D-OP1', 'approve', null))).toBe('ok');
    expect(await pgErr(hist('D-OP1', 'approve', P2))).toBe('ok');
    expect(await pgErr(hist('D-OP2', 'reject', P2))).toBe('ok');
  });

  it('[BH-approvals-131] 색인 정의 — (doc_id, op_id) 유일 · op_id 있는 approve · reject 행만', async () => {
    const r = await owner.pool.query<{ def: string }>(`select indexdef def from pg_indexes where schemaname = 'appr' and indexname = 'doc_history_op_uq'`);
    expect(r.rows[0]?.def).toMatch(/CREATE UNIQUE INDEX doc_history_op_uq ON appr\.doc_history USING btree \(doc_id, op_id\) WHERE \(\(op_id IS NOT NULL\) AND \(act = ANY \(ARRAY\['approve'::text, 'reject'::text\]\)\)\)/);
  });
});

// T-P3-004 수정 4(followup) — 0026 적용 전 이미 같은 문서 · 같은 op_id 결정 행이 둘 이상이면, 색인 23505 대신 건수를 담은 알기 쉬운 오류로 멈춘다(행은 지우지 않는다).
describe('0025 → 0026 기존 중복 결정 행 — 알기 쉬운 오류로 멈춤', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let err = '';
  const hist = (doc: string, act: string, op: string | null) =>
    app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, items, op_id) values ($1, 'da', $2, 'tmulti', '{}', $3)`, [doc, act, op]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo(25);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    for (const d of ['D-DUP1', 'D-DUP2']) {
      await app.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ($1, 'dict', '{da,final}', 'tmod', $2, '시험')`, [d, `dict:${d}`]);
    }
    // 중복 2묶음(D-DUP1 · P1 결정 3줄, D-DUP2 · P2 결정 2줄) + 색인 밖 행(반려 표시 · 처리 id 없는 결정)
    for (const [doc, act, op] of [
      ['D-DUP1', 'approve', P1], ['D-DUP1', 'reject', P1], ['D-DUP1', 'approve', P1], ['D-DUP1', 'reject_items', P1],
      ['D-DUP2', 'approve', P2], ['D-DUP2', 'approve', P2], ['D-DUP2', 'approve', null], ['D-DUP2', 'approve', null],
    ] as const) await hist(doc, act, op);
    try {
      await migrate(owner.db, { migrationsFolder: migrations });
    } catch (e) {
      const x = e as { message?: string; cause?: { message?: string } };
      err = [x.message, x.cause?.message].filter(Boolean).join(' / ');
    }
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-approvals-131] 마이그레이션이 중복 묶음 수 · 행 수를 담은 오류로 멈춘다(색인 23505가 아님)', () => {
    expect(err).toMatch(/0026 doc_history_op_uq/);
    expect(err).toMatch(/중복 2묶음 · 5행/);
    expect(err).not.toMatch(/could not create unique index/);
  });

  it('[BH-approvals-131] 행은 그대로 · 색인은 만들어지지 않음(롤백)', async () => {
    const r = await app.pool.query<{ n: string }>(`select count(*) n from appr.doc_history where doc_id in ('D-DUP1', 'D-DUP2')`);
    expect(Number(r.rows[0]!.n)).toBe(8);
    const i = await owner.pool.query(`select 1 from pg_indexes where schemaname = 'appr' and indexname = 'doc_history_op_uq'`);
    expect(i.rowCount).toBe(0);
  });
});
