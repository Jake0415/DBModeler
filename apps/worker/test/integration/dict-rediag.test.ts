// 통합(T4) — T-P3-202b 연관 재진단(MD-35): outbox dict.applied 본문의 rediag → dict.rediag 작업 → 바뀐 항목 + 이어진 항목의 dict.item_diags.
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, readItemDiag, readJudgeGens, writeOutbox } from '@neodb/db';
import { DICT_REDIAG_MAX, dictRediagOutbox, type DictRef } from '@neodb/domain';
import { readLinked as apiLinked, readRelated as apiRelated } from '../../../api/src/dict/dict-related.sql.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { createDictRediagHandler, DICT_REDIAG, readLinked, readRelatedMany, refKey, runDictRediag } from '../../src/jobs/dict-rediag.js';
import { dispatchOutbox } from '../../src/jobs/outbox.js';
import { chainHandlers } from '../../src/notify/handlers.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let own: ReturnType<typeof createDb>;
let app: ReturnType<typeof createDb>;
const q = (text: string, params: unknown[] = []) => own.pool.query(text, params);
const diag = (kind: DictRef['kind'], id: string) => readItemDiag(own.db, kind, id);
const gen = async () => (await readJudgeGens(own.db)).dict;

beforeAll(async () => {
  rpg = await startRolePg();
  own = createDb(rpg.uri('neodb_owner'), 3);
  await migrate(own.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 3);
  await q(`insert into dict.words (id, src, name, abbr, chosung) values ('W-1', 'org', '고객', 'CUST', ''), ('W-2', 'org', '번호', 'NO', ''), ('W-3', 'org', '무관', 'ETC', '')`);
  await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-1', 'org', '번호V20', '', '', 'VARCHAR')`);
  await q(`insert into dict.codes (id, src, name, abbr, chosung, domain_id) values ('C-1', 'org', '고객', 'CUST_CD', '', 'D-1')`);
  await q(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-1', 'org', '고객번호', 'CUST_NO', '', 'D-1', '{W-1,W-2}'), ('T-2', 'org', '고객코드', 'CSTM_CD', '', 'D-1', '{W-1}')`);
  await q(`insert into dict.entity_terms (id, src, name, abbr, chosung, word_ids) values ('E-1', 'org', '고객', 'CUST', '', '{W-1}')`);
});
afterAll(async () => {
  await app?.pool.end();
  await own?.pool.end();
  await rpg?.container.stop();
});
beforeEach(async () => { await q('delete from dict.item_diags'); });

describe('연관 재진단 작업(T-P3-202b)', () => {
  it('[MD-35] 바뀐 항목과 이어진 항목만 지금 세대로 다시 진단한다 — 상관없는 항목은 그대로', async () => {
    await q(`update dict.words set status = 'retired' where id = 'W-1'`);
    expect(await runDictRediag({ db: app.db }, [{ kind: 'word', id: 'W-1' }])).toEqual({ saved: 4, skipped: 0 });
    const g = await gen();
    expect(await diag('word', 'W-1')).toMatchObject({ dictGen: g, total: 3, bad: 3 });
    const t1 = (await diag('term', 'T-1'))!;
    expect(t1.rows.map((r) => [r.relation, r.id, r.why])).toEqual([['구성 단어', 'W-1', '단어가 사용 중지'], ['구성 단어', 'W-2', null], ['도메인', 'D-1', null]]);
    expect(await diag('entity-term', 'E-1')).toMatchObject({ bad: 1 });
    expect(await diag('word', 'W-3')).toBeNull();
    expect(await diag('domain', 'D-1')).toBeNull();
    await q(`update dict.words set status = 'active' where id = 'W-1'`);
  });

  it('[MD-35] 같은 사전 세대의 결과가 있으면 다시 계산하지 않고(멱등), 사전에서 지워진 항목은 건너뛴다', async () => {
    const items: DictRef[] = [{ kind: 'domain', id: 'D-1' }, { kind: 'word', id: 'W-NONE' }];
    expect(await runDictRediag({ db: app.db }, items)).toEqual({ saved: 4, skipped: 1 });
    const at = (await diag('domain', 'D-1'))!.at;
    expect(await runDictRediag({ db: app.db }, items)).toEqual({ saved: 0, skipped: 5 });
    expect((await diag('domain', 'D-1'))!.at).toBe(at);
  });

  it('[MD-35] 옛 세대 계산은 새 결과를 덮지 않는다 — 계산하는 사이 사전이 바뀌면 다시 읽어 새 세대로 저장', async () => {
    let fired = 0;
    const r = await runDictRediag({
      db: app.db,
      beforeSave: async () => {
        if (fired++) return;
        // 옛 입력을 읽은 뒤: 사전이 바뀌고, 다른 쪽(화면의 재진단)이 새 세대 결과를 먼저 저장한다
        await q(`update dict.words set status = 'retired' where id = 'W-3'`);
        await runDictRediag({ db: own.db }, [{ kind: 'word', id: 'W-3' }]);
      },
    }, [{ kind: 'word', id: 'W-3' }]);
    expect(r).toEqual({ saved: 0, skipped: 1 }); // 새 세대 결과가 이미 있다
    const d = (await diag('word', 'W-3'))!;
    expect(d.dictGen).toBe(await gen());
  });

  it('[MD-35] 계속 바뀌면 세 번까지만 다시 하고 넘어간다(옛 결과를 남기지 않음)', async () => {
    let n = 0;
    const r = await runDictRediag({ db: app.db, beforeSave: async () => { n++; await q(`update dict.words set description = $1 where id = 'W-3'`, [`바뀜 ${n}`]); } }, [{ kind: 'word', id: 'W-3' }]);
    expect([r, n]).toEqual([{ saved: 0, skipped: 1 }, 3]);
    expect(await diag('word', 'W-3')).toBeNull();
  });

  it('[MD-35] 대상이 늘어도 묶음마다 쿼리 수가 같다 — 대상 수에 비례하지 않는다', async () => {
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-S', 'org', '작은V1', '', '', 'VARCHAR'), ('D-B', 'org', '큰V1', '', '', 'VARCHAR')`);
    const fill = (d: string, n: number) => q(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) select $1 || '-' || i, 'org', '고객번호' || i, 'CUST_NO', '', $1, '{W-1,W-2}' from generate_series(1, $2) i`, [d, n]);
    await fill('D-S', 5);
    await fill('D-B', 1200);
    const count = async (id: string) => {
      const c = createDb(rpg.uri('neodb_app'), 1);
      let n = 0;
      c.pool.on('connect', (cl) => { const real = cl.query.bind(cl); (cl as unknown as { query: unknown }).query = (...a: unknown[]) => { n++; return (real as (...x: unknown[]) => unknown)(...a); }; });
      const r = await runDictRediag({ db: c.db }, [{ kind: 'domain', id }]);
      await c.pool.end();
      return { n, saved: r.saved };
    };
    const small = await count('D-S');
    const big = await count('D-B');
    expect([small.saved, big.saved]).toEqual([6, 1201]);
    // 1,201개 = 500개씩 세 묶음
    expect(big.n).toBeLessThanOrEqual(small.n * 3);
    expect(await diag('domain', 'D-B')).toMatchObject({ total: 1200 });
    expect((await diag('term', 'D-B-777'))!.rows.map((x) => x.name)).toEqual(expect.arrayContaining(['고객', '번호', '큰V1']));
  });

  it('중단 신호가 오면 던진다(다음 시도가 이어서)', async () => {
    await expect(runDictRediag({ db: app.db, signal: AbortSignal.abort() }, [{ kind: 'word', id: 'W-3' }])).rejects.toThrow();
  });

  it('[MD-35] outbox dict.applied → 판정 훑기와 함께 재진단 작업을 만든다 · 옛 본문(rediag 없음)은 작업 없음 · 틀린 본문은 다시 시도', async () => {
    const sent: Array<[string, object]> = [];
    const woke: string[] = [];
    const h = chainHandlers(async (e) => { woke.push(e.bizKey); }, createDictRediagHandler(() => ({ send: async (name, data) => { sent.push([name, data]); return 'id'; } })));
    const put = (bizKey: string, payload: Record<string, unknown>) => app.db.transaction((tx) => writeOutbox(tx, { bizKey, topic: 'dict.applied', payload }));
    await app.db.transaction((tx) => writeOutbox(tx, dictRediagOutbox('dict.applied:R-1', [{ kind: 'word', id: 'W-1' }], { docId: 'R-1' })));
    await put('dict.applied:R-0', { docId: 'R-0' });
    await put('dict.applied:R-9', { rediag: [{ kind: '모름', id: 'x' }] });
    const r = await dispatchOutbox(app.pool as pg.Pool, { handlers: { 'dict.applied': h } });
    expect(r).toEqual({ delivered: 2, retried: 1, failed: 0 });
    expect(sent).toEqual([[DICT_REDIAG, { items: [{ kind: 'word', id: 'W-1' }] }]]);
    expect(woke.sort()).toEqual(['dict.applied:R-0', 'dict.applied:R-1', 'dict.applied:R-9']);
    await expect(createDictRediagHandler(() => ({ send: async () => null }))({ id: 1, bizKey: 'x', topic: 'dict.applied', payload: { rediag: Array(DICT_REDIAG_MAX + 1).fill({ kind: 'word', id: 'a' }) }, attempt: 1 }, {})).rejects.toThrow(/본문/);
  });

  it('[MD-35] 화면(apps/api)과 같은 입력 · 같은 이어진 항목을 읽는다', async () => {
    const refs = [{ kind: 'word', id: 'W-1' }, { kind: 'word', id: 'W-2' }, { kind: 'domain', id: 'D-1' }, { kind: 'term', id: 'T-1' }, { kind: 'term', id: 'T-2' }, { kind: 'entity-term', id: 'E-1' }, { kind: 'code', id: 'C-1' }, { kind: 'word', id: 'W-NONE' }] as DictRef[];
    const keys = (xs: readonly DictRef[]) => [...new Set(xs.map(refKey))].sort();
    for (const ref of refs) {
      const want: unknown = JSON.parse(JSON.stringify(await apiRelated(own.db as never, ref)), (k, v: unknown) => (k === 'domainId' ? undefined : v)); // 화면 쪽 행에는 규칙이 쓰지 않는 domainId가 더 있다
      expect((await readRelatedMany(own.db, refs)).get(refKey(ref)) ?? null, ref.id).toEqual(want);
      expect(keys(await readLinked(own.db, [ref])), ref.id).toEqual(keys(await apiLinked(own.db as never, ref)));
    }
    expect(keys(await readLinked(own.db, refs))).toEqual([...new Set((await Promise.all(refs.map((r) => apiLinked(own.db as never, r)))).flat().map(refKey))].sort());
    expect((await readRelatedMany(own.db, refs)).get('code|C-1')!.terms!.map((t) => t.id)).toEqual(['T-2']);
    expect((await readLinked(own.db, [{ kind: 'domain', id: 'D-1' }])).map((x) => x.id).sort()).toEqual(['C-1', 'T-1', 'T-2']);
  });
});
