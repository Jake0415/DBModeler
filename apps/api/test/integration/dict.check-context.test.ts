import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-G6F11 7번 — GET /api/v1/dictionary/check-context(계약 T-P2-G6F14 · 조각 dict-check-context.openapi.json) 통합 시험(실제 DB).
 * 본문 모양 · 종류 제한 없는 open · 열람 판정(doc null + 허용 목록) · 서버 내부 칸 없음 · ETag 304 · 권한 dict.request · system 범위.
 */
type J = Record<string, unknown>;
interface MkUser { roles: Role[]; systems: string[]; kind?: 'out' }
const ACCOUNTS: Record<string, MkUser> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
};
type Open = { doc: string | null; item: J };
type Ctx = { dict: J[]; open: Open[]; policy: J; classes: J[]; groups: J[]; types: Array<{ ab: string; scope: string }>; sysName: Record<string, string> };
const frag = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/dict-check-context.openapi.json', import.meta.url)), 'utf8')) as { components: { schemas: Record<string, { properties: J }> } };
const VISIBLE_KEYS = Object.keys(frag.components.schemas.DictCheckCtxItem!.properties);

describe('통합: 사전 검사 문맥 GET /dictionary/check-context(T-P2-G6F11 · 계약 G6F14)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let docId = '';
  let seq = 0;

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Reply> {
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    if (method === 'POST') headers['idempotency-key'] = `k-${++seq}-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const ctxOf = async (who: string, qs = ''): Promise<{ r: Reply; c: Ctx }> => {
    const r = await req('GET', `/dictionary/check-context${qs}`, { who });
    expect(r.status, r.raw).toBe(200);
    return { r, c: r.body as unknown as Ctx };
  };
  const submit = async (who: string, items: unknown[]) => {
    const r = await req('POST', '/approvals', { who, body: { type: 'dict', basket: `cc-${++seq}`, title: `문맥 신청 ${seq}`, why: '검사 문맥 시험', items } });
    expect(r.status, r.raw).toBe(201);
    return r.body as { id: string; rev: number };
  };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.kind) await pg.owner.db.update(schema.users).set({ kind: o.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await pg.owner.db.insert(schema.words).values({ id: 'W-1', src: 'org', name: '고객', abbr: 'CUST', chosung: '' } as never);
    await pg.owner.db.insert(schema.domains).values({ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'V', length: 20 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-1', src: 'org', name: '고객번호', abbr: 'CUST_NO', chosung: '', domainId: 'D-1' } as never);
    await pg.owner.db.insert(schema.logicalTypes).values({ ab: 'ZX', name: 'ERP전용타입', arg: '', kind: 'add', scope: 'ERP' } as never);
    await pg.owner.db.insert(schema.logicalTypes).values({ ab: 'ZR', name: 'RQMS전용타입', arg: '', kind: 'add', scope: 'RQMS' } as never);
    // 결재 중 문서 하나 — 신규 단어 + 그 단어로 된 신규 용어(종류 둘), 신청자 tmod · 결재선 tda만 볼 수 있다
    docId = (await submit('tmod', [
      { key: 'w1', kind: 'word', op: 'add', name: '신규말', abbr: 'NEWW', after: { eng: 'New Word', description: '신규 단어 설명' } },
      { key: 't1', kind: 'term', op: 'add', name: '고객신규말', abbr: 'CUST_NEWW', dom: '번호V20', after: { eng: 'Customer New Word', description: '신규 용어 설명' } },
    ])).id;
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[TPG6F14-01] 본문 = dict · open · policy · classes · groups · types · sysName만 — dict는 반영된(ver > 0) 단어 · 도메인 전부(용어 · 엔터티 용어 · 코드는 싣지 않음), system 없으면 공통 타입 · sysName 빈 객체', async () => {
    const { r, c } = await ctxOf('tmod');
    // T-P2-G6F16 — 결재선 미리보기(linePreview, 계약 G6F15 선택 칸)가 더해졌다
    expect(Object.keys(c).sort()).toEqual(['classes', 'dict', 'groups', 'linePreview', 'open', 'policy', 'sysName', 'types']);
    expect(c.dict.map((x) => x.kind).filter((k, i, a) => a.indexOf(k) === i).sort()).toEqual(['domain', 'word']);
    expect(c.dict.find((x) => x.id === 'W-1')).toMatchObject({ kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active' });
    expect(c.dict.find((x) => x.id === 'D-1')).toMatchObject({ kind: 'domain', name: '번호V20' });
    expect(c.dict.some((x) => x.id === 'T-1')).toBe(false);
    expect(c.policy).toMatchObject({ ver: expect.any(Number), dbms: expect.any(String) });
    expect(c.types.length).toBeGreaterThan(0);
    expect(c.types.every((t) => t.scope === '공통'), '전용 타입은 system을 줄 때만').toBe(true);
    expect(c.sysName).toEqual({});
    expect(String(r.headers.etag)).toMatch(/^W\/"[^"]+"$/);
    expect(String(r.headers['cache-control'])).toBe('private, no-cache');
  });

  it('[TPG6F14-03] open = 결재 중 사전 문서의 반려되지 않은 추가 항목 — 이름을 주지 않아도 모든 종류(단어 · 용어)를 읽고, 볼 수 있는 문서는 신청번호 · 항목(서버 내부 칸 scopeRaw · chg 없음)', async () => {
    for (const who of ['tmod', 'tda']) {
      const { c } = await ctxOf(who);
      const mine = c.open.filter((o) => o.doc === docId);
      expect(mine.map((o) => [o.item.kind, o.item.name]), who).toEqual([['word', '신규말'], ['term', '고객신규말']]);
      expect(mine[0]!.item).toMatchObject({ key: 'w1', op: 'add', abbr: 'NEWW', eng: 'New Word', desc: '신규 단어 설명' });
      expect(mine[1]!.item).toMatchObject({ key: 't1', op: 'add', abbr: 'CUST_NEWW', dom: '번호V20' });
      for (const o of mine) {
        expect(Object.keys(o).sort()).toEqual(['doc', 'item']);
        for (const k of Object.keys(o.item)) expect(VISIBLE_KEYS, `계약에 없는 칸 ${k}`).toContain(k);
      }
      expect(JSON.stringify(c.open)).not.toMatch(/scopeRaw|"chg"/);
    }
  });

  it('[TPG6F14-02][R-07] 볼 수 없는 문서의 항목은 doc null + 허용 목록만 — 신규 단어 = kind · name · abbr, 그 밖의 종류 = kind · name(키 · 설명 · 도메인 · 신청번호가 새지 않는다)', async () => {
    const { r, c } = await ctxOf('tmodin');
    expect(c.open).toEqual([
      { doc: null, item: { kind: 'word', name: '신규말', abbr: 'NEWW' } },
      { doc: null, item: { kind: 'term', name: '고객신규말' } },
    ]);
    for (const leak of [docId, '신규 단어 설명', 'New Word', 'CUST_NEWW', '번호V20"', 'tmod']) {
      if (leak === '번호V20"') continue; // 도메인 이름 자체는 사전(dict)에 있다 — open 안에서만 본다
      expect(JSON.stringify(c.open), leak).not.toContain(leak);
    }
    expect(JSON.stringify(c.open)).not.toContain('번호V20');
    // 사람마다 본문이 달라 ETag도 다르다
    expect(r.headers.etag).not.toBe((await ctxOf('tmod')).r.headers.etag);
  });

  it('[TPG6F14-03] 반려된 항목 · 끝난 문서의 항목은 open에서 빠진다', async () => {
    const d = await submit('tmod', [
      { key: 'a', kind: 'word', op: 'add', name: '빠질말', abbr: 'DROPW', after: { eng: 'Drop Word', description: '반려될 단어' } },
      { key: 'b', kind: 'word', op: 'add', name: '남을말', abbr: 'KEEPW', after: { eng: 'Keep Word', description: '남을 단어' } },
    ]);
    const rj = await req('POST', `/approvals/${d.id}/reject-items`, { who: 'tda', headers: { 'if-match': String(d.rev) }, body: { why: '중복 의심', items: ['a'] } });
    expect(rj.status, rj.raw).toBe(200);
    const names = (c: Ctx) => c.open.map((o) => o.item.name);
    expect(names((await ctxOf('tda')).c)).toEqual(expect.arrayContaining(['남을말']));
    expect(names((await ctxOf('tda')).c)).not.toContain('빠질말');
    const end = await req('POST', `/approvals/${d.id}/reject`, { who: 'tda', headers: { 'if-match': String((rj.body as { rev: number }).rev) }, body: { why: '문서 반려' } });
    expect(end.status, end.raw).toBe(200);
    expect(names((await ctxOf('tda')).c)).not.toContain('남을말');
  });

  it('[TPG6F14-04] ETag — 같은 If-None-Match면 304(본문 없음 · ETag 그대로), 결재 중 항목이 바뀌면 값이 바뀌어 200', async () => {
    const first = await ctxOf('tda');
    const etag = String(first.r.headers.etag);
    const same = await req('GET', '/dictionary/check-context', { who: 'tda', headers: { 'if-none-match': etag } });
    expect(same.status).toBe(304);
    expect(same.raw).toBe('');
    expect(same.headers.etag).toBe(etag);
    expect(String(same.headers['cache-control'])).toBe('private, no-cache');
    const d = await submit('tmod', [{ key: 'n', kind: 'word', op: 'add', name: '바뀜말', abbr: 'CHGW', after: { eng: 'Changed Word', description: '문맥을 바꾸는 단어' } }]);
    const after = await req('GET', '/dictionary/check-context', { who: 'tda', headers: { 'if-none-match': etag } });
    expect(after.status).toBe(200);
    expect(after.headers.etag).not.toBe(etag);
    expect((after.body as unknown as Ctx).open.some((o) => o.doc === d.id)).toBe(true);
  });

  it('[TPG6F14-05] system — 범위 안 시스템이면 그 시스템 전용 타입 · sysName 하나, 형식이 틀리면 400 VALIDATION_FORMAT(field system), 범위 밖 · 없는 시스템은 구별 없이 403 FORBIDDEN_SCOPE', async () => {
    const { c } = await ctxOf('tmod', '?system=ERP');
    expect(c.sysName).toEqual({ ERP: 'ERP 시스템' });
    expect(c.types.map((t) => t.ab)).toContain('ZX');
    expect(c.types.map((t) => t.ab)).not.toContain('ZR');
    expect(c.types.every((t) => t.scope === '공통' || t.scope === 'ERP')).toBe(true);
    const bad = await req('GET', '/dictionary/check-context?system=erp', { who: 'tmod' });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'system' });
    const out = await req('GET', '/dictionary/check-context?system=RQMS', { who: 'tmod' });
    const none = await req('GET', '/dictionary/check-context?system=NOPE1', { who: 'tmod' });
    for (const r of [out, none]) {
      expect(r.status, r.raw).toBe(403);
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    }
    expect(out.body.message).toBe(none.body.message);
    expect(JSON.stringify(out.body)).not.toContain('RQMS 시스템');
    // 기관 전체 범위(DA)도 없는 시스템은 같은 403
    expect((await req('GET', '/dictionary/check-context?system=NOPE1', { who: 'tda' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
  });

  it('T-P3-804 — 도메인의 개인정보 구분 · 암호화(화면 모델 검증 입력): 있는 것만 · 기관 공통 + 요청한 시스템 전용만, 남의 시스템 전용은 칸 없음(R-28)', async () => {
    const dom = (id: string, o: J) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name: `문맥${id}`, chosung: '', dataType: 'VARCHAR', ...o } as never);
    await dom('D-C1', { privacyKind: 'unique' });
    await dom('D-C2', { privacyKind: 'sensitive', encrypted: true, encryptMethod: '단방향(SHA-256)', scope: 'system', targetSystem: 'ERP' });
    await dom('D-C3', { privacyKind: 'unique', scope: 'system', targetSystem: 'RQMS' });
    const sec = async (qs: string) => Object.fromEntries((await ctxOf('tmod', qs)).c.dict.filter((x) => /^D-(C\d|1)$/.test(String(x.id))).map((x) => [x.id, [x.privacyKind, x.enc]]));
    expect(await sec('?system=ERP')).toEqual({ 'D-1': [undefined, undefined], 'D-C1': ['unique', 'none'], 'D-C2': ['sensitive', 'one'], 'D-C3': [undefined, undefined] });
    expect(await sec('')).toMatchObject({ 'D-C1': ['unique', 'none'], 'D-C2': [undefined, undefined] });
  });

  it('[TPG6F14-06][R-01] 권한 dict.request — 없는 역할(기관 담당자)은 403 FORBIDDEN, 로그인 없으면 401, 읽기만(문서 · 감사 기록 없음)', async () => {
    const audits = async () => (await pg.owner.pool.query<{ n: number }>('select count(*)::int as n from audit.events')).rows[0]!.n;
    const before = await audits();
    const r = await req('GET', '/dictionary/check-context', { who: 'town' });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await req('GET', '/dictionary/check-context')).status).toBe(401);
    await ctxOf('tmod');
    expect(await audits()).toBe(before);
  });
});
