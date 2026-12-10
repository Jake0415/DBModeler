import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P3-501 마이그레이션 0024 통합 시험 — 산출물 나머지 종류 · 형식 짝 · 선택한 테이블(F-808) · 개인정보 목록 사유(R-14) · ERD 렌더 메타 · 고정 칸.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('산출물 기록 T-P3-501 칸(0024)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let su: Conn;
  let area: string;
  let snap: { id: string; hash: string };

  const row = (o: Record<string, unknown> = {}) => ({
    kind: 'table_def', system_code: 'SNAP', area_id: area, ver: 1, basis_kind: 'confirmed', doc_id: null, dbms: 'Oracle', preset: null,
    type_rules_ver: 0, naming_template_id: 'default', naming_template_ver: 1, renderer_ver: 1, file_name: 'SNAP_v1.xlsx', by: 'tmod',
    snapshot_id: snap.id, snapshot_hash: snap.hash, ...o,
  });
  const ins = (c: Conn, o: Record<string, unknown>) => {
    const ks = Object.keys(o);
    return c.pool.query<{ id: string }>(
      `insert into outputs.exports (${ks.join(', ')}) values (${ks.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      ks.map((k) => (Array.isArray(o[k]) || typeof o[k] !== 'object' || o[k] === null ? o[k] : JSON.stringify(o[k]))),
    );
  };

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    su = createDb(pg.superUri(), 1);
    area = await ensureArea(app.pool);
    snap = await insertSnapshot(app.pool, { areaId: area });
  });
  afterAll(async () => {
    for (const c of [app, su, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[OUT-R04] 종류 · 형식 짝 — 새 종류는 형식 필수, 기존 종류(ddl · table_def)는 비워 둘 수 있다, 짝 밖은 거절', async () => {
    expect(await pgErr(ins(app, row()))).toBe('ok');
    expect(await pgErr(ins(app, row({ kind: 'erd', format: 'svg' })))).toBe('ok');
    expect(await pgErr(ins(app, row({ kind: 'change_log', format: 'html' })))).toBe('ok');
    expect(await pgErr(ins(app, row({ kind: 'erd' })))).toBe('23514 exports_format_ck');
    expect(await pgErr(ins(app, row({ kind: 'compliance', format: 'pdf' })))).toBe('23514 exports_format_ck');
    expect(await pgErr(ins(app, row({ kind: 'ddl', preset: 'create', format: 'xlsx' })))).toBe('23514 exports_format_ck');
    expect(await pgErr(ins(app, row({ kind: 'code_def', format: 'xlsx' })))).toMatch(/^23514 exports_(kind|format)_ck$/);
  });

  it('[OUT-R04][F-808] 선택한 테이블 — 기본 빈 배열 · 2,000개까지 · null 원소 거절', async () => {
    const { rows } = await ins(app, row());
    const r = await app.pool.query<{ e: string[] }>('select entity_ids as e from outputs.exports where id = $1', [rows[0]!.id]);
    expect(r.rows[0]!.e).toEqual([]);
    const many = Array.from({ length: 2000 }, (_, i) => `e${i}`);
    expect(await pgErr(ins(app, row({ entity_ids: many })))).toBe('ok');
    expect(await pgErr(ins(app, row({ entity_ids: [...many, 'x'] })))).toBe('23514 exports_entity_ids_ck');
    expect(await pgErr(ins(app, row({ entity_ids: ['e1', null] })))).toBe('23514 exports_entity_ids_ck');
  });

  it('[OUT-R04][R-14] 개인정보 컬럼 목록은 사유 필수(공백만도 거절) · 사유 500자까지', async () => {
    expect(await pgErr(ins(app, row({ kind: 'pii_cols', format: 'xlsx' })))).toBe('23514 exports_pii_kind_reason_ck');
    expect(await pgErr(ins(app, row({ kind: 'pii_cols', format: 'xlsx', reason: '  ' })))).toBe('23514 exports_pii_kind_reason_ck');
    expect(await pgErr(ins(app, row({ kind: 'pii_cols', format: 'pdf', reason: '영향평가 제출' })))).toBe('ok');
    expect(await pgErr(ins(app, row({ reason: 'x'.repeat(501) })))).toBe('23514 exports_reason_len_ck');
  });

  it('[OUT-R04] ERD 완료는 렌더 메타 필수 · 앱 계정이 render_meta를 채울 수 있고 format · entity_ids는 고정', async () => {
    const { rows } = await ins(app, row({ kind: 'erd', format: 'pdf', entity_ids: ['e1'] }));
    const id = rows[0]!.id;
    const done = "update outputs.exports set status = 'done', file_key = 'out/e.pdf', file_sha256 = $2, bytes = 10 where id = $1";
    expect(await pgErr(app.pool.query(done, [id, hashOf('e')]))).toBe('23514 exports_erd_meta_ck');
    expect(await pgErr(app.pool.query("update outputs.exports set format = 'png' where id = $1", [id]))).toBe('42501');
    expect(await pgErr(owner.pool.query("update outputs.exports set format = 'png' where id = $1", [id]))).toBe('23001');
    expect(await pgErr(owner.pool.query("update outputs.exports set entity_ids = '{e2}' where id = $1", [id]))).toBe('23001');
    const meta = { pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: 1 };
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_meta = $2 where id = $1", [id, JSON.stringify(meta)]))).toBe('ok');
    expect(await pgErr(app.pool.query(done, [id, hashOf('e')]))).toBe('ok');
    expect(await pgErr(app.pool.query('update outputs.exports set render_meta = null where id = $1', [id]))).toBe('23001');
    const p = await su.pool.query<{ ok: boolean }>("select has_column_privilege('neodb_app', 'outputs.exports', 'render_meta', 'UPDATE') as ok");
    expect(p.rows[0]!.ok).toBe(true);
  });
});
