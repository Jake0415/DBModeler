// T-P6-301 수정 2 단위 — 재리뷰 1 높음 2건(수정 1 pgMoveLocks의 회귀).
// TP6301-RR1-01 잠금 연결을 빌린 동안 그 연결이 끊겨도(error 이벤트) 프로세스가 죽지 않고 · 연결은 한 번만 돌려주며 · 잠금을 잃은 실행은 쓰기를 커밋하지 못한다.
// TP6301-RR1-02 연결 획득부터 잠금 조회까지 하나의 기한(0이면 즉시) — 풀이 꽉 차도 재요청은 기한 안 503, 복구 즉시 시도는 막기 경로, 늦게 온 연결은 돌려준다.
import { EventEmitter } from 'node:events';
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addEntity, createDoc, docName, entitiesMap, moveOutEntity, type BatchRequest } from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { MoveHolds } from '../src/move-hold.js';
import { moveKeyFor, runMove } from '../src/batch/move-run.js';
import { MoveRecovery, pgMoveLocks, type MoveLocks, type PendingMove } from '../src/batch/move-recover.js';
import { runBatch, type BatchDeps } from '../src/batch/run.js';
import { BatchError, type BatchKindHandler } from '../src/batch/types.js';
import type { Store } from '../src/store.js';

const SRC = '00000000-0000-4000-8000-0000000000a1';
const TGT = '00000000-0000-4000-8000-0000000000a2';
const OUT = '33333333-3333-4333-8333-333333333333';
const RV = '66666666-6666-4666-8666-666666666666';
const body = {
  kind: 'move', requestKey: 'api-key-1', from: { areaId: SRC, ver: 1, baseSeq: 7 }, to: { areaId: TGT, ver: 1 }, entityId: 'e-cust',
  actor: { id: 'mod', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'r1' }, audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: 'w', sysCode: 'HR' },
};
const KEY = moveKeyFor('api-key-1');
const pend = (o: Partial<PendingMove> = {}): PendingMove => ({ moveKey: KEY, areaId: SRC, ver: 1, outBatchId: OUT, by: 'mod', fp: null, at: new Date(0), aged: true, ...o });
const ok = (id: string) => ({ status: 200, body: { seqFrom: 2, seqTo: 2, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false } });
const txOf = (held: boolean, seen: Array<{ text: string; params: unknown[] }> = []) => ({
  execute: async (q: { queryChunks?: unknown }) => {
    const { PgDialect } = await import('drizzle-orm/pg-core');
    const s = new PgDialect().sqlToQuery(q as never);
    seen.push({ text: s.sql, params: s.params });
    return { rows: [{ ok: held }] };
  },
}) as unknown as DbTx;

type FakeClient = EventEmitter & { id: number; query(text: string, params: unknown[]): Promise<{ rows: Array<{ ok?: boolean; pid?: number }> }>; release(err?: unknown): void };

/** pg Pool 흉내 — 최대 max개, 꽉 차면 connect가 반납까지 기다린다(기한 없음). 세션 advisory lock 흉내(owner) */
function fakePool(max = 8) {
  const log: string[] = [];
  const clients: FakeClient[] = [];
  const idle: FakeClient[] = [];
  const waiters: Array<(c: FakeClient) => void> = [];
  let owner: number | null = null;
  let total = 0;
  let next = 0;
  /** 잠금 조회를 이만큼 멈춘다(그 사이 끊김을 흉내) */
  let hang: Promise<void> | null = null;
  const make = (): FakeClient => {
    const id = ++next;
    const c = Object.assign(new EventEmitter(), {
      id,
      async query(text: string, params: unknown[]) {
        const kind = text.includes('unlock') ? 'unlock' : 'try';
        log.push(`${id}:${kind}:${String(params[0])}`);
        if (hang) { await hang; throw new Error('Connection terminated unexpectedly'); }
        if (kind === 'unlock') { owner = null; return { rows: [{ ok: true }] }; }
        if (owner === null || owner === id) { owner = id; return { rows: [{ ok: true, pid: 1000 + id }] }; }
        return { rows: [{ ok: false, pid: 1000 + id }] };
      },
      release(err?: unknown) {
        log.push(`${id}:release${err ? ':err' : ''}`);
        if (err) {
          if (owner === id) owner = null; // 연결을 버리면 DB가 세션 잠금을 푼다
          total--;
          const w = waiters.shift();
          if (w) { total++; w(make()); }
          return;
        }
        const w = waiters.shift();
        if (w) w(c); else idle.push(c);
      },
    }) as FakeClient;
    clients.push(c);
    return c;
  };
  const pool = {
    options: { max },
    get totalCount() { return total; },
    get idleCount() { return idle.length; },
    connects: 0,
    connect(): Promise<FakeClient> {
      pool.connects++;
      const c = idle.pop();
      if (c) return Promise.resolve(c);
      if (total < max) { total++; return Promise.resolve(make()); }
      return new Promise((res) => waiters.push(res));
    },
  };
  return { pool, log, clients, waiters, setHang(p: Promise<void> | null) { hang = p; } };
}

function instance(locks: MoveLocks, o: { run?: Parameters<typeof runMove>[3]; rows?: PendingMove[]; lockWaitMs?: number } = {}) {
  const holds = new MoveHolds(100, () => 0);
  const logs: string[] = [];
  const deps = {
    moveHolds: holds, ctls: new Map(), log: (m: string) => logs.push(m), store: { db: { execute: async () => ({ rows: [] }) } },
    cfg: { moveRecoverAgeMs: 1000, moveHoldMs: 100, batchTimeoutMs: 50 },
  } as unknown as ConstructorParameters<typeof MoveRecovery>[0];
  const writes: string[] = [];
  const run = o.run ?? ((async (_d: unknown, _a: string, _v: number, b: unknown) => { writes.push((b as BatchRequest).kind); return ok(RV); }) as unknown as Parameters<typeof runMove>[3]);
  const rec = new MoveRecovery(deps, {
    run, locks, lockWaitMs: o.lockWaitMs,
    query: async (q) => (o.rows ?? []).filter((r) => !q.moveKey || r.moveKey === q.moveKey),
    readUpdates: async () => [],
    readDoc: async () => {
      const d = createDoc({ systemCode: 'HR', area: SRC, ver: 1 });
      addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
      moveOutEntity(d, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
      return { doc: d, systemCode: 'HR' };
    },
    committed: async () => 'recovered', judge: async () => null,
  });
  return { rec, deps, holds, writes, logs };
}

describe('[TP6301-RR1-01] 잠금 연결이 끊김 — 프로세스 유지 · 한 번만 반환 · 잃은 잠금으로 커밋하지 않음', () => {
  it('[ERD-06] TP6301-RR1-01 잠금을 쥔 연결의 error 이벤트는 던지지 않고(프로세스 유지) 연결을 release(err)로 한 번만 버린다 — 뒤의 놓기는 풀기 조회 · 반환을 하지 않는다', async () => {
    const f = fakePool();
    const lease = await pgMoveLocks(f.pool, 1).acquire('k', 0);
    expect(lease).not.toBeNull();
    const c = f.clients[0]!;
    expect(() => c.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(lease!.lost?.()).toBe(true);
    expect(() => c.emit('error', new Error('again'))).not.toThrow(); // 버린 뒤 늦은 오류도
    await lease!();
    await lease!();
    expect(f.log.filter((l) => l.startsWith('1:release'))).toEqual(['1:release:err']);
    expect(f.log).not.toContain('1:unlock:neodb:move:k');
  });

  it('[ERD-06] TP6301-RR1-01 잠금 조회 중 끊김(error 이벤트 + 조회 거부) — acquire는 던지고 연결은 한 번만 버린다', async () => {
    const f = fakePool();
    let cut!: () => void;
    f.setHang(new Promise<void>((res) => { cut = res; }));
    const p = pgMoveLocks(f.pool, 1).acquire('k', 0);
    await new Promise((r) => setTimeout(r, 5));
    expect(() => f.clients[0]!.emit('error', new Error('끊김'))).not.toThrow();
    cut();
    await expect(p).rejects.toThrow(/terminated/);
    expect(f.log.filter((l) => l.startsWith('1:release'))).toEqual(['1:release:err']);
  });

  it('[ERD-06] TP6301-RR1-01 정상 놓기 — 풀고 단 리스너를 뗀 뒤 한 번 돌려준다(다시 빌린 연결에 리스너가 쌓이지 않는다)', async () => {
    const f = fakePool();
    const locks = pgMoveLocks(f.pool, 1);
    const l1 = await locks.acquire('k', 0);
    expect(f.clients[0]!.listenerCount('error')).toBe(1);
    await l1!();
    expect(f.clients[0]!.listenerCount('error')).toBe(0);
    expect(f.log.filter((l) => l.startsWith('1:'))).toEqual(['1:try:neodb:move:k', '1:unlock:neodb:move:k', '1:release']);
    const l2 = await locks.acquire('k', 0);
    expect(f.clients).toHaveLength(1);
    expect(f.clients[0]!.listenerCount('error')).toBe(1);
    await l2!();
  });

  it('[ERD-06] TP6301-RR1-01 쓰기 경계 — 쥔 잠금을 DB(pg_locks · 잠금 연결 pid)에서 다시 보고 · 잃었으면(끊김 · 남이 쥠) BatchError unavailable', async () => {
    const f = fakePool();
    const s = instance(pgMoveLocks(f.pool, 1));
    const end = await s.rec.begin(KEY);
    const seen: Array<{ text: string; params: unknown[] }> = [];
    const guard = end.write!.leaseGuard;
    await expect(guard(txOf(true, seen))).resolves.toBeUndefined();
    expect(seen[0]!.text).toMatch(/pg_locks/);
    expect(seen[0]!.params).toContain(1001); // 잠금 연결의 backend pid
    expect(seen[0]!.params).toContain(`neodb:move:${KEY}`);
    await expect(guard(txOf(false))).rejects.toSatisfy((e: unknown) => e instanceof BatchError && e.code === 'unavailable');
    f.clients[0]!.emit('error', new Error('끊김'));
    await expect(guard(txOf(true))).rejects.toSatisfy((e: unknown) => e instanceof BatchError && e.code === 'unavailable');
    const other = await s.rec.begin('other-key');
    await expect(other.write!.leaseGuard(txOf(true))).resolves.toBeUndefined();
    other();
    end();
    await new Promise((r) => setTimeout(r, 5));
    await expect(guard(txOf(true))).rejects.toMatchObject({ code: 'unavailable' }); // 종료한 실행은 다시 쓸 수 없다
    expect(s.rec.active(KEY)).toBe(false);
  });

  it('[ERD-06] TP6301-RR1-01 이동 도중 잠금 연결이 끊김 — 프로세스 유지 · 그 이동의 쓰기는 커밋되지 않고(쓰기 경계 거절) 503 · 연결 반환 1회', async () => {
    const f = fakePool();
    const writes: string[] = [];
    let crashed = false;
    const run = (async (d: BatchDeps, _a: string, _v: number, b: unknown) => {
      try { f.clients[0]!.emit('error', new Error('Connection terminated unexpectedly')); } catch { crashed = true; }
      try {
        await d.leaseGuard?.(txOf(true));
      } catch (e) {
        if (e instanceof BatchError) return { status: 503, body: { code: e.code } };
        throw e;
      }
      writes.push((b as BatchRequest).kind);
      return ok(RV);
    }) as unknown as Parameters<typeof runMove>[3];
    const s = instance(pgMoveLocks(f.pool, 1));
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r1', run);
    expect(crashed).toBe(false);
    expect(r.status).toBe(503);
    expect(writes).toEqual([]);
    await new Promise((res) => setTimeout(res, 5));
    expect(f.log.filter((l) => l.startsWith('1:release'))).toEqual(['1:release:err']);
  });

  it('[ERD-06] TP6301-RR1-01 복구(주기 처리)도 같은 쓰기 경계 — 잠금을 잃은 되돌리기는 커밋되지 않고 막기 유지', async () => {
    const f = fakePool();
    let guarded = 0;
    const run = (async (d: BatchDeps) => {
      f.clients[0]!.emit('error', new Error('끊김'));
      try { await d.leaseGuard?.(txOf(true)); } catch { guarded++; return { status: 503, body: { code: 'unavailable' } }; }
      return ok(RV);
    }) as unknown as Parameters<typeof runMove>[3];
    const s = instance(pgMoveLocks(f.pool, 1), { run, rows: [pend()] });
    const r = await s.rec.sweep(0);
    expect(guarded).toBeGreaterThan(0);
    expect(r).toEqual({ found: 1, recovered: 0, failed: 1 });
    expect(s.holds.has(KEY)).toBe(true);
    expect(f.log.filter((l) => l.startsWith('1:release'))).toEqual(['1:release:err']);
  });
});

describe('이동 잠금의 실행 경계와 기한', () => {
  it('[ERD-06][TP6301-RR2-02] sweep이 잃은 잠금을 onOpen이 다시 잡아도 앞선 복구가 그 잠금으로 커밋하지 않는다', async () => {
    const f = fakePool();
    const started = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
    const writes: string[] = [];
    const s = instance(pgMoveLocks(f.pool), { rows: [pend()], run: async (d) => {
      started.resolve();
      await resume.promise;
      await d.leaseGuard!(txOf(true));
      writes.push('revert');
      return ok(RV);
    } });
    const sweep = s.rec.sweep(0);
    await started.promise;
    f.clients[0]!.emit('error', new Error('끊김'));
    const open = s.rec.onOpen(SRC, 1);
    await vi.waitFor(() => expect(f.log).toContain(`2:try:neodb:move:${KEY}`));
    resume.resolve();
    const results = await Promise.all([sweep, open]);
    expect(writes).toEqual([]);
    expect(results).toEqual(Array(2).fill({ found: 1, recovered: 0, failed: 1 }));
    expect(s.holds.has(KEY)).toBe(true);
    expect(f.pool.idleCount).toBe(1);
  });

  it('[ERD-06][TP6301-RR2-03] 연결을 기다린 시간도 포함해 조회 도중 기한이 끝나면 연결을 버리고 재요청에 503을 돌려준다', async () => {
    vi.useFakeTimers();
    try {
      const f = fakePool(1);
      const c = await f.pool.connect();
      const late = Promise.withResolvers<{ rows: [{ ok: true }] }>();
      vi.spyOn(c, 'query').mockReturnValueOnce(late.promise);
      const s = instance(pgMoveLocks(f.pool), { lockWaitMs: 60 });
      const reply = runMove({ ...s.deps, moveRecovery: s.rec }, body, null, async () => ok(RV));
      await vi.advanceTimersByTimeAsync(40);
      c.release();
      await vi.advanceTimersByTimeAsync(20);
      expect(f.log).toEqual(['1:release', '1:release:err']);
      expect((await reply).status).toBe(503);
      late.resolve({ rows: [{ ok: true }] });
      await vi.advanceTimersByTimeAsync(1);
      expect(f.pool.totalCount).toBe(0);
      expect(f.log).toEqual(['1:release', '1:release:err']);
    } finally { vi.useRealTimers(); }
  });

  it('[ERD-06][TP6301-RR2-03] 재시도 간격보다 남은 기한이 짧으면 기한 뒤에는 조회를 시작하지 않는다', async () => {
    vi.useFakeTimers();
    try {
      const f = fakePool();
      const locks = pgMoveLocks(f.pool, 50);
      const first = await locks.acquire('k', 0);
      const second = locks.acquire('k', 20);
      await vi.advanceTimersByTimeAsync(25);
      await first!();
      await vi.advanceTimersByTimeAsync(30);
      expect(await second).toBeNull();
      expect(f.log.filter((l) => l.startsWith('2:'))).toEqual(['2:try:neodb:move:k', '2:release']);
    } finally { vi.useRealTimers(); }
  });
});

describe('[TP6301-RR1-02] 잠금 풀 포화 — 연결 획득까지 하나의 기한', () => {
  const fill = async (f: ReturnType<typeof fakePool>) => { const held: FakeClient[] = []; for (let i = 0; i < 8; i++) held.push(await f.pool.connect()); return held; };

  it('[ERD-06] TP6301-RR1-02 풀 8개가 모두 쓰이면 기다림(waitMs)도 그 기한 안에 null — 늦게 전달된 연결은 잠금 조회 없이 돌려준다(누수 없음)', async () => {
    const f = fakePool();
    const held = await fill(f);
    const t0 = Date.now();
    expect(await pgMoveLocks(f.pool, 1).acquire('k', 60)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(f.waiters).toHaveLength(1);
    held[0]!.release(); // 늦게 온 연결
    await new Promise((r) => setTimeout(r, 5));
    expect(f.log).toContain('1:release'); // 받자마자 다시 돌려줌
    expect(f.log.filter((l) => l.includes(':try:'))).toEqual([]);
    expect(f.pool.idleCount).toBe(1);
    expect(f.pool.totalCount).toBe(8);
  });

  it('[ERD-06] TP6301-RR1-02 waitMs 0(복구 즉시 시도)이면 풀이 꽉 찼을 때 기다리지 않고 바로 null', async () => {
    const f = fakePool();
    await fill(f);
    const before = f.pool.connects;
    const t0 = Date.now();
    expect(await pgMoveLocks(f.pool, 1).acquire('k', 0)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(50);
    expect(f.pool.connects).toBe(before); // 풀에 줄 서지 않음
    expect(f.waiters).toHaveLength(0);
  });

  it('[ERD-06] TP6301-RR1-02 풀 포화에서 같은 키 재요청은 묶음 기한 안에 503 · 복구(주기 처리 · 문서 열기)는 즉시 막기 경로', async () => {
    const f = fakePool();
    await fill(f);
    const s = instance(pgMoveLocks(f.pool, 1), { rows: [pend()], lockWaitMs: 60 });
    const t0 = Date.now();
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r1');
    expect(r.status).toBe(503);
    expect(Date.now() - t0).toBeLessThan(1000);
    const t1 = Date.now();
    expect(await s.rec.sweep(0)).toEqual({ found: 1, recovered: 0, failed: 0 });
    expect(await s.rec.onOpen(SRC, 1)).toEqual({ found: 1, recovered: 0, failed: 0 });
    expect(Date.now() - t1).toBeLessThan(200);
    expect(s.writes).toEqual([]); // 되돌리지 않는다(막기만)
  });
});

// ── runBatch가 잠금 확인(leaseGuard)을 저장 트랜잭션 본문 끝(커밋 직전)에 둔다 ──
const AREA = '00000000-0000-4000-8000-000000000001';
const NAME = docName(AREA, 1);
const cfgOf = () => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_BATCH_TIMEOUT_MS: '2000' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });
function fakeStore(tx: unknown = { execute: async () => ({ rows: [] }) }) {
  const store = {
    async saveBatch() { /* 없음 */ }, async readUpdates() { return []; }, async insertCheckpoint() { /* 없음 */ },
    async load() { return { cp: null, ups: [] }; }, async baseSnapshot() { return null; }, async lastDailyFirst() { return null; },
    async readTarget() { return { systemCode: 'HR', state: 'edit' as const }; }, async batchCommitted() { return false; },
    db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn(tx) },
  };
  return store as unknown as Store;
}
const testKind: BatchKindHandler = {
  kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
  async replay() { return null; },
  build(doc) { addEntity(doc, { id: 'new-e', name: '묶음', phys: 'NEW_M' }); return { createdIds: ['new-e'], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: null }; },
  async check() { /* 없음 */ }, async businessTx() { /* 없음 */ },
};
const BATCH = '00000000-0000-4000-8000-0000000000bb';
const req: BatchRequest = {
  kind: 'bulk', requestKey: `bulk:${BATCH}:1`, baseSeq: 0, expect: { importBatchId: BATCH, importBatchRev: 1 },
  actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
  payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
} as unknown as BatchRequest;

describe('[TP6301-RR1-01] runBatch 쓰기 경계', () => {
  it('[ERD-06][TP6301-RR2-01] 이동 잠금 확인 직후 연결이 끊기면 같은 연결의 COMMIT도 실패하여 문서에 반영하지 않는다', async () => {
    const f = fakePool();
    const client = await f.pool.connect();
    const query = client.query.bind(client);
    const commands: string[] = [];
    vi.spyOn(client, 'query').mockImplementation(async (q, params) => {
      if (typeof q === 'string') return query(q, params);
      const text = (q as { text: string }).text;
      if (text.includes('pg_locks')) return { rows: [{ ok: true }] };
      commands.push(text);
      if (text === 'commit') {
        client.emit('error', new Error('끊김'));
        throw new Error('Connection terminated unexpectedly');
      }
      return { rows: [] };
    });
    client.release();
    const s = instance(pgMoveLocks(f.pool));
    const store = fakeStore(txOf(true));
    const doc = new Document(NAME);
    const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfgOf());
    ctl.attach();
    ctls.push(ctl);
    const r = await runMove({ ...s.deps, moveRecovery: s.rec }, body, null, async (d, area) =>
      area === TGT ? ok(RV) : runBatch({
        ...d, store, cfg: cfgOf(), ctls: new Map([[NAME, ctl]]), kinds: new Map([[testKind.kind, testKind]]),
        isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }),
        runTx: (input) => input.db.transaction(async () => ({ kind: 'done' as const })),
      }, AREA, 1, req, null));
    expect(r.status).toBe(503);
    expect(commands.slice(0, 2)).toEqual(['begin', 'commit']);
    expect(entitiesMap(doc).has('new-e')).toBe(false);
    expect(f.log.filter((l) => l.endsWith('release:err'))).toHaveLength(1);
  });

  it('[ERD-06] TP6301-RR1-01 deps.leaseGuard는 저장 트랜잭션 본문 뒤(커밋 전)에 같은 트랜잭션으로 불리고 · 거절하면 커밋하지 않고 503 · 문서에 반영하지 않는다', async () => {
    const store = fakeStore();
    const doc = new Document(NAME);
    const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfgOf());
    ctl.attach();
    ctls.push(ctl);
    const order: string[] = [];
    let guardTx: unknown = null, bodyTx: unknown = null;
    const deps = {
      store, cfg: cfgOf(), ctls: new Map([[NAME, ctl]]), kinds: new Map([[testKind.kind, testKind]]), log: () => undefined, isShuttingDown: () => false,
      openDoc: async () => ({ disconnect: async () => undefined }),
      leaseGuard: async (tx: DbTx) => { guardTx = tx; order.push('guard'); throw new BatchError('unavailable', {}, '이동 잠금을 잃음'); },
      runTx: (async (input: { db: { transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> } }) =>
        input.db.transaction(async (tx) => { bodyTx = tx; order.push('body'); return { kind: 'done' as const }; })) as unknown as BatchDeps['runTx'],
    } as unknown as BatchDeps;
    const r = await runBatch(deps, AREA, 1, req, null);
    expect(order).toEqual(['body', 'guard']);
    expect(guardTx).toBe(bodyTx);
    expect(r.status).toBe(503);
    expect(entitiesMap(doc).has('new-e')).toBe(false);
  });
});
