import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { termSigHash } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P6-302c 항목 1 · D-188 4항(F-696) — 사전 검색 kind=term 항목에 참조 서명 sig(API가 readTermSigSources 한 번 + termSigHash로 채움)
type Sig = { term: string; words?: string[]; dom?: string; cls?: string; grp?: string; h: string };
type Item = { id: string; kind: string; sig?: Sig };
type Page = { items: Item[] };

describe('통합: 사전 검색 참조 서명(T-P6-302c · F-696)', () => {
  let pg: TestPg;
  let api: TestApi;
  let ck = '';
  const owner = (text: string) => pg.owner.pool.query(text);
  async function search(q: string, more: Record<string, string> = {}): Promise<Page> {
    const r = await api.call('GET', `/api/v1/dictionary/search?${new URLSearchParams({ q, ...more }).toString()}`, { cookie: ck });
    expect(r.status, r.raw).toBe(200);
    return r.body as unknown as Page;
  }
  const sigOf = (p: Page, id: string) => p.items.find((x) => x.id === id && x.kind === 'term')?.sig;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tda', roles: ['da'] });
    ck = (await api.login('tda', PW)).cookie!;
    await owner("insert into dict.domain_groups (id, src, name, description, rev) values ('G1', 'org', '식별', '', 7)");
    await owner("insert into dict.domain_classes (id, src, group_id, name, ver) values ('C1', 'org', 'G1', '번호', 3)");
    await owner("insert into dict.words (id, src, name, abbr, chosung, ver) values ('W-1', 'org', '서명고객', 'SCUST', 'ㅅㅁㄱㄱ', 2), ('W-2', 'org', '서명번호', 'SNO', 'ㅅㅁㅂㅎ', 5)");
    await owner("insert into dict.domains (id, src, name, chosung, data_type, length, group_id, class_id, ver) values ('D-1', 'org', '서명V10', 'ㅅㅁ', 'VARCHAR', 10, 'G1', 'C1', 4)");
    // 단어 순서는 wordIds 순서(W-2 · W-1)
    await owner("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids, ver) values ('T-1', 'org', '서명번호고객', 'SNO_SCUST', 'ㅅㅁㅂㅎㅅㅁㄱㄱ', 'D-1', '{W-2,W-1}', 6)");
    await owner("insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-2', 'org', '서명고객번호', 'SCUST_SNO', 'ㅅㅁㄱㄱㅅㅁㅂㅎ', 'D-1', '{W-1}'), ('T-3', 'org', '서명설명', 'SDESC', 'ㅅㅁㅅㅁ', 'D-1', '{}')");
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[F-696] term 항목에 sig — 판 값 · 단어 순서 · h가 termSigHash와 같고, kind≠term엔 sig가 없다', async () => {
    const p = await search('서명');
    const want = termSigHash({ term: { id: 'T-1', ver: 6 }, words: [{ id: 'W-2', ver: 5 }, { id: 'W-1', ver: 2 }], dom: { id: 'D-1', ver: 4 }, cls: { id: 'C1', ver: 3 }, grp: { id: 'G1' } });
    expect(sigOf(p, 'T-1')).toEqual(want);
    expect(sigOf(p, 'T-1')).toMatchObject({ term: 'T-1', words: ['W-2', 'W-1'], dom: 'D-1', cls: 'C1', grp: 'G1' });
    expect(sigOf(p, 'T-3')).toEqual(termSigHash({ term: { id: 'T-3', ver: 1 }, words: [], dom: { id: 'D-1', ver: 4 }, cls: { id: 'C1', ver: 3 }, grp: { id: 'G1' } }));
    const others = p.items.filter((x) => x.kind !== 'term');
    expect(others.map((x) => x.kind).sort()).toEqual(['domain', 'word', 'word']);
    for (const x of others) expect(x, `${x.kind}:${x.id}`).not.toHaveProperty('sig');
  });

  it('[F-696] 단어 판 · 도메인 판 하나가 바뀌면 h가 달라진다(id는 같음)', async () => {
    const before = sigOf(await search('서명'), 'T-1')!;
    await owner("update dict.words set ver = ver + 1 where id = 'W-1'");
    const afterWord = sigOf(await search('서명'), 'T-1')!;
    expect(afterWord.h).not.toBe(before.h);
    expect({ ...afterWord, h: '' }).toEqual({ ...before, h: '' });
    await owner("update dict.domains set ver = ver + 1 where id = 'D-1'");
    const afterDom = sigOf(await search('서명'), 'T-1')!;
    expect(afterDom.h).not.toBe(afterWord.h);
  });

  it('[F-696] 질의 수 고정 — term 항목 1건이든 3건이든 DB에 다녀오는 횟수가 같다(N+1 없음)', async () => {
    // 같은 종류 구성(용어만)으로 비교 — 종류마다 기본 칸 질의가 하나씩이라 종류가 섞이면 횟수가 달라진다
    const one = await api.dbHits(() => search('서명번호고객', { kind: 'term' }));
    const three = await api.dbHits(() => search('서명', { kind: 'term' }));
    expect(one.result.items.map((x) => x.kind)).toEqual(['term']);
    expect(three.result.items.map((x) => x.kind)).toEqual(['term', 'term', 'term']);
    expect(three.result.items.every((x) => x.sig)).toBe(true);
    expect(three.hits).toBe(one.hits);
  });
});
