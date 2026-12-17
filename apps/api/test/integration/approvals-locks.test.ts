import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { schema, type Db, type DbTx } from '@neodb/db';
import type { Actor, Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import { loadFacts, lockApply, lockRows } from '../../src/approvals/apply.sql.js';
import { factKey } from '../../src/approvals/apply-recheck.js';
import { APPLY_LOCK_CLASS, LOCK_BUCKETS, RESERVE_LOCK_CLASS, lockBuckets } from '../../src/approvals/lock-buckets.js';

/*
 * T-P3-112 통합(F-1016 · 설계 §13.4) — 사전 신청 · 실행 취소 · 반영의 권고 잠금이 항목 수와 관계없이 버킷 수 이하인지(pg_locks),
 * 버킷으로 묶어도 낱개 ↔ 일괄 신청이 서로 기다리고 이중 예약이 없는지, 순서가 뒤섞인 일괄끼리 교착하지 않는지.
 */
const R = schema.itemReservations;
type CreateInput = Parameters<ApprovalsService['createDict']>[1];
type Item = CreateInput['items'][number];

describe('통합: 결재 권고 잠금 버킷(T-P3-112)', () => {
  let pg: TestPg;
  let api: TestApi;
  let svc: ApprovalsService;
  let db: Db;
  let me: Actor, origin: { ip: string | null; rev: number | null };
  const ck: Record<string, string> = {};
  let seq = 0;

  const L = (k: number) => String.fromCharCode(65 + k);
  /** j번째 단어 — 이름 · 약어가 모두 다르다 */
  const word = (j: number): Item => {
    const name = String.fromCharCode(0xb098 + (j % 100), 0xb098 + (Math.floor(j / 100) % 100), 0xb098 + Math.floor(j / 10000));
    return { key: `w${j}`, kind: 'word', op: 'add', name, abbr: `Q${L(j % 26)}${L(Math.floor(j / 26) % 26)}${L(Math.floor(j / 676) % 26)}${L(Math.floor(j / 17576) % 26)}`, after: { eng: 'e', description: '설명' } };
  };
  const words = (from: number, n: number) => Array.from({ length: n }, (_, i) => word(from + i));

  async function post(url: string, who: string, body: unknown, ifMatch?: number): Promise<Reply> {
    const res = await api.app.inject({ method: 'POST', url: `/api/v1${url}`, headers: { ...(ifMatch !== undefined ? { 'if-match': String(ifMatch) } : { 'idempotency-key': `k-${++seq}` }) }, payload: body as object, cookies: { neodb_sid: ck[who]! } });
    return { status: res.statusCode, body: res.json(), cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const single = (items: Item[]) => post('/approvals', 'tmod', { type: 'dict', basket: `lk-${++seq}`, title: '낱개', why: '잠금 시험', items });
  /** 엑셀 일괄과 같은 길 — 부르는 쪽 트랜잭션 안의 createDict */
  const batch = (tx: DbTx, items: Item[]) => {
    const basket = `lk-batch-${++seq}`;
    return svc.createDict(me, { type: 'dict', basket, title: '일괄', why: '잠금 시험', cc: [], area: null, items }, origin, { docKey: `dict:${basket}`, dupLabel: '엑셀 일괄 신청', dupField: 'batch', tx });
  };
  const heldBy = async (pid: number) => (await pg.owner.pool.query<{ n: number }>(`select count(*)::int as n from pg_locks where locktype = 'advisory' and granted and pid = $1`, [pid])).rows[0]!.n;
  const pidOf = async (tx: DbTx) => ((await tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as { rows: Array<{ pid: number }> }).rows[0]!.pid;
  /** pid가 막고 있는 연결 — 어떤 권고 잠금(class)을 기다리는지 */
  async function waiterOf(pid: number): Promise<{ pid: number; classid: number; objsubid: number; locktype: string }> {
    for (let i = 0; i < 300; i++) {
      const r = await pg.owner.pool.query<{ pid: number; classid: number; objsubid: number; locktype: string }>(`select pid, classid::int, objsubid::int, locktype from pg_locks where not granted and $1 = any(pg_blocking_pids(pid))`, [pid]);
      if (r.rows[0]) return r.rows[0];
      await new Promise((ok) => setTimeout(ok, 50));
    }
    throw new Error('기다리는 연결이 없다');
  }
  const reserved = async (name: string) => (await pg.owner.db.select({ docId: R.docId }).from(R).innerJoin(schema.docItems, sql`${schema.docItems.docId} = ${R.docId} and ${schema.docItems.key} = ${R.itemKey}`).where(eq(schema.docItems.name, name))).length;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    svc = api.app.get(ApprovalsService);
    db = (svc as unknown as { db: Db }).db;
    const accounts: Record<string, Role[]> = { tadm: ['admin'], tmod: ['modeler'], tda: ['da'], tda2: ['da'], town: ['owner'] };
    for (const [id, roles] of Object.entries(accounts)) {
      await addUser(pg.db, { id, roles });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const [u] = await pg.db.select().from(schema.users).where(eq(schema.users.id, 'tmod'));
    me = { id: 'tmod', name: u!.name, roles: ['modeler'], systems: [] } as unknown as Actor;
    origin = { ip: null, rev: Number(u!.sessRev) };
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[T-P3-112][F-1016] 일괄 신청 2,000항목 — 한 트랜잭션의 권고 잠금이 버킷 수 이하(+ 신청번호)', async () => {
    await db.transaction(async (tx) => {
      await batch(tx, words(0, 2000));
      const n = await heldBy(await pidOf(tx));
      expect(n).toBeGreaterThan(1);
      expect(n).toBeLessThanOrEqual(LOCK_BUCKETS + 1);
    });
  }, 120_000);

  it('[T-P3-112][F-1016] 반영 잠금 4,000키 — 최종 키는 버킷 수 이하 · 채번 잠금은 종류별 그대로', async () => {
    const keys = Array.from({ length: 4000 }, (_, i) => `dict.final:word:name:이름${i}`).concat('dict.org_id:word').sort();
    await db.transaction(async (tx) => {
      await lockApply(tx, keys);
      const pid = await pidOf(tx);
      expect(await heldBy(pid)).toBeLessThanOrEqual(LOCK_BUCKETS + 1);
      const { rows } = await pg.owner.pool.query<{ c: number }>(`select distinct classid::int as c from pg_locks where locktype = 'advisory' and pid = $1 and objsubid = 2`, [pid]);
      expect(rows.map((r) => r.c)).toEqual([APPLY_LOCK_CLASS]);
      // 채번 잠금은 옛 키 그대로 — allocOrgIds가 같은 키를 다시 잡는다
      const free = await pg.owner.pool.query<{ ok: boolean }>(`select pg_try_advisory_xact_lock(hashtext('dict.org_id:word')) as ok`);
      expect(free.rows[0]!.ok).toBe(false);
    });
  });

  it('[T-P3-112][F-1016] 실행 취소(반려 되돌리기) 1,000항목 — 문서 행을 기다릴 때 쥔 권고 잠금이 버킷 수 이하', async () => {
    const s = await single(words(3000, 1000));
    expect(s.status, s.raw.slice(0, 300)).toBe(201);
    const id = s.body.id as string;
    const rj = await post(`/approvals/${id}/reject`, 'tda', { why: '보완' }, 1);
    expect(rj.status, rj.raw.slice(0, 300)).toBe(200);
    const c = await pg.owner.pool.connect();
    try {
      await c.query('begin');
      const pid = (await c.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
      await c.query('select 1 from appr.documents where id = $1 for update', [id]);
      const un = api.app.inject({ method: 'POST', url: `/api/v1/approvals/${id}/undo`, headers: { 'if-match': '2' }, cookies: { neodb_sid: ck.tda! } });
      const w = await waiterOf(pid);
      const n = await heldBy(w.pid);
      await c.query('commit');
      expect((await un).statusCode).toBe(200);
      expect(n).toBeGreaterThan(1);
      expect(n).toBeLessThanOrEqual(LOCK_BUCKETS);
    } finally {
      await c.query('rollback').catch(() => undefined);
      c.release();
    }
  }, 120_000);

  it('[T-P3-112][TP3112-03] 반려 되돌리기 9,000항목 — 예약 복원(행마다 매개변수 8개 = 72,000 > 65,535)도 한 트랜잭션으로 된다', async () => {
    const N = 9000;
    const { id } = await db.transaction((tx) => batch(tx, words(10_000, N)));
    const count = async () => (await pg.owner.db.select({ n: sql<number>`count(*)::int` }).from(R).where(eq(R.docId, id)))[0]!.n;
    expect(await count()).toBe(N);
    const rj = await post(`/approvals/${id}/reject`, 'tda', { why: '보완' }, 1);
    expect(rj.status, rj.raw.slice(0, 300)).toBe(200);
    expect(await count()).toBe(0);
    const un = await post(`/approvals/${id}/undo`, 'tda', {}, 2);
    expect(un.status, un.raw.slice(0, 300)).toBe(200);
    expect(await count()).toBe(N);
  }, 300_000);

  it('[T-P3-114] 일괄 2,000항목 — 신청 → DA 승인 → 최종 승인이 모두 되고 사전에 2,000개가 반영 · 예약이 풀린다', async () => {
    const N = 2000;
    const { id } = await db.transaction((tx) => batch(tx, words(20_000, N)));
    const step = async (who: string, rev: number) => {
      const r = await post(`/approvals/${id}/approve`, who, {}, rev);
      expect(r.status, r.raw.slice(0, 300)).toBe(200);
      return r.body.step;
    };
    expect(await step('tda', 1)).toBe('final');
    expect(await step('town', 2)).toBe('done');
    const { rows } = await pg.owner.pool.query<{ n: number; r: number }>(`select (select count(*)::int from dict.words w join appr.doc_items i on i.name = w.name and i.doc_id = $1 where w.status = 'active' and w.src = 'org') as n, (select count(*)::int from dict.item_reservations where doc_id = $1) as r`, [id]);
    expect(rows[0]).toEqual({ n: N, r: 0 });
  }, 180_000);

  it('[T-P3-112][TP3112-02] 반영 재검사 사실 70,000항목 — 이름 · 수정 id · 단어 구성 · 도메인 목록이 매개변수 한도(65,535)를 넘지 않고 값도 그대로', async () => {
    await pg.owner.db.insert(schema.words).values({ id: 'W-FACT', src: 'org', name: '사실단어', abbr: 'FACTW', chosung: '' } as never);
    await pg.owner.db.insert(schema.domains).values({ id: 'D-FACT', src: 'org', name: '사실V10', chosung: '', dataType: 'V' } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-FACT', src: 'org', name: '사실용어', abbr: 'FACT_T', chosung: '', domainId: 'D-FACT', wordIds: ['W-FACT'] } as never);
    const N = 70_000;
    const add = (kind: 'word' | 'term', i: number, name: string, after: Record<string, unknown>) => ({ key: `${kind}${i}`, seq: i + 1, kind, op: 'add' as const, itemId: null, itemVer: null, name, abbr: name === '사실단어' ? 'FACTW' : `A${i}`, after });
    const adds = Array.from({ length: N }, (_, i) => add('term', i, `이름${i}`, { parts: [i ? `조각${i}` : '사실단어'], dom: i ? `도메인${i}` : '사실V10' }));
    const changes = Array.from({ length: N }, (_, i) => ({ key: `c${i}`, seq: N + i + 1, kind: 'term' as const, op: 'change' as const, itemId: i ? `T-N${i}` : 'T-FACT', itemVer: 1, name: `변경${i}`, abbr: `C${i}`, after: { description: '설명' } }));
    const { facts } = await db.transaction((tx) => loadFacts(tx, [...adds, ...changes, add('word', 0, '사실단어', {})]));
    expect([...facts.current.values()].map((x) => [x.id, x.name])).toEqual([['T-FACT', '사실용어']]);
    expect([...facts.liveDup.values()]).toEqual(['W-FACT']);
    expect([...facts.words]).toEqual([['사실단어', 'W-FACT']]);
    expect([...facts.domains]).toEqual([['사실V10', 'D-FACT']]);
  }, 300_000);

  it('[F-1249] 반영 행 잠금 · 의존 항목 사실 — 문장 수가 행 수에 비례하지 않고(묶음 문장), 잠금 · 결과는 그대로', async () => {
    const N = 1000;
    const pad = (i: number) => String(i).padStart(4, '0');
    await pg.owner.db.insert(schema.words).values(Array.from({ length: N }, (_, i) => ({ id: `W-LK${pad(i)}`, src: 'org', name: `잠금단어${i}`, abbr: `LKW${i}`, chosung: '' })) as never);
    await pg.owner.db.insert(schema.domains).values(Array.from({ length: 10 }, (_, i) => ({ id: `D-LK${pad(i)}`, src: 'org', name: `잠금V${i}`, chosung: '', dataType: 'V' })) as never);
    // W-LK0000을 쓰는 용어 7개(이름 순 5개 + 수) · D-LK0000을 쓰는 용어 2개
    await pg.owner.db.insert(schema.terms).values(Array.from({ length: 7 }, (_, i) => ({ id: `T-LK${pad(i)}`, src: 'org', name: `잠금용어${6 - i}`, abbr: `LKT${i}`, chosung: '', domainId: i < 2 ? 'D-LK0000' : 'D-LK0001', wordIds: ['W-LK0000'] })) as never);
    const rows = [
      ...Array.from({ length: N }, (_, i) => ({ kind: 'word' as const, id: `W-LK${pad(i)}`, update: i % 2 === 0 })).filter((x) => x.update),
      ...Array.from({ length: N }, (_, i) => ({ kind: 'word' as const, id: `W-LK${pad(i)}`, update: false })).filter((_, i) => i % 2 === 1),
      ...Array.from({ length: 10 }, (_, i) => ({ kind: 'domain' as const, id: `D-LK${pad(i)}`, update: false })),
    ];
    const changes = Array.from({ length: 500 }, (_, i) => ({ key: `w${i}`, seq: i + 1, kind: 'word' as const, op: 'change' as const, itemId: `W-LK${pad(i)}`, itemVer: 1, name: `잠금단어${i}`, abbr: `LKW${i}`, after: { description: '설명' } }));
    const domChange = { key: 'd0', seq: 501, kind: 'domain' as const, op: 'change' as const, itemId: 'D-LK0000', itemVer: 1, name: '잠금V0', abbr: '', after: { description: '설명' } };
    let release!: () => void;
    const held = new Promise<void>((ok) => { release = ok; });
    let locked!: () => void;
    const ready = new Promise<void>((ok) => { locked = ok; });
    const counts = { lock: 0, facts: 0 };
    const run = db.transaction(async (tx) => {
      let n = 0;
      const counted = new Proxy(tx, { get: (o, p) => (p === 'execute' ? (x: never) => { n += 1; return o.execute(x); } : Reflect.get(o, p, o)) });
      await lockRows(counted, rows);
      counts.lock = n;
      n = 0;
      const { facts } = await loadFacts(counted, [...changes, domChange]);
      counts.facts = n;
      locked();
      await held;
      return facts;
    });
    await ready;
    // 잠금이 잡혀 있다 — 고칠 행(FOR UPDATE)은 다른 연결의 FOR KEY SHARE도 막고, 참조 행(FOR KEY SHARE)은 FOR UPDATE만 막는다
    const nowait = async (q: string) => { try { await pg.owner.pool.query(q); return 'ok'; } catch (e) { return (e as { code?: string }).code; } };
    expect(await nowait(`select 1 from dict.words where id = 'W-LK0998' for key share nowait`)).toBe('55P03');
    expect(await nowait(`select 1 from dict.words where id = 'W-LK0999' for update nowait`)).toBe('55P03');
    expect(await nowait(`select 1 from dict.words where id = 'W-LK0999' for key share nowait`)).toBe('ok');
    expect(await nowait(`select 1 from dict.domains where id = 'D-LK0009' for update nowait`)).toBe('55P03');
    release();
    const facts = await run;
    // 1,010행 · 3묶음(단어 고칠 행 · 단어 참조 행 · 도메인 참조 행) — 행마다 문장이면 1,010
    expect(counts.lock).toBeLessThanOrEqual(3);
    // 의존 항목 사실은 종류마다 한 문장(옛: 고친 단어 · 도메인마다 한 문장 = 501)
    expect(counts.facts).toBeLessThan(10);
    expect(facts.dependents.get(factKey('word', 'W-LK0000'))).toEqual({ n: 7, names: ['잠금용어0', '잠금용어1', '잠금용어2', '잠금용어3', '잠금용어4'] });
    expect(facts.dependents.get(factKey('domain', 'D-LK0000'))).toEqual({ n: 2, names: ['잠금용어5', '잠금용어6'] });
    expect(facts.dependents.has(factKey('word', 'W-LK0001'))).toBe(false);
    expect(facts.dependents.size).toBe(2);
  }, 180_000);

  it('[T-P3-112][§13.4] 일괄 먼저 → 낱개: 같은 항목 낱개 신청이 예약 버킷에서 기다렸다가 409 · 예약 하나, 다른 항목은 201', async () => {
    let pending!: Promise<Reply>;
    await db.transaction(async (tx) => {
      await batch(tx, words(5000, 600));
      pending = single([word(5300)]);
      expect(await waiterOf(await pidOf(tx))).toMatchObject({ locktype: 'advisory', classid: RESERVE_LOCK_CLASS, objsubid: 2 });
    });
    const r = await pending;
    expect([r.status, r.body.code], r.raw).toEqual([409, 'CONFLICT_DUPLICATE']);
    expect(await reserved(word(5300).name)).toBe(1);
    expect((await single([word(5900)])).status).toBe(201);
  }, 120_000);

  it('[T-P3-112][§13.4] 낱개 먼저 → 일괄: 일괄 신청이 예약 버킷에서 기다렸다가 409 · 예약 하나(전부 롤백)', async () => {
    let pending!: Promise<unknown>;
    await db.transaction(async (tx) => {
      await batch(tx, [word(6100)]); // 낱개와 같은 createDict(항목 1개)
      pending = db.transaction((t2) => batch(t2, words(6000, 600))).catch((e: unknown) => e);
      expect(await waiterOf(await pidOf(tx))).toMatchObject({ locktype: 'advisory', classid: RESERVE_LOCK_CLASS, objsubid: 2 });
    });
    expect(await pending).toMatchObject({ status: 409, response: { code: 'CONFLICT_DUPLICATE' } });
    expect(await reserved(word(6100).name)).toBe(1);
    expect(await reserved(word(6101).name)).toBe(0);
  }, 120_000);

  it('[T-P3-112][§13.4] 일괄 ↔ 일괄 — 순서가 뒤섞인 같은 항목 두 신청을 동시에: 교착 없이 하나만 성공', async () => {
    const items = words(7000, 600);
    const rs = await Promise.allSettled([items, [...items].reverse()].map((x) => db.transaction((tx) => batch(tx, x))));
    expect(rs.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((rs.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409, response: { code: 'CONFLICT_DUPLICATE' } });
    expect(await reserved(word(7000).name)).toBe(1);
  }, 120_000);

  it('[T-P3-112][§13.4] 버킷 잠금 — 글자 순서가 뒤섞인 여섯 트랜잭션이 겹쳐도 교착(40P01) 없음', async () => {
    const texts = Array.from({ length: 1500 }, (_, i) => `res:word:new:${i}`);
    for (let round = 0; round < 10; round++) {
      const rs = await Promise.allSettled(Array.from({ length: 6 }, (_, k) => db.transaction(async (tx) => {
        const cut = (k * 251 + round * 97) % texts.length;
        const order = [...texts.slice(cut), ...texts.slice(0, cut)];
        await lockBuckets(tx, RESERVE_LOCK_CLASS, (k % 2 ? order.reverse() : order).slice(0, 900));
      })));
      expect(rs.filter((r) => r.status === 'rejected')).toEqual([]);
    }
  }, 120_000);
});
