import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PoolClient } from 'pg';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { SSE_DICT_ID, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { EVENTS_CHANNEL } from '../../src/notify/signal.js';
import { PW, addUser, appUrl, startApi, until, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P6-G7A1 통합(F-1159) — 사전 항목이 결재로 확정(반영)되는 커밋 뒤 식별자 없는 ‘사전 바뀜’ 신호(neodb_events changed · what dict · id '*')가 나간다.
// 마지막이 아닌 승인 · 재검사 실패(반영 없음)에는 나가지 않는다. SSE로 누구에게 가는지는 events.test.ts(받는 사람 범위)가 본다.
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tda: ['da'], town: ['owner'] };

describe('통합: 사전 바뀜 신호(F-1159)', () => {
  let pg: TestPg;
  let api: TestApi;
  let listener: PoolClient;
  const got: J[] = [];
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: 'GET' | 'POST', url: string, o: { who: string; body?: unknown; ifMatch?: number }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && url === '/approvals') headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  async function submit(items: unknown[]) {
    const r = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: `b-${++seq}`, title: `사전 신호 ${seq}`, why: '사전 바뀜 신호 시험', items } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return (r.body as { id: string }).id;
  }
  const act = (who: string, id: string, rev: number) => req('POST', `/approvals/${id}/approve`, { who, ifMatch: rev, body: {} });
  const dictSignals = () => got.filter((s) => s.t === 'changed' && s.what === 'dict');
  /** 신호는 비동기로 온다 — 다른 신호(SELECT 1 왕복)로 그때까지 온 것을 모두 받았는지 맞춘다 */
  async function drain() {
    const mark = `m-${Math.random()}`;
    await pg.owner.pool.query('select pg_notify($1, $2)', [EVENTS_CHANNEL, JSON.stringify({ t: 'mark', id: mark })]);
    await until(() => got.some((s) => s.t === 'mark' && s.id === mark), '표시 신호');
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await api.app.inject({ method: 'POST', url: '/api/v1/systems', headers: { 'idempotency-key': 'sys-erp' }, cookies: { neodb_sid: ck.tadm }, payload: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(s.statusCode, s.body).toBe(201);
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: 'ERP' });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    await pg.owner.pool.query(`insert into dict.words (id, src, name, abbr, chosung) values ('W-S0001', 'org', '고객', 'CUST', ''), ('W-S0002', 'org', '번호', 'NO', '')`);
    await pg.owner.pool.query(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-S001', 'org', '번호V10', '', '', 'VARCHAR')`);
    await pg.owner.pool.query(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-S00001', 'org', '고객번호', 'CUST_NO', '', 'D-S001', '{W-S0001,W-S0002}')`);
    listener = await pg.owner.pool.connect();
    listener.on('notification', (n) => { if (n.channel === EVENTS_CHANNEL) got.push(JSON.parse(n.payload ?? '{}') as J); });
    await listener.query(`LISTEN ${EVENTS_CHANNEL}`);
  }, 300_000);
  afterAll(async () => { listener?.release(); await api?.close(); await pg?.stop(); });

  it('[F-1159] 용어 삭제 — DA 승인(마지막 아님)에는 없고, 최종 승인 커밋 뒤 식별자 없는 dict 신호 하나', async () => {
    const id = await submit([{ key: 'x', kind: 'term', op: 'delete', itemId: 'T-S00001', itemVer: 1, name: '고객번호', abbr: 'CUST_NO' }]);
    expect((await act('tda', id, 1)).status).toBe(200);
    await drain();
    expect(dictSignals()).toEqual([]);
    const f = await act('town', id, 2);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await pg.owner.pool.query(`select status from dict.terms where id = 'T-S00001'`)).rows[0]).toEqual({ status: 'retired' });
    await drain();
    // 내용 없이 종류만 — 어느 항목 · 어느 문서인지 싣지 않는다
    expect(dictSignals()).toEqual([{ t: 'changed', what: 'dict', id: SSE_DICT_ID }]);
  });

  it('[F-1159] 재검사 실패(반영 없음)면 신호도 없다', async () => {
    got.length = 0;
    const id = await submit([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-S0002', itemVer: 1, name: '번호', abbr: 'NO', after: { eng: 'no' } }]);
    expect((await act('tda', id, 1)).status).toBe(200);
    // 다른 경로가 먼저 바꿈 → 최종 승인의 재검사가 막는다
    await pg.owner.pool.query(`update dict.words set ver = 2 where id = 'W-S0002'`);
    const f = await act('town', id, 2);
    expect(f.status, JSON.stringify(f.body)).not.toBe(200);
    await drain();
    expect(dictSignals()).toEqual([]);
  });
});
