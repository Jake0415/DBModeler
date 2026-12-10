import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P3-004 마이그레이션 0025 — 결재 이력 undo(BH-approvals-132) · doc_items 항목 색인(F-366) · ERD 렌더 메타 조임(F-1014).
// 0024까지 쓰던 DB를 올려도 기존 행은 그대로(지우는 변경 없음 — 제약만 다시 만들고, 렌더 메타 제약은 NOT VALID로 기존 행을 검사하지 않는다).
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

const META = { pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: 1 };

describe('0024 → 0025 결재 · 산출물 계약 보강', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let area: string;
  let snap: { id: string; hash: string };
  let oldDone: string;
  const legacy: Record<string, string> = {};
  const NONCE = (n: number) => `nonce${n}`.padEnd(24, 'x');

  const row = (o: Record<string, unknown> = {}) => ({
    kind: 'erd', format: 'pdf', system_code: 'SNAP', area_id: area, ver: 1, basis_kind: 'confirmed', doc_id: null, dbms: 'Oracle', preset: null,
    type_rules_ver: 0, naming_template_id: 'default', naming_template_ver: 1, renderer_ver: 1, file_name: 'SNAP_v1.pdf', by: 'tmod',
    snapshot_id: snap.id, snapshot_hash: snap.hash, ...o,
  });
  const ins = (c: Conn, o: Record<string, unknown>) => {
    const ks = Object.keys(o);
    return c.pool.query<{ id: string }>(
      `insert into outputs.exports (${ks.join(', ')}) values (${ks.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      ks.map((k) => (Array.isArray(o[k]) || typeof o[k] !== 'object' || o[k] === null ? o[k] : JSON.stringify(o[k]))),
    );
  };
  const done = (id: string, meta: unknown) =>
    app.pool.query("update outputs.exports set status = 'done', file_key = 'out/e.pdf', file_sha256 = $2, bytes = 10, render_meta = $3 where id = $1", [id, hashOf('e'), meta === undefined ? null : JSON.stringify(meta)]);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo(24);
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    area = await ensureArea(app.pool);
    snap = await insertSnapshot(app.pool, { areaId: area });
    await app.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ('D-UN1', 'dict', '{da,final}', 'tmod', 'dict:un1', '시험')`);
    // 올리기 전: undo는 제약에 막히고, 완료 ERD에 빈 객체 메타가 들어간다(0024의 느슨한 제약 — F-1014)
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who) values ('D-UN1', 'da', 'undo', 'tda')`))).toBe('23514 doc_history_act_ck');
    // 0025 전 이력 행 — 올린 뒤 처리 id(op_id)는 NULL(TP3004-R1-02)
    await app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why, items) values ('D-UN1', 'da', 'reject_items', 'tda', '옛 반려', '{i0}')`);
    const { rows } = await ins(app, row());
    oldDone = rows[0]!.id;
    expect(await pgErr(done(oldDone, {}))).toBe('ok');
    // 0024 기간에 메타가 들어간 진행 중 ERD 행(TP3004-03) — 0024 제약은 진행 중 행의 메타를 막지 않았다
    for (const [k, m] of [['validMeta', META], ['emptyMeta', {}], ['badMeta', { pages: 0 }], ['failMeta', {}]] as const) {
      const { rows: r } = await ins(app, row());
      legacy[k] = r[0]!.id;
      expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_meta = $2, render_nonce = $3 where id = $1", [legacy[k], JSON.stringify(m), NONCE(0)]))).toBe('ok');
    }
    await migrate(owner.db, { migrationsFolder: migrations });
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[BH-approvals-132] 올린 뒤 결재 이력 undo 행을 쓸 수 있다 · 모르는 act는 여전히 막힌다', async () => {
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ('D-UN1', 'da', 'undo', 'tda', 'DA 승인')`))).toBe('ok');
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who) values ('D-UN1', 'da', 'redo', 'tda')`))).toBe('23514 doc_history_act_ck');
  });

  it('[BH-approvals-131] 이력 처리 id op_id — 기존 행 NULL · 같은 처리의 반려 · 승인이 같은 uuid · 형식 틀림은 거부(TP3004-R1-02)', async () => {
    const old = await app.pool.query<{ op: string | null }>(`select op_id op from appr.doc_history where doc_id = 'D-UN1' and why = '옛 반려'`);
    expect(old.rows.map((r) => r.op)).toEqual([null]);
    const op = '33333333-3333-4333-8333-333333333333';
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why, items, op_id) values ('D-UN1', 'da', 'reject_items', 'tda', '함께 반려', '{i1}', $1)`, [op]))).toBe('ok');
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, op_id) values ('D-UN1', 'da', 'approve', 'tda', $1)`, [op]))).toBe('ok');
    const same = await app.pool.query<{ act: string }>(`select act from appr.doc_history where doc_id = 'D-UN1' and op_id = $1 order by act`, [op]);
    expect(same.rows.map((r) => r.act)).toEqual(['approve', 'reject_items']);
    expect(await pgErr(app.pool.query(`insert into appr.doc_history (doc_id, step, act, who, op_id) values ('D-UN1', 'da', 'approve', 'tda', 'p1')`))).toBe('22P02');
  });

  it('[F-366] doc_items_item_idx 색인이 있다((kind, item_id) · item_id 있는 행)', async () => {
    const r = await owner.pool.query<{ def: string }>(`select indexdef def from pg_indexes where schemaname = 'appr' and indexname = 'doc_items_item_idx'`);
    expect(r.rows[0]?.def).toMatch(/\(kind, item_id\) WHERE \(item_id IS NOT NULL\)/);
  });

  it('[F-1014] 기존 완료 행(빈 객체 메타)은 그대로 남는다 — 지우거나 막지 않음', async () => {
    const r = await owner.pool.query<{ m: unknown; st: string }>('select render_meta m, status st from outputs.exports where id = $1', [oldDone]);
    expect(r.rows[0]).toEqual({ m: {}, st: 'done' });
  });

  it('[F-1014] 완료 ERD 메타 — JSON null · 빈 객체 · 칸 빠짐 · 쪽 수 0 · 형식 틀림은 막고, 필수 칸이 모두 맞으면 통과', async () => {
    const id = async () => (await ins(app, row())).rows[0]!.id;
    const CK = '23514 exports_erd_meta_ck';
    expect(await pgErr(done(await id(), undefined))).toBe(CK);
    expect(await pgErr(done(await id(), null))).toBe(CK);
    expect(await pgErr(done(await id(), {}))).toBe(CK);
    const { rendererVer: _, ...noVer } = META;
    expect(await pgErr(done(await id(), noVer))).toBe(CK);
    expect(await pgErr(done(await id(), { ...META, pages: 0 }))).toBe(CK);
    expect(await pgErr(done(await id(), { ...META, paper: 3 }))).toBe(CK);
    expect(await pgErr(done(await id(), { ...META, widthPx: '10' }))).toBe(CK);
    expect(await pgErr(done(await id(), META))).toBe('ok');
    expect(await pgErr(done(await id(), { ...META, widthPx: 1200, heightPx: 800 }))).toBe('ok');
  });

  it('[F-1014] 0024 때 메타가 들어간 진행 중 ERD — 기존 메타를 그대로 두는 nonce 갱신 · 실패 전환은 막지 않는다(TP3004-03)', async () => {
    const nonce = "update outputs.exports set render_nonce = $2 where id = $1";
    expect(await pgErr(app.pool.query(nonce, [legacy.validMeta, NONCE(1)]))).toBe('ok');
    expect(await pgErr(app.pool.query(nonce, [legacy.emptyMeta, NONCE(2)]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'failed', render_nonce = null where id = $1", [legacy.failMeta]))).toBe('ok');
    const r = await owner.pool.query<{ m: unknown; st: string }>('select render_meta m, status st from outputs.exports where id = $1', [legacy.failMeta]);
    expect(r.rows[0]).toEqual({ m: {}, st: 'failed' }); // 기존 메타는 지우지 않는다
  });

  it('[F-1014] 0024 때 메타가 들어간 진행 중 ERD — 새 메타 기록 · 완료 전환은 검사한다(TP3004-03)', async () => {
    const CK = '23514 exports_erd_meta_ck';
    // 진행 중에 메타를 다른 값으로 바꾸면 막힌다(새 메타 기록)
    expect(await pgErr(app.pool.query('update outputs.exports set render_meta = $2 where id = $1', [legacy.emptyMeta, JSON.stringify(META)]))).toBe(CK);
    // 완료 전환: 기존 메타가 틀렸으면 그대로 두어도 막힌다 · 맞는 새 메타로 바꾸면 통과
    const doneKeep = "update outputs.exports set status = 'done', file_key = 'out/e.pdf', file_sha256 = $2, bytes = 10 where id = $1";
    expect(await pgErr(app.pool.query(doneKeep, [legacy.badMeta, hashOf('e')]))).toBe(CK);
    expect(await pgErr(done(legacy.badMeta!, { ...META, pages: 0 }))).toBe(CK);
    expect(await pgErr(done(legacy.badMeta!, META))).toBe('ok');
    // 기존 메타가 맞으면 그대로 두고 완료로 바꿀 수 있다
    expect(await pgErr(app.pool.query(doneKeep, [legacy.validMeta, hashOf('e')]))).toBe('ok');
    // 빈 객체 메타를 그대로 다시 써서 완료로 바꾸는 것도 막힌다
    expect(await pgErr(done(legacy.emptyMeta!, {}))).toBe(CK);
  });

  it('[F-1014] 진행 중 · 실패 행과 ERD가 아닌 종류에는 렌더 메타를 둘 수 없다', async () => {
    const CK = '23514 exports_erd_meta_ck';
    const id = (await ins(app, row())).rows[0]!.id;
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_meta = $2 where id = $1", [id, JSON.stringify(META)]))).toBe(CK);
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running' where id = $1", [id]))).toBe('ok');
    expect(await pgErr(ins(app, row({ kind: 'table_def', format: 'xlsx', file_name: 'SNAP_v1.xlsx', render_meta: META })))).toBe(CK);
  });
});
