// 통합(T4) — T-P6-302c 항목 3 · D-188 5항(F-696): 판정 작업(judge.scan → judge.build)이 저장 참조 서명과 지금 서명(readTermSigSources + termSigHash)을 비교한다.
// 저장 서명 same → 연결 기준 변경 아님 · 도메인 판이 오르면(changed) → link_basis_changed · 저장 서명 없는 옛 연결은 추정(D-112) 그대로.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import * as Y from 'yjs';
import { appendYdocUpdates, createDb, type Db } from '@neodb/db';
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
});
