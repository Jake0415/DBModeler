import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { Role } from '@neodb/domain';
import type { Pool, PoolClient } from 'pg';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import type { ApplyInput, ApplyRecheck, ApplyResult, ApprApplyPort } from '../../src/approvals/apply.port.js';
import { loadRulesCtx } from '../../src/approvals/approvals.sql.js';
import { docImpact, type ImpactItem } from '../../src/approvals/doc-impact.js';
import { POOL } from '../../src/common/db.provider.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P6-203 BE 성능① — API 읽기 경로 측정(쿼리 수 · 읽은 행 수 · 시간)과 고친 뒤 기준.
// F-357 결재 대기함(전체 읽기 → 쪽 단위) · F-381 신청번호 잠금 위치 · F-731 ① 결재 영향(항목마다 열람 판정 · 역참조 반복)

type J = Record<string, unknown>;
class FakeApply implements ApprApplyPort {
  async applyFinal(_tx: unknown, _input: ApplyInput): Promise<ApplyResult> { return { ok: true, applied: [], impacts: [] }; }
  async recheck(): Promise<ApplyRecheck> { return { problems: [] }; }
}

/** 풀의 모든 연결에서 보낸 문장 수 · 돌려받은 행 수(on일 때만) — drizzle은 풀 query(내부 connect + client.query) · 트랜잭션(connect → client.query)을 쓴다 */
function counter(pool: Pool) {
  const st = { on: false, q: 0, rows: 0 };
  const seen = new WeakSet<object>();
  const note = (r: unknown) => { if (st.on) { st.q++; st.rows += (r as { rowCount?: number | null } | undefined)?.rowCount ?? 0; } };
  const wrap = (c: PoolClient | undefined) => {
    if (!c || seen.has(c)) return c;
    seen.add(c);
    const cq = c.query.bind(c) as (...a: unknown[]) => unknown;
    (c as unknown as { query: (...a: unknown[]) => unknown }).query = (...a: unknown[]) => {
      const cb = a[a.length - 1];
      if (typeof cb === 'function') return cq(...a.slice(0, -1), (e: unknown, r: unknown) => { if (!e) note(r); (cb as (e: unknown, r: unknown) => void)(e, r); });
      const r = cq(...a);
      return r && typeof (r as Promise<unknown>).then === 'function' ? (r as Promise<unknown>).then((x) => { note(x); return x; }) : r;
    };
    return c;
  };
  const oc = pool.connect.bind(pool) as (...a: unknown[]) => unknown;
  (pool as unknown as { connect: (...a: unknown[]) => unknown }).connect = (...a: unknown[]) => {
    const cb = a[0];
    if (typeof cb === 'function') return oc((e: unknown, c: PoolClient, d: unknown) => (cb as (...x: unknown[]) => void)(e, wrap(c), d));
    return (oc() as Promise<PoolClient>).then(wrap);
  };
  return {
    async measure<T>(fn: () => Promise<T>): Promise<{ out: T; q: number; rows: number; ms: number }> {
      st.q = 0; st.rows = 0; st.on = true;
      const t = performance.now();
      try {
        const out = await fn();
        return { out, q: st.q, rows: st.rows, ms: Math.round(performance.now() - t) };
      } finally { st.on = false; }
    },
  };
}

describe('통합: T-P6-203 읽기 경로 측정', () => {
  let pg: TestPg;
  let api: TestApi;
  let apiCount: ReturnType<typeof counter>;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function login(id: string, roles: Role[], systems: string[] = []) {
    await addUser(pg.db, { id, roles });
    await pg.db.update(schema.users).set({ kind: 'in', name: `시험 ${id}` }).where(eq(schema.users.id, id));
    for (const systemCode of systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function req(method: 'GET' | 'POST', url: string, o: { who: string; body?: unknown } ): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (method === 'POST' && (url === '/approvals' || url === '/systems')) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const word = (name: string) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `PW${++seq}` });
  const body = (items: unknown[], basket = `b-${++seq}`) => ({ type: 'dict', basket, title: `신청 ${seq}`, why: '성능 측정', items });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    (api.app.get(ApprovalsService) as unknown as { apply: ApprApplyPort }).apply = new FakeApply();
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    await login('tda', ['da'], ['ERP']);
    await login('tmod', ['modeler'], ['ERP']);
    await login('town', ['owner'], ['ERP']);
    apiCount = counter(api.app.get<Pool>(POOL));
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[F-357] 대기함 첫 쪽(limit 20) — 결재 중 문서 250건 전부 · 이력 전부를 읽지 않는다(읽은 행 < 250) · 쪽을 넘기면 250건이 순서대로 빠짐 · 중복 없이', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 250; i++) {
      const r = await req('POST', '/approvals', { who: 'tmod', body: body([word(`대기${i}`)]) });
      expect(r.status, r.raw).toBe(201);
      ids.push(r.body.id as string);
    }
    const first = await apiCount.measure(() => req('GET', '/approvals?box=queue&limit=20', { who: 'tda' }));
    console.log(`[측정 F-357] 대기함 첫 쪽(후보 250 · limit 20): 문장 ${first.q} · 읽은 행 ${first.rows} · ${first.ms}ms`);
    expect(first.out.status).toBe(200);
    expect((first.out.body.items as J[]).map((x) => x.id)).toEqual([...ids].reverse().slice(0, 20));
    expect(first.rows).toBeLessThan(250);
    // 모든 쪽 — 예전과 같은 쪽 · 같은 커서(목록 순서 = 신청 최신 먼저)
    const got: string[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 30; n++) {
      const r: Reply = await req('GET', `/approvals?box=queue&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { who: 'tda' });
      got.push(...(r.body.items as J[]).map((x) => x.id as string));
      cursor = r.body.nextCursor as string | null;
      if (!cursor) break;
    }
    expect(got).toEqual([...ids].reverse());
    // 처리할 문서가 하나도 없는 사람(owner — da 단계 문서뿐) — 빈 쪽 · 커서 없음
    const none = await req('GET', '/approvals?box=queue&limit=20', { who: 'town' });
    expect(none.body).toMatchObject({ items: [], nextCursor: null });
  }, 300_000);

  it('[F-381] 신청번호 잠금(appr:doc-id)을 다른 연결이 쥔 동안 — 같은 바구니 진행 중 신청(④ 409)은 기다리지 않고 바로 답한다 · 정상 신청은 번호 발급에서 기다렸다가 201', async () => {
    const dupBasket = `b-dup-${++seq}`;
    expect((await req('POST', '/approvals', { who: 'tmod', body: body([word('잠금첫')], dupBasket) })).status).toBe(201);
    const holder = await pg.pool.connect();
    try {
      await holder.query('begin');
      await holder.query(`select pg_advisory_xact_lock(hashtextextended('appr:doc-id', 0))`);
      const t = performance.now();
      const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 5000));
      const dup = await Promise.race([req('POST', '/approvals', { who: 'tmod', body: body([word('잠금둘')], dupBasket) }), timeout]);
      console.log(`[측정 F-381] 신청번호 잠금 중 같은 바구니 신청: ${dup === 'timeout' ? '5초 넘게 기다림' : `${Math.round(performance.now() - t)}ms에 ${dup.status}`}`);
      expect(dup).not.toBe('timeout');
      expect((dup as Reply).status).toBe(409);
      // 정상 신청은 번호 발급에서 기다린다(번호는 여전히 한 줄로 발급)
      let done = false;
      const ok = req('POST', '/approvals', { who: 'tmod', body: body([word('잠금셋')]) }).then((r) => { done = true; return r; });
      await new Promise((r) => setTimeout(r, 500));
      expect(done).toBe(false);
      await holder.query('rollback');
      expect((await ok).status).toBe(201);
    } finally {
      await holder.query('rollback').catch(() => undefined);
      holder.release();
    }
  }, 120_000);

  it('[F-731 ①][TPG6F16-05] 결재 영향 docImpact — 항목 40개(단어 30 · 도메인 10)에 문장 수가 항목 수와 상관없이 일정(≤ 8)', async () => {
    const items: ImpactItem[] = [];
    for (let i = 0; i < 30; i++) {
      await pg.owner.db.insert(schema.words).values({ id: `W-P${i}`, src: 'org', name: `영향단어${i}`, abbr: `IW${i}`, chosung: '', ver: 1 } as never);
      items.push({ key: `w${i}`, kind: 'word', op: 'retire', itemId: `W-P${i}`, name: `영향단어${i}`, abbr: `IW${i}`, before: null, after: null, status: 'pending' });
    }
    for (let i = 0; i < 10; i++) {
      await pg.owner.db.insert(schema.domains).values({ id: `D-P${i}`, src: 'org', name: `영향도메인${i}V10`, chosung: '', dataType: 'V' } as never);
      items.push({ key: `d${i}`, kind: 'domain', op: 'retire', itemId: `D-P${i}`, name: `영향도메인${i}V10`, abbr: '', before: null, after: null, status: 'pending' });
    }
    const { ctx, users } = await loadRulesCtx(pg.db);
    const pgCount = counter(pg.pool);
    const m = await pgCount.measure(() => docImpact(pg.db, ctx, users.get('tda')!, items));
    console.log(`[측정 F-731] docImpact 항목 40개: 문장 ${m.q} · 읽은 행 ${m.rows} · ${m.ms}ms`);
    expect(m.out).toHaveLength(40);
    expect(m.out.every((x) => x.use === 0 && x.deps.length === 0)).toBe(true);
    expect(m.q).toBeLessThanOrEqual(8);
  });
});
