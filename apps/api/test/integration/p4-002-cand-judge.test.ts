import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002 통합 — 마이그레이션 0036(MD-42): 후보(dict.candidates)가 생기거나 닫히면 사전 판정 세대(model.judge_gens dict)가 오르고
// 그 이름 키가 바뀐 참조(model.judge_dirty)로 남는다 — worker 판정이 그 이름을 쓰는 속성을 다시 판정해 W-UNREG → W-CAND가 된다.
// 앱 계정(neodb_app)으로 쓴다(트리거 함수는 정의자 권한 — 앱이 세대 표를 직접 쓰지 못해도 오른다).

describe('통합: 후보 표 → 판정 세대(0036 · MD-42)', () => {
  let pg: TestPg;
  const gen = async () => Number((await pg.owner.pool.query("select gen from model.judge_gens where kind = 'dict'")).rows[0].gen);
  const dirtyKeys = async (after: number) =>
    (await pg.owner.pool.query("select ref_kind, ref_key from model.judge_dirty where kind = 'dict' and gen > $1 order by ref_kind, ref_key", [after])).rows.map((r) => `${r.ref_kind}|${r.ref_key}`);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await addUser(pg.db, { id: 'tmod', roles: ['modeler'] });
  }, 300_000);
  afterAll(async () => { await pg?.stop(); });

  it('[MD-42] 0036 — 마이그레이션이 올라가고, 후보 등록 · 닫힘마다 사전 세대가 오르며 이름 키(name:)가 바뀐 참조로 남는다', async () => {
    const tr = await pg.owner.pool.query("select tgname from pg_trigger where tgrelid = 'dict.candidates'::regclass and not tgisinternal order by tgname");
    expect(tr.rows.map((r) => r.tgname)).toEqual(expect.arrayContaining(['judge_touch_cand', 'judge_touch_cand_truncate']));
    const g0 = await gen();
    // 앱 계정으로 후보 등록
    const ins = await pg.pool.query("insert into dict.candidates (kind, name, name_key, created_by) values ('word', ' 빙글 ', '빙글', 'tmod') returning id");
    const g1 = await gen();
    expect(g1).toBeGreaterThan(g0);
    expect(await dirtyKeys(g0)).toEqual(['word|name:빙글']);
    // 닫힘(반려)도 다시 판정할 대상 — 세대가 또 오른다
    await pg.pool.query("update dict.candidates set closed = 'rejected', closed_why = '시험', closed_by = 'tmod', closed_at = now() where id = $1", [ins.rows[0].id]);
    expect(await gen()).toBeGreaterThan(g1);
    expect(await dirtyKeys(g1)).toEqual(['word|name:빙글']);
    // 앱 계정은 트리거 함수를 직접 부르지 못한다
    await expect(pg.pool.query('select model.judge_touch_cand()')).rejects.toThrow();
  });
});
