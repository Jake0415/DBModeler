import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { readJudgeGens, schema } from '@neodb/db';
import { defaultCheckPolicy, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runModelCheck } from '../../src/model-versions/model-check.ctx.js';
import { judgeInput } from '../../src/std-align/context.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-202a 통합 — 후보 큐 API(목록 · 등록 · 상세 · 연결 · 반려 · 안내 · 다시 열기) · 사전 신청 candLinks · 판정 입력(cands).
 * 조각 = candidates.openapi.json(T-P3-201), 결정 = D-109.
 */
interface U { roles: Role[]; systems: string[]; kind?: 'in' | 'out' }
const ACCOUNTS: Record<string, U> = {
  cda: { roles: ['da'], systems: ['ERP'] },
  cda2: { roles: ['da'], systems: ['ERP'] },
  cmod: { roles: ['modeler'], systems: ['ERP'] },
  cmod2: { roles: ['modeler'], systems: ['ERP'] },
  cout: { roles: ['modeler'], systems: ['HR'], kind: 'out' },
  cview: { roles: [], systems: [] },
  cboth: { roles: ['modeler', 'da'], systems: ['ERP'] },
  cown: { roles: ['owner'], systems: ['ERP', 'HR'] },
};
type Cand = { id: string; rev: number; kind: string; name: string; state: string; placeCount: number; doc: { id: string | null; visible: boolean } | null; similar: { id: string; name: string } | null; here?: unknown[] };
type Detail = Cand & { why: string; places: Array<Record<string, unknown>>; requesters: Array<{ id: string; name: string | null }>; openRequest: { docId: string; itemKey: string } | null; closed: Record<string, unknown> | null };
type Registered = { items: Array<{ candidate: Cand; created: boolean; reopened: boolean; added: number }> };
type Page = { items: Cand[]; total: number; counts: Record<string, number>; nextCursor: string | null };
const NUL = String.fromCharCode(0);

describe('통합: 후보 큐 API(T-P3-202a)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const erp = randomUUID(), hr = randomUUID();
  let seq = 0;
  const q = async <T = Record<string, unknown>>(text: string, v: unknown[] = []) => (await pg.owner.pool.query(text, v)).rows as T[];

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; key?: string | null } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key !== null && method === 'POST' && ['/candidates', '/approvals', '/systems'].includes(url)) headers['idempotency-key'] = o.key ?? `k-${randomUUID()}`;
    const r = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = r.json(); } catch { body = { raw: r.body }; }
    return { status: r.statusCode, body, cookie: null, headers: r.headers as Record<string, unknown>, raw: r.body };
  }
  const P = (attrId: string | null = 'a1', areaId = erp, entId = 'e1') => ({ areaId, ver: 1, entId, entName: `산출물-${entId}`, attrId, attrName: attrId && `속성-${attrId}` });
  const item = (name: string, places: unknown[] = [P()], o: Record<string, unknown> = {}) => ({ kind: 'word', name, abbr: '', why: '', places, ...o });
  const post = (who: string, items: unknown[], key?: string) => req('POST', '/candidates', { who, body: { items }, ...(key ? { key } : {}) });
  async function reg(who: string, name: string, places: unknown[] = [P()], o: Record<string, unknown> = {}): Promise<Registered['items'][0]> {
    const r = await post(who, [item(name, places, o)]);
    expect(r.status, r.raw).toBe(200);
    return (r.body as unknown as Registered).items[0]!;
  }
  const get = async (who: string, id: string) => {
    const r = await req('GET', `/candidates/${id}`, { who });
    expect(r.status, r.raw).toBe(200);
    return r.body as unknown as Detail;
  };
  const act = (who: string, id: string, kind: string, rev: number | string | undefined, body?: unknown) =>
    req('POST', `/candidates/${id}/${kind}`, { who, ...(rev !== undefined ? { ifMatch: rev } : {}), ...(body !== undefined ? { body } : {}) });
  const W = (name: string, o: Record<string, unknown> = {}) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `CQ${++seq}`, after: { eng: `Cand ${seq}`, description: `${name} 설명` }, ...o });
  const submit = (who: string, items: unknown[], candLinks?: unknown) =>
    req('POST', '/approvals', { who, body: { type: 'dict', basket: `c202-${++seq}`, title: `후보 신청 ${seq}`, why: '후보 전환', items, ...(candLinks !== undefined ? { candLinks } : {}) } });
  const docAct = async (who: string, id: string, kind: string, body: unknown = {}) => {
    const rev = ((await req('GET', `/approvals/${id}`, { who })).body as { rev: number }).rev;
    const r = await req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: rev, body });
    expect(r.status, r.raw).toBe(200);
    return r.body as { step: string };
  };
  const docCount = async () => Number((await q<{ n: string }>('select count(*) as n from appr.documents'))[0]!.n);
  const notices = (id: string) => q<{ user_id: string; event_key: string; title: string }>('select user_id, event_key, title from notify.notifications where event_key like $1 order by id', [`cand:${id}:%`]);
  const audits = async (name: string) => (await q<{ act: string }>('select act from audit.events where target = $1 order by at, id', [name])).map((r) => r.act);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'cadm', roles: ['admin'] });
    ck.cadm = (await api.login('cadm', PW)).cookie!;
    for (const code of ['ERP', 'HR']) {
      const s = await req('POST', '/systems', { who: 'cadm', body: { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase() } });
      expect(s.status, s.raw).toBe(201);
    }
    await q("insert into catalog.areas (id, system_code, name) values ($1, 'ERP', '요구사항'), ($2, 'HR', '인사')", [erp, hr]);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      if (o.kind) await pg.db.update(schema.users).set({ kind: o.kind }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const w = (id: string, name: string, abbr: string, status = 'active') => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, status, chosung: '' } as never);
    await w('W-S1', '수신자', 'RCVR');
    await w('W-OFF', '폐기어', 'OFFW', 'retired');
  }, 180_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('등록', () => {
    it('[MD-42] 새 후보 — 200 created · 발생 위치 · 대기, DA에게 알림(업무 키 cand:<id>:<rev>) · 감사 ‘후보 등록’', async () => {
      const x = await reg('cmod', '수령자', [P('a1'), P('a2')], { abbr: 'RCPNT', why: '모델에 필요' });
      expect(x).toMatchObject({ created: true, reopened: false, added: 2, candidate: { name: '수령자', kind: 'word', abbr: 'RCPNT', state: 'open', placeCount: 2, rev: 1, doc: null, similar: { id: 'W-S1', name: '수신자' }, createdBy: { id: 'cmod' } } });
      const id = x.candidate.id;
      expect((await notices(id)).map((n) => [n.user_id, n.event_key]).sort()).toEqual(['cboth', 'cda', 'cda2'].map((u) => [u, `cand:${id}:1#cand`]));
      expect(await audits('수령자')).toEqual(['후보 등록']);
    });

    it('[MD-42] 같은 (종류, 이름)은 한 행 — 있던 위치는 건너뛰고 새 위치만 더한다 · 바뀐 것이 없으면 rev · 알림 · 감사 그대로', async () => {
      const a = await reg('cmod', '겹침어', [P('a1')]);
      const b = await reg('cmod2', '겹 침어', [P('a1'), P('a2'), P('a2')]);
      expect(b).toMatchObject({ created: false, added: 1, candidate: { id: a.candidate.id, placeCount: 2, rev: 2 } });
      const c = await reg('cmod2', '겹침어', [P('a2')]);
      expect(c).toMatchObject({ created: false, added: 0, candidate: { rev: 2 } });
      expect(await notices(a.candidate.id)).toHaveLength(6);
      expect(await audits('겹침어')).toEqual(['후보 등록', '후보 등록']);
      const t = await reg('cmod', '겹침어', [], { kind: 'term' });
      expect(t).toMatchObject({ created: true, candidate: { placeCount: 0 } });
      expect(t.candidate.id).not.toBe(a.candidate.id);
      expect((await get('cmod', a.candidate.id)).requesters.map((r) => r.id)).toEqual(['cmod', 'cmod2']);
    });

    it('[MD-42] 동시에 등록해도 한 행 — 여러 건을 서로 반대 순서로 보내도 교착 없이', async () => {
      const names = Array.from({ length: 8 }, (_, i) => `동시${i}`);
      const rs = await Promise.all([
        post('cmod', names.map((n) => item(n, [P('a1')]))),
        post('cmod2', [...names].reverse().map((n) => item(n, [P('a2')]))),
        post('cmod', names.map((n) => item(n, [P('a3')]))),
      ]);
      for (const r of rs) expect(r.status, r.raw).toBe(200);
      expect((rs[1]!.body as unknown as Registered).items.map((x) => x.candidate.name)).toEqual([...names].reverse());
      const rows = await q<{ name: string; n: string }>("select c.name, count(p.id) as n from dict.candidates c join dict.candidate_places p on p.cand_id = c.id where c.name like '동시%' group by c.id, c.name order by 1");
      expect(rows.map((r) => [r.name, Number(r.n)])).toEqual(names.map((n) => [n, 3]));
      expect(rs.flatMap((r) => (r.body as unknown as Registered).items).filter((x) => x.created)).toHaveLength(8);
    });

    it('한 요청 안의 같은 이름 — 한 후보, 처음 것만 created', async () => {
      const r = await post('cmod', [item('한요청', [P('a1')]), item('한요청', [P('a1'), P('a2')])]);
      const [x, y] = (r.body as unknown as Registered).items;
      expect([x!.created, x!.added, y!.created, y!.added]).toEqual([true, 1, false, 1]);
      expect(x!.candidate).toEqual(y!.candidate);
      expect(x!.candidate).toMatchObject({ placeCount: 2, rev: 1 });
    });

    it('권한 — 범위 밖 · 없는 영역이 하나라도 있으면 403 FORBIDDEN_SCOPE이고 아무것도 남지 않는다 · 신청 권한이 없으면 403 · 멱등 재생도 다시 본다', async () => {
      for (const area of [hr, randomUUID()]) {
        const r = await post('cmod', [item('반쪽'), item('반쪽2', [P('a1', area)])]);
        expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN_SCOPE']);
        expect(r.body.message).toBe('후보를 등록하지 않았습니다. 담당 범위 밖의 대상입니다. 담당 시스템을 확인하거나 관리자에게 권한을 요청하세요');
      }
      expect(await q("select 1 from dict.candidates where name like '반쪽%'")).toEqual([]);
      expect((await post('cview', [item('못함', [])])).body.code).toBe('FORBIDDEN');
      const key = `k-${randomUUID()}`;
      expect((await post('cmod', [item('재생어')], key)).status).toBe(200);
      const again = await post('cmod', [item('재생어')], key);
      expect((again.body as unknown as Registered).items[0]!.created).toBe(true); // 저장된 응답
      await q("delete from iam.user_systems where user_id = 'cmod'");
      try {
        expect((await post('cmod', [item('재생어')], key)).body.code).toBe('FORBIDDEN_SCOPE');
      } finally {
        await q("insert into iam.user_systems (user_id, system_code) values ('cmod', 'ERP')");
      }
    });

    it('[TP3202a-01] 멱등 재생 — 그사이 열람 권한을 잃은 신청의 번호는 다시 주지 않는다', async () => {
      const { candidate: c } = await reg('cmod', '재생가림');
      const docId = (await submit('cmod2', [W('재생가림')])).body.id as string;
      expect((await act('cda', c.id, 'link', 1, { docId, itemKey: 'w-재생가림' })).status).toBe(200);
      const key = `k-${randomUUID()}`, items = [item('재생가림', [P('z1')]), item('재생옆', [P('z1')])];
      const doc = async () => ((await post('cboth', items, key)).body as unknown as Registered).items.map((x) => x.candidate.doc);
      expect(await doc()).toEqual([{ id: docId, visible: true }, null]);
      await q("delete from iam.user_roles where user_id = 'cboth' and role = 'da'");
      try {
        expect(await doc()).toEqual([{ id: null, visible: false }, null]);
        expect((await post('cboth', items, key)).raw).not.toContain(docId);
      } finally {
        await q("insert into iam.user_roles (user_id, role) values ('cboth', 'da')");
      }
      expect(await doc()).toEqual([{ id: docId, visible: true }, null]); // 저장된 응답은 그대로
    });

    it('형식 — 본문 · 멱등 키 · NUL · 정규화하면 빈 이름은 400', async () => {
      const bad = async (items: unknown) => {
        const r = await req('POST', '/candidates', { who: 'cmod', body: { items } });
        return [r.status, r.body.code, r.body.field];
      };
      expect(await bad([])).toEqual([400, 'VALIDATION_FORMAT', 'items']);
      expect(await bad([item('x', [{ ...P(), areaId: 'zz' }])])).toEqual([400, 'VALIDATION_FORMAT', 'areaId']);
      expect(await bad([item(`a${NUL}b`)])).toEqual([400, 'VALIDATION_FORMAT', 'name']);
      expect(await bad([item('이름', [{ ...P(), entName: `a${NUL}` }])])).toEqual([400, 'VALIDATION_FORMAT', 'entName']);
      expect((await req('POST', '/candidates', { who: 'cmod', key: null, body: { items: [item('키없음')] } })).status).toBe(400);
    });
  });

  describe('목록 · 상세', () => {
    it('기본은 대기 · counts는 state와 상관없이 · area면 그 영역의 후보와 here · 쪽 나누기', async () => {
      await reg('cmod', '목록하나', [P('l1')]);
      const list = async (who: string, query: string) => (await req('GET', `/candidates?${query}`, { who })).body as unknown as Page;
      const all = await list('cview', 'state=all&limit=200');
      expect(all.total).toBe(all.items.length);
      expect(all.counts.all).toBe(all.total);
      const open = await list('cview', 'limit=200');
      expect(open.items.length).toBe(all.counts.open);
      expect(open.items.every((c) => c.state === 'open')).toBe(true);
      expect(open.counts).toEqual(all.counts);
      expect(open.items.some((c) => 'here' in c)).toBe(false);
      const ids: string[] = [];
      let cursor: string | null = null;
      do {
        const p: Page = await list('cview', `state=all&limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        ids.push(...p.items.map((c) => c.id));
        cursor = p.nextCursor;
      } while (cursor);
      expect(ids).toEqual(all.items.map((c) => c.id));
      const here = await list('cmod', `area=${erp}&limit=200`);
      expect(here.items.find((c) => c.name === '목록하나')!.here).toEqual([{ ver: 1, entId: 'e1', entName: '산출물-e1', attrId: 'l1', attrName: '속성-l1' }]);
      expect(here.items.some((c) => c.placeCount === 0)).toBe(false);
      expect(here.counts.all).toBeLessThan(all.counts.all!);
    });

    it('area는 볼 수 있는 영역만(범위 밖 · 없는 영역 403) · 질의 형식 400', async () => {
      for (const a of [erp, randomUUID()]) {
        const r = await req('GET', `/candidates?area=${a}`, { who: 'cout' });
        expect([r.status, r.body.code, r.body.message]).toEqual([403, 'FORBIDDEN_SCOPE', '목록을 조회하지 않았습니다. 담당 범위 밖의 대상입니다. 담당 시스템을 확인하거나 관리자에게 권한을 요청하세요']);
      }
      for (const [k, v] of [['state', 'zz'], ['area', 'zz'], ['limit', '0'], ['cursor', 'zz']]) {
        const r = await req('GET', `/candidates?${k}=${v}`, { who: 'cmod' });
        expect([r.status, r.body.code, r.body.field]).toEqual([400, 'VALIDATION_FORMAT', k]);
      }
    });

    it('상세 — 범위 밖 발생 위치는 이름만(위치 식별자 null) · ETag = rev · 없으면 404 · 형식 400', async () => {
      const { candidate: c } = await reg('cmod', '가림어', [P('a1')]);
      const mine = await get('cmod', c.id);
      expect(mine.places).toEqual([{ ...P('a1'), areaName: '요구사항', systemName: 'ERP 시스템', by: { id: 'cmod', name: '시험 cmod' }, at: expect.any(String) }]);
      const other = await get('cout', c.id);
      expect(other.places).toEqual([{ areaId: null, areaName: null, systemName: null, ver: null, entId: null, entName: '산출물-e1', attrId: null, attrName: '속성-a1', by: { id: 'cmod', name: '시험 cmod' }, at: expect.any(String) }]);
      expect((await req('GET', `/candidates/${c.id}`, { who: 'cmod' })).headers.etag).toBe('1');
      expect((await req('GET', `/candidates/${randomUUID()}`, { who: 'cmod' })).body.code).toBe('NOT_FOUND');
      expect((await req('GET', '/candidates/zz', { who: 'cmod' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'id' });
    });

    it('[MD-43] 같은 이름의 진행 중 신청 — 볼 수 있는 사람에게만, 못 보면 null · 연결한 신청 번호도 가린다', async () => {
      const { candidate: c } = await reg('cmod', '진행어');
      const r = await submit('cmod2', [W('진행어')]);
      expect(r.status, r.raw).toBe(201);
      const docId = r.body.id as string;
      expect((await get('cda', c.id)).openRequest).toEqual({ docId, itemKey: 'w-진행어' });
      expect((await get('cout', c.id)).openRequest).toBeNull();
      const l = await act('cda', c.id, 'link', c.rev, { docId, itemKey: 'w-진행어' });
      expect(l.status, l.raw).toBe(200);
      expect((await get('cda', c.id)).doc).toEqual({ id: docId, visible: true });
      const hidden = await get('cout', c.id);
      expect(hidden.doc).toEqual({ id: null, visible: false });
      expect(JSON.stringify(hidden)).not.toContain(docId);
      const list = await req('GET', '/candidates?state=converting&limit=200', { who: 'cout' });
      expect((list.body.items as Cand[]).find((x) => x.id === c.id)!.doc).toEqual({ id: null, visible: false });
      expect(list.raw).not.toContain(docId);
    });
  });

  describe('처리', () => {
    it('[MD-43] 반려 — 사유 · 닫힌 기록 · 요청자 알림 · 감사, 다시 열기는 대기로(알림 없음)', async () => {
      const { candidate: c } = await reg('cmod', '반려어');
      await reg('cmod2', '반려어', [P('a9')]);
      const r = await act('cda', c.id, 'reject', 2, { why: ' 업무에서 쓰지 않는 말 ' });
      expect(r.status, r.raw).toBe(200);
      expect(r.headers.etag).toBe('3');
      const d = r.body as unknown as { candidate: Detail; notified: number };
      expect(d.notified).toBe(2);
      expect(d.candidate).toMatchObject({ state: 'rejected', rev: 3, closed: { state: 'rejected', why: '업무에서 쓰지 않는 말', by: { id: 'cda', name: '시험 cda' }, standard: null } });
      expect((await notices(c.id)).filter((n) => n.event_key === `cand:${c.id}:3#cand`).map((n) => n.user_id).sort()).toEqual(['cmod', 'cmod2']);
      const o = await act('cda', c.id, 'reopen', 3);
      expect(o.status, o.raw).toBe(200);
      expect(o.body).toMatchObject({ notified: 0, candidate: { state: 'open', rev: 4, closed: null } });
      expect(await audits('반려어')).toEqual(['후보 등록', '후보 등록', '후보 반려', '후보 다시 열기']);
      // 닫힌 후보는 새 위치가 생기면 다시 대기
      await act('cda', c.id, 'reject', 4, { why: '다시 반려' });
      expect(await reg('cmod', '반려어', [P('a1')])).toMatchObject({ reopened: false, added: 0, candidate: { state: 'rejected' } });
      expect(await reg('cmod', '반려어', [P('a7')])).toMatchObject({ reopened: true, added: 1, candidate: { state: 'open' } });
    });

    it('[MD-43] 기존 표준어 안내 — 같은 종류의 사용 중 표준만(아니면 409 standard)', async () => {
      const { candidate: c } = await reg('cmod', '안내어');
      for (const itemId of ['W-OFF', 'W-없음']) {
        const r = await act('cda', c.id, 'guide', 1, { why: '안내', itemId });
        expect([r.status, r.body.code, r.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'standard', state: 'open' }]);
      }
      const r = await act('cda', c.id, 'guide', 1, { why: '수신자를 쓰세요', itemId: 'W-S1' });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ candidate: { state: 'guided', closed: { state: 'guided', standard: { id: 'W-S1', kind: 'word', src: 'org', name: '수신자', abbr: 'RCVR' } } } });
      const t = await reg('cmod', '안내용어', [], { kind: 'term' });
      expect((await act('cda', t.candidate.id, 'guide', 1, { why: '안내', itemId: 'W-S1' })).body.detail).toEqual({ reason: 'standard', state: 'open' });
    });

    it('[MD-43] 연결 — 같은 이름을 추가하는 결재 중 신청만(아니면 409 doc), 없는 신청도 같은 409', async () => {
      const { candidate: c } = await reg('cmod', '연결어');
      const docId = (await submit('cmod', [W('연결어'), W('다른말')])).body.id as string;
      for (const b of [{ docId: 'REQ-없음', itemKey: 'w-연결어' }, { docId, itemKey: 'w-다른말' }, { docId, itemKey: 'zz' }]) {
        const r = await act('cda', c.id, 'link', 1, b);
        expect([r.status, r.body.detail], r.raw).toEqual([409, { reason: 'doc', state: 'open' }]);
      }
      const r = await act('cda', c.id, 'link', 1, { docId, itemKey: 'w-연결어' });
      expect(r.body).toMatchObject({ notified: 1, candidate: { state: 'converting', doc: { id: docId, visible: true } } });
      expect(await audits('연결어')).toEqual(['후보 등록', '후보 신청 연결']);
      // 신청 전환은 되돌리지 않는다 — 그 신청을 회수하면 저절로 대기
      expect((await act('cda', c.id, 'reopen', 2)).body.detail).toEqual({ reason: 'state', state: 'converting' });
      await docAct('cmod', docId, 'withdraw', { why: '회수' });
      expect((await get('cda', c.id)).state).toBe('open');
    });

    it('판정 순서 — 권한 403 · If-Match 없음 400 · 어긋난 rev 409(지금 rev) · 대기 아님 409 state · 없는 후보 404 · 본문 400', async () => {
      const { candidate: c } = await reg('cmod', '순서어');
      for (const [k, b] of [['link', { docId: 'x', itemKey: 'x' }], ['reject', { why: 'x' }], ['guide', { why: 'x', itemId: 'x' }], ['reopen', undefined]] as const) {
        for (const who of ['cmod', 'cview', 'cown']) expect((await act(who, c.id, k, 1, b)).body.code, `${who} ${k}`).toBe('FORBIDDEN');
        const none = await act('cda', c.id, k, undefined, b);
        expect([none.status, none.body.code, none.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'If-Match']);
        const stale = await act('cda', c.id, k, 9, b);
        expect([stale.status, stale.body.code, stale.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', { rev: 1 }]);
        expect((await act('cda', randomUUID(), k, 1, b)).body.code).toBe('NOT_FOUND');
      }
      expect((await act('cda', c.id, 'reject', 1, { why: '  ' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'why' });
      expect((await act('cda', c.id, 'reject', 1, { why: `a${NUL}` })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'why' });
      const open = await act('cda', c.id, 'reopen', 1);
      expect([open.status, open.body.code, open.body.message, open.body.detail]).toEqual([409, 'CONFLICT_STATE', '후보를 처리하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { reason: 'state', state: 'open' }]);
      expect((await act('cda', c.id, 'reopen', 'zz')).body.code).toBe('VALIDATION_MALFORMED');
      await act('cda', c.id, 'reject', 1, { why: 'x' });
      expect((await act('cda', c.id, 'reject', 2, { why: 'x' })).body.detail).toEqual({ reason: 'state', state: 'rejected' });
    });

    it('[MD-43] 동시에 처리하면 하나만 — 나머지는 409', async () => {
      const { candidate: c } = await reg('cmod', '동시처리');
      const rs = await Promise.all([act('cda', c.id, 'reject', 1, { why: '가' }), act('cda2', c.id, 'guide', 1, { why: '나', itemId: 'W-S1' }), act('cda2', c.id, 'reject', 1, { why: '다' })]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      expect((await get('cda', c.id)).rev).toBe(2);
    });

    it('가드를 지난 뒤 권한을 잃거나 임시 비밀번호가 되면 403 FORBIDDEN_STALE_PERMISSION — 아무것도 바꾸지 않는다', async () => {
      const { candidate: c } = await reg('cmod', '권한잃음');
      const cases = [
        ["update iam.user_roles set role = 'modeler' where user_id = 'cda2'", "update iam.user_roles set role = 'da' where user_id = 'cda2'"],
        ["update iam.users set pw_temp = true, pw_temp_until = now() + interval '1 day' where id = 'cda2'", "update iam.users set pw_temp = false, pw_temp_until = null where id = 'cda2'"],
      ] as const;
      for (const [off, on] of cases) {
        const hook = api.interleave('before', /"dict"\."candidates"[\s\S]*for update/, () => q(off));
        try {
          const r = await act('cda2', c.id, 'reject', 1, { why: 'x' });
          expect(hook.fired).toBe(true);
          expect([r.status, r.body.code], r.raw).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
        } finally {
          hook.off();
          await q(on);
        }
      }
      expect(await get('cda', c.id)).toMatchObject({ state: 'open', rev: 1 });
    });

    it('감사를 남기지 못하면 처리 · 알림도 되돌린다(500 SERVER_AUDIT_FAILED)', async () => {
      const { candidate: c } = await reg('cmod', '감사실패');
      await q('revoke insert on audit.events from neodb_app');
      try {
        const r = await act('cda', c.id, 'reject', 1, { why: 'x' });
        expect([r.status, r.body.code, r.body.message]).toEqual([500, 'SERVER_AUDIT_FAILED', '감사 로그를 남기지 못했습니다 — 바꾸지 않았습니다(원래대로 되돌렸습니다)']);
      } finally {
        await q('grant insert on audit.events to neodb_app');
      }
      expect(await get('cda', c.id)).toMatchObject({ state: 'open', rev: 1 });
      expect((await notices(c.id)).every((n) => n.event_key.includes(':1#'))).toBe(true);
    });
  });

  describe('신청으로 전환(approvalsCreate candLinks — D-109)', () => {
    it('[MD-43] 모델러는 403 FORBIDDEN이고 신청도 만들지 않는다 · 연결 없이는 보통 신청', async () => {
      const { candidate: c } = await reg('cmod', '모델러전환');
      const n = await docCount();
      const r = await submit('cmod', [W('모델러전환')], [{ candId: c.id, itemKey: 'w-모델러전환' }]);
      expect([r.status, r.body.code, r.body.message]).toEqual([403, 'FORBIDDEN', 'DA만 후보를 처리할 수 있습니다']);
      expect(await docCount()).toBe(n);
      expect((await get('cda', c.id)).state).toBe('open');
      expect((await submit('cmod', [W('모델러전환')], [])).status).toBe(201);
      expect((await get('cda', c.id)).doc).toBeNull();
    });

    it('[MD-43] 가드를 지난 뒤 DA 역할을 잃어도(같은 트랜잭션 재검사) 403이고 신청이 없다 · 재생도 다시 본다', async () => {
      const { candidate: c } = await reg('cmod', '역할잃음');
      const n = await docCount();
      const lose = "update iam.user_roles set role = 'modeler' where user_id = 'cda2'", back = "update iam.user_roles set role = 'da' where user_id = 'cda2'";
      const items = [W('역할잃음')], candLinks = [{ candId: c.id, itemKey: 'w-역할잃음' }];
      const hook = api.interleave('before', /pg_advisory_xact_lock\(hashtextextended/, () => q(lose));
      try {
        const r = await submit('cda2', items, candLinks);
        expect(hook.fired).toBe(true);
        expect([r.status, r.body.code], r.raw).toEqual([403, 'FORBIDDEN']);
      } finally {
        hook.off();
        await q(back);
      }
      expect(await docCount()).toBe(n);
      expect((await get('cda', c.id)).state).toBe('open');
      // 저장된 201도 역할을 잃으면 다시 주지 않는다
      const key = `k-${randomUUID()}`, body = { type: 'dict', basket: `c202-re-${++seq}`, title: '재생', why: '재생', items, candLinks };
      expect((await req('POST', '/approvals', { who: 'cda2', key, body })).status).toBe(201);
      await q(lose);
      try {
        expect((await req('POST', '/approvals', { who: 'cda2', key, body })).body.code).toBe('FORBIDDEN');
      } finally {
        await q(back);
      }
    });

    it('[MD-43] DA 전환 → 신청 전환 · 요청자 알림, 회수 · 반려하면 저절로 대기, 다시 전환 · 최종 승인이면 등록 완료', async () => {
      const { candidate: c } = await reg('cmod', '전환어');
      const go = async () => {
        const r = await submit('cda', [W('전환어')], [{ candId: c.id, itemKey: 'w-전환어' }]);
        expect(r.status, r.raw).toBe(201);
        return r.body.id as string;
      };
      const first = await go();
      expect(await get('cda', c.id)).toMatchObject({ state: 'converting', rev: 2, doc: { id: first, visible: true } });
      expect((await notices(c.id)).filter((n) => n.event_key === `cand:${c.id}:2#cand`)).toEqual([{ user_id: 'cmod', event_key: `cand:${c.id}:2#cand`, title: "후보 '전환어'가 단어 신청으로 전환됐습니다" }]);
      await docAct('cda', first, 'withdraw', { why: '회수' });
      expect(await get('cda', c.id)).toMatchObject({ state: 'open', doc: { id: first } });
      const second = await go();
      await docAct('cda2', second, 'reject', { why: '반려' });
      expect((await get('cda', c.id)).state).toBe('open');
      const third = await go();
      await docAct('cda2', third, 'approve');
      expect((await docAct('cown', third, 'approve')).step).toBe('done');
      expect(await get('cda', c.id)).toMatchObject({ state: 'done', doc: { id: third } });
      // 등록 완료 — 표준이 살아 있으면 다시 등록해도 그대로, 사라지면 다시 대기
      expect(await reg('cmod', '전환어', [P('a8')])).toMatchObject({ reopened: false, added: 1, candidate: { state: 'done' } });
      await q("update dict.words set status = 'retired' where name = '전환어'");
      expect(await reg('cmod', '전환어', [P('a8')])).toMatchObject({ reopened: true, added: 0, candidate: { state: 'open', doc: null } });
    });

    it('대기가 아니면 409 CONFLICT_STATE(cand) · 없는 후보 · 다른 이름 · 같은 후보 두 번 · 모르는 항목은 400 candLinks — 신청도 없다', async () => {
      const { candidate: a } = await reg('cmod', '닫힌후보');
      await act('cda', a.id, 'reject', 1, { why: 'x' });
      const { candidate: b } = await reg('cmod', '산후보');
      const n = await docCount();
      const r = await submit('cda', [W('닫힌후보')], [{ candId: a.id, itemKey: 'w-닫힌후보' }]);
      expect([r.status, r.body.code, r.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'cand', candId: a.id }]);
      const L = { candId: b.id, itemKey: 'w-산후보' };
      const bads: unknown[] = [[{ ...L, candId: randomUUID() }], [{ ...L, itemKey: 'w-딴이름' }], [{ ...L, itemKey: 'zz' }], [L, L], [{ ...L, x: 1 }], [{ ...L, candId: 'zz' }], 'zz', Array.from({ length: 101 }, () => L)];
      for (const links of bads) {
        const x = await submit('cda', [W('산후보'), W('딴이름')], links);
        expect([x.status, x.body.code, x.body.field], JSON.stringify(links).slice(0, 80)).toEqual([400, 'VALIDATION_FORMAT', 'candLinks']);
      }
      const renamed = await submit('cda', [W('산후보', { name: '바꾼이름' })], [L]);
      expect(renamed.body.field).toBe('candLinks');
      expect(await docCount()).toBe(n);
    });

    it('[TP3202a-02] 항목 이름과 신청 값 after.name이 다르면 결재가 반영하는 이름(항목 이름)으로 잇는다 — candLinks · 진행 중 신청 · 연결 모두', async () => {
      const real = (await reg('cmod', '반영이름')).candidate, shown = (await reg('cmod', '딴값이름')).candidate;
      const x = W('반영이름', { after: { name: '딴값이름', eng: 'x', description: 'x' } });
      const wrong = await submit('cda', [x], [{ candId: shown.id, itemKey: 'w-반영이름' }]);
      expect([wrong.status, wrong.body.field], wrong.raw).toEqual([400, 'candLinks']);
      const other = await submit('cmod', [x]);
      expect(other.status, other.raw).toBe(201);
      const first = other.body.id as string;
      expect((await get('cda', real.id)).openRequest).toEqual({ docId: first, itemKey: 'w-반영이름' });
      expect((await get('cda', shown.id)).openRequest).toBeNull();
      expect((await act('cda', shown.id, 'link', 1, { docId: first, itemKey: 'w-반영이름' })).body.detail).toEqual({ reason: 'doc', state: 'open' });
      expect((await act('cda', real.id, 'link', 1, { docId: first, itemKey: 'w-반영이름' })).status).toBe(200);
      await docAct('cmod', first, 'withdraw', { why: '회수' });
      const r = await submit('cda', [x], [{ candId: real.id, itemKey: 'w-반영이름' }]);
      expect(r.status, r.raw).toBe(201);
      await docAct('cda2', r.body.id as string, 'approve');
      await docAct('cown', r.body.id as string, 'approve');
      expect(await q("select name from dict.words where name in ('반영이름', '딴값이름')")).toEqual([{ name: '반영이름' }]);
      expect((await get('cda', real.id)).state).toBe('done');
    });

    it('한 후보를 두 신청이 동시에 이으면 하나만', async () => {
      const { candidate: c } = await reg('cmod', '경쟁어', []);
      const rs = await Promise.all(['cda', 'cda2'].map((who) => submit(who, [W('경쟁어')], [{ candId: c.id, itemKey: 'w-경쟁어' }])));
      expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await get('cda', c.id)).toMatchObject({ state: 'converting', rev: 2 });
    });
  });

  it('[MD-42] 판정 입력 — 대기 · 신청 전환 단어만 cands로 · 후보 변화는 사전 세대를 올리지 않는다(D-109 2)', async () => {
    const gen = (await readJudgeGens(pg.owner.db)).dict;
    const { candidate: c } = await reg('cmod', '판정어');
    const model = { entities: [], relations: [] } as never;
    expect((await judgeInput(pg.db as never, model)).dict.cands).toContain('판정어');
    // 모델 확정 신청 검사도 worker 판정과 같은 W-CAND
    const one = { entities: [{ id: 'e1', name: '표', phys: 'TB', desc: '', attrs: [{ id: 'a1', name: '판정어', phys: 'X', type: 'V', len: 1, pk: false, nn: false, desc: '' }] }], relations: [] } as never;
    const codes = async () => (await runModelCheck(pg.db as never, one, defaultCheckPolicy(), undefined, { areaId: '00000000-0000-4000-8000-000000000804' })).rows.filter((r) => r.ai === 'a1').map((r) => [r.code, r.cand]);
    expect(await codes()).toEqual([['W-CAND', '판정어']]);
    expect((await act('cda', c.id, 'reject', 1, { why: 'x' })).status).toBe(200);
    expect((await judgeInput(pg.db as never, model)).dict.cands).not.toContain('판정어');
    expect((await readJudgeGens(pg.owner.db)).dict).toBe(gen);
  });
});
