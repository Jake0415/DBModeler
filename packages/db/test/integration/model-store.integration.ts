import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { appendYdocUpdates, latestCheckpoint, seqConflict, updatesAfter } from '../../src/model-store.js';
import { changeBatches, itemChanges, namingTemplates, ydocCheckpoints } from '../../src/schema.js';

// T-P2-402b 모델 저장 표 · 마이그레이션 0007 통합 시험 — 소유 계정으로 0000 ~ 0007을 적용한 뒤 앱 계정(neodb_app · collab이 붙는 계정)으로 쓴다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const TABLES = ['model.ydoc_updates', 'model.ydoc_checkpoints', 'model.item_changes', 'model.change_batches'];

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('모델 저장 표(0007)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let area: string;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    await app.db.insert(namingTemplates).values({ id: 'default', ver: 1, tablePattern: 'TB_%(EntityStdName)', pkPattern: 'x', fkPattern: 'y', indexPattern: 'z', createdBy: 'tadm' });
    await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP')");
    // 영역을 만들면 트리거가 ver 1(edit)을 만든다(0004)
    const r = await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id");
    area = r.rows[0]!.id;
  });
  afterAll(async () => {
    for (const c of [app, ro, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ARCH-13.1] 0000 ~ 0007 적용 — 네 표가 model 스키마에 있다', async () => {
    const { rows } = await owner.pool.query<{ t: string }>(
      "select table_schema || '.' || table_name as t from information_schema.tables where table_schema = 'model' order by 1");
    for (const t of TABLES) expect(rows.map((x) => x.t)).toContain(t);
    const j = await owner.pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(j.rows[0]!.n).toBeGreaterThanOrEqual(8); // 0008 이후(T-P2-301 intake)가 더해져도 0007까지는 적용돼 있다
  });

  it('[ARCH-13.1] 권한 — 갱신 · 항목 변경 · 체크포인트는 덧붙이기 전용, 묶음은 UPDATE까지(DELETE 없음), 읽기 전용은 SELECT만', async () => {
    const q = (role: string, t: string, p: string) => `has_table_privilege('${role}', '${t}', '${p}')`;
    for (const t of ['model.ydoc_updates', 'model.item_changes', 'model.ydoc_checkpoints']) {
      const { rows } = await owner.pool.query(`select ${q('neodb_app', t, 'SELECT')} s, ${q('neodb_app', t, 'INSERT')} i,
        ${q('neodb_app', t, 'UPDATE')} u, ${q('neodb_app', t, 'DELETE')} d, ${q('neodb_app', t, 'TRUNCATE')} tr,
        ${q('neodb_ro', t, 'SELECT')} ro, ${q('neodb_ro', t, 'INSERT')} roi, ${q('neodb_backup', t, 'SELECT')} bk`);
      expect(rows[0], t).toEqual({ s: true, i: true, u: false, d: false, tr: false, ro: true, roi: false, bk: false });
    }
    const t = 'model.change_batches';
    const { rows } = await owner.pool.query(`select ${q('neodb_app', t, 'SELECT')} s, ${q('neodb_app', t, 'INSERT')} i,
      ${q('neodb_app', t, 'DELETE')} d, ${q('neodb_app', t, 'TRUNCATE')} tr, ${q('neodb_ro', t, 'SELECT')} ro, ${q('neodb_ro', t, 'UPDATE')} rou,
      has_column_privilege('neodb_app', '${t}', 'seq_to', 'UPDATE') seq_to, has_column_privilege('neodb_app', '${t}', 'undone_by', 'UPDATE') undone,
      has_column_privilege('neodb_app', '${t}', 'kind', 'UPDATE') kind, has_column_privilege('neodb_app', '${t}', 'seq_from', 'UPDATE') seq_from`);
    expect(rows[0]).toEqual({ s: true, i: true, d: false, tr: false, ro: true, rou: false, seq_to: true, undone: true, kind: false, seq_from: false });
  });

  it('[ARCH-13.1] bytea 왕복 — 0x00 · 0xFF 섞인 갱신 여러 개를 한 번에 넣고, 체크포인트 뒤 것만 순번 순서 · 바이트 그대로 돌려받는다', async () => {
    const bytes = [
      Buffer.from([0x00, 0xff, 0x00, 0x01]), Buffer.from([0xff]), Buffer.from([0x00]),
      Buffer.from([0x7f, 0x80, 0xfe, 0xff, 0x00, 0x00]), Buffer.alloc(0),
    ];
    // 순번 순서와 다르게 넣어도 updatesAfter는 오름차순
    await app.db.transaction(async (tx) => {
      await appendYdocUpdates(tx, [5, 3, 1, 4, 2].map((seq) => ({ areaId: area, ver: 1, seq, userId: seq === 4 ? null : 'u1', update: bytes[seq - 1]! })));
    });
    await appendYdocUpdates(app.db, []);
    const cpState = Buffer.from([0x00, 0xff, 0x10]);
    expect(await latestCheckpoint(app.db, area, 1)).toBeNull();
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 1, kind: 'daily_first', by: 'u1', state: Buffer.from([1]), schemaVer: 1 });
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 2, kind: 'periodic', by: null, state: cpState, schemaVer: 1 });
    const cp = await latestCheckpoint(app.db, area, 1);
    expect(cp?.seq).toBe(2);
    expect(cp?.kind).toBe('periodic');
    expect(cp?.by).toBeNull();
    expect(Buffer.compare(cp!.state, cpState)).toBe(0);
    const after = await updatesAfter(app.db, area, 1, cp!.seq);
    expect(after.map((r) => r.seq)).toEqual([3, 4, 5]);
    after.forEach((r) => expect(Buffer.compare(r.update, bytes[r.seq - 1]!), `seq ${r.seq}`).toBe(0));
    expect(after.find((r) => r.seq === 4)?.userId).toBeNull();
    expect(after[0]!.at).toBeInstanceOf(Date);
    expect((await updatesAfter(app.db, area, 1, 0)).map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it('[ARCH-13.1] 같은 (area, ver, seq) 두 번째는 고유 위반 — seqConflict가 참', async () => {
    let caught: unknown;
    try { await appendYdocUpdates(app.db, [{ areaId: area, ver: 1, seq: 3, userId: 'u2', update: Buffer.from([9]) }]); } catch (e) { caught = e; }
    expect(seqConflict(caught)).toBe(true);
    const [r] = await updatesAfter(app.db, area, 1, 2);
    expect(Buffer.compare(r!.update, Buffer.from([0x00]))).toBe(0);
  });

  it('[ARCH-13.1] 없는 버전 외래 키 거부(seqConflict 거짓) · 순번 0 거부', async () => {
    let caught: unknown;
    try { await appendYdocUpdates(app.db, [{ areaId: area, ver: 9, seq: 1, userId: 'u1', update: Buffer.from([1]) }]); } catch (e) { caught = e; }
    expect(seqConflict(caught)).toBe(false);
    expect(await pgErr(Promise.reject(caught))).toBe('23503 ydoc_updates_version_fk');
    expect(await pgErr(appendYdocUpdates(app.db, [{ areaId: randomUUID(), ver: 1, seq: 1, userId: 'u1', update: Buffer.from([1]) }]))).toBe('23503 ydoc_updates_version_fk');
    expect(await pgErr(appendYdocUpdates(app.db, [{ areaId: area, ver: 1, seq: 0, userId: 'u1', update: Buffer.from([1]) }]))).toBe('23514 ydoc_updates_seq_ck');
    expect(await pgErr(app.db.insert(itemChanges).values({ areaId: area, ver: 2, itemKey: 'e1', seq: 1, userId: 'u1' }))).toBe('23503 item_changes_version_fk');
  });

  it('[ARCH-13.1] kind 밖 값 거부 — 체크포인트 · 묶음', async () => {
    expect(await pgErr(app.pool.query("insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 1, 'weekly', '\\x00', 1)", [area])))
      .toBe('23514 ydoc_checkpoints_kind_ck');
    expect(await pgErr(app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'import_csv', 'u1', 1)", [randomUUID(), area])))
      .toBe('23514 change_batches_kind_ck');
  });

  it('[ARCH-13.1] 묶음 — 열린 묶음(seq_to null) → UPDATE로 닫기 · seq_from > seq_to 거부 · undone_by 자기 참조 · 갱신 · 항목 변경이 묶음을 가리킨다', async () => {
    const imp = randomUUID();
    await app.db.insert(changeBatches).values({ id: imp, areaId: area, ver: 1, kind: 'import_excel', by: 'u1', seqFrom: 6, fileHash: 'sha256:ab', createdIds: ['e1', 'a1'] });
    await appendYdocUpdates(app.db, [{ areaId: area, ver: 1, seq: 6, userId: 'u1', batchId: imp, update: Buffer.from([6]) }, { areaId: area, ver: 1, seq: 7, userId: 'u1', batchId: imp, update: Buffer.from([7]) }]);
    await app.db.insert(itemChanges).values([
      { areaId: area, ver: 1, itemKey: 'e1', seq: 6, userId: 'u1', batchId: imp },
      { areaId: area, ver: 1, itemKey: 'a1', seq: 7, userId: 'u1', batchId: imp },
    ]);
    expect(await pgErr(app.pool.query('update model.change_batches set seq_to = 5 where id = $1', [imp]))).toBe('23514 change_batches_seq_ck');
    await app.pool.query('update model.change_batches set seq_to = 7 where id = $1', [imp]);
    const undo = randomUUID();
    await app.db.insert(changeBatches).values({ id: undo, areaId: area, ver: 1, kind: 'restore', by: 'u1', seqFrom: 8, seqTo: 8 });
    await app.pool.query('update model.change_batches set undone_by = $2 where id = $1', [imp, undo]);
    const { rows } = await app.pool.query('select seq_to, undone_by, created_ids, linked_rel_ids from model.change_batches where id = $1', [imp]);
    expect(rows[0]).toEqual({ seq_to: '7', undone_by: undo, created_ids: ['e1', 'a1'], linked_rel_ids: [] });
    expect(await pgErr(app.pool.query('update model.change_batches set undone_by = $2 where id = $1', [undo, randomUUID()]))).toBe('23503 change_batches_undone_by_fk');
    expect(await pgErr(app.db.insert(changeBatches).values({ id: randomUUID(), areaId: area, ver: 1, kind: 'bulk', by: 'u1', seqFrom: 9, seqTo: 8 }))).toBe('23514 change_batches_seq_ck');
    expect(await pgErr(appendYdocUpdates(app.db, [{ areaId: area, ver: 1, seq: 99, userId: 'u1', batchId: randomUUID(), update: Buffer.from([1]) }]))).toBe('23503 ydoc_updates_batch_fk');
    // 항목 변경 구간 조회(가져온 뒤 고친 항목) — (area, ver, seq) 색인
    const ch = await app.pool.query<{ item_key: string }>('select item_key from model.item_changes where area_id = $1 and ver = 1 and seq between 6 and 7 order by seq', [area]);
    expect(ch.rows.map((r) => r.item_key)).toEqual(['e1', 'a1']);
  });

  it('[ARCH-13.1] 앱 계정 — 덧붙이기 전용 표 UPDATE · DELETE 거부, 묶음 DELETE · 다른 칸 UPDATE 거부, 읽기 전용 계정 쓰기 거부', async () => {
    for (const t of ['model.ydoc_updates', 'model.item_changes', 'model.ydoc_checkpoints']) {
      expect(await pgErr(app.pool.query(`update ${t} set seq = seq where area_id = $1`, [area])), t).toBe('42501');
      expect(await pgErr(app.pool.query(`delete from ${t} where area_id = $1`, [area])), t).toBe('42501');
    }
    expect(await pgErr(app.pool.query('delete from model.change_batches where area_id = $1', [area]))).toBe('42501');
    expect(await pgErr(app.pool.query("update model.change_batches set kind = 'bulk' where area_id = $1", [area]))).toBe('42501');
    // 읽기 전용 계정 — 세션이 읽기 전용(25006)이고, 읽기 · 쓰기 트랜잭션을 열어도 권한이 없다(42501)
    expect(await pgErr(ro.pool.query("insert into model.item_changes (area_id, ver, item_key, seq) values ($1, 1, 'x', 50)", [area]))).toBe('25006');
    const roWrite = async (q: string) => {
      const c = await ro.pool.connect();
      try { await c.query('begin read write'); return await pgErr(c.query(q, [area])); } finally { await c.query('rollback'); c.release(); }
    };
    expect(await roWrite("insert into model.item_changes (area_id, ver, item_key, seq) values ($1, 1, 'x', 50)")).toBe('42501');
    expect(await roWrite('update model.change_batches set seq_to = seq_to where area_id = $1')).toBe('42501');
    expect(await roWrite('delete from model.ydoc_updates where area_id = $1')).toBe('42501');
    const { rows } = await ro.pool.query<{ n: number }>('select count(*)::int as n from model.ydoc_updates where area_id = $1', [area]);
    expect(rows[0]!.n).toBe(7);
  });

  it('[ARCH-13.1] 체크포인트 — 같은 순번에 다른 종류는 함께, 같은 (seq, kind)는 거부 · schema_ver 1 이상', async () => {
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 7, kind: 'before_restore', by: 'u1', state: Buffer.from([7]), schemaVer: 1 });
    await app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 7, kind: 'submit', by: 'u1', label: '제출', state: Buffer.from([7]), schemaVer: 1 });
    expect(await pgErr(app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 7, kind: 'submit', by: 'u1', state: Buffer.from([7]), schemaVer: 1 }))).toBe('23505 ydoc_checkpoints_pkey');
    expect(await pgErr(app.db.insert(ydocCheckpoints).values({ areaId: area, ver: 1, seq: 8, kind: 'manual', state: Buffer.from([7]), schemaVer: 0 }))).toBe('23514 ydoc_checkpoints_schema_ver_ck');
    expect((await latestCheckpoint(app.db, area, 1))?.seq).toBe(7);
  });

  it('[ARCH-13.1] 영역을 영구 삭제하면 버전과 함께 저장 행도 따라 지워진다(model_versions → areas와 같은 cascade)', async () => {
    const r = await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '임시') returning id");
    const a2 = r.rows[0]!.id;
    const b = randomUUID();
    await app.db.insert(changeBatches).values({ id: b, areaId: a2, ver: 1, kind: 'import_ddl', by: 'u1', seqFrom: 1 });
    await appendYdocUpdates(app.db, [{ areaId: a2, ver: 1, seq: 1, userId: 'u1', batchId: b, update: Buffer.from([1]) }]);
    await app.db.insert(itemChanges).values({ areaId: a2, ver: 1, itemKey: 'e1', seq: 1, userId: 'u1', batchId: b });
    await app.db.insert(ydocCheckpoints).values({ areaId: a2, ver: 1, seq: 1, kind: 'before_import', by: 'u1', state: Buffer.from([1]), schemaVer: 1 });
    await app.pool.query('delete from catalog.areas where id = $1', [a2]);
    for (const t of TABLES) {
      const { rows } = await owner.pool.query<{ n: number }>(`select count(*)::int as n from ${t} where area_id = $1`, [a2]);
      expect(rows[0]!.n, t).toBe(0);
    }
  });
});
