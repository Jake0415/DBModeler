import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-902 통합 — 표준코드 · 코드값 신청 → 승인 반영(자체 규격 · 상태 · 유효기간 · 전체 중단), 코드 그룹 후보, 남의 시스템 전용 코드 가림(R-28), 역할별 허용
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; out?: boolean }> = {
  tmod: { roles: ['modeler'], systems: ['ERP'] }, tda: { roles: ['da'], systems: ['ERP'] }, town: { roles: ['owner'], systems: ['ERP'] },
  // 외주 — 담당 시스템(ERP)만 본다
  tout: { roles: ['modeler'], systems: ['ERP'], out: true },
  tnone: { roles: [], systems: ['ERP'] },
};

describe('통합: 표준코드 · 코드값 · 코드 그룹(T-P3-902)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; ifMatch?: number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST') headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const request = (items: unknown[], who = 'tmod') => req('POST', '/approvals', { who, body: { type: 'dict', basket: `c-${++seq}`, title: `코드 신청 ${seq}`, why: '코드 신청 시험', items } });
  const act = (who: string, id: string, rev: number) => req('POST', `/approvals/${id}/approve`, { who, ifMatch: rev, body: {} });
  /** 신청 → DA 승인 → (끼어들기) → 최종 승인 */
  async function flow(items: unknown[], between?: () => Promise<unknown>): Promise<Reply> {
    const d = await request(items);
    expect(d.status, d.raw).toBe(201);
    const a = await act('tda', d.body.id as string, 1);
    expect(a.status, a.raw).toBe(200);
    await between?.();
    return act('town', d.body.id as string, 2);
  }
  const owner = async (text: string, params: unknown[] = []): Promise<J[]> => (await pg.owner.pool.query(text, params)).rows as J[];
  const codeRow = async (name: string) => (await owner('select id, ver, domain_id, own_type, own_length from dict.codes where name = $1', [name]))[0]!;
  const valuesOf = (id: unknown) => owner('select value, meaning, parent_value, sort, status, valid_to::text as valid_to from dict.code_values where code_id = $1 order by sort, value', [id]);
  const add = (name: string, abbr: string, after: J, o: J = {}) => ({ key: `a-${abbr}`, kind: 'code', op: 'add', name, abbr, after, ...o });
  const chg = (c: J, name: string, abbr: string, after: J) => ({ key: `c-${abbr}`, kind: 'code', op: 'change', itemId: c.id, itemVer: c.ver, name, abbr, after });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'RQMS']) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      if (o.out) await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    await owner(`insert into dict.domains (id, src, name, chosung, data_type, length, allowed, scope, target_system) values
      ('D-1', 'org', '코드C2', '', 'CHAR', 2, '', 'common', null), ('D-2', 'org', '상태V3', '', 'VARCHAR', 3, '', 'common', null), ('D-9', 'org', '남의C2', '', 'CHAR', 2, '', 'system', 'RQMS')`);
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values
      ('C-1', 'org', '공통상태', 'CMN_ST', '', 'D-1', 'common', null), ('C-2', 'org', '업무상태', 'ERP_ST', '', 'D-1', 'system', 'ERP'), ('C-3', 'org', '남의비밀', 'RQ_SEC', '', 'D-1', 'system', 'RQMS'),
      ('C-4', 'org', '다른규격', 'OTH_CD', '', 'D-2', 'common', null), ('C-5', 'org', '남의도메인', 'OTH_DM', '', 'D-9', 'common', null)`);
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, status) values ('C-6', 'org', '옛코드', 'OLD_CD', '', 'retired')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-1', '01', '접수', 1, 'active'), ('C-1', '02', '옛값', 2, 'retired'), ('C-3', '99', '비밀값', 1, 'active')`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, code_id) values ('T-1', 'org', '상태코드', 'ST_CD', '', 'D-1', 'C-2'), ('T-2', 'org', '남의용어', 'RQ_TM', '', 'D-1', 'C-3')`);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[MD-30][MD-31] 자체 규격 코드 신청 → 반영 — 앞자리 0 · 미사용 · 상위 값 · 유효기간, 상세 응답에 자체 규격', async () => {
    const f = await flow([add('진행상태', 'PRG_ST', { ownType: 'VARCHAR', ownLength: 3, structure: 'tree', values: [
      { value: '001', meaning: '접수', sort: 1 }, { value: '01', meaning: '세부', sort: 2, parentValue: '001', validTo: '2027-12-31' }, { value: '9', meaning: '안씀', sort: 3, status: 'retired' },
    ] })]);
    expect(f.status, f.raw).toBe(200);
    const c = await codeRow('진행상태');
    expect(c).toMatchObject({ own_type: 'VARCHAR', own_length: 3, domain_id: null });
    expect(await valuesOf(c.id)).toEqual([
      { value: '001', meaning: '접수', parent_value: null, sort: 1, status: 'active', valid_to: null }, { value: '01', meaning: '세부', parent_value: '001', sort: 2, status: 'active', valid_to: '2027-12-31' },
      { value: '9', meaning: '안씀', parent_value: null, sort: 3, status: 'retired', valid_to: null },
    ]);
    expect((await req('GET', `/dictionary/code/${c.id as string}`, { who: 'tnone' })).body).toMatchObject({ code: { ownType: 'VARCHAR', ownLength: 3 } });
    // 변경 — 유효기간 칸이 없으면 지금 값 그대로, 목록에서 빠진 값은 사용 중지, 미사용 값은 다시 사용
    const g = await flow([chg(c, '진행상태', 'PRG_ST', { values: [{ value: '01', meaning: '세부2', sort: 1 }, { value: '9', meaning: '다시', sort: 2 }] })]);
    expect(g.status, g.raw).toBe(200);
    expect(await valuesOf(c.id)).toEqual([
      { value: '001', meaning: '접수', parent_value: null, sort: 1, status: 'retired', valid_to: null }, { value: '01', meaning: '세부2', parent_value: null, sort: 1, status: 'active', valid_to: '2027-12-31' },
      { value: '9', meaning: '다시', parent_value: null, sort: 2, status: 'active', valid_to: null },
    ]);
  });

  it('[MD-30] 도메인을 고르면 자체 규격이 비워지고(칸을 보내지 않아도), 도메인을 비우면 자체 규격을 저장한다', async () => {
    expect((await flow([add('규격바꿈', 'SPC_CD', { ownType: 'CHAR', ownLength: 2, values: [{ value: '01', meaning: '하나' }] })])).status).toBe(200);
    const g = await flow([{ ...chg(await codeRow('규격바꿈'), '규격바꿈', 'SPC_CD', {}), dom: '코드C2' }]);
    expect(g.status, g.raw).toBe(200);
    expect(await codeRow('규격바꿈')).toMatchObject({ domain_id: 'D-1', own_type: null, own_length: null });
    const h = await flow([chg(await codeRow('규격바꿈'), '규격바꿈', 'SPC_CD', { dom: '', ownType: 'NUMERIC', ownLength: 2 })]);
    expect(h.status, h.raw).toBe(200);
    expect(await codeRow('규격바꿈')).toMatchObject({ domain_id: null, own_type: 'NUMERIC', own_length: 2 });
  });

  it('[MD-30] 도메인도 자체 규격도 없는 신규 코드는 막는다 · 옛 코드의 설명 변경 · 조회는 막지 않는다', async () => {
    const r = await request([add('규격없음', 'NO_SPC', { values: [{ value: '1', meaning: '하나' }] })]);
    expect([r.status, r.body.code], r.raw).toEqual([400, 'VALIDATION_FORMAT']);
    expect(r.raw).toContain('도메인도 자체 규격(타입 · 길이)도 없음');
    const chk = await req('POST', '/dictionary/check', { who: 'tmod', body: { items: [{ key: 'x', kind: 'code', op: 'add', name: '규격없음', abbr: 'NO_SPC', vals: [{ v: '1', nm: '하나' }] }] } });
    expect(chk.body).toMatchObject({ blocking: true, results: [{ problems: [{ f: 'dom', lvl: 'block', rule: 'code.spec' }] }] });
    await owner(`insert into dict.codes (id, src, name, abbr, chosung) values ('C-7', 'org', '규격없는옛코드', 'OLD_NS', '')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort) values ('C-7', '1', '하나', 1)`);
    expect((await req('GET', '/dictionary/code/C-7', { who: 'tnone' })).body).toMatchObject({ code: { ownType: null, ownLength: null } });
    const f = await flow([chg({ id: 'C-7', ver: 1 }, '규격없는옛코드', 'OLD_NS', { description: '설명' })]);
    expect(f.status, f.raw).toBe(200);
  });

  it('[MD-31] 승인 때 전체 다시 검사 — 그사이 도메인이 바뀌어 하나라도 걸리면 같은 문서의 다른 항목도 반영하지 않는다', async () => {
    await owner(`insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-3', 'org', '바뀔C2', '', 'CHAR', 2)`);
    const f = await flow([
      add('함께신청', 'WITH_CD', { ownType: 'CHAR', ownLength: 1, values: [{ value: 'A', meaning: '가' }] }),
      add('걸릴코드', 'HIT_CD', { values: [{ value: '01', meaning: '하나' }] }, { dom: '바뀔C2' }),
    ], () => owner(`update dict.domains set allowed = '10:열, 20:스물' where id = 'D-3'`));
    expect([f.status, f.body.code], f.raw).toEqual([409, 'CONFLICT_STATE']);
    expect((f.body.detail as { recheck: J[] }).recheck).toEqual([{ key: 'a-HIT_CD', message: '도메인 바뀔C2 허용값에 없는 값: 01' }]);
    expect(await owner(`select name from dict.codes where name in ('함께신청', '걸릴코드')`)).toEqual([]);
    expect(await owner(`select 1 from dict.code_values where value in ('A') and meaning = '가'`)).toEqual([]);
  });

  it('[MD-31] 같은 문서의 도메인(수정 1 · 04) — 더하거나 바꾸는 도메인의 최종 길이 · 허용값으로 코드값을 검사한다(미리 검사 · 신청 · 승인)', async () => {
    await owner(`insert into dict.domain_groups (id, src, name) values ('G-1', 'org', '시험그룹')`);
    await owner(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-1', 'org', 'G-1', '동행')`);
    await owner(`insert into dict.domains (id, src, name, chosung, data_type, length, allowed, class_id, group_id) values ('D-4', 'org', '동행C2', '', 'CHAR', 2, '01:하나', 'DC-1', 'G-1')`);
    const dAdd = { key: 'd2', kind: 'domain', op: 'add', name: '동행C3', abbr: '', after: { dataType: 'CHAR', length: 3, allowed: '001:가, 002:나', classId: 'DC-1', groupId: 'G-1' } };
    const dChg = { key: 'd', kind: 'domain', op: 'change', itemId: 'D-4', itemVer: 1, name: '동행C2', abbr: '', after: { length: 4, allowed: '' } };
    const code = (abbr: string, dom: string, vals: string[]) => add(`동행코드${abbr}`, abbr, { values: vals.map((value) => ({ value, meaning: `뜻${value}` })) }, { dom });
    const preview = async (d: J, dom: string, vals: string[]) => {
      const r = await req('POST', '/dictionary/check', { who: 'tmod', body: { items: [d, { key: 'c', kind: 'code', op: 'add', name: '동행미리', abbr: 'PRE_CD', dom, vals: vals.map((v) => ({ v, nm: v })) }] } });
      expect(r.status, r.raw).toBe(200);
      return (r.body.results as Array<{ problems: J[] }>)[1]!.problems.filter((p) => p.lvl === 'block').map((p) => p.msg);
    };
    const pAdd = { key: 'd', kind: 'domain', op: 'add', name: '동행C3', abbr: '', dataType: 'CHAR', length: 3, allowed: '001:가, 002:나' };
    const pChg = { key: 'd', kind: 'domain', op: 'change', id: 'D-4', name: '동행C2', abbr: '', length: 4, allowed: '' };
    expect(await preview(pAdd, '동행C3', ['001'])).toEqual([]);
    expect(await preview(pAdd, '동행C3', ['009'])).toEqual(['도메인 동행C3 허용값에 없는 값: 009']);
    expect(await preview(pChg, '동행C2', ['0001'])).toEqual([]);
    expect(await preview(pChg, '동행C2', ['01'])).toEqual(['도메인 동행C2 길이 4자와 다른 값: 01']);
    const bad1 = await request([dAdd, code('B1', '동행C3', ['009'])]);
    expect([bad1.status, bad1.raw.includes('도메인 동행C3 허용값에 없는 값: 009')], bad1.raw).toEqual([400, true]);
    const bad2 = await request([dChg, code('B2', '동행C2', ['01'])]);
    expect([bad2.status, bad2.raw.includes('도메인 동행C2 길이 4자와 다른 값: 01')], bad2.raw).toEqual([400, true]);
    // 도메인 변경은 코드 신규보다 나중에 반영된다 — 승인 재검사도 최종 규격으로 본다
    const f = await flow([dChg, code('G1', '동행C2', ['0001']), dAdd, code('G2', '동행C3', ['001'])]);
    expect(f.status, f.raw).toBe(200);
    expect((await owner(`select c.name, d.name as dom, d.length from dict.codes c join dict.domains d on d.id = c.domain_id where c.name like '동행코드%' order by c.name`))).toEqual([
      { name: '동행코드G1', dom: '동행C2', length: 4 }, { name: '동행코드G2', dom: '동행C3', length: 3 },
    ]);
  });

  it('[MD-31] 신청 검사 = 미리 검사 — VARCHAR 도메인은 길이까지, 중복 · 허용값은 막음', async () => {
    const ask = async (vals: J[], dom = '상태V3') => ((await req('POST', '/dictionary/check', { who: 'tmod', body: { items: [{ key: 'x', kind: 'code', op: 'add', name: '견줄코드', abbr: 'CMP_CD', dom, vals }] } })).body.results as Array<{ problems: J[] }>)[0]!.problems.filter((p) => p.lvl === 'block').map((p) => p.msg);
    expect(await ask([{ v: '1', nm: '하나' }, { v: '123', nm: '셋' }])).toEqual([]);
    expect(await ask([{ v: '1234', nm: '넷' }])).toEqual(['도메인 상태V3 길이 3자를 넘는 값: 1234']);
    const r = await request([add('견줄코드', 'CMP_CD', { values: [{ value: '1234', meaning: '넷' }] }, { dom: '상태V3' })]);
    expect([r.status, r.raw.includes('도메인 상태V3 길이 3자를 넘는 값: 1234')]).toEqual([400, true]);
    const bad = await request([add('견줄코드', 'CMP_CD', { ownType: 'CHAR', ownLength: 1, values: [{ value: 1, meaning: '하나' }] })]);
    expect([bad.status, bad.body.field]).toEqual([400, 'items[0].after.values']);
  });

  it('[MD-30] 역할 — 코드 신청은 dict.request만(owner · 역할 없음 403), 조회 · 후보는 로그인한 누구나(비로그인 401)', async () => {
    const item = add('역할시험', 'ROLE_CD', { ownType: 'CHAR', ownLength: 1, values: [{ value: 'A', meaning: '가' }] });
    for (const who of ['town', 'tnone']) expect((await request([item], who)).status, who).toBe(403);
    for (const who of ['town', 'tnone', 'tda']) expect((await req('GET', '/dictionary/code-groups?system=ERP', { who })).status, who).toBe(200);
    expect((await req('GET', '/dictionary/code-groups?system=ERP')).status).toBe(401);
  });

  describe('[MD-32] 컬럼 코드 그룹 후보', () => {
    const groups = async (q: string, who = 'tmod') => {
      const r = await req('GET', `/dictionary/code-groups?${q}`, { who });
      expect(r.status, r.raw).toBe(200);
      return (r.body.items as J[]).filter((x) => String(x.id).length === 3); // 이 파일이 미리 넣은 코드만
    };
    const ids = async (q: string, who?: string) => (await groups(q, who)).map((x) => `${x.id}:${x.match}`);
    it('[MD-32] 같은 도메인 먼저(용어에 연결된 코드가 맨 앞) · 사용 중지 · 남의 시스템 코드 없음 · 찾기', async () => {
      const e = encodeURIComponent;
      expect(await ids(`system=ERP&domain=${e('코드C2')}`)).toEqual(['C-1:domain', 'C-2:domain']);
      expect(await ids('system=ERP&domain=D-1&term=T-1')).toEqual(['C-2:domain', 'C-1:domain']);
      expect(await ids(`system=ERP&domain=D-1&q=${e('다른')}`)).toEqual(['C-4:other']);
      expect(await ids('system=ERP&domain=NOPE')).toEqual([]);
      expect(await ids('system=ERP&term=NOPE')).toEqual([]);
      expect((await groups('system=ERP&domain=D-1'))[0]).toEqual({ id: 'C-1', name: '공통상태', abbr: 'CMN_ST', src: 'org', scope: 'common', targetSystem: null, domain: { id: 'D-1', name: '코드C2' }, valueCount: 1, match: 'domain' });
      expect(await ids('system=RQMS')).toContain('C-3:other');
      for (const bad of ['', 'system=', 'system=ERP&x=1', `system=ERP&q=${'가'.repeat(101)}`, 'system=ERP&system=HR']) expect((await req('GET', `/dictionary/code-groups?${bad}`, { who: 'tmod' })).body.code, bad).toBe('VALIDATION_FORMAT');
    });
    it('[R-28] 담당 밖 시스템을 물어도 그 시스템 전용 코드 · 도메인 이름이 나오지 않는다(없는 시스템과 같은 답)', async () => {
      expect(await ids('system=RQMS', 'tout')).toEqual(await ids('system=NOPE', 'tout'));
      expect(JSON.stringify(await groups('system=RQMS', 'tout'))).not.toMatch(/남의비밀|남의C2/);
      expect((await groups('system=ERP')).find((x) => x.id === 'C-5')).toMatchObject({ domain: null });
      expect(await ids('system=ERP&term=T-2', 'tout')).not.toContain('C-3:term');
    });
  });

  it('[R-28] 담당 시스템만 보는 사람에게 남의 시스템 전용 코드가 목록 · 상세 · 연관 · 내려받기에 나오지 않는다(기관 범위는 그대로)', async () => {
    const q = encodeURIComponent('남의비밀');
    const search = async (who: string, kind = 'code') => ((await req('GET', `/dictionary/search?kind=${kind}&q=${q}`, { who })).body.items as J[]).map((x) => x.id);
    for (const kind of ['code', 'all']) { expect(await search('tmod', kind)).toEqual(['C-3']); expect(await search('tout', kind)).toEqual([]); }
    expect((await req('GET', '/dictionary/code/C-3', { who: 'tmod' })).status).toBe(200);
    expect((await req('GET', '/dictionary/code/C-3', { who: 'tout' })).status).toBe(404);
    expect((await req('GET', '/dictionary/code/C-2', { who: 'tout' })).status).toBe(200);
    const rel = async (who: string, at: string) => ((await req('GET', `/dictionary/${at}`, { who })).body.relations as { codes: { items: J[] } }).codes.items.map((x) => x.id);
    expect(await rel('tmod', 'domain/D-1')).toEqual(expect.arrayContaining(['C-1', 'C-2', 'C-3']));
    expect(await rel('tout', 'domain/D-1')).not.toContain('C-3');
    expect([await rel('tmod', 'term/T-2'), await rel('tout', 'term/T-2')]).toEqual([['C-3'], []]);
  });
});
