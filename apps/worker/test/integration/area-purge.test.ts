// 통합(T4) — T-P6-202 업무 영역 자동 영구 삭제 정기 작업(domain AREA_PURGE_JOB · BH-system-071 · F-916). 앱 계정(neodb_app)으로 돌린다. 시각은 주입한 시계.
// 만료 · 이력 없음 → 영구 삭제(user_areas 정리 · 감사 unassign · 감사 auto_purge 행위자 없음), 예정일 전 · 결재 중 · 확정본 · 결재 문서 · 다른 영역 참조 → 그대로(감사 없음).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as Y from 'yjs';
import { createDb, type Db } from '@neodb/db';
import { AREA_LIFE_AUDIT, AREA_PURGE_JOB, AREA_PURGE_JOB_CRON, defaultCheckPolicy } from '@neodb/domain';
import { addEntity, createDoc, SCHEMA_VER } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { collectAreaUse, createAreaPurgeJob, purgeExpiredAreas } from '../../src/jobs/area-purge.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
const sql = (q: string, p: unknown[] = []) => owner.pool.query(q, p);
const NOW = new Date('2026-12-17T03:00:00Z');
const PAST = '2026-12-10T00:00:00+09:00';
const FUTURE = '2026-12-30T00:00:00+09:00';

let n = 0;
/** 삭제(30일 보관) 영역 — 예정일 purgeAt */
async function deletedArea(name: string, purgeAt = PAST): Promise<string> {
  const { rows } = await sql(`insert into catalog.areas (system_code, name, created_by) values ('ERP', $1, 'tadm') returning id`, [name]);
  const id = rows[0].id as string;
  await sql(`update catalog.areas set deleted_at = $2::timestamptz - interval '30 days', deleted_by = 'tadm', purge_at = $2 where id = $1`, [id, purgeAt]);
  return id;
}
async function snapshot(id: string): Promise<string> {
  const { rows } = await sql(`insert into model.snapshots (area_id, ver, hash, body, seq, by, origin, check_ver) values ($1, 1, $2, '{}', 0, 'tmod', 'submit', $3) returning id`, [id, `${++n}`.padStart(64, 'a'), defaultCheckPolicy().ver]);
  return rows[0].id as string;
}
const audits = async (id: string) => (await sql(`select act, actor_id, why from audit.events where target like $1 order by id`, [`%${id}%`])).rows as Array<{ act: string; actor_id: string | null; why: string }>;
const exists = async (id: string) => (await sql('select 1 from catalog.areas where id = $1', [id])).rowCount === 1;

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 4);
  for (const id of ['tadm', 'tmod', 'tbiz']) await sql('insert into iam.users (id, name, mail) values ($1, $2, $3)', [id, `시험 ${id}`, `${id}@neodb.test`]);
  await seedCatalogDefaults(owner.db);
  await sql(`insert into catalog.systems (code, name, dbms, dbms_version, schema_name) values ('ERP', 'ERP', 'Oracle', '19c', 'ERP')`);
}, 300_000);
afterAll(async () => {
  await Promise.all([owner?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

describe('[BH-system-071] 업무 영역 자동 영구 삭제(catalog.areas_purge)', () => {
  it('정기 작업 정의 — 이름 · 주기(매일 00:20 KST)는 domain 계약 그대로', () => {
    const j = createAreaPurgeJob({ getDb: () => app.db });
    expect(j.name).toBe(AREA_PURGE_JOB);
    expect(j.cron).toBe(AREA_PURGE_JOB_CRON);
  });

  it('[F-916] 만료 · 이력 없음만 지우고, 예정일 전 · 결재 중 · 확정본 · 결재 문서 · 참조는 그대로(감사 없음)', async () => {
    const gone = await deletedArea('지울영역');
    await sql(`insert into iam.user_areas (user_id, area_id, "by") values ('tbiz', $1, 'tadm')`, [gone]);
    const early = await deletedArea('아직영역', FUTURE);
    const review = await deletedArea('결재중영역');
    await sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1`, [review, await snapshot(review)]);
    const conf = await deletedArea('확정영역');
    await sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1`, [conf, await snapshot(conf)]);
    await sql(`update model.model_versions set state = 'confirmed' where area_id = $1`, [conf]);
    const docd = await deletedArea('문서영역');
    const s = await snapshot(docd);
    await sql(`insert into appr.documents (id, type, step, line, system_code, req, key, area, model_ver, title, why, done_at, snapshot_id, snapshot_hash)
      values ('REQ-2026-7001', 'model', 'withdrawn', '{da}', 'ERP', 'tmod', $2, $1, 1, 't', '시험', now(), $3, $4)`, [docd, `model:${docd}`, s, `${n}`.padStart(64, 'a')]);
    const reffed = await deletedArea('참조된영역');
    const { rows } = await sql(`insert into catalog.areas (system_code, name, created_by) values ('ERP', '참조하는영역', 'tadm') returning id`);
    const doc = createDoc({ systemCode: 'ERP', area: rows[0].id, ver: 1 });
    addEntity(doc, { name: '참조', phys: 'R', ref: { area: reffed, id: 'E', ver: 1 }, attrs: [] });
    await sql('insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, $2, $3, $4)', [rows[0].id, 'manual', Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    expect((await collectAreaUse(app.db, reffed)).refBy).toEqual(['참조하는영역']);

    const r = await purgeExpiredAreas(app.db, NOW);
    expect(r.purged).toEqual([{ areaId: gone, name: '지울영역', systemCode: 'ERP' }]);
    expect(Object.fromEntries(r.skipped.map((x) => [x.areaId, x.reason]))).toEqual({ [review]: 'review', [conf]: 'has_history', [docd]: 'has_history', [reffed]: 'has_history' });
    expect(await exists(gone)).toBe(false);
    expect((await sql('select 1 from iam.user_areas where area_id = $1', [gone])).rowCount).toBe(0);
    expect((await audits(gone)).map((a) => [a.act, a.actor_id])).toEqual([[AREA_LIFE_AUDIT.unassign, 'system'], [AREA_LIFE_AUDIT.auto_purge, 'system']]); // T-P6-405 · D-190 AREA_AUTO_PURGE_ACTOR
    for (const id of [early, review, conf, docd, reffed]) {
      expect(await exists(id), id).toBe(true);
      expect((await audits(id)).map((a) => a.act), id).not.toContain(AREA_LIFE_AUDIT.auto_purge);
    }
    // 다시 돌려도 같은 결과(멱등) — 지울 것이 없다
    expect((await purgeExpiredAreas(app.db, NOW)).purged).toEqual([]);
  });

  it('[TP6202-01][F-916] 다른 영역의 지금 결재 중 · 확정 버전 사본에만 남은 참조(작업본 없음)도 참조로 센다 — 영역 유지 · 자동 삭제 감사 없음', async () => {
    const targets: string[] = [];
    for (const st of ['review', 'confirmed'] as const) {
      const t = await deletedArea(`사본참조대상-${st}`);
      targets.push(t);
      const { rows } = await sql(`insert into catalog.areas (system_code, name, created_by) values ('ERP', $1, 'tadm') returning id`, [`사본참조원-${st}`]);
      const src = rows[0].id as string;
      const body = { entities: [{ id: 'S1', name: '사본참조', phys: 'SR', ref: { area: t, id: 'E', ver: 1 }, attrs: [] }], relations: [], views: [], memos: [] };
      const s = await sql(`insert into model.snapshots (area_id, ver, hash, body, seq, by, origin, check_ver) values ($1, 1, $2, $3, 0, 'tmod', 'submit', $4) returning id`,
        [src, `${++n}`.padStart(64, 'c'), JSON.stringify(body), defaultCheckPolicy().ver]);
      await sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1`, [src, s.rows[0].id]);
      if (st === 'confirmed') await sql(`update model.model_versions set state = 'confirmed' where area_id = $1`, [src]);
      expect((await collectAreaUse(app.db, t)).refBy, st).toEqual([`사본참조원-${st}`]);
    }
    const r = await purgeExpiredAreas(app.db, NOW);
    for (const t of targets) {
      expect(r.skipped.find((x) => x.areaId === t)?.reason, t).toBe('has_history');
      expect(await exists(t), t).toBe(true);
      expect((await audits(t)).map((a) => a.act), t).not.toContain(AREA_LIFE_AUDIT.auto_purge);
    }
    expect(r.purged.filter((x) => targets.includes(x.areaId))).toEqual([]);
  });
});
