import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-002 · F-1527(TP4G6S9-06) — 소관기관 필터의 공백 정규화를 목록 칸 · 머리 집계(normalizeOrg — JS trim + NFC)와 맞춘다.
// 탭 · 줄바꿈 · 전각 공백이 붙은 ‘-’는 목록 · 집계에서 ‘표기 없음’인데 org=- 필터에서 빠지던 것을 재현한다.

type Page = { items: Array<{ id: string; orgName?: string | null }>; commonCodeSummary?: { orgs: Array<{ org: string | null; count: number }> } };

describe('[F-1527] 공통 코드 소관기관 — 필터 공백 정규화 = 목록 · 집계', () => {
  let pg: TestPg;
  let api: TestApi;
  let ck = '';
  const search = async (qs: Record<string, string>): Promise<Page> => {
    const res = await api.app.inject({ method: 'GET', url: `/api/v1/dictionary/search?${new URLSearchParams({ kind: 'code', src: 'common', ...qs }).toString()}`, cookies: { neodb_sid: ck } });
    expect(res.statusCode, res.body).toBe(200);
    return res.json() as Page;
  };
  const ids = (p: Page) => p.items.map((x) => x.id).sort();

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tview', roles: ['modeler'] });
    await pg.db.insert(schema.userSystems).values({ userId: 'tview', systemCode: '전체' });
    ck = (await api.login('tview', PW)).cookie!;
    const o = (t: string) => pg.owner.pool.query(t);
    await o(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T.1', 1, '2025-01-01', 0, 0, 0, 0, 5, 'h')`);
    await o(`insert into dict.codes (id, src, edition_ver, name, abbr, chosung, org_name, partial, scope, target_system) values
      ('CO-1', 'common', 'T.1', '탭하이픈', 'TAB_CD', '', E'-\\t', false, 'common', null),
      ('CO-2', 'common', 'T.1', '줄바꿈하이픈', 'NL_CD', '', E'\\n- ', false, 'common', null),
      ('CO-3', 'common', 'T.1', '전각공백하이픈', 'FW_CD', '', E'\\u3000-', false, 'common', null),
      ('CO-4', 'common', 'T.1', '탭기관', 'ORG_CD', '', E'\\t외교부\\t', false, 'common', null),
      ('CO-5', 'common', 'T.1', '빈기관', 'EMPTY_CD', '', '', false, 'common', null)`);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[TP4G6S9-06] 목록 · 집계에서 표기 없음(null)인 코드는 org=- 필터에도 모두 든다 — 탭 · 줄바꿈 · 전각 공백이 붙은 ‘-’ 포함', async () => {
    const all = await search({});
    const nulls = all.items.filter((x) => x.orgName === null).map((x) => x.id).sort();
    expect(nulls).toEqual(['CO-1', 'CO-2', 'CO-3', 'CO-5']);
    expect(all.commonCodeSummary?.orgs).toContainEqual({ org: null, count: 4 });
    expect(ids(await search({ org: '-' }))).toEqual(nulls);
  });

  it('[TP4G6S9-06] 탭이 붙은 기관명도 목록 칸(외교부)과 같은 값으로 거른다', async () => {
    expect(ids(await search({ org: '외교부' }))).toEqual(['CO-4']);
    expect((await search({})).items.find((x) => x.id === 'CO-4')?.orgName).toBe('외교부');
  });
});
