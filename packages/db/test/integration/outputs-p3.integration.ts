import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { consumeErdRenderNonce, createDb, type Db } from '../../src/index.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P3-501 마이그레이션 0024 통합 시험 — 산출물 나머지 종류 · 형식 짝 · 선택한 테이블(F-808) · 개인정보 목록 사유(R-14) · ERD 렌더 메타 · 고정 칸.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

/** 0000 ~ 0023만 담은 마이그레이션 폴더(0024 적용 전 DB 만들기) */
function upTo0023(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0023-'));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 23)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 23);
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
    // F-1014(T-P3-004 · 0025): 렌더 메타는 완료로 바꾸는 같은 UPDATE에서만 — 진행 중 행에는 둘 수 없다
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_meta = $2 where id = $1", [id, JSON.stringify(meta)]))).toBe('23514 exports_erd_meta_ck');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running' where id = $1", [id]))).toBe('ok');
    const doneMeta = "update outputs.exports set status = 'done', file_key = 'out/e.pdf', file_sha256 = $2, bytes = 10, render_meta = $3 where id = $1";
    expect(await pgErr(app.pool.query(doneMeta, [id, hashOf('e'), JSON.stringify(meta)]))).toBe('ok');
    expect(await pgErr(app.pool.query('update outputs.exports set render_meta = null where id = $1', [id]))).toBe('23001');
    const p = await su.pool.query<{ ok: boolean }>("select has_column_privilege('neodb_app', 'outputs.exports', 'render_meta', 'UPDATE') as ok");
    expect(p.rows[0]!.ok).toBe(true);
  });

  it('[TP3501-01] 렌더 nonce — running으로 바꿀 때 넣고, 첫 소비만 1행(같은 토큰 두 번째 · 다른 export id · running 아님은 0행)', async () => {
    const n1 = 'n1n1n1n1n1n1n1n1n1n1n1', n2 = 'n2n2n2n2n2n2n2n2n2n2n2', n3 = 'n3n3n3n3n3n3n3n3n3n3n3';
    const a = (await ins(app, row({ kind: 'erd', format: 'pdf' }))).rows[0]!.id;
    const b = (await ins(app, row({ kind: 'erd', format: 'png' }))).rows[0]!.id;
    // 발급 = queued → running과 같은 UPDATE(앱 계정이 칸을 바꿀 수 있다)
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_nonce = $2 where id = $1", [a, n1]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running', render_nonce = $2 where id = $1", [b, n2]))).toBe('ok');
    // 다른 export id(b)로 a의 nonce를 쓰면 0행
    expect(await consumeErdRenderNonce(app.pool, b, n1)).toBe(false);
    expect(await consumeErdRenderNonce(app.pool, a, n1)).toBe(true);
    expect(await consumeErdRenderNonce(app.pool, a, n1)).toBe(false);
    // 동시에 두 번 — 하나만 통과
    const both = await Promise.all([consumeErdRenderNonce(app.pool, b, n2), consumeErdRenderNonce(app.pool, b, n2)]);
    expect(both.filter(Boolean)).toHaveLength(1);
    // running이 아닌 행(queued)은 nonce가 있어도 소비 0행
    const c = (await ins(app, row({ kind: 'erd', format: 'svg', render_nonce: n3 }))).rows[0]!.id;
    expect(await consumeErdRenderNonce(app.pool, c, n3)).toBe(false);
    const p = await su.pool.query<{ ok: boolean }>("select has_column_privilege('neodb_app', 'outputs.exports', 'render_nonce', 'UPDATE') as ok");
    expect(p.rows[0]!.ok).toBe(true);
  });

  it('[TP3501-01] 렌더 nonce 모양 — ERD만 · base64url 22 ~ 64자', async () => {
    expect(await pgErr(ins(app, row({ render_nonce: 'n1n1n1n1n1n1n1n1n1n1n1' })))).toBe('23514 exports_render_nonce_ck');
    expect(await pgErr(ins(app, row({ kind: 'erd', format: 'pdf', render_nonce: 'short' })))).toBe('23514 exports_render_nonce_ck');
    expect(await pgErr(ins(app, row({ kind: 'erd', format: 'pdf', render_nonce: 'a.b.c.d.e.f.g.h.i.j.k.l' })))).toBe('23514 exports_render_nonce_ck');
  });

  it('[TP3501-04] 모델의 긴 엔터티 id(300자)도 선택 목록에 담긴다', async () => {
    expect(await pgErr(ins(app, row({ entity_ids: [`imp-${'x'.repeat(300)}`] })))).toBe('ok');
  });
});

describe('[TP3501-03] 0023 → 0024 업그레이드 — 500자 넘는 옛 사유 · 진행 중 행이 있어도 적용 · 상태 전이', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let snap: { id: string; hash: string };
  let area: string;
  const long = '긴 사유 '.repeat(120); // 600자

  const legacy = (status: string, reason: string) => app.pool.query<{ id: string }>(
    `insert into outputs.exports (kind, system_code, area_id, ver, basis_kind, dbms, type_rules_ver, naming_template_id, naming_template_ver, renderer_ver,
       file_name, by, snapshot_id, snapshot_hash, pii_cols, reason, status)
     values ('table_def', 'SNAP', $1, 1, 'confirmed', 'Oracle', 0, 'default', 1, 1, 'SNAP_v1.xlsx', 'tmod', $2, $3, '{T.C}', $4, $5) returning id`,
    [area, snap.id, snap.hash, reason, status],
  );

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo0023();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    area = await ensureArea(app.pool);
    snap = await insertSnapshot(app.pool, { areaId: area });
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('긴 사유 행(queued · running · done)이 있어도 0024가 적용되고, 진행 중 행은 끝까지 바뀌며, 새 행만 500자 상한', async () => {
    expect(long.length).toBeGreaterThan(500);
    const queued = (await legacy('queued', long)).rows[0]!.id;
    const running = (await legacy('running', long)).rows[0]!.id;
    const done = (await legacy('queued', long)).rows[0]!.id;
    await app.pool.query("update outputs.exports set status = 'done', file_key = 'out/a.xlsx', file_sha256 = $2, bytes = 1 where id = $1", [done, hashOf('a')]);

    await migrate(owner.db, { migrationsFolder: migrations });

    const kept = await app.pool.query<{ n: number }>('select count(*)::int as n from outputs.exports where length(reason) > 500');
    expect(kept.rows[0]!.n).toBe(3);
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running' where id = $1", [queued]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'done', file_key = 'out/b.xlsx', file_sha256 = $2, bytes = 2 where id = $1", [queued, hashOf('b')]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'failed' where id = $1", [running]))).toBe('ok');
    expect(await pgErr(legacy('queued', long))).toBe('23514 exports_reason_len_ck');
    expect(await pgErr(legacy('queued', 'x'.repeat(500)))).toBe('ok');
  });
});
