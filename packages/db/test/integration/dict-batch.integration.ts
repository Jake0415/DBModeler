import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P3-101 사전 엑셀 일괄 스키마 · 마이그레이션 0023 통합 시험 — 소유 계정으로 0000 ~ 0023을 적용한 뒤 앱 · 읽기 전용 계정으로 쓴다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const SHA = 'cd'.repeat(32);

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('사전 엑셀 일괄 스키마(0023)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let no = 0;
  const newBatch = async (over: Record<string, unknown> = {}): Promise<string> => {
    const id = randomUUID();
    const v = { id, no: `UP-2026-${String(++no).padStart(4, '0')}`, kind: 'term', status: 'reading', by: 'tmod', file_name: '용어.xlsx', file_key: `uploads/2026/12/${SHA}.xlsx`, file_sha256: SHA, file_bytes: 1024, file_type: 'xlsx', ...over };
    const cols = Object.keys(v);
    await app.pool.query(`insert into intake.dict_batches (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(v));
    return id;
  };

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test')");
  });
  afterAll(async () => {
    for (const c of [app, ro, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ST-R04] 묶음 → 행 COPY(평평한 칸) → 진행률 · 집계는 묶음 한 행만 갱신', async () => {
    const b = await newBatch({ rows_total: 3 });
    const copy = 'insert into intake.dict_batch_rows (batch_id, n, r, name, dom, descr, st, why) select $1, g, g + 1, \'용어\' || g, \'연월일C8\', \'\', \'new\', \'신규\' from generate_series(1, 3) g';
    await app.pool.query(copy, [b]);
    await app.pool.query("update intake.dict_batches set rows_done = 3, status = 'ready', counts = '{\"new\":3}'::jsonb, rev = rev + 1 where id = $1", [b]);
    const r = await ro.pool.query('select status, rows_done, counts, rev from intake.dict_batches where id = $1', [b]);
    expect(r.rows[0]).toEqual({ status: 'ready', rows_done: 3, counts: { new: 3 }, rev: '2' });
    const page = await ro.pool.query('select n from intake.dict_batch_rows where batch_id = $1 and n > $2 order by n limit 2', [b, 1]);
    expect(page.rows.map((x) => x.n)).toEqual([2, 3]);
  });

  it('[ST-R04] 검사 — 종류 · 상태 · 업로드 번호 · 해시 · 진행 수 · CSV 인코딩 · 단계', async () => {
    expect(await pgErr(newBatch({ kind: 'entity-term' }))).toBe('23514 dict_batches_kind_ck');
    expect(await pgErr(newBatch({ status: 'applied' }))).toBe('23514 dict_batches_status_ck');
    expect(await pgErr(newBatch({ no: 'UP-26-1' }))).toBe('23514 dict_batches_no_ck');
    expect(await pgErr(newBatch({ file_sha256: 'x' }))).toBe('23514 dict_batches_sha256_ck');
    expect(await pgErr(newBatch({ rows_total: 1, rows_done: 2 }))).toBe('23514 dict_batches_rows_ck');
    expect(await pgErr(newBatch({ file_type: 'csv' }))).toBe('23514 dict_batches_encoding_ck');
    expect(await pgErr(newBatch({ file_type: 'csv', encoding: 'cp949' }))).toBe('ok');
    expect(await pgErr(newBatch({ last_step: 7 }))).toBe('23514 dict_batches_step_ck');
    expect(await pgErr(newBatch({ token: 'ab'.repeat(32) }))).toBe('ok');
  });

  it('[ST-R04] 권한 — 앱은 묶음 DELETE 불가 · 행은 갈아 끼움 · 기준본은 추가만, 읽기 전용은 쓰기 불가', async () => {
    const b = await newBatch();
    expect(await pgErr(app.pool.query('delete from intake.dict_batches where id = $1', [b]))).toBe('42501');
    await app.pool.query("insert into intake.dict_batch_rows (batch_id, n, r, st) values ($1, 1, 2, 'err')", [b]);
    expect(await pgErr(app.pool.query('delete from intake.dict_batch_rows where batch_id = $1', [b]))).toBe('ok');
    await app.pool.query("insert into intake.dict_baselines (id, kind, by, file_name) values ('BL-20261116-0905', 'term', 'tmod', 'a.xlsx')");
    await app.pool.query("insert into intake.dict_baseline_items (baseline_id, item_id, ver) values ('BL-20261116-0905', 'T-0425', 2)");
    expect(await pgErr(app.pool.query("update intake.dict_baseline_items set ver = 3 where item_id = 'T-0425'"))).toBe('42501');
    expect(await pgErr(app.pool.query("delete from intake.dict_baselines where id = 'BL-20261116-0905'"))).toBe('42501');
    expect(await pgErr(app.pool.query("insert into intake.dict_baselines (id, kind, by, file_name) values ('BL-2026', 'term', 'tmod', 'a.xlsx')"))).toBe('23514 dict_baselines_id_ck');
    const priv = await owner.pool.query("select has_table_privilege('neodb_ro', 'intake.dict_batches', 'UPDATE') as u, has_table_privilege('neodb_ro', 'intake.dict_batch_rows', 'SELECT') as s");
    expect(priv.rows[0]).toEqual({ u: false, s: true });
    const seq = await app.pool.query<{ n: string }>("select nextval('intake.dict_batch_no_seq') as n");
    expect(Number(seq.rows[0]!.n)).toBeGreaterThanOrEqual(1);
  });

  it('[ST-R04] 보류 — 다른 내용 결재 중은 신청번호, 선행 승인은 단어가 필요 · 행을 지우면 같이 지워진다', async () => {
    const b = await newBatch();
    await app.pool.query("insert into intake.dict_batch_rows (batch_id, n, r, st) values ($1, 1, 2, 'waitDiff'), ($1, 2, 3, 'pre')", [b]);
    expect(await pgErr(app.pool.query("insert into intake.dict_batch_holds (batch_id, n, reason) values ($1, 1, 'waitDiff')", [b]))).toBe('23514 dict_batch_holds_wait_ck');
    await app.pool.query("insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc) values ($1, 1, 'waitDiff', 'REQ-2026-0016')", [b]);
    await app.pool.query("insert into intake.dict_batch_holds (batch_id, n, reason, wait_word) values ($1, 2, 'pre', '품질검토')", [b]);
    const w = await ro.pool.query("select n from intake.dict_batch_holds where wait_doc = 'REQ-2026-0016' and released_at is null");
    expect(w.rows.map((x) => x.n)).toEqual([1]);
    await app.pool.query('delete from intake.dict_batch_rows where batch_id = $1', [b]);
    expect((await ro.pool.query('select count(*)::int as c from intake.dict_batch_holds where batch_id = $1', [b])).rows[0].c).toBe(0);
  });

  it('[MD-08] 행 검사 — 분류 · 선택 · 순번', async () => {
    const b = await newBatch();
    expect(await pgErr(app.pool.query("insert into intake.dict_batch_rows (batch_id, n, st) values ($1, 1, 'dup')", [b]))).toBe('23514 dict_batch_rows_st_ck');
    expect(await pgErr(app.pool.query("insert into intake.dict_batch_rows (batch_id, n, st, choice) values ($1, 1, 'conflict', 'mine')", [b]))).toBe('23514 dict_batch_rows_choice_ck');
    expect(await pgErr(app.pool.query("insert into intake.dict_batch_rows (batch_id, n, st) values ($1, 0, 'new')", [b]))).toBe('23514 dict_batch_rows_n_ck');
    expect(await pgErr(app.pool.query("insert into intake.dict_batch_rows (batch_id, n, r, st) values ($1, 9, null, 'missing')", [b]))).toBe('ok');
  });

  it('[MD-08] 엑셀 일괄 결재 문서 — 사전 문서만 묶음을 가리키고(부분 번호와 함께), 같은 키 진행 중 문서는 하나', async () => {
    const b = await newBatch({ status: 'submitted' });
    const doc = (id: string, over: string, key = 'dict:batch:UP-2026-0099:0') =>
      app.pool.query(`insert into appr.documents (id, type, line, req, key, title, why${over ? ', ' + over.split('=')[0] : ''}) values ($1, 'dict', array['da'], 'tmod', '${key}', '엑셀 일괄 — 용어 3건 (용어.xlsx)', '적재'${over ? ', ' + over.split('=')[1] : ''})`, [id]);
    expect(await pgErr(doc('REQ-2026-9001', `batch_id=$$${b}$$`))).toBe('23514 documents_batch_ck');
    expect(await pgErr(doc('REQ-2026-9002', `batch_id, batch_part=$$${b}$$, 0`))).toBe('ok');
    expect(await pgErr(doc('REQ-2026-9003', `batch_id, batch_part=$$${b}$$, 0`))).toBe('23505 documents_key_open_uq');
    expect(await pgErr(doc('REQ-2026-9004', `batch_id, batch_part=$$${randomUUID()}$$, 0`, 'dict:batch:UP-2026-0098:0'))).toBe('23503 documents_batch_fk');
    const r = await ro.pool.query("select batch_id, batch_part from appr.documents where id = 'REQ-2026-9002'");
    expect(r.rows[0]).toEqual({ batch_id: b, batch_part: 0 });
  });
});
