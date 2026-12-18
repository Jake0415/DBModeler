import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { termSigHash } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, readTermSigSources, type Db } from '../../src/index.js';

// T-P6-302b · D-188 3항 — 참조 서명 근거 읽기(F-696): 용어 · 단어(wordIds 순서) · 도메인 · 분류의 판 + 그룹 id(rev 없음), 없는 id는 빠짐
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

describe('readTermSigSources(D-188)', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    const q = (s: string) => owner.pool.query(s);
    await q("insert into dict.domain_groups (id, src, name, description, rev) values ('G1', 'org', '식별', '', 7)");
    await q("insert into dict.domain_classes (id, src, group_id, name, ver) values ('C1', 'org', 'G1', '번호', 3)");
    await q("insert into dict.words (id, src, name, abbr, chosung, ver) values ('W-1', 'org', '고객', 'CUST', 'ㄱㄱ', 2), ('W-2', 'org', '번호', 'NO', 'ㅂㅎ', 5)");
    await q("insert into dict.domains (id, src, name, chosung, data_type, length, group_id, class_id, ver) values ('D-1', 'org', '번호V10', 'ㅂㅎ', 'VARCHAR', 10, 'G1', 'C1', 4)");
    await q("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-2', 'org', '글V100', 'ㄱ', 'VARCHAR', 100)");
    // 단어 순서는 wordIds 순서(W-2 · W-1 — id 순과 다르게) · 없는 단어 id(W-X)는 빠진다
    await q("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids, ver) values ('T-1', 'org', '번호고객', 'NO_CUST', 'ㅂㅎㄱㄱ', 'D-1', '{W-2,W-1,W-X}', 6)");
    await q("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-2', 'org', '설명', 'DESC', 'ㅅㅁ', 'D-2')");
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('판 값 · 단어 순서 · 그룹 id(rev 없음)를 읽는다 · 요청 순서대로 · 없는 id는 빠진다', async () => {
    const out = await readTermSigSources(app.db, ['T-2', 'T-NONE', 'T-1']);
    expect(out).toEqual([
      { term: { id: 'T-2', ver: 1 }, words: [], dom: { id: 'D-2', ver: 1 }, cls: null, grp: null },
      {
        term: { id: 'T-1', ver: 6 },
        words: [{ id: 'W-2', ver: 5 }, { id: 'W-1', ver: 2 }],
        dom: { id: 'D-1', ver: 4 }, cls: { id: 'C1', ver: 3 }, grp: { id: 'G1' },
      },
    ]);
    expect(JSON.stringify(out)).not.toContain('"rev"');
  });

  it('빈 목록이면 질의 없이 빈 배열 · 같은 id 두 번은 한 번', async () => {
    expect(await readTermSigSources(app.db, [])).toEqual([]);
    expect((await readTermSigSources(app.db, ['T-1', 'T-1'])).map((s) => s.term.id)).toEqual(['T-1']);
  });

  it('도메인에 그룹이 없으면 분류의 그룹 id · 도메인이 분류 · 그룹 없으면 cls · grp null(TP6302b-01 분기)', async () => {
    // dom null 분기는 스키마상 닿지 않는다 — terms.domain_id는 NOT NULL + domains FK(방어 분기)
    const q = (s: string) => owner.pool.query(s);
    await q("insert into dict.domains (id, src, name, chosung, data_type, length, class_id, ver) values ('D-3', 'org', '번호V20', 'ㅂㅎ', 'VARCHAR', 20, 'C1', 2)");
    await q("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-3', 'org', '고객번호', 'CUST_NO', 'ㄱㄱㅂㅎ', 'D-3', '{W-1}')");
    expect(await readTermSigSources(app.db, ['T-3', 'T-2'])).toEqual([
      { term: { id: 'T-3', ver: 1 }, words: [{ id: 'W-1', ver: 2 }], dom: { id: 'D-3', ver: 2 }, cls: { id: 'C1', ver: 3 }, grp: { id: 'G1' } },
      { term: { id: 'T-2', ver: 1 }, words: [], dom: { id: 'D-2', ver: 1 }, cls: null, grp: null },
    ]);
  });

  it('termSigHash와 맞물림 — 분류 판이 오르면 h가 바뀌고 그룹 rev만 오르면 그대로', async () => {
    const [before] = await readTermSigSources(app.db, ['T-1']);
    const h0 = termSigHash(before!).h;
    await owner.pool.query("update dict.domain_groups set rev = rev + 1, description = '바뀜' where id = 'G1'");
    expect(termSigHash((await readTermSigSources(app.db, ['T-1']))[0]!).h).toBe(h0);
    await owner.pool.query("update dict.domain_classes set ver = ver + 1 where id = 'C1'");
    expect(termSigHash((await readTermSigSources(app.db, ['T-1']))[0]!).h).not.toBe(h0);
  });
});
