import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { type Role, type TermRow } from '@neodb/domain';
import { addEntity, attrsOf, initDoc } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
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
  const pending = (id: string, kind: 'word' | 'term', name: string, abbr: string, after: object | null = null) => pg.owner.db.transaction(async (tx) => {
    await tx.insert(schema.documents).values({ id, type: 'dict', step: 'da', line: ['da'], req: 'tda', key: id, why: '신청' } as never);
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
    await pg.owner.db.insert(schema.candidates).values({ kind: 'word', name: '회원', nameKey: '회원', abbr: 'MBR', why: '', createdBy: 'tda' } as never);
    await edit(eHr, (d) => {
      initDoc(d, { systemCode: 'ERP', area: eHr, ver: 1 });
      addEntity(d, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs: [
        attr('a1', '고객번호', 'SCRT_NO'), attr('a2', '비밀번호', 'X'), attr('a3', '거래번호', 'TRN_NO'), attr('a4', '고객고객', 'X'), attr('a5', '은밀번호', 'HDN_NO'), attr('a6', '회원번호', 'X'), attr('a7', '번호고객', 'X'), attr('a8', '등록일시', 'REG_DT'),
        attr('a9', '가'.repeat(5000), 'A_'.repeat(2500)),
      ] });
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
      if (basis === 'physical') expect(text.match(/은밀/g) ?? []).toHaveLength(1); // 자기 속성 이름뿐
    }
    const a = await ok('tmod', eHr);
    expect(rowOf(a, 'a2').alts.every((x) => x.termId === null)).toBe(true);
    expect(rowOf(a, 'a7').domainId).toBeNull();
    expect(rowOf(a, 'a7').alts[0]).toMatchObject({ termId: 'T-Y', domainId: null });
  });

  it('신청 중 — 볼 수 있는 문서만 번호를 준다. 물리명 기준에서는 볼 수 없는 신청의 이름도 나오지 않는다', async () => {
    const mine = await ok('tda', eHr);
    expect(rowOf(mine, 'a3').alts[0]!.parts[0]).toMatchObject({ w: '거래', kind: 'pending', doc: 'DOC-P' });
    expect(rowOf(mine, 'a4').alts[0]).toMatchObject({ openDoc: 'DOC-Q', openHidden: false });
    const other = await ok('tview', eHr);
    expect(rowOf(other, 'a3').alts[0]!.parts[0]).toMatchObject({ w: '거래', kind: 'pending', doc: null });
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
    expect(await get('tmod', eHr)).toMatchObject({ status: 404 });
    expect(await put('tmod', eHr, null)).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' } });
    const r = await put('tmod', eHr, '0');
    expect(r).toMatchObject({ status: 200, body: { rev: 1, draft: draft() } });
    expect(r.headers.etag).toBe('1');
    expect(await get('tmod', eHr)).toMatchObject({ status: 200, body: { rev: 1, draft: draft() }, headers: { etag: '1' } });
    for (const who of ['tda', 'tview', 'tadm']) expect((await get(who, eHr)).status, who).toBe(404);
    for (const rev of ['0', '7']) expect(await put('tmod', eHr, rev), rev).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION' } });
    expect(await put('tmod', eHr, '1', draft({ step: 4 }))).toMatchObject({ status: 200, body: { rev: 2, draft: { step: 4 } } });
    // 다른 사람이 지워도 내 것은 남는다
    expect((await del('tda', eHr)).status).toBe(204);
    expect((await get('tmod', eHr)).status).toBe(200);
    expect((await del('tmod', eHr)).status).toBe(204);
    expect((await del('tmod', eHr)).status).toBe(204);
    expect((await get('tmod', eHr)).status).toBe(404);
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
    expect((await get('tviewx', eRq)).status).toBe(404);
  });

  it('30일 지난 것은 없는 것이고, 열지 않은 것도 정리한다', async () => {
    const old = () => pg.owner.db.update(T).set({ savedAt: sql`now() - interval '31 days'` }).where(eq(T.areaId, eHr));
    await put('town', eHr, '0');
    await put('taud', eHr, '0');
    await old();
    expect((await get('town', eHr)).status).toBe(404);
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
