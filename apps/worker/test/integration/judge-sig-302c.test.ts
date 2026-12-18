// 통합(T4) — T-P6-302c 항목 3 · D-188 5항(F-696): 판정 작업(judge.scan → judge.build)이 저장 참조 서명과 지금 서명(readTermSigSources + termSigHash)을 비교한다.
// 저장 서명 same → 연결 기준 변경 아님 · 도메인 판이 오르면(changed) → link_basis_changed · 저장 서명 없는 옛 연결은 추정(D-112) 그대로.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import * as Y from 'yjs';
import { appendYdocUpdates, createDb, readTermSigSources, type Db } from '@neodb/db';
import { addEntity, createDoc, setAttrStd, type AttrInput } from '@neodb/model-doc';
import { termSigHash } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { runJudgeBuild } from '../../src/judge/build.js';
import { runJudgeScan } from '../../src/judge/scan.js';
import { createLogger } from '../../src/log.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
const log = createLogger({ write: () => true });

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 4);
}, 300_000);
afterAll(async () => {
  await Promise.all([owner?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

const scan = () => runJudgeScan({ db: app.db, log, sendBuild: async (d) => { await runJudgeBuild({ db: app.db, log }, d); return 'job'; } });
const reasons = async (area: string) => Object.fromEntries((await app.pool.query<{ item_id: string; reason: string | null; term_id: string | null }>(
  'select item_id, reason, term_id from model.attr_idx where area_id = $1', [area])).rows.map((r) => [r.item_id, r]));
const at = (id: string, name: string, phys: string): AttrInput => ({ id, name, phys, type: 'V', len: 20 });

describe('[F-696][MD-51] 판정 작업 — 저장 참조 서명 비교', () => {
  it('저장 서명 same → 사유 없음 · 도메인 판 오름(changed) → link_basis_changed · 저장 서명 없는 연결은 추정 그대로', async () => {
    await app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-S1', 'org', '서명', 'SIG', 'ㅅ'), ('W-S2', 'org', '순번', 'SEQ', 'ㅅ')");
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-S1', 'org', '순번V20', 'ㅅ', 'VARCHAR', 20)");
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-S1', 'org', '서명순번', 'SIG_SEQ', 'ㅅ', 'D-S1', '{W-S1,W-S2}')");
    const saved = termSigHash({ term: { id: 'T-S1', ver: 1 }, words: [{ id: 'W-S1', ver: 1 }, { id: 'W-S2', ver: 1 }], dom: { id: 'D-S1', ver: 1 } });
    const a = await ensureArea(app.pool, { system: 'SG' });
    const doc = createDoc({ systemCode: 'SG', area: a, ver: 1 });
    addEntity(doc, { id: 'e1', name: '서명', phys: 'TB_SIG', attrs: [at('s1', '서명순번', 'SIG_SEQ'), at('s2', '서명순번', 'SIG_SEQ')] });
    setAttrStd(doc, 'e1', 's1', { s: 'ok', term: 'T-S1', sig: saved });
    setAttrStd(doc, 'e1', 's2', { s: 'ok', term: 'T-S1' });
    await appendYdocUpdates(app.db, [{ areaId: a, ver: 1, seq: 1, update: Buffer.from(Y.encodeStateAsUpdate(doc)) }]);

    await scan();
    const before = await reasons(a);
    expect(before.s1).toMatchObject({ term_id: 'T-S1' });
    expect(before.s1!.reason).not.toBe('link_basis_changed');
    expect(before.s2!.reason).not.toBe('link_basis_changed');

    // 도메인 정의만 바뀜(약어 · 물리명 그대로) — 추정으로는 못 잡는 경우(D-112 ①)
    await app.pool.query("update dict.domains set ver = ver + 1, length = 30 where id = 'D-S1'");
    await scan();
    const after = await reasons(a);
    expect(after.s1!.reason).toBe('link_basis_changed');
    expect(after.s2!.reason).not.toBe('link_basis_changed');
  });

  // 수정 1 [TP6302c-01]: 연결 용어의 구성 단어 · 도메인(지금 서명 ∪ 저장 서명)이 영향 항목(judge_refs)에 있어야 items 짓기가 그 항목을 다시 판정한다
  const refsOf = async (area: string, item: string) => (await app.pool.query<{ ref_kind: string; ref_key: string }>(
    'select ref_kind, ref_key from model.judge_refs where area_id = $1 and item_id = $2', [area, item])).rows.map((r) => `${r.ref_kind}|${r.ref_key}`);
  const linkedDoc = async (term: string, sig: Awaited<ReturnType<typeof sigOf>>) => {
    const a = await ensureArea(app.pool, { system: 'SG' });
    const doc = createDoc({ systemCode: 'SG', area: a, ver: 1 });
    addEntity(doc, { id: 'e1', name: '서명', phys: 'TB_SIG', attrs: [at('s1', '서명순번', 'SIG_SEQ')] });
    setAttrStd(doc, 'e1', 's1', { s: 'ok', term, sig });
    await appendYdocUpdates(app.db, [{ areaId: a, ver: 1, seq: 1, update: Buffer.from(Y.encodeStateAsUpdate(doc)) }]);
    return a;
  };
  const sigOf = async (term: string) => termSigHash((await readTermSigSources(app.db, [term]))[0]!);
  const seedWords = async () => {
    await app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-S1', 'org', '서명', 'SIG', 'ㅅ'), ('W-S2', 'org', '순번', 'SEQ', 'ㅅ') on conflict do nothing");
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-S1', 'org', '순번V20', 'ㅅ', 'VARCHAR', 20) on conflict do nothing");
  };

  it('[TP6302c-01] 이름 분해에 없는 연결 용어 단어(W-X) → judge_refs 행 · W-X 판 오름 → link_basis_changed', async () => {
    await seedWords();
    await app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-X', 'org', '별도', 'SEP', 'ㅂ')");
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X', 'org', '서명순번', 'SIG_SEQ', 'ㅅ', 'D-S1', '{W-S1,W-X}')");
    const a = await linkedDoc('T-X', await sigOf('T-X'));
    await scan();
    const refs = await refsOf(a, 's1');
    expect(refs).toContain('word|id:W-X');
    expect(refs).toContain('domain|id:D-S1');
    expect((await reasons(a)).s1!.reason).not.toBe('link_basis_changed');

    await app.pool.query("update dict.words set ver = ver + 1, abbr = 'SEP2' where id = 'W-X'");
    await scan();
    expect((await reasons(a)).s1!.reason).toBe('link_basis_changed');
  });

  it('[TP6302c-01] 연결 용어 도메인 판만 오름 → judge_refs domain 행으로 다시 판정 → link_basis_changed', async () => {
    await seedWords();
    await app.pool.query("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-Y', 'org', '순번V10', 'ㅅ', 'VARCHAR', 10)");
    await app.pool.query("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-Y', 'org', '서명순번', 'SIG_SEQ', 'ㅅ', 'D-Y', '{W-S1,W-S2}')");
    const a = await linkedDoc('T-Y', await sigOf('T-Y'));
    await scan();
    expect(await refsOf(a, 's1')).toContain('domain|id:D-Y');
    expect((await reasons(a)).s1!.reason).not.toBe('link_basis_changed');

    await app.pool.query("update dict.domains set ver = ver + 1, length = 12 where id = 'D-Y'");
    await scan();
    expect((await reasons(a)).s1!.reason).toBe('link_basis_changed');
  });
});
