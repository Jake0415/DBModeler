import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { snapshotHash } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// [TP2601-01] 0008까지 쓰던 DB(확정본 · 결재 중 버전 · model 결재 문서가 이미 있음)를 0009로 올린다 — 멈추지 않고, 지우지 않고,
// 원본 사본이 없는 행은 ‘이전 판(legacy)’ 스냅샷으로 채운 뒤 제약을 건다(02-flows §5.5 368 ‘해시가 없는 옛 문서는 보여 주는 사본으로 그 자리에서 계산’).
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

/** 0000 ~ 0008만 담은 마이그레이션 폴더(업그레이드 전 DB 만들기) */
function upTo0008(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-0008-'));
  cpSync(migrations, dir, { recursive: true });
  const journalFile = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(journalFile, 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
  for (const e of j.entries.filter((x) => x.idx > 8)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= 8);
  writeFileSync(journalFile, JSON.stringify(j));
  return dir;
}

const LEGACY_BODY = { schemaVer: 1, entities: [], relations: [], views: [], memos: [] };

describe('[TP2601-01] 0008 → 0009 업그레이드 — 기존 review · confirmed 버전 · model 문서', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let tmp: string;
  let areaA: string;
  let areaB: string;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    tmp = upTo0008();
    await migrate(owner.db, { migrationsFolder: tmp });
    app = createDb(pg.uri('neodb_app'), 2);
    const q = (s: string, v: unknown[] = []) => app.pool.query(s, v);
    await q(`insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'a', 'b', 'c', 'd', 'tadm')`);
    await q(`insert into catalog.systems (code, name, dbms, schema_name) values ('OLD', '이전 시스템', 'Oracle', 'OLD')`);
    areaA = (await q(`insert into catalog.areas (system_code, name) values ('OLD', '시드 확정 영역') returning id`)).rows[0].id as string;
    areaB = (await q(`insert into catalog.areas (system_code, name) values ('OLD', '반려 영역') returning id`)).rows[0].id as string;
    // 시드 확정본 v1 + 결재 중 v2(0008에서는 스냅샷 없이 상태만 있었다)
    await q(`update model.model_versions set state = 'confirmed', rev = 2 where area_id = $1 and ver = 1`, [areaA]);
    await q(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'review', 1)`, [areaA]);
    const doc = (id: string, area: string, ver: number | null, step: string) =>
      q(`insert into appr.documents (id, type, step, line, req, key, why, system_code, area, model_ver, done_at)
         values ($1, 'model', $2, '{da}', 'tmod', $3, '옛 신청', 'OLD', $4, $5, case when $2 in ('da','biz','final') then null else now() end)`, [id, step, `model:${id}`, area, ver]);
    await doc('M-OK', areaA, 2, 'da'); // 결재 중 v2
    await doc('M-OLD', areaA, 1, 'done'); // 시드 확정본 v1을 승인한 문서
    await doc('M-EDIT', areaB, 1, 'rejected'); // 반려돼 edit로 돌아간 버전의 문서
    await doc('M-X', 'e_hr', 5, 'done'); // 영역 · 버전을 찾을 수 없는 옛 문서(목업 키)
    // [TP2601-R1-01] UUID가 아닌 area인데 model_ver는 실제 버전(1 · 2)과 같아 조인 후보가 되는 문서 — area::uuid를 먼저 평가하면 업그레이드가 멈춘다
    await doc('M-Y1', 'e_hr', 1, 'done');
    await doc('M-Y2', 'AREA-NOT-UUID', 2, 'rejected');
    await q(`insert into appr.documents (id, type, step, line, req, key, why, done_at) values ('D-1', 'dict', 'done', '{da}', 'tmod', 'dict:b', '사전', now())`);
    await migrate(owner.db, { migrationsFolder: migrations });
  });
  afterAll(async () => {
    for (const c of [app, owner]) await c?.pool.end();
    await pg?.container.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  it('[RP-R01][TP2601-01] 0009가 멈추지 않고 적용되고 지운 행이 없다', async () => {
    const n = await owner.pool.query<{ m: number; v: number; d: number }>(
      'select (select count(*) from drizzle.__drizzle_migrations)::int m, (select count(*) from model.model_versions)::int v, (select count(*) from appr.documents)::int d');
    // 적용 기록 = 저장소 마이그레이션 전부(0009 뒤 마이그레이션이 더해져도 맞게 — journal 항목 수, T-P2-605a 0010)
    const all = (JSON.parse(readFileSync(join(migrations, 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] }).entries.length;
    expect(all).toBeGreaterThanOrEqual(10);
    expect(n.rows[0]).toEqual({ m: all, v: 3, d: 7 });
  });

  it('[RP-R01][TP2601-01] review · confirmed 버전은 이전 판 스냅샷을 받는다 — 해시 = 빈 제출본의 snapshotHash(rules와 같은 값), 출처 legacy', async () => {
    const { rows } = await owner.pool.query<{ ver: number; state: string; origin: string; hash: string; seq: string; body: Record<string, unknown> }>(
      `select v.ver, v.state, s.origin, s.hash, s.seq, s.body from model.model_versions v join model.snapshots s on s.id = v.snapshot_id where v.area_id = $1 order by v.ver`, [areaA]);
    expect(rows.map((r) => [r.ver, r.state, r.origin, r.seq])).toEqual([[1, 'confirmed', 'legacy', '0'], [2, 'review', 'legacy', '0']]);
    for (const r of rows) {
      expect(r.hash).toBe(snapshotHash(LEGACY_BODY));
      expect(snapshotHash(r.body as unknown as typeof LEGACY_BODY)).toBe(r.hash);
      expect(r.body).toMatchObject({ legacy: { migration: '0009' } });
    }
    const b = await owner.pool.query<{ snapshot_id: string | null }>('select snapshot_id from model.model_versions where area_id = $1', [areaB]);
    expect(b.rows).toEqual([{ snapshot_id: null }]); // edit 버전은 그대로 비어 있다
  });

  it('[RP-R01][TP2601-01] model 문서 — 찾을 수 있는 버전이면 그 버전 스냅샷, 못 찾으면 이전 판 표시(snapshot_legacy) + 해시', async () => {
    const { rows } = await owner.pool.query<{ id: string; ver: number | null; legacy: boolean; hash: string | null; same: boolean | null }>(
      `select d.id, s.ver, d.snapshot_legacy legacy, d.snapshot_hash hash, (s.hash = d.snapshot_hash) same
         from appr.documents d left join model.snapshots s on s.id = d.snapshot_id order by d.id`);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by['M-OK']).toMatchObject({ ver: 2, legacy: false, same: true });
    expect(by['M-OLD']).toMatchObject({ ver: 1, legacy: false, same: true });
    expect(by['M-EDIT']).toMatchObject({ ver: 1, legacy: false, same: true });
    expect(by['M-X']).toMatchObject({ ver: null, legacy: true, hash: snapshotHash(LEGACY_BODY) });
    expect(by['M-Y1']).toMatchObject({ ver: null, legacy: true, hash: snapshotHash(LEGACY_BODY) });
    expect(by['M-Y2']).toMatchObject({ ver: null, legacy: true, hash: snapshotHash(LEGACY_BODY) });
    expect(by['D-1']).toMatchObject({ ver: null, legacy: false, hash: null });
    const v = await owner.pool.query<{ ok: boolean }>(
      `select (select snapshot_id from model.model_versions where area_id = $1 and ver = 2) = (select snapshot_id from appr.documents where id = 'M-OK') ok`, [areaA]);
    expect(v.rows[0]!.ok).toBe(true);
  });

  it('[RP-R01][TP2601-01] 업그레이드 뒤 제약은 그대로 — 새 문서는 이전 판 표시를 쓸 수 없고, 새 review는 스냅샷 필수', async () => {
    expect(await pgErr(app.pool.query(
      `insert into appr.documents (id, type, line, req, key, why, system_code, area, model_ver, snapshot_hash, snapshot_legacy)
       values ('M-NEW', 'model', '{da}', 'tmod', 'model:new', '새 신청', 'OLD', $1, 1, $2, true)`, [areaB, snapshotHash(LEGACY_BODY)]))).toBe('23001');
    expect(await pgErr(app.pool.query(`update appr.documents set snapshot_legacy = false where id = 'M-X'`))).toBe('23001');
    expect(await pgErr(app.pool.query(`update model.model_versions set state = 'review' where area_id = $1`, [areaB]))).toBe('23514 model_versions_snapshot_ck');
    expect(await pgErr(app.pool.query(`update appr.documents set step = 'withdrawn', done_at = now() where id = 'M-OK'`))).toBe('ok');
  });
});
