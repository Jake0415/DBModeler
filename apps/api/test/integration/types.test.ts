import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import * as Y from 'yjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JUDGE_RULES_VER, TYPE_CONFLICT_MSG, type Role, type TypeConflict } from '@neodb/domain';
import { readJudgeGens, schema, writeJudgeRows, type JudgeAttrRow } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { systemTypeMap as apiTypeMap, physAttrConv } from '../../src/model-imports/plan-context.js';
import { logicalTypes as basisTypes } from '../../src/outputs/basis.js';
import { tableDefSheets } from '../../../worker/src/outputs/table-def.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-402 통합 — 데이터 타입 API · 타입 요청 · 참조 영향. 조각 = datatypes.openapi.json(T-P3-401), 결정 = D-110.
 * R-27(시스템 전용 = 담당 DA만 · 저장된 범위) · R-28(볼 수 없는 시스템은 이름도 건수도 없이 partial).
 */
interface U { roles: Role[]; systems: string[]; kind?: 'out' }
const ACCOUNTS: Record<string, U> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tda3: { roles: ['da'], systems: ['ERP'] },
  tdah: { roles: ['da'], systems: ['HR'] },
  // 담당 시스템만 보는 DA — HR은 이름도 건수도 알 수 없다
  tdao: { roles: ['da'], systems: ['ERP'], kind: 'out' },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tmodh: { roles: ['modeler'], systems: ['HR'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  tview: { roles: [], systems: ['ERP'], kind: 'out' },
};
type Json = Record<string, unknown>;
type DType = { ab: string; name: string; rev: number; status: string; movedTo: string | null; scope: string; scopeName: string | null; kind: string; phys: Json; usage: { domains: number; attrs: number } };
type Saved = { type: DType; ver: number; noMap: string[]; remapped: string[]; request: Json | null };

describe('통합: 데이터 타입 API(T-P3-402)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let aErp = '', aHr = '';
  const q = async <T = Json>(text: string, v: unknown[] = []) => (await pg.owner.pool.query(text, v)).rows as T[];

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; key?: string | null } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key !== null && method === 'POST' && (['/types', '/type-requests', '/systems'].includes(url) || url.endsWith('/areas'))) headers['idempotency-key'] = o.key ?? `k-${randomUUID()}`;
    const r = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Json = {};
    try { body = r.json(); } catch { body = { raw: r.body }; }
    return { status: r.statusCode, body, cookie: null, headers: r.headers as Json, raw: r.body };
  }
  const draft = (ab: string, o: Json = {}) => ({ kind: 'add', dbms: null, scope: '공통', ab, name: `타입 ${ab}`, arg: '', phys: { Oracle: 'CLOB' }, description: '', why: '필요', ...o });
  const edit = (ab: string, o: Json = {}) => ({ ab, name: `타입 ${ab}`, arg: '', phys: { Oracle: 'CLOB' }, description: '', why: '고침', ...o });
  const add = async (ab: string, o: Json = {}, who = 'tda'): Promise<Saved> => {
    const r = await req('POST', '/types', { who, body: draft(ab, o) });
    expect(r.status, r.raw).toBe(201);
    return r.body as unknown as Saved;
  };
  const get = async (ab: string, who = 'tda') => (await req('GET', `/types/${ab}`, { who })).body as unknown as { type: DType; systems: Array<{ code: string; state: string; rules: unknown[] }>; domains: string[]; direct: string[]; directCount: number; terms: number; partial: boolean; log: Array<{ act: string; target: string; ver: number; why: string }> };
  const conflict = (r: Reply, reason: TypeConflict) => {
    expect(r.status, r.raw).toBe(409);
    expect(r.body).toEqual({ code: 'CONFLICT_STATE', message: TYPE_CONFLICT_MSG[reason], detail: { reason } });
  };
  const ver = async () => (await q<{ v: number }>('select coalesce(max(ver), 1)::int as v from types.type_log'))[0]!.v;
  const audits = async (target: string) => (await q<{ act: string; why: string; sys_code: string | null; actor_id: string }>('select act, why, sys_code, actor_id from audit.events where target = $1 order by at, id', [target]));
  const domain = (id: string, name: string, o: Json = {}) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name, chosung: '', dataType: 'VARCHAR', ...o } as never);
  const mapRow = async (code: string) => (await q<{ rules: Record<string, Array<{ t: string }>>; rev: string }>('select rules, rev from types.type_maps where system_code = $1', [code]))[0]!;

  /** 판정 투영 — 엔터티 e1 아래 속성들 */
  async function project(area: string, systemCode: string, attrs: Array<{ id: string; name: string; t: string | null; dom: string | null }>) {
    const gens = await readJudgeGens(pg.owner.db);
    const rows = attrs.map((a): JudgeAttrRow => ({ itemId: a.id, entId: 'e1', name: a.name, phys: a.id, t: a.t, len: null, scale: null, domainId: a.dom, termId: null, st: 'unreg', code: 'W-UNREG', reason: null, cand: null, s: 'unreg', gone: false, xt: null }));
    const entities = [{ itemId: 'e1', systemCode, name: '고객', phys: 'CUST', termId: null, st: null, code: null, reason: null }];
    await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver: 1, srcKind: 'work', srcSeq: 0, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: {} }, { attrs: rows, entities }, [], 'full'));
  }
  /** 작업본 문서 — 속성 하나(지운 엔터티 안) */
  async function workDoc(area: string, type: string | null, dom: string | null, seq: number, deleted: boolean) {
    const doc = new Y.Doc();
    const ent = new Y.Map<unknown>(), attrs = new Y.Map<unknown>(), a = new Y.Map<unknown>();
    doc.getMap('entities').set(`x${seq}`, ent);
    ent.set('id', `x${seq}`);
    if (deleted) ent.set('del', { at: '2026-12-01T00:00:00Z', by: 'tmod', grp: 'g' });
    ent.set('attrs', attrs);
    attrs.set('at', a);
    a.set('id', 'at');
    a.set('type', type);
    a.set('dom', dom);
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 1, $2, $3)', [area, seq, Buffer.from(Y.encodeStateAsUpdate(doc))]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['HR', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      if (o.kind) await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const mk = async (name: string, code: string) => (await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } })).body.id as string;
    aErp = await mk('영업', 'ERP');
    aHr = await mk('인사', 'HR');
    await q("insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('2025.11', 8, '2025-11-01', 0, 0, 0, 0, 0, 'x')");
    await domain('D-COM', '명칭V100', { src: 'common', editionVer: '2025.11' });
  }, 240_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('조회', () => {
    it('목록 — 기본 타입 8개 · 판 1 · 쓰는 곳 · 로그인 필요', async () => {
      expect((await req('GET', '/types')).status).toBe(401);
      const r = await req('GET', '/types', { who: 'town' });
      expect(r.status, r.raw).toBe(200);
      const b = r.body as unknown as { ver: number; partial: boolean; items: DType[] };
      expect([b.ver, b.partial, b.items.length]).toEqual([1, false, 8]);
      // [F-1191] 목록 순서 = 목업 datatypes.html(app.js TYPES0) 순서 — 기본 타입은 C · V · N · D · T · L · B · XML, 그 뒤는 만든 차례
      expect(b.items.map((t) => t.ab)).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B', 'XML']);
      expect(b.items.find((t) => t.ab === 'V')).toMatchObject({ kind: 'std', scope: '공통', scopeName: null, status: '사용', movedTo: null, rev: 1, usage: { domains: 1, attrs: 0 } });
      expect((await req('GET', '/types', { who: 'tview' })).body).toMatchObject({ partial: true });
    });

    it('상세 — 시스템별 물리 타입 · ETag, 없는 축약명 404', async () => {
      const r = await req('GET', '/types/XML', { who: 'tda' });
      expect(r.headers.etag).toBe('1');
      expect((r.body.systems as Array<{ code: string; state: string }>).map((s) => [s.code, s.state])).toEqual([['ERP', 'ok'], ['HR', 'not_target']]);
      for (const ab of ['ZZZ', 'zz', '9']) expect((await req('GET', `/types/${ab}`, { who: 'tda' })).body).toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('등록', () => {
    it('[R-27] 역할마다 — 모델러 · 업무 담당 403 FORBIDDEN, 담당 밖 시스템 전용 403 FORBIDDEN_SCOPE, 담당 DA 201', async () => {
      for (const who of ['tmod', 'town', 'tview', 'tadm']) expect((await req('POST', '/types', { who, body: draft('RA') })).body, who).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('POST', '/types', { who: 'tdah', body: draft('RA', { scope: 'ERP' }) })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      const s = await add('RA', { scope: 'ERP' });
      expect(s.type).toMatchObject({ ab: 'RA', scope: 'ERP', scopeName: 'ERP 시스템', rev: 1, by: '시험 tda' });
      expect(await audits('RA · 타입 RA')).toEqual([expect.objectContaining({ act: '데이터 타입 — 등록', sys_code: 'ERP', actor_id: 'tda' })]);
    });

    it('등록 — 판 +1 · 변경 기록 · 빈 DBMS는 noMap(막지 않음) · ETag', async () => {
      const v = await ver();
      const r = await req('POST', '/types', { who: 'tda', body: draft('JA') });
      expect(r.headers.etag).toBe('1');
      expect(r.body).toMatchObject({ ver: v + 1, noMap: ['HR'], remapped: [], request: null });
      expect(await q("select act, abs, target, why, ver from types.type_log where abs @> array['JA']")).toEqual([{ act: 'add', abs: ['JA'], target: 'JA · 타입 JA', why: '필요', ver: v + 1 }]);
    });

    it('400 — detail.reason에 rules 글, 빠진 칸은 REQUIRED, 모르는 칸 · 모양은 거절', async () => {
      const bad = (o: Json, who = 'tda') => req('POST', '/types', { who, body: { ...draft('BA'), ...o } });
      expect((await bad({ ab: 'B' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ab', detail: { reason: expect.stringContaining('2~3자') } });
      expect((await bad({ phys: { Oracle: 'VARCHAR2(n)' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'phys', detail: { reason: expect.stringContaining('Oracle: ') } });
      expect((await bad({ why: ' ' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      expect((await bad({ name: `a${String.fromCharCode(0)}b` })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'name' });
      expect((await bad({ zzz: 1 })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'zzz' });
      expect((await req('POST', '/types', { who: 'tda', body: [] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
      expect((await req('POST', '/types', { who: 'tda', body: draft('BA'), key: null })).status).toBe(400);
      expect(await q("select 1 from types.logical_types where ab = 'BA'")).toEqual([]);
    });

    it('409 겹침 — 축약명(field ab) · 이름(field name), 남의 시스템 전용은 이름을 알리지 않는다', async () => {
      expect((await req('POST', '/types', { who: 'tda', body: draft('JA', { name: '다름' }) })).body).toEqual({ code: 'CONFLICT_DUPLICATE', message: '‘JA’는 이미 있습니다 — 타입 JA', field: 'ab' });
      expect((await req('POST', '/types', { who: 'tda', body: draft('JC', { name: '타입 JA' }) })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
      await add('HX', { scope: 'HR', name: '비밀 타입' }, 'tdah');
      const r = await req('POST', '/types', { who: 'tdao', body: draft('HX') });
      expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'ab' });
      expect(r.raw).not.toContain('비밀 타입');
      expect(r.raw).not.toContain('HR');
    });

    it('멱등 — 같은 키 두 번은 한 번만 반영, 다른 본문이면 409', async () => {
      const key = `k-${randomUUID()}`, v = await ver();
      const a = await req('POST', '/types', { who: 'tda', body: draft('ID'), key });
      const b = await req('POST', '/types', { who: 'tda', body: draft('ID'), key });
      expect([a.status, b.status, b.body]).toEqual([201, 201, a.body]);
      expect(await ver()).toBe(v + 1);
      expect((await req('POST', '/types', { who: 'tda', body: draft('IE'), key })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_key_reused' } });
    });

    it('동시 등록 — 같은 축약명 둘이면 하나만 201, 판은 빈틈없이', async () => {
      const v = await ver();
      const rs = await Promise.all(['CA', 'CA', 'CB', 'CC'].map((ab, i) => req('POST', '/types', { who: i % 2 ? 'tda3' : 'tda', body: draft(ab, { name: `동시 ${ab}` }) })));
      expect(rs.map((r) => r.status).sort()).toEqual([201, 201, 201, 409]);
      expect(await ver()).toBe(v + 3);
    });

    it('담당을 잃으면 — 실행 직전 재검사 403, 저장된 응답도 다시 주지 않는다', async () => {
      await addUser(pg.db, { id: 'tlose', roles: ['da'] });
      await pg.db.insert(schema.userSystems).values({ userId: 'tlose', systemCode: 'ERP' });
      ck.tlose = (await api.login('tlose', PW)).cookie!;
      const key = `k-${randomUUID()}`, body = draft('LO', { scope: 'ERP' });
      expect((await req('POST', '/types', { who: 'tlose', body, key })).status).toBe(201);
      await q("delete from iam.user_systems where user_id = 'tlose'");
      expect((await req('POST', '/types', { who: 'tlose', body, key })).body).toMatchObject({ code: expect.stringMatching(/^FORBIDDEN/) });
    });
  });

  describe('수정 · 상태', () => {
    it('수정 — rev · 저장된 범위로 판정(R-27) · If-Match · 사용 중지한 타입', async () => {
      expect((await req('PUT', '/types/RA', { who: 'tdah', ifMatch: 1, body: edit('RA') })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('PUT', '/types/RA', { who: 'tmod', ifMatch: 1, body: edit('RA') })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('PUT', '/types/HX', { who: 'tdao', ifMatch: 1, body: edit('HX') })).body).toMatchObject({ code: 'NOT_FOUND' });
      expect((await req('PUT', '/types/RA', { who: 'tda', body: edit('RA') })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      const r = await req('PUT', '/types/RA', { who: 'tda', ifMatch: 1, body: edit('RA', { description: '설명' }) });
      expect(r.status, r.raw).toBe(200);
      expect([r.headers.etag, (r.body as unknown as Saved).type.rev]).toEqual(['2', 2]);
      expect((await req('PUT', '/types/RA', { who: 'tda', ifMatch: 1, body: edit('RA') })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { rev: 2 } });
      const off = await req('POST', '/types/RA/status', { who: 'tda', ifMatch: 2, body: { status: '중지', why: '안 씀' } });
      expect(off.status, off.raw).toBe(200);
      conflict(await req('PUT', '/types/RA', { who: 'tda', ifMatch: 3, body: edit('RA') }), 'retired');
      conflict(await req('POST', '/types/RA/status', { who: 'tda', ifMatch: 3, body: { status: '중지', why: '또' } }), 'status');
      await add('RB', { name: '타입 RA' });
      expect((await req('POST', '/types/RA/status', { who: 'tda', ifMatch: 3, body: { status: '사용', why: '다시' } })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
      expect((await audits('RA · 타입 RA')).map((a) => a.act)).toEqual(['데이터 타입 — 등록', '데이터 타입 — 수정', '데이터 타입 — 사용 중지']);
    });

    it('동시 수정 — 같은 rev 둘이면 하나만 200', async () => {
      const rs = await Promise.all(['tda', 'tda3'].map((who) => req('PUT', '/types/JA', { who, ifMatch: 1, body: edit('JA', { description: who }) })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('[BH-datatypes-044] 물리 타입을 바꾸면 기본값인 시스템의 규칙도 · 쓰지 않으면 축약명 · 매핑 칸 이름까지', async () => {
      await add('MP', { phys: { Oracle: 'CLOB', PostgreSQL: 'TEXT' } });
      const m = await mapRow('ERP');
      const put = await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: m.rev, body: { rules: { MP: [{ lo: null, hi: null, t: 'CLOB' }] }, reason: '저장' } });
      expect(put.status, put.raw).toBe(200);
      const r = await req('PUT', '/types/MP', { who: 'tda', ifMatch: 1, body: edit('MQ', { name: '타입 MP', phys: { Oracle: 'BLOB', PostgreSQL: 'TEXT' } }) });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ remapped: ['ERP'], noMap: [], type: { ab: 'MQ' } });
      const after = await mapRow('ERP');
      expect(after.rules.MQ).toEqual([{ lo: null, hi: null, t: 'BLOB' }]);
      expect(after.rules.MP).toBeUndefined();
      expect(Number(after.rev)).toBe(Number(m.rev) + 2);
    });

    it('매핑 저장도 판 +1(D-110 3) — 변경 기록 map · 남의 시스템 일은 볼 수 없다(R-28)', async () => {
      const v = await ver(), m = await mapRow('HR');
      const put = await req('PUT', '/systems/HR/type-map', { who: 'tdah', ifMatch: m.rev, body: { rules: { JA: [{ lo: null, hi: null, t: 'JSONB' }] }, reason: '비공개 사유' } });
      expect(put.status, put.raw).toBe(200);
      expect(await ver()).toBe(v + 1);
      const [l] = await q('select act, abs, system_code, who from types.type_log order by id desc limit 1');
      expect(l).toEqual({ act: 'map', abs: ['JA'], system_code: 'HR', who: 'tdah' });
      const seen = async (who: string) => ((await req('GET', '/type-log', { who })).body.items as Array<{ why: string }>).some((x) => x.why.includes('JSONB'));
      expect([await seen('tda'), await seen('tdao')]).toEqual([true, false]);
    });

    it('변경 이력 — 쪽 나눔 · 잘못된 쿼리 400', async () => {
      const a = (await req('GET', '/type-log?limit=2', { who: 'town' })).body as { items: Array<{ id: number }>; nextCursor: string; ver: number };
      const b = (await req('GET', `/type-log?limit=2&cursor=${a.nextCursor}`, { who: 'town' })).body as typeof a;
      expect([a.ver, a.items.length, b.items.length]).toEqual([await ver(), 2, 2]);
      expect(b.items[0]!.id).toBeLessThan(a.items[1]!.id);
      for (const s of ['limit=0', 'limit=201', 'cursor=x']) expect((await req('GET', `/type-log?${s}`, { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_FORMAT' });
    });
  });

  describe('쓰는 곳 · 옮기기', () => {
    beforeAll(async () => {
      await add('JS', { name: 'JSON 문서', phys: { Oracle: 'CLOB', PostgreSQL: 'JSONB' } });
      await domain('D-J1', '문서JS', { dataType: 'JS' });
      await domain('D-J2', '비밀JS', { scope: 'system', targetSystem: 'HR' });
      await q("insert into dict.terms (id, src, name, abbr, chosung, domain_id) values ('T-J1', 'org', '연계문서', 'DOC', '', 'D-J1')");
      await project(aErp, 'ERP', [{ id: 'a1', name: '원문', t: 'JS', dom: null }, { id: 'a2', name: '문서', t: 'JS', dom: 'D-J1' }]);
      await project(aHr, 'HR', [{ id: 'a1', name: '비밀', t: 'JS', dom: null }]);
    });

    it('[R-28] 볼 수 없는 시스템은 이름도 건수도 없다 — partial만', async () => {
      expect(await get('JS')).toMatchObject({ domains: ['문서JS', '비밀JS'], direct: ['영업 · 고객.원문', '인사 · 고객.비밀'], directCount: 2, terms: 1, partial: false, type: { usage: { domains: 2, attrs: 3 } } });
      const r = await req('GET', '/types/JS', { who: 'tdao' });
      expect(r.body).toMatchObject({ domains: ['문서JS'], direct: ['영업 · 고객.원문'], directCount: 1, partial: true, type: { usage: { domains: 1, attrs: 2 } } });
      expect(r.raw).not.toMatch(/비밀|HR|인사/);
      const list = await req('GET', '/types', { who: 'tdao' });
      expect((list.body.items as DType[]).some((t) => t.ab === 'HX')).toBe(false);
      expect((await req('GET', '/types/HX', { who: 'tdao' })).status).toBe(404);
    });

    it('미리보기 — 아무것도 쓰지 않고 바뀌는 이름 · 겹치는 이름(볼 수 있는 것만)', async () => {
      const n = (await q('select count(*)::int as n from audit.events'))[0]!.n;
      const p = (who: string, body: unknown) => req('POST', '/type-impacts', { who, body });
      expect((await p('tda', { act: 'move', ab: 'JS', to: 'JN' })).body).toMatchObject({ domains: ['문서JS', '비밀JS'], attrs: 3, direct: 2, terms: 1, renames: [{ from: '문서JS', to: '문서JN' }, { from: '비밀JS', to: '비밀JN' }], conflicts: [], partial: false });
      const o = await p('tdao', { act: 'move', ab: 'JS', to: 'JN' });
      expect(o.body).toMatchObject({ renames: [{ from: '문서JS', to: '문서JN' }], systems: [{ code: 'ERP', blank: false }], partial: true });
      expect(o.raw).not.toMatch(/비밀|HR/);
      const v = await ver();
      expect((await p('tda', { act: 'add', kind: 'add', dbms: null, scope: '공통', phys: { Oracle: 'CLOB' } })).body).toMatchObject({ ver: v, nextVer: v + 1, systems: [{ code: 'ERP', blank: false }, { code: 'HR', blank: true }], domains: [], attrs: 0 });
      expect((await p('tda', { act: 'edit', ab: 'JS', phys: {} })).body).toMatchObject({ systems: [{ blank: true }, { blank: true }] });
      expect((await p('tda', { act: 'stop', ab: 'JS' })).status).toBe(200);
      expect((await p('tda', { act: 'stop', ab: 'ZZ' })).status).toBe(404);
      expect((await p('tda', { act: 'nope' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'act' });
      expect((await p('tmod', { act: 'stop', ab: 'JS' })).status).toBe(403);
      expect((await p('tdah', { act: 'stop', ab: 'LO' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await q('select count(*)::int as n from audit.events'))[0]!.n).toBe(n);
    });

    it('쓰는 곳이 있으면 중지 · 축약명 · 인자를 막는다(응답에 수를 싣지 않는다)', async () => {
      conflict(await req('POST', '/types/JS/status', { who: 'tda', ifMatch: 1, body: { status: '중지', why: 'x' } }), 'in_use');
      conflict(await req('PUT', '/types/JS', { who: 'tda', ifMatch: 1, body: edit('JX', { name: 'JSON 문서' }) }), 'in_use_ab');
      conflict(await req('PUT', '/types/JS', { who: 'tda', ifMatch: 1, body: edit('JS', { name: 'JSON 문서', arg: 'n', phys: { Oracle: 'VARCHAR2(n)' } }) }), 'in_use_arg');
    });

    it('막는 판정은 원본에서 전부 — 작업본의 지운 엔터티 · 삭제 보관 영역 · 제출 사본(D-110 5)', async () => {
      const stop = async (ab: string) => req('POST', `/types/${ab}/status`, { who: 'tda', ifMatch: 1, body: { status: '중지', why: 'x' } });
      await add('WD');
      await workDoc(aHr, 'WD', null, 1, true);
      conflict(await stop('WD'), 'in_use');
      await add('WB');
      await workDoc(aHr, null, '글WB', 2, false);
      conflict(await stop('WB'), 'in_use');
      await add('WS');
      const del = randomUUID();
      await q("insert into catalog.areas (id, system_code, name, deleted_at, purge_at, off, off_at) values ($1, 'HR', '지운 영역', now(), now() + interval '30 days', true, now())", [del]);
      await pg.owner.db.insert(schema.snapshots).values({
        areaId: del, ver: 1, hash: 'a'.repeat(64), seq: 0, typeRulesVer: 0, namingTemplateId: 'default', namingTemplateVer: 1, origin: 'submit', checkVer: 3, by: 'tmodh',
        body: { entities: [{ id: 'e', name: 'e', phys: 'E', attrs: [{ id: 'a', name: 'a', phys: 'A', type: 'WS', dom: null }] }], relations: [] },
      } as never);
      conflict(await stop('WS'), 'in_use');
      await add('WO');
      expect((await stop('WO')).status).toBe(200);
    });

    it('옮기기 — 쓰는 곳이 없으면 unused, 축약명 겹침 409 field to, 공통표준 domain_common, 결재 중 domain_reserved, 이름 겹침 domain_exists', async () => {
      const move = (ab: string, to: string, ifMatch = 1) => req('POST', `/types/${ab}/move`, { who: 'tda', ifMatch, body: { to, why: '정비' } });
      await add('UN');
      conflict(await move('UN', 'UM'), 'unused');
      expect((await move('JS', 'JA')).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'to' });
      expect((await move('JS', 'J')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });
      conflict(await move('V', 'X'), 'domain_common');
      await domain('D-JX', '문서JN');
      conflict(await move('JS', 'JN'), 'domain_exists');
      await q("delete from dict.domains where id = 'D-JX'");
      await q("insert into appr.documents (id, type, step, line, policy_ver, req, key, title, why) values ('RQ-9402', 'dict', 'da', '{da,final}', 1, 'tmod', 'k402', '예약', '시험')");
      await q("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name) values ('RQ-9402', 'i1', 1, 'domain', 'change', 'D-J1', 1, '문서JS')");
      await q("insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('RQ-9402', 'i1', 'edit', 'domain', 'D-J1', 1)");
      conflict(await move('JS', 'JN'), 'domain_reserved');
      await q("delete from dict.item_reservations where doc_id = 'RQ-9402'");
      expect(await q("select name from dict.domains where id = 'D-J1'")).toEqual([{ name: '문서JS' }]);
    });

    it('옮기기 — 도메인 이름 · 판 · 매핑 칸 복사 · 감사 두 줄 · 옛 타입 movedTo, 모델 문서는 그대로(D-110 1)', async () => {
      const v = await ver(), m = await mapRow('ERP');
      await q("update types.type_maps set rules = rules || '{\"JS\":[{\"lo\":null,\"hi\":null,\"t\":\"XMLTYPE\"}]}'::jsonb where system_code = 'ERP'");
      expect((await req('POST', '/types/JS/move', { who: 'tmod', ifMatch: 1, body: { to: 'JN', why: 'x' } })).status).toBe(403);
      const r = await req('POST', '/types/JS/move', { who: 'tdao', ifMatch: 1, body: { to: 'JN', why: '축약명 정비' } });
      expect(r.status, r.raw).toBe(200);
      expect(r.headers.etag).toBe('1');
      expect(r.body).toMatchObject({ from: 'JS', ver: v + 1, type: { ab: 'JN', name: 'JSON 문서', status: '사용', why: '축약명 정비' }, renames: [{ from: '문서JS', to: '문서JN' }], counts: { domains: 1, terms: 1, attrs: 2 } });
      expect(r.raw).not.toMatch(/비밀/);
      expect(await q("select id, name, data_type, ver from dict.domains where id like 'D-J%' order by id")).toEqual([{ id: 'D-J1', name: '문서JN', data_type: 'JN', ver: 2 }, { id: 'D-J2', name: '비밀JN', data_type: 'VARCHAR', ver: 2 }]);
      expect(await q("select ab, status, moved_to, rev::int from types.logical_types where ab in ('JS', 'JN') order by ab")).toEqual([{ ab: 'JN', status: '사용', moved_to: null, rev: 1 }, { ab: 'JS', status: '중지', moved_to: 'JN', rev: 2 }]);
      const after = await mapRow('ERP');
      expect(after.rules.JN).toEqual([{ lo: null, hi: null, t: 'XMLTYPE' }]);
      expect(Number(after.rev)).toBe(Number(m.rev) + 1);
      expect((await q<{ act: string; ver: number; target: string }>('select act, ver, target from types.type_log order by id desc limit 2')).reverse()).toMatchObject([{ act: 'move', ver: v + 1, target: 'JS → JN · JSON 문서' }, { act: 'rename', ver: v + 1 }]);
      expect((await q<{ act: string }>('select act from audit.events order by at desc, id desc limit 2')).map((x) => x.act).sort()).toEqual(['데이터 타입 — 새 축약명으로 옮기기', '사전 — 도메인 이름 변경(축약명 옮김)']);
      // [F-1191] 이름 바꿈 감사 대상 = 도메인 이름(목업 datatypes.html 355 ‘a → b, …’ — 감사에는 전부)
      expect((await q<{ target: string }>("select target from audit.events where act = '사전 — 도메인 이름 변경(축약명 옮김)' order by at desc, id desc limit 1"))[0]!.target).toBe('문서JS → 문서JN, 비밀JS → 비밀JN');
      // 새 타입이 옛 축약명을 쓰는 곳까지 이어 센다
      expect((await get('JN')).type.usage).toEqual({ domains: 2, attrs: 3 });
      const logRaw = (await req('GET', '/type-log', { who: 'tdao' })).raw;
      expect(logRaw).not.toMatch(/비밀/);
      expect((await get('JN', 'tdao')).log.map((l) => l.act)).toEqual(['rename', 'move']);
      conflict(await req('POST', '/types/JS/status', { who: 'tda', ifMatch: 2, body: { status: '사용', why: 'x' } }), 'moved');
      conflict(await req('POST', '/types/JN/status', { who: 'tda', ifMatch: 1, body: { status: '중지', why: 'x' } }), 'in_use');
    });

    it('[R-28] 볼 수 없는 도메인만 이름이 바뀌었으면 rename 줄도 보이지 않는다 — 목록 · 상세', async () => {
      await add('RN', { name: '이름 바꿀 타입' });
      await domain('D-RN', '비공개RN', { scope: 'system', targetSystem: 'HR' });
      const r = await req('POST', '/types/RN/move', { who: 'tdao', ifMatch: 1, body: { to: 'RM', why: '정비' } });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ renames: [], counts: { domains: 0 } });
      const acts = async (who: string) => {
        const items = (await req('GET', '/type-log?limit=10', { who })).body.items as Array<{ act: string; abs: string[] }>;
        return [items.filter((x) => x.abs.includes('RM')).map((x) => x.act), (await get('RM', who)).log.map((x) => x.act)];
      };
      expect(await acts('tda')).toEqual([['rename', 'move'], ['rename', 'move']]);
      expect(await acts('tdao')).toEqual([['move'], ['move']]);
      // 그때는 기관 공통이던 도메인이 지금 남의 시스템 전용이면 역시 보이지 않는다
      await q("update dict.domains set scope = 'system', target_system = 'HR' where id = 'D-J1'");
      try {
        expect((await get('JN', 'tdao')).log.map((x) => x.act)).toEqual(['move']);
      } finally {
        await q("update dict.domains set scope = 'common', target_system = null where id = 'D-J1'");
      }
    });

    it('[D-110] 옛 축약명을 읽는 곳 — 산출물 기준 · 테이블 정의서 · 가져오기 판정이 새 타입으로 잇는다', async () => {
      const types = await basisTypes(pg.db);
      expect(types.find((t) => t.ab === 'JS')).toMatchObject({ status: '중지', movedTo: 'JN' });
      const tm = await apiTypeMap(pg.db, 'ERP', 'Oracle');
      const conv = physAttrConv(tm.types, { code: 'ERP', map: tm.map }, 'Oracle');
      expect(conv({ id: 'a', phys: 'A', name: 'a', type: 'JS', len: null, scale: null } as never).type).toBe('XMLTYPE');
      const [sheet] = tableDefSheets({ entities: [{ id: 'e', name: 'e', phys: 'E', attrs: [{ id: 'a', name: 'a', phys: 'A', type: 'JS', len: null, scale: null }] }] } as never, { dbms: 'Oracle', systemCode: 'ERP', types, typeMap: tm.map, domainName: () => null } as never);
      expect(sheet!.rows[0]![2]).toBe('XMLTYPE');
    });

    it('표준으로 올리기 — DBMS 전용 · 이미 표준은 막고, 새 표준 타입은 공통 · 각 시스템 첫 규칙이 phys로', async () => {
      const up = (who: string, ab: string, to: string, rev = 1) => req('POST', `/types/${ab}/promote`, { who, ifMatch: rev, body: { to, why: '기관 전체' } });
      conflict(await up('tda', 'XML', 'X'), 'dbms_promote');
      conflict(await up('tda', 'V', 'X'), 'std_promote');
      await add('PR', { scope: 'ERP', name: '올릴 타입' });
      expect((await up('tdah', 'PR', 'P')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await up('tda', 'PR', 'PP')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });
      const r = await up('tda', 'PR', 'P');
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ from: 'PR', type: { ab: 'P', kind: 'std', scope: '공통', scopeName: null, phys: { Oracle: 'CLOB' } }, renames: [] });
      expect((await q("select act from types.type_log where abs @> array['P']"))).toEqual([{ act: 'promote' }]);
    });

    it('감사를 남기지 못하면 모두 되돌린다(500 SERVER_AUDIT_FAILED)', async () => {
      const v = await ver();
      await q('alter table audit.events rename to events_x');
      try {
        expect((await req('POST', '/types', { who: 'tda', body: draft('AU') })).body).toMatchObject({ code: 'SERVER_AUDIT_FAILED' });
      } finally {
        await q('alter table audit.events_x rename to events');
      }
      expect([await ver(), await q("select 1 from types.logical_types where ab = 'AU'")]).toEqual([v, []]);
    });
  });

  describe('타입 요청', () => {
    const ask = async (who = 'tmod', o: Json = {}) => {
      const r = await req('POST', '/type-requests', { who, body: { system: 'ERP', phys: 'JSON', where: '영업 · 주문', why: '원문 보관', ...o } });
      expect(r.status, r.raw).toBe(201);
      return r.body as { id: string; rev: number; state: string; canHandle: boolean };
    };
    const notes = (id: string) => q<{ user_id: string; title: string; kind: string }>('select user_id, title, kind from notify.notifications where event_key like $1 order by user_id', [`type-req:${id}:%`]);

    it('[R-27] 보내기 — 담당 시스템 모델러만, 담당 DA에게 알림 · 감사', async () => {
      const body = { system: 'ERP', phys: 'JSON', where: '', why: 'x' };
      expect((await req('POST', '/type-requests', { who: 'tda', body })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('POST', '/type-requests', { who: 'tmodh', body })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('POST', '/type-requests', { who: 'tmod', body: { ...body, phys: '' } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'phys' });
      const x = await ask();
      expect(x).toMatchObject({ id: expect.stringMatching(/^TR-\d{4}-0001$/), rev: 1, state: 'open', canHandle: false });
      expect((await notes(x.id)).map((n) => [n.user_id, n.kind])).toEqual(['tda', 'tda3', 'tdao'].map((u) => [u, 'dict']));
      expect(await audits(`${x.id} · JSON`)).toHaveLength(1);
    });

    it('멱등 — 같은 키 두 번은 요청 하나, 동시에 보내도 번호가 겹치지 않는다', async () => {
      const key = `k-${randomUUID()}`, body = { system: 'ERP', phys: 'UUID', where: '', why: 'x' };
      const a = await req('POST', '/type-requests', { who: 'tmod', body, key });
      const b = await req('POST', '/type-requests', { who: 'tmod', body, key });
      expect(b.body).toEqual(a.body);
      expect(await q("select 1 from types.type_requests where phys = 'UUID'")).toHaveLength(1);
      const ids = await Promise.all([1, 2, 3].map(() => ask('tmod2').then((x) => x.id)));
      expect(new Set(ids).size).toBe(3);
    });

    it('목록 — type.add는 모두(처리할 수 있는지는 담당으로), 그 밖은 자기 것', async () => {
      const list = async (who: string) => (await req('GET', '/type-requests', { who })).body as { items: Array<{ by: { id: string }; canHandle: boolean }>; open: number; total: number };
      const all = await list('tdah');
      expect(all).toMatchObject({ open: 5, total: 5 });
      expect(all.items.every((x) => !x.canHandle)).toBe(true);
      expect((await list('tda')).items.every((x) => x.canHandle)).toBe(true);
      const mine = await list('tmod');
      expect([mine.total, new Set(mine.items.map((x) => x.by.id))]).toEqual([2, new Set(['tmod'])]);
      expect((await req('GET', '/type-requests', { who: 'town' })).status).toBe(403);
    });

    it('거절 — 담당 DA만 · 사유 필수 · rev · 요청자 알림 · 판은 그대로, 끝난 요청은 request_closed', async () => {
      const x = await ask();
      const v = await ver();
      const no = (who: string, rev: number, why = 'L로 충분') => req('POST', `/type-requests/${x.id}/reject`, { who, ifMatch: rev, body: { why } });
      expect((await no('tdah', 1)).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await no('tmod', 1)).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await no('tda', 1, '')).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      expect((await no('tda', 7)).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { rev: 1 } });
      const r = await no('tda', 1);
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ state: 'rejected', rev: 2, rejectWhy: 'L로 충분', doneBy: { id: 'tda' }, canHandle: false });
      conflict(await no('tda', 2), 'request_closed');
      expect(await ver()).toBe(v);
      expect((await notes(x.id)).filter((n) => n.user_id === 'tmod').map((n) => n.title)).toEqual([`타입 추가 요청 ${x.id} 거절`]);
      expect((await req('POST', '/type-requests/TR-2000-0001/reject', { who: 'tda', ifMatch: 1, body: { why: 'x' } })).status).toBe(404);
    });

    it('회수 — 내 대기 요청만, 남의 것은 404', async () => {
      const x = await ask();
      const go = (who: string, rev: string | number = 1) => req('POST', `/type-requests/${x.id}/withdraw`, { who, ifMatch: rev });
      expect((await go('tmod2')).status).toBe(404);
      expect((await go('tda')).status).toBe(403);
      expect((await go('tmod', 3)).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      expect((await go('tmod', 'x')).status).toBe(400);
      expect((await go('tmod')).body).toMatchObject({ state: 'withdrawn', rev: 2 });
      conflict(await go('tmod', 2), 'request_closed');
    });

    it('요청에서 등록 — 같은 트랜잭션에서 닫고 알린다 · requestRev를 잠근 뒤 견준다 · 담당 · 적용 범위', async () => {
      const x = await ask('tmod', { phys: 'JSONB' });
      const reg = (who: string, o: Json) => req('POST', '/types', { who, body: draft('RQ', { name: '요청 타입', requestId: x.id, requestRev: 1, ...o }) });
      expect((await reg('tdah', {})).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await reg('tda', { requestRev: null })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'requestRev' });
      expect((await reg('tda', { requestId: 'TR-2000-0001' })).status).toBe(404);
      const stale = await reg('tda', { requestRev: 2 });
      expect(stale.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { rev: 1 } });
      // 두 시스템을 맡은 DA가 다른 시스템 전용으로
      await q("insert into iam.user_systems (user_id, system_code) values ('tda', 'HR')");
      ck.tda = (await api.login('tda', PW)).cookie!;
      conflict(await reg('tda', { scope: 'HR' }), 'request_system');
      const both = await Promise.all([reg('tda', {}), reg('tda3', {})]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      const ok = both.find((r) => r.status === 201)!;
      expect(ok.body).toMatchObject({ request: { id: x.id, state: 'registered', ab: 'RQ', rev: 2 } });
      expect((await notes(x.id)).filter((n) => n.user_id === 'tmod').map((n) => n.title)).toEqual([`타입 추가 요청 ${x.id} 등록됨 — RQ 요청 타입`]);
      conflict(await req('POST', '/types', { who: 'tda', body: draft('RR', { requestId: x.id, requestRev: 2 }) }), 'request_closed');
    });

    const account = async (id: string, roles: Role[], systems: string[], kind?: 'out') => {
      await addUser(pg.db, { id, roles });
      if (kind) await pg.owner.db.update(schema.users).set({ kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const systemCode of systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      ck[id] = (await api.login(id, PW)).cookie!;
    };

    it('[R-27] 멱등 재생 — 요청한 시스템의 담당을 잃으면 저장된 응답(요청 정보)을 다시 주지 않는다(기관 공통 타입이어도)', async () => {
      await account('tre', ['da'], ['ERP', 'HR']);
      const x = await ask('tmod', { phys: 'INET' });
      const key = `k-${randomUUID()}`, body = draft('RE', { requestId: x.id, requestRev: 1 });
      expect((await req('POST', '/types', { who: 'tre', body, key })).status).toBe(201);
      expect((await req('POST', '/types', { who: 'tre', body, key })).body).toMatchObject({ request: { id: x.id } });
      await q("delete from iam.user_systems where user_id = 'tre' and system_code = 'ERP'");
      const again = await req('POST', '/types', { who: 'tre', body, key });
      expect(again.status, again.raw).toBe(403);
      expect(again.body.code).toMatch(/^FORBIDDEN/);
      expect(again.raw).not.toMatch(/TR-|ERP 시스템/);
    });

    it('멱등 재생 — 타입 요청 보내기도 담당을 잃으면 403', async () => {
      await account('tra', ['modeler'], ['ERP']);
      const key = `k-${randomUUID()}`, body = { system: 'ERP', phys: 'POINT', where: '', why: 'x' };
      expect((await req('POST', '/type-requests', { who: 'tra', body, key })).status).toBe(201);
      await q("delete from iam.user_systems where user_id = 'tra'");
      expect((await req('POST', '/type-requests', { who: 'tra', body, key })).status).toBe(403);
    });

    it('[R-28] 멱등 재생 — 조회 범위가 좁아졌으면 볼 수 없는 시스템 코드 · 쓰는 곳 수를 뺀다', async () => {
      await account('trv', ['da'], ['ERP']);
      await domain('D-RV', '숨김RV', { scope: 'system', targetSystem: 'HR' });
      const key = `k-${randomUUID()}`, body = draft('RV');
      expect((await req('POST', '/types', { who: 'trv', body, key })).body).toMatchObject({ noMap: ['HR'], type: { usage: { domains: 1, attrs: 0 } } });
      await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'trv'));
      expect((await req('POST', '/types', { who: 'trv', body, key })).body).toMatchObject({ noMap: [], type: { ab: 'RV', usage: { domains: 0, attrs: 0 } } });
    });

    it('[R-28] 결과 알림 — 요청자가 그 시스템을 볼 수 없게 됐으면 시스템 · 타입 이름 없는 글로', async () => {
      await account('tno', ['modeler'], ['ERP'], 'out');
      const a = await ask('tno', { phys: 'SDO_A' }), b = await ask('tno', { phys: 'SDO_B' });
      await q("delete from iam.user_systems where user_id = 'tno'");
      expect((await req('POST', '/types', { who: 'tda', body: draft('NO', { name: '가릴 타입', requestId: a.id, requestRev: 1 }) })).status).toBe(201);
      expect((await req('POST', `/type-requests/${b.id}/reject`, { who: 'tda', ifMatch: 1, body: { why: 'ERP 시스템은 L로 충분' } })).status).toBe(200);
      const rows = await q<{ title: string; body: string }>("select title, body from notify.notifications where user_id = 'tno' order by id");
      expect(rows.map((r) => r.title)).toEqual([`타입 추가 요청 ${a.id} 등록됨`, `타입 추가 요청 ${b.id} 거절`]);
      expect(JSON.stringify(rows)).not.toMatch(/ERP|가릴 타입|NO |SDO/);
    });
  });
});
