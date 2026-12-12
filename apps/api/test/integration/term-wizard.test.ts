import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { type Role, type TermRow } from '@neodb/domain';
import { addEntity, attrsOf, initDoc } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { ModelApplyPort } from '../../src/model-imports/apply.js';
import { StdAlignService } from '../../src/std-align/std-align.service.js';
import { TermDraftSweeper } from '../../src/term-wizard/term-draft.sweeper.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/* T-P3-602b 통합 — 용어 자동분석(분석 · 저장한 분석 · 복합어 경고). 모델 반영(source wizard)은 std-align.test.ts */
const T = schema.termDrafts, MV = schema.modelVersions, US = schema.userSystems;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; kind?: 'out' | 'aud' }> = {
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' }, tda: { roles: ['da'], systems: ['ERP'] }, tbiz: { roles: ['biz'], systems: ['ERP'] }, town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' }, tview: { roles: [], systems: [] }, tviewx: { roles: [], systems: ['RQMS'], kind: 'out' },
};
type Analysis = { ver: number; srcSeq: number; locked: string | null; rows: TermRow[]; domains: Record<string, { name: string; type: string | null; length: number | null }>; suggest: Record<string, string> };

describe('통합: 용어 자동분석(T-P3-602b)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let eHr = '', eRq = '', eBig = '';

  async function req(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, o: { who?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Reply> {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers: o.headers ?? {}, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const run = (who: string, area: string, body: unknown = { options: { range: 'all' } }, ver: number | string = 1) => req('POST', `/areas/${area}/versions/${ver}/term-analysis`, { who, body });
  const ok = async (who: string, area: string, body?: unknown): Promise<Analysis> => {
    const r = await run(who, area, body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as unknown as Analysis;
  };
  const rowOf = (a: Analysis, itemId: string) => a.rows.find((r) => r.itemId === itemId)!;
  async function edit(area: string, fn: (d: Y.Doc) => void) {
    const { rows } = await pg.owner.pool.query<{ update: Buffer; seq: string }>('select update, seq from model.ydoc_updates where area_id = $1 order by seq', [area]);
    const doc = new Y.Doc();
    if (rows.length) Y.applyUpdate(doc, Y.mergeUpdates(rows.map((r) => new Uint8Array(r.update))));
    const sv = Y.encodeStateVector(doc);
    fn(doc);
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 1, $2, $3)', [area, rows.length + 1, Buffer.from(Y.encodeStateAsUpdate(doc, sv))]);
  }
  const attr = (id: string, name: string, phys: string) => ({ id, name, phys, type: 'V', len: 10, pk: false, nn: false, desc: '' });
  const word = (id: string, name: string, abbr: string, o: object = {}) => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '', ...o } as never);
  /** 결재 중 사전 신청(신청자 tda) */
  const pending = (id: string, kind: 'word' | 'term', name: string, abbr: string, after: object | null = null, by = 'tda') => pg.owner.db.transaction(async (tx) => {
    await tx.insert(schema.documents).values({ id, type: 'dict', step: 'da', line: ['da'], req: by, key: id, why: '신청' } as never);
    await tx.insert(schema.docItems).values({ docId: id, key: `${id}-1`, seq: 1, kind, op: 'add', name, abbr, after } as never);
  });
  const ONLY_RQ = { scope: 'system', targetSystem: 'RQMS' };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const key = () => ({ 'idempotency-key': randomUUID() });
    for (const code of ['ERP', 'RQMS']) expect((await req('POST', '/systems', { who: 'tadm', headers: key(), body: { code, name: code, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() } })).status).toBe(201);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(US).values({ userId: id, systemCode });
      if (o.kind) await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    const area = async (code: string, name: string) => (await req('POST', `/systems/${code}/areas`, { who: 'tadm', headers: key(), body: { name } })).body.id as string;
    [eHr, eRq, eBig] = [await area('ERP', '인사'), await area('RQMS', '요구'), await area('ERP', '큰모델')];
    await word('W-1', '고객', 'CUST');
    await word('W-2', '번호', 'NO');
    await word('W-X', '비밀', 'SCRT', ONLY_RQ);
    await pg.owner.db.insert(schema.domains).values([{ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'VARCHAR', length: 20 }, { id: 'D-X', src: 'org', name: '비밀도메인V7', chosung: '', dataType: 'VARCHAR', length: 7, ...ONLY_RQ }] as never);
    await pg.owner.db.insert(schema.terms).values([
      { id: 'T-1', src: 'org', name: '고객번호', abbr: 'CUST_NO', chosung: '', domainId: 'D-1' }, { id: 'T-X', src: 'org', name: '비밀번호', abbr: 'SCRT_NO', chosung: '', domainId: 'D-X', ...ONLY_RQ },
      { id: 'T-Y', src: 'org', name: '번호고객', abbr: 'NO_CUST', chosung: '', domainId: 'D-X' },
    ] as never);
    await pending('DOC-P', 'word', '거래', 'TRN');
    await pending('DOC-Q', 'term', '고객고객', 'CUST_CUST');
    await pending('DOC-X', 'word', '은밀', 'HDN', ONLY_RQ);
    await pending('DOC-X2', 'term', '은밀고객', 'HDN_CUST', ONLY_RQ);
    await pg.owner.db.insert(schema.entityTerms).values({ id: 'ET-X', src: 'org', name: '주문', abbr: 'TB_ORD', chosung: '', ...ONLY_RQ } as never);
    await pg.owner.db.insert(schema.candidates).values({ kind: 'word', name: '회원', nameKey: '회원', abbr: 'MBR', why: '', createdBy: 'tda' } as never);
    await edit(eHr, (d) => {
      initDoc(d, { systemCode: 'ERP', area: eHr, ver: 1 });
      addEntity(d, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs: [
        attr('a1', '고객번호', 'SCRT_NO'), attr('a2', '비밀번호', 'X'), attr('a3', '거래번호', 'TRN_NO'), attr('a4', '고객고객', 'X'), attr('a5', '은밀번호', 'HDN_NO'), attr('a6', '회원번호', 'X'), attr('a7', '번호고객', 'X'), attr('a8', '등록일시', 'REG_DT'),
        attr('a9', '가'.repeat(5000), 'A_'.repeat(2500)), attr('c1', '은밀고객', 'X'),
      ] });
      // 다른 시스템 전용 용어 · 신청에 기댄 표시 — 이 시스템에서는 확인되지 않는 표시다
      attrsOf(d, 'e1')!.get('a2')!.set('s', 'ok');
      attrsOf(d, 'e1')!.get('c1')!.set('s', 'req');
      attrsOf(d, 'e1')!.get('c1')!.set('reqDoc', 'DOC-X2');
      addEntity(d, { id: 'e2', name: '주문', phys: 'TB_ORD', desc: '', attrs: [attr('b1', '번호', 'NO')] });
      attrsOf(d, 'e1')!.get('a7')!.set('dom', 'D-X');
    });
    await edit(eRq, (d) => initDoc(d, { systemCode: 'RQMS', area: eRq, ver: 1 }));
  }, 180_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  /* ---------- 분석 ---------- */

  it('[BH-term-wizard-004] 볼 수 있는 사람은 모두 — 조회 전용도. 범위 밖 403 · 로그인 없음 401 · 없는 영역 · 버전 404', async () => {
    for (const who of ['tmod', 'tda', 'tbiz', 'town', 'taud', 'tview', 'tadm']) expect((await run(who, eHr)).status, who).toBe(200);
    expect(await run('tviewx', eHr)).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
    expect((await run('tviewx', eRq)).status).toBe(200);
    expect((await run('', eHr)).status).toBe(401);
    for (const r of [await run('tadm', randomUUID()), await run('tadm', 'x'), await run('tmod', eHr, undefined, 9)]) expect(r).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
    expect(await run('tmod', eHr, undefined, 0)).toMatchObject({ status: 400, body: { field: 'ver' } });
    expect(await run('tmod', eHr, { options: { max: 4 } })).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'options.max' } });
  });

  it('분해 · 사전 용어 · 도메인 · 후보 약어를 주고 아무것도 저장하지 않는다', async () => {
    const counts = async () => (await pg.owner.pool.query('select (select count(*) from audit.events) a, (select count(*) from model.ydoc_updates) b, (select count(*) from model.term_drafts) c')).rows[0];
    const before = await counts();
    const a = await ok('tmod', eHr);
    expect([a.ver, a.srcSeq, a.locked]).toEqual([1, 1, null]);
    expect(rowOf(a, 'a1')).toMatchObject({ key: 'attr:e1:a1', state: 'std', actionable: true });
    expect(rowOf(a, 'a1').alts[0]).toMatchObject({ term: '고객번호', phys: 'CUST_NO', termId: 'T-1', domainId: 'D-1', domainBy: 'term' });
    expect(a.domains['D-1']).toMatchObject({ name: '번호V20', type: 'V', length: 20 });
    expect(rowOf(a, 'a6').state).toBe('unknown');
    expect(rowOf(a, 'a6').alts[0]!.unknown).toEqual(['회원']);
    expect(a.suggest['회원']).toBe('MBR');
    expect(rowOf(a, 'a8')).toMatchObject({ state: 'na', rule: 'REG_DT' });
    expect(rowOf(a, 'a9').alts).toEqual([]);
    expect(await counts()).toEqual(before);
  });

  it('엔터티 · 행 · 고른 분해 · 새 단어', async () => {
    expect((await ok('tmod', eHr, { options: { range: 'all' }, entities: ['e2'] })).rows.map((r) => r.itemId)).toEqual(['e2', 'b1']);
    const one = await ok('tmod', eHr, { options: { range: 'all', newWords: { 회원: 'MEM' } }, rowKeys: ['attr:e1:a6'], chosen: { 'attr:e1:a6': ['회원', '번호'] } });
    expect(one.rows).toHaveLength(1);
    expect(one.rows[0]!.state).toBe('comb');
    expect(one.rows[0]!.alts[0]).toMatchObject({ phys: 'MEM_NO', parts: [{ w: '회원', kind: 'new' }, { w: '번호', kind: 'word' }] });
  });

  it('[R-28] 다른 시스템 전용 단어 · 용어 · 도메인 · 신청이 나오지 않는다', async () => {
    for (const basis of ['logical', 'physical']) {
      const a = await ok('tmod', eHr, { options: { range: 'all', basis, max: 10 } });
      const text = JSON.stringify(a);
      for (const x of ['T-X', 'D-X', '비밀도메인', 'DOC-X']) expect(text, `${basis} ${x}`).not.toContain(x);
      for (const r of a.rows) for (const alt of r.alts) for (const p of alt.parts) if (p.w.includes('비밀') || p.w.includes('은밀')) expect(p.kind, `${basis} ${p.w}`).toBe('unknown');
      if (basis === 'physical') expect(text.match(/은밀/g) ?? []).toHaveLength(2); // 자기 속성 이름뿐(은밀번호 · 은밀고객)
    }
    const a = await ok('tmod', eHr);
    expect(rowOf(a, 'a2').alts.every((x) => x.termId === null)).toBe(true);
    expect(rowOf(a, 'a7').domainId).toBeNull();
    expect(rowOf(a, 'a7').alts[0]).toMatchObject({ termId: 'T-Y', domainId: null });
  });

  it('[R-28] 다른 시스템 전용 항목이 있든 없든 판정 · 미준수 목록이 같다', async () => {
    const all = async () => [await ok('tmod', eHr), await ok('tmod', eHr, { options: {} })].map((a) => a.rows);
    const P = pg.owner.pool;
    const rename = async (from: string, to: string) => {
      for (const t of ['words', 'terms', 'entity_terms']) await P.query(`update dict.${t} set name = replace(name, $1, $2) where target_system = 'RQMS'`, [from, to]);
      await P.query(`update appr.doc_items set name = replace(name, $1, $2) where doc_id in ('DOC-X', 'DOC-X2')`, [from, to]);
    };
    const there = await all();
    for (const x of ['비밀', '은밀', '주문']) await rename(x, `${x}없음`);
    try {
      expect(await all()).toEqual(there);
    } finally { for (const x of ['비밀', '은밀', '주문']) await rename(`${x}없음`, x); }
    const [full, todo] = there as [TermRow[], TermRow[]];
    for (const [id, code] of [['a2', 'W-UNREG'], ['a5', 'W-UNREG'], ['c1', 'W-UNREG'], ['e2', undefined]] as const) {
      if (code) expect(full.find((r) => r.itemId === id), id).toMatchObject({ st: 'unreg', code });
      expect(todo.map((r) => r.itemId), id).toContain(id);
    }
  });

  it('[R-28] 이미 폐기 · 영구 삭제된 다른 시스템 전용 용어도 판정에 나타나지 않는다', async () => {
    const before = rowOf(await ok('tmod', eHr), 'a2');
    const P = pg.owner.pool;
    await P.query(`insert into appr.documents (id, type, step, line, req, key, why, done_at) values ('DOC-D', 'dict', 'done', '{da}', 'tda', 'DOC-D', '삭제', now())`);
    await P.query(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status, before) values ('DOC-D', 'DOC-D-1', 1, 'term', 'delete', 'T-GONE-X', 1, '비밀번호', 'X', 'applied', $1)`, [ONLY_RQ]);
    expect(rowOf(await ok('tmod', eHr), 'a2').code).toBe('T-GONE'); // 범위를 알 수 없으면 공통으로 본다 — 이 상태가 비교 기준
    await P.query(`insert into dict.purge_log (kind, item_id, name, ver, who, who_name, why, doc_id) values ('term', 'T-GONE-X', '비밀번호', 1, 'tda', 'tda', '영구 삭제', 'DOC-D')`);
    try { expect(rowOf(await ok('tmod', eHr), 'a2')).toEqual(before); } finally { await P.query(`delete from appr.doc_items where doc_id = 'DOC-D'`); }
  });

  it('상태 확인과 모델 읽기가 한 시점이다 — 확인한 뒤 들어온 변경은 보이지 않는다', async () => {
    const was = await ok('tmod', eHr);
    const hook = api.interleave('after', /model_versions/, () => edit(eHr, (d) => attrsOf(d, 'e2')!.get('b1')!.set('desc', '뒤늦은 저장')));
    try {
      expect((await ok('tmod', eHr)).srcSeq).toBe(was.srcSeq);
      expect(hook.fired).toBe(true);
    } finally { hook.off(); }
  });

  /* ---------- 모델 반영의 범위(미리보기 · 적용) ---------- */

  const std = (who: string, op: 'preview' | 'apply', body: object, source?: string) => req('POST', `/areas/${eHr}/versions/1/std-align/${op}`, { who, headers: { 'idempotency-key': randomUUID() }, body: { ...(source ? { source } : {}), ...body } });
  type Change = { itemId: string; fields: Record<string, { after: unknown }>; was: Record<string, unknown>; skip?: string };
  /** 미리보기한 그대로 적용까지 — 바꿀 것이 없는 고름만 쓴다(collab을 부르지 않는다) */
  async function both(picks: Array<Record<string, unknown>>, source?: string): Promise<Change[]> {
    const p = await std('tmod', 'preview', { picks }, source);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const changes = p.body.changes as Change[];
    const a = await std('tmod', 'apply', { basis: p.body.basis, picks: picks.map((x, i) => ({ ...x, was: changes[i]!.was })) }, source);
    expect(a, JSON.stringify(a.body)).toMatchObject({ status: 200, body: { applied: 0 } });
    return changes;
  }

  it('[R-28] 제안 도메인 — 다른 시스템 전용이면 없는 도메인과 같다(타입 · 길이 · 연결을 쓰지 않는다)', async () => {
    const pick = (domainId: string) => [{ itemId: 'a6', kind: 'attr', action: 'name_only', proposal: { name: '회원번호', domainId } }];
    expect((await both(pick('D-X'), 'wizard'))[0]!.fields).toEqual({});
    expect((await both(pick('D-NONE'), 'wizard'))[0]!.fields).toEqual({});
    const p = await std('tmod', 'preview', { picks: pick('D-1') }, 'wizard');
    expect((p.body.changes as Change[])[0]!.fields).toEqual({ len: { before: 10, after: 20 } });
  });

  it('[R-28] 신청 중 용어로 맞춤 — 볼 수 없는 신청 · 다른 시스템 전용 신청은 없는 신청과 같다', async () => {
    await pending('DOC-W1', 'term', '회원의번호', 'A');
    await pending('DOC-W2', 'term', '회원의번호', 'B', ONLY_RQ, 'tmod');
    await pending('DOC-W3', 'term', '회원의번호', 'C', null, 'tmod');
    const pick = (docId: string, domainId = 'D-1') => [{ itemId: 'a6', kind: 'attr', action: 'wait_term', docId, proposal: { name: '회원의번호', domainId } }];
    const none = (await both(pick('DOC-NONE'), 'wizard'))[0];
    expect(none).toMatchObject({ skip: 'no_doc', fields: {} });
    for (const id of ['DOC-W1', 'DOC-W2']) expect((await both(pick(id), 'wizard'))[0], id).toEqual(none);
    // 화면 이름(source)을 빼고 불러도 마찬가지 — a4는 조합 가능 · 신청 중이라 표준 맞추기에서도 고를 수 있다
    expect((await both([{ itemId: 'a4', kind: 'attr', action: 'wait_term', docId: 'DOC-Q' }]))[0]).toMatchObject({ skip: 'no_doc', fields: {} });
    const p = await std('tmod', 'preview', { picks: pick('DOC-W3', 'D-X') }, 'wizard');
    expect((p.body.changes as Change[])[0]!.fields).toMatchObject({ doc: { after: 'DOC-W3' }, name: { after: '회원의번호' } });
    expect(p.raw).not.toContain('D-X');
    expect((p.body.changes as Change[])[0]!.fields.len).toBeUndefined();
  });

  it('[R-28] 다른 시스템 전용 용어는 자동분석에서 없는 용어와 같다 · 판정도 분석과 같다', async () => {
    const pick = (termId: string) => [{ itemId: 'a2', kind: 'attr', action: 'apply_term', termId }];
    for (const id of ['T-NONE', 'T-X']) expect((await both(pick(id), 'wizard'))[0], id).toMatchObject({ skip: 'no_term', fields: {} });
    // [F-1209][R-28] 표준 맞추기(source 없음 — align)도 같다: termId에 다른 시스템 전용 용어를 직접 적어도 없는 용어(T-NONE)와 같은 응답
    {
      // a1(고객번호 — 표준 맞추기에서 용어 적용 대상)에 남의 시스템 전용 용어 T-X를 골라도 없는 용어와 같다
      const none = await std('tmod', 'preview', { picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term', termId: 'T-NONE' }] });
      const x = await std('tmod', 'preview', { picks: [{ itemId: 'a1', kind: 'attr', action: 'apply_term', termId: 'T-X' }] });
      expect(x.status, x.raw).toBe(200);
      expect((x.body.changes as Change[])[0]).toMatchObject({ skip: 'no_term', fields: {} });
      expect((x.body.changes as Change[])[0]).toEqual((none.body.changes as Change[])[0]);
    }
    const p = await std('tmod', 'preview', { picks: [{ itemId: 'c1', kind: 'attr', action: 'mark_na', why: '제외' }] }, 'wizard');
    expect((p.body.changes as Change[])[0]!.skip).toBeUndefined();
  });

  it('[R-28] 분석이 제안한 용어는 반영도 받는다 — 도메인이 다른 시스템 전용이면 이름 · 물리명만, 타입 · 도메인 연결은 그대로', async () => {
    const proposed = rowOf(await ok('tmod', eHr), 'a7').alts[0]!;
    expect(proposed).toMatchObject({ termId: 'T-Y', domainId: null });
    const pick = (itemId: string) => ({ itemId, kind: 'attr', action: 'apply_term', termId: proposed.termId });
    // a1 = 이미 다른 도메인에 이어진 속성 — 그 연결을 끊지 않는다
    await edit(eHr, (d) => attrsOf(d, 'e1')!.get('a1')!.set('dom', 'D-1'));
    const sent: Array<{ payload: { items: Array<{ itemId: string; set: Record<string, unknown> }> } }> = [];
    const svc = api.app.get(StdAlignService, { strict: false }) as unknown as { port: ModelApplyPort | null };
    const port = svc.port;
    svc.port = { send: async (_a, _v, r) => { sent.push(r as never); return { kind: 'failed', status: 409, failure: null }; } };
    try {
      const picks = [pick('a7'), pick('a1')];
      const p = await std('tmod', 'preview', { picks }, 'wizard');
      const changes = p.body.changes as Change[];
      const set = (c: Change) => Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, v.after]));
      expect(changes.map((c) => c.skip ?? null)).toEqual([null, null]);
      expect(changes.map(set)).toEqual([{ phys: 'NO_CUST', term: 'T-Y', s: 'ok' }, { name: '번호고객', phys: 'NO_CUST', term: 'T-Y', s: 'ok' }]);
      await std('tmod', 'apply', { basis: p.body.basis, picks: picks.map((x, i) => ({ ...x, was: changes[i]!.was })) }, 'wizard');
      expect(sent[0]!.payload.items.map((x) => x.set)).toEqual(changes.map(set));
    } finally {
      svc.port = port;
      await edit(eHr, (d) => attrsOf(d, 'e1')!.get('a1')!.set('dom', null));
    }
  });

  it('[R-28][T-P3-902] 컬럼이 다른 시스템 전용 코드 그룹에 이어져 있어도 분석 · 미리보기는 같고 그 코드는 나오지 않는다', async () => {
    const see = async () => {
      const { rows, domains, suggest } = await ok('tmod', eHr);
      const p = await std('tmod', 'preview', { picks: [{ itemId: 'a6', kind: 'attr', action: 'apply_term', termId: 'T-1' }] }, 'wizard');
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      return { rows, domains, suggest, changes: p.body.changes, summary: p.body.summary };
    };
    const before = await see();
    await pg.owner.db.insert(schema.codes).values({ id: 'CG-X', src: 'org', name: '비밀코드', chosung: '', domainId: 'D-X', ...ONLY_RQ } as never);
    await edit(eHr, (d) => { for (const a of ['a2', 'a6', 'a7']) attrsOf(d, 'e1')!.get(a)!.set('codeId', 'CG-X'); });
    try {
      const after = await see();
      expect(after).toEqual(before);
      expect(JSON.stringify(after)).not.toMatch(/CG-X|비밀코드/);
    } finally {
      await edit(eHr, (d) => { for (const a of ['a2', 'a6', 'a7']) attrsOf(d, 'e1')!.get(a)!.delete('codeId'); });
      await pg.owner.db.delete(schema.codes).where(eq(schema.codes.id, 'CG-X'));
    }
  });

  it('신청 중 — 볼 수 있는 문서만 번호를 준다. 물리명 기준에서는 볼 수 없는 신청의 이름도 나오지 않는다', async () => {
    const mine = await ok('tda', eHr);
    expect(rowOf(mine, 'a3').alts[0]!.parts[0]).toMatchObject({ w: '거래', kind: 'pending', doc: 'DOC-P' });
    expect(rowOf(mine, 'a4').alts[0]).toMatchObject({ openDoc: 'DOC-Q', openHidden: false });
    const other = await ok('tview', eHr);
    // 단어 신청 — 약어 · 제안 물리명에 쓰지 않고, 신청 중이라는 사실만
    expect(rowOf(other, 'a3').alts[0]).toMatchObject({ phys: '?_NO', openDoc: null, openHidden: true, parts: [{ w: '거래', abbr: '', kind: 'unknown', doc: null }, { w: '번호' }] });
    expect(JSON.stringify(rowOf(other, 'a3').alts)).not.toContain('TRN');
    expect(rowOf(other, 'a6').alts[0]!.openHidden).toBe(false);
    expect(rowOf(other, 'a4').alts[0]).toMatchObject({ openDoc: null, openHidden: true });
    expect(JSON.stringify(other)).not.toContain('DOC-');
    const phys = (who: string) => ok(who, eHr, { options: { range: 'all', basis: 'physical' }, rowKeys: ['attr:e1:a3'] });
    expect((await phys('tda')).rows[0]!.alts[0]!.parts[0]!.w).toBe('거래');
    expect((await phys('tview')).rows[0]!.alts[0]!.parts[0]).toMatchObject({ w: 'TRN', kind: 'unknown' });
  });

  it('[BH-term-wizard-081] 결재 중 — 신청자 · 결재선만, 그 밖은 403. 잠긴 까닭을 준다', async () => {
    const set = async (state: 'edit' | 'review' | 'confirmed') => {
      let snapshotId: string | null = null;
      if (state !== 'edit') {
        const hash = createHash('sha256').update(randomUUID()).digest('hex');
        snapshotId = (await pg.owner.db.insert(schema.snapshots).values({ areaId: eHr, ver: 1, hash, body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id }))[0]!.id;
        if (state === 'review') await pg.owner.db.insert(schema.documents).values({ id: 'MD-1', type: 'model', step: 'da', line: ['da'], systemCode: 'ERP', area: eHr, modelVer: 1, req: 'tmod', key: 'MD-1', why: '확정', snapshotId, snapshotHash: hash } as never);
      }
      await pg.owner.db.update(MV).set({ state, snapshotId } as never).where(and(eq(MV.areaId, eHr), eq(MV.ver, 1)));
    };
    try {
      await set('review');
      expect((await ok('tmod', eHr)).locked).toBe('review');
      for (const who of ['tbiz', 'tview']) expect(await run(who, eHr), who).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
      await set('confirmed');
      expect((await ok('tview', eHr)).locked).toBe('confirmed');
    } finally { await set('edit'); }
  });

  it('큰 모델(컬럼 3,000개 · 단어 3,300 · 용어 13,000)', async () => {
    const P = pg.owner.pool;
    // 두 글자 단어 3,300개 — 뒤 글자가 60종이라 여러 나누기가 생긴다
    await P.query(`insert into dict.words (id, src, name, abbr, chosung) select 'WB' || i, 'org', chr(44032 + i / 60 * 28) || chr(50000 + i % 60 * 28), 'B' || i, '' from generate_series(0, 3299) i on conflict do nothing`);
    await P.query(`insert into dict.terms (id, src, name, abbr, chosung, domain_id) select 'TB' || a.n || '_' || b.n, 'org', a.name || b.name, a.abbr || '_' || b.abbr, '', 'D-1'
      from (select name, abbr, row_number() over (order by id) n from dict.words where id like 'WB%' limit 130) a, (select name, abbr, row_number() over (order by id) n from dict.words where id like 'WB%' limit 100) b on conflict do nothing`);
    const { rows: ws } = await P.query<{ name: string }>(`select name from dict.words where id like 'WB%' order by id`);
    const w = (i: number) => ws[i % ws.length]!.name;
    await edit(eBig, (d) => {
      initDoc(d, { systemCode: 'ERP', area: eBig, ver: 1 });
      for (let e = 0; e < 100; e++) addEntity(d, { id: `E${e}`, name: `엔터티${e}`, phys: `TB_${e}`, desc: '', attrs: Array.from({ length: 30 }, (_, i) => attr(`A${e}_${i}`, `${w(e * 31 + i)}${w(e * 7 + i * 13)}${i % 5 ? w(i * 97) : '모름'}`, `C${i}`)) });
    });
    /** 걸린 시간 · 그동안 다른 일이 가장 오래 기다린 시간 */
    const timed = async (label: string, body: unknown) => {
      let last = performance.now(), wait = 0;
      const beat = () => { const now = performance.now(); wait = Math.max(wait, now - last); last = now; };
      const timer = setInterval(beat, 5);
      const at = performance.now();
      const a = await ok('tmod', eBig, body);
      const ms = Math.round(performance.now() - at);
      beat();
      clearInterval(timer);
      console.log(`[${label}] 행 ${a.rows.length} · ${ms}ms · 가장 긴 멈춤 ${Math.round(wait)}ms · 응답 ${Math.round(JSON.stringify(a).length / 1024)}KB`);
      return { a, ms };
    };
    const big = await timed('큰 모델', { options: { range: 'all' } });
    expect(big.a.rows.length).toBeGreaterThanOrEqual(3000);
    expect(big.ms).toBeLessThan(20_000);
    // 200자까지는 나누고, 그보다 길면 나누지 않는다
    await edit(eBig, (d) => addEntity(d, { id: 'L', name: '긴이름', phys: 'L', desc: '', attrs: Array.from({ length: 300 }, (_, i) => attr(`L${i}`, Array.from({ length: i < 100 ? 100 : 5000 }, (_x, k) => w(i * 7 + k * 61)).join(''), `L${i}`)) }));
    const long = await timed('긴 이름 300개', { options: { range: 'all', max: 10 }, entities: ['L'] });
    expect(long.ms).toBeLessThan(30_000);
    expect(rowOf(long.a, 'L0').alts.length).toBeGreaterThan(0);
    expect(rowOf(long.a, 'L299').alts).toEqual([]);
  }, 120_000);

  /* ---------- 저장한 분석 ---------- */

  const draft = (o: object = {}) => ({ v: 2, step: 3, maxStep: 4, ver: 1, options: { max: 5 }, entities: ['e1'], rows: { 'attr:e1:a1': { inc: true, words: ['고객', '번호'] } }, requests: {}, filter: null, listAll: false, current: null, docIds: [], ...o });
  const get = (who: string, area: string) => req('GET', `/areas/${area}/term-draft`, { who });
  const put = (who: string, area: string, rev: string | null, body: unknown = draft()) => req('PUT', `/areas/${area}/term-draft`, { who, body, headers: rev === null ? {} : { 'if-match': rev } });
  const del = (who: string, area: string) => req('DELETE', `/areas/${area}/term-draft`, { who });
  const count = async (userId: string, areaId: string) => (await pg.owner.db.select().from(T).where(and(eq(T.userId, userId), eq(T.areaId, areaId)))).length;

  it('[BH-term-wizard-070] 저장 · 다시 열기 — 자기 것만, 낡은 rev는 409', async () => {
    const none = await get('tmod', eHr); // 없으면 204 · 본문 없음(T-P3-054)
    expect(none.status).toBe(204);
    expect(none.headers.etag).toBeUndefined();
    expect(await put('tmod', eHr, null)).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' } });
    const r = await put('tmod', eHr, '0');
    expect(r).toMatchObject({ status: 200, body: { rev: 1, draft: draft() } });
    expect(r.headers.etag).toBe('1');
    expect(await get('tmod', eHr)).toMatchObject({ status: 200, body: { rev: 1, draft: draft() }, headers: { etag: '1' } });
    for (const who of ['tda', 'tview', 'tadm']) expect((await get(who, eHr)).status, who).toBe(204);
    for (const rev of ['0', '7']) expect(await put('tmod', eHr, rev), rev).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION' } });
    expect(await put('tmod', eHr, '1', draft({ step: 4 }))).toMatchObject({ status: 200, body: { rev: 2, draft: { step: 4 } } });
    // 다른 사람이 지워도 내 것은 남는다
    expect((await del('tda', eHr)).status).toBe(204);
    expect((await get('tmod', eHr)).status).toBe(200);
    expect((await del('tmod', eHr)).status).toBe(204);
    expect((await del('tmod', eHr)).status).toBe(204);
    expect((await get('tmod', eHr)).status).toBe(204);
  });

  it('동시에 처음 저장하면 하나만 된다', async () => {
    const rs = await Promise.all([1, 2, 3, 4].map(() => put('tbiz', eHr, '0')));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
  });

  it('본문 — 이름 칸 · 1MB 초과 · 저장할 수 없는 글자는 400', async () => {
    const big = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`attr:e1:a${i}`, { words: ['가'.repeat(80)] }]));
    for (const b of [draft({ name: '고객' }), draft({ rows: big }), draft({ entities: ['\0'] }), []]) expect(await put('tda', eHr, '0', b)).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT' } });
    expect(await count('tda', eHr)).toBe(0);
  });

  it('범위 밖 403 · 없는 영역 404 · 로그인 없음 401', async () => {
    for (const r of [await get('tviewx', eHr), await put('tviewx', eHr, '0')]) expect(r).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
    expect((await get('tadm', randomUUID())).status).toBe(404);
    expect((await get('', eHr)).status).toBe(401);
    expect(await del('tmod', 'x')).toMatchObject({ status: 400, body: { field: 'areaId' } });
  });

  it('[R-28] 더 볼 수 없게 된 영역의 것은 열 때 지우고 403 — 다시 볼 수 있게 되어도 없다', async () => {
    expect((await put('tviewx', eRq, '0')).status).toBe(200);
    await pg.owner.db.delete(US).where(eq(US.userId, 'tviewx'));
    try {
      expect(await get('tviewx', eRq)).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_SCOPE' } });
      expect(await count('tviewx', eRq)).toBe(0);
    } finally { await pg.owner.db.insert(US).values({ userId: 'tviewx', systemCode: 'RQMS' }); }
    expect((await get('tviewx', eRq)).status).toBe(204);
  });

  it('30일 지난 것은 없는 것이고, 열지 않은 것도 정리한다', async () => {
    const old = () => pg.owner.db.update(T).set({ savedAt: sql`now() - interval '31 days'` }).where(eq(T.areaId, eHr));
    await put('town', eHr, '0');
    await put('taud', eHr, '0');
    await old();
    expect((await get('town', eHr)).status).toBe(204);
    expect(await count('town', eHr)).toBe(0);
    expect(await put('taud', eHr, '1')).toMatchObject({ status: 409 }); // 지난 rev로는 이어 쓰지 못한다
    expect((await put('taud', eHr, '0')).status).toBe(200);
    await put('tview', eHr, '0');
    await old();
    await put('tda', eHr, '0');
    const sweeper = api.app.get(TermDraftSweeper, { strict: false });
    expect(await sweeper.tick()).toBeGreaterThanOrEqual(2);
    expect([await count('taud', eHr), await count('tview', eHr), await count('tda', eHr)]).toEqual([0, 0, 1]);
  });

  it('정리하는 사이 다시 저장된 것은 지우지 않는다', async () => {
    await put('tbiz', eRq, '0');
    const whose = and(eq(T.userId, 'tbiz'), eq(T.areaId, eRq));
    await pg.owner.db.update(T).set({ savedAt: sql`now() - interval '31 days'` }).where(whose);
    const c = await pg.owner.pool.connect();
    try {
      await c.query('begin');
      await c.query(`update model.term_drafts set saved_at = now(), rev = rev + 1 where user_id = 'tbiz' and area_id = $1`, [eRq]);
      const sweep = api.app.get(TermDraftSweeper, { strict: false }).tick(); // 행 잠금을 기다린다
      await new Promise((r) => setTimeout(r, 400));
      await c.query('commit');
      expect(await sweep).toBe(0);
    } finally { c.release(); }
    expect(await count('tbiz', eRq)).toBe(1);
  });

  /* ---------- 복합어 경고 ---------- */

  it('[MD-07] 새 단어가 있는 단어로 나뉘면 검사 응답에 경고 — 막지 않는다', async () => {
    const check = async (name: string, abbr: string) => {
      const r = await req('POST', '/dictionary/check', { who: 'tda', body: { items: [{ key: 'k1', kind: 'word', op: 'add', name, abbr, eng: 'word', desc: '설명' }] } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return JSON.stringify(r.body);
    };
    const warned = await check('고객번호', 'CSTN');
    expect(warned).toContain('word.compound');
    expect(warned).toContain('고객 + 번호');
    expect(JSON.parse(warned).blocking).toBe(false);
    expect(JSON.parse(warned).results[0].problems.find((p: { rule?: string }) => p.rule === 'word.compound').lvl).toBe('warn');
    expect(await check('빙글', 'BNGL')).not.toContain('word.compound');
  });
});
