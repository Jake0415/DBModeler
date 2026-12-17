// T-P6-301 수정 1 단위 — 리뷰 1 높음 3건.
// TP6301-01(F-1609) 다른 인스턴스가 빼기를 커밋하기 전에 연 원본 문서도 DB 갱신까지 맞춘 뒤 막는다.
// TP6301-02(F-1617) 막기 DB 대조는 100건에서 잘리지 않는다(기존 막기 키 · 열린 문서의 미완료 모두 다음 쪽까지).
// TP6301-03(F-1616) 실행 중인 이동은 이동 키별 DB 잠금으로 판정 — 나이 기준을 넘겨도 다른 인스턴스의 복구가 진행 중 이동을 되돌리지 않는다.
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import * as Y from 'yjs';
import { addAttr, addEntity, createDoc, docName, moveOutEntity, parseMoveRequest, type BatchRequest } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { MoveHolds } from '../src/move-hold.js';
import { moveFingerprint, moveKeyFor, runMove } from '../src/batch/move-run.js';
import { MoveRecovery, PENDING_PAGE, pendingMovesSql, pgMoveLocks, type MoveLocks, type PendingMove } from '../src/batch/move-recover.js';
import type { BatchDeps } from '../src/batch/run.js';

const SRC = '00000000-0000-4000-8000-0000000000a1';
const TGT = '00000000-0000-4000-8000-0000000000a2';
const OUT = '33333333-3333-4333-8333-333333333333';
const IN = '44444444-4444-4444-8444-444444444444';
const RV = '66666666-6666-4666-8666-666666666666';
const toQ = (s: SQL) => { const q = new PgDialect().sqlToQuery(s); return { text: q.sql.replace(/\s+/g, ' '), params: q.params }; };

const body = {
  kind: 'move', requestKey: 'api-key-1', from: { areaId: SRC, ver: 1, baseSeq: 7 }, to: { areaId: TGT, ver: 1 }, entityId: 'e-cust',
  actor: { id: 'mod', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'r1' }, audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: 'w', sysCode: 'HR' },
};
const KEY = moveKeyFor('api-key-1');
const FP = moveFingerprint(parseMoveRequest(body)!);
const pend = (o: Partial<PendingMove> = {}): PendingMove => ({ moveKey: KEY, areaId: SRC, ver: 1, outBatchId: OUT, by: 'mod', fp: FP, at: new Date(0), ...o });
const ok = (id: string) => ({ status: 200, body: { seqFrom: 2, seqTo: 2, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false } });

function baseDoc(n = 1): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: SRC, ver: 1 });
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
  addAttr(d, 'e-cust', { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true });
  for (let i = 1; i < n; i++) addEntity(d, { id: `e-${i}`, name: `엔터티${i}`, phys: `TB_${i}` });
  return d;
}

/** 열린 원본 문서를 흉내 내는 ctl — 쓰기 차례(batchBegin) · 내구 순번 재생(applyServer) · 마지막 순번 */
function fakeCtl(doc: Y.Doc) {
  const sent: unknown[] = [];
  const ctl = {
    areaId: SRC, ver: 1, dead: false, lastSeq: 7, turns: 0, sent,
    encodeState: () => Y.encodeStateAsUpdate(doc),
    applyServer(u: Uint8Array, seq: number) { Y.applyUpdate(doc, u); ctl.lastSeq = seq; },
    async batchBegin() { ctl.turns++; return () => undefined; },
    broadcast: (x: unknown) => sent.push(x),
  };
  return ctl;
}

type Rows = { rows: PendingMove[] };
/** 실제 조회처럼 한 번에 PENDING_PAGE건 · afterId 다음부터(빼기 묶음 id 순) */
function pagedQuery(src: Rows, queries: Array<Record<string, unknown>>) {
  return async (q: Parameters<NonNullable<ConstructorParameters<typeof MoveRecovery>[1]>['query'] & object>[0]) => {
    queries.push(q as Record<string, unknown>);
    let r = [...src.rows];
    if (q.moveKey) r = r.filter((x) => x.moveKey === q.moveKey);
    if (q.moveKeys) r = r.filter((x) => q.moveKeys!.includes(x.moveKey));
    if (q.docs) r = r.filter((x) => q.docs!.some((d) => d.areaId === x.areaId && d.ver === x.ver));
    if (q.areaId) r = r.filter((x) => x.areaId === q.areaId && x.ver === q.ver);
    r.sort((a, b) => (a.outBatchId < b.outBatchId ? -1 : 1));
    if (q.afterId) r = r.filter((x) => x.outBatchId > q.afterId!);
    return r.slice(0, PENDING_PAGE);
  };
}

/** 두 인스턴스가 함께 보는 DB 잠금(pg advisory lock 흉내) */
function sharedLocks(): MoveLocks & { held: Set<string>; tries: string[] } {
  const held = new Set<string>();
  const tries: string[] = [];
  return {
    held, tries,
    async acquire(k, waitMs) {
      tries.push(`${k}:${waitMs}`);
      const until = Date.now() + waitMs;
      while (held.has(k)) {
        if (Date.now() >= until) return null;
        await new Promise((r) => setTimeout(r, 5));
      }
      held.add(k);
      return async () => { held.delete(k); };
    },
  };
}

function instance(o: { rows: Rows; ctls?: Map<string, unknown>; locks?: MoveLocks; run?: Parameters<typeof runMove>[3]; updates?: Array<{ update: Uint8Array; seq: number }> }) {
  const holds = new MoveHolds(100, () => 0);
  const queries: Array<Record<string, unknown>> = [];
  const calls: string[] = [];
  const reads: number[] = [];
  const deps = { moveHolds: holds, ctls: o.ctls ?? new Map(), log: () => undefined, store: { db: { execute: async () => ({ rows: [] }) } }, cfg: { moveRecoverAgeMs: 1000, moveHoldMs: 100, batchTimeoutMs: 50 } } as unknown as ConstructorParameters<typeof MoveRecovery>[0];
  const run = o.run ?? ((async (_d: unknown, _a: string, _v: number, b: unknown) => { calls.push((b as BatchRequest).kind); return ok(RV); }) as unknown as Parameters<typeof runMove>[3]);
  const rec = new MoveRecovery(deps, {
    run, query: pagedQuery(o.rows, queries), locks: o.locks ?? null,
    readUpdates: async (_a, _v, after) => { reads.push(after); return (o.updates ?? []).filter((u) => u.seq > after); },
    readDoc: async () => { const d = baseDoc(); moveOutEntity(d, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' }); return { doc: d, systemCode: 'HR' }; },
    committed: async () => 'recovered', judge: async () => null,
  });
  return { holds, queries, calls, reads, rec, deps };
}

describe('[TP6301-01 · F-1609] 빼기 커밋 전에 연 원본 문서 — DB 갱신까지 맞춘 뒤 막기', () => {
  it('[ERD-06] F-1609 다른 인스턴스가 빼기를 커밋하기 전에 연 문서(메모리에 빼기 묶음 없음)도 DB 내구 갱신을 재생해 막기를 건다 — 편집 거절', async () => {
    const opened = baseDoc();
    const ctl = fakeCtl(opened);
    // 다른 인스턴스의 빼기 커밋(순번 8) — 이 인스턴스 메모리에는 없다
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(opened));
    const sv = Y.encodeStateVector(other);
    moveOutEntity(other, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
    const outUpdate = Y.encodeStateAsUpdate(other, sv);
    const s = instance({ rows: { rows: [pend({ aged: false })] }, ctls: new Map([[docName(SRC, 1), ctl]]), updates: [{ update: outUpdate, seq: 8 }] });
    expect(await s.rec.syncHolds()).toEqual({ held: 1, released: 0 });
    expect(s.reads).toEqual([7]);
    expect(ctl.turns).toBe(1); // 쓰기 차례 안에서 재생
    expect(ctl.lastSeq).toBe(8);
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
    expect(s.holds.blocked(docName(SRC, 1), ['a-no'])).toBe(KEY);
    expect(ctl.sent).toEqual([{ t: 'moving', entity: 'e-cust', on: true, moveKey: KEY }]);
    expect(s.calls).toEqual([]); // 되돌리지 않는다
  });

  it('[ERD-06] F-1609 같은 키 재요청(나이 덜 참)도 빼기 전 문서를 맞춘 뒤 막기를 걸고 503', async () => {
    const opened = baseDoc();
    const ctl = fakeCtl(opened);
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(opened));
    const sv = Y.encodeStateVector(other);
    moveOutEntity(other, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
    const s = instance({ rows: { rows: [pend({ aged: false })] }, ctls: new Map([[docName(SRC, 1), ctl]]), updates: [{ update: Y.encodeStateAsUpdate(other, sv), seq: 8 }] });
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r2');
    expect(r.status).toBe(503);
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
  });

  it('[ERD-06] F-1609 DB에도 빼기 갱신이 없거나 재생이 실패하면 막기를 걸지 않는다(대조는 0건 · 오류를 삼킴)', async () => {
    const ctl = fakeCtl(baseDoc());
    const s = instance({ rows: { rows: [pend()] }, ctls: new Map([[docName(SRC, 1), ctl]]) });
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    const bad = { ...fakeCtl(baseDoc()), async batchBegin(): Promise<() => void> { throw new Error('busy'); } };
    const b = instance({ rows: { rows: [pend()] }, ctls: new Map([[docName(SRC, 1), bad]]) });
    expect(await b.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(b.holds.size).toBe(0);
  });
});

describe('[TP6301-02 · F-1617] 막기 DB 대조 — 100건에서 잘리지 않는다', () => {
  const N = PENDING_PAGE + 1;
  const ids = Array.from({ length: N }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const keys = ids.map((_, i) => `k${String(i).padStart(3, '0')}`);

  it('[ERD-06] F-1617 기존 막기 키가 101건이고 모두 미완료면 하나도 풀지 않는다(다음 쪽까지 조회)', async () => {
    const rows = { rows: ids.map((id, i) => pend({ moveKey: keys[i]!, outBatchId: id })) };
    const s = instance({ rows });
    for (const k of keys) s.holds.hold(k, [{ name: docName(SRC, 1), entity: `e-${k}`, keys: [`e-${k}`] }]);
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(s.holds.size).toBe(N);
    const pages = s.queries.filter((q) => q.moveKeys);
    expect(pages).toHaveLength(2);
    expect(pages[1]!.afterId).toBe(ids[PENDING_PAGE - 1]);
    // 101번째만 끝나면 그것만 푼다
    rows.rows = rows.rows.slice(0, PENDING_PAGE);
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 1 });
    expect(s.holds.has(keys[PENDING_PAGE]!)).toBe(false);
    expect(s.holds.has(keys[0]!)).toBe(true);
  });

  it('[ERD-06] F-1617 열린 문서의 미완료 이동이 101건이면 101건 모두 막는다', async () => {
    const doc = baseDoc(N + 1);
    for (let i = 0; i < N; i++) moveOutEntity(doc, `e-${i + 1}`, { by: 'mod', grp: ids[i]!, at: '2026-12-15T00:00:00.000Z' });
    const ctl = fakeCtl(doc);
    const s = instance({ rows: { rows: ids.map((id, i) => pend({ moveKey: keys[i]!, outBatchId: id, aged: false })) }, ctls: new Map([[docName(SRC, 1), ctl]]) });
    expect(await s.rec.syncHolds()).toEqual({ held: N, released: 0 });
    expect(s.holds.blocked(docName(SRC, 1), [`e-${N}`])).toBe(keys[N - 1]);
  });

  it('[ERD-06] F-1617 pendingMovesSql — 쪽 넘김(afterId)이면 빼기 묶음 id 순 · 그 다음부터 · 한 쪽 PENDING_PAGE건', () => {
    const a = toQ(pendingMovesSql({ moveKeys: [KEY], afterId: OUT }));
    expect(a.text).toMatch(/o\.id > \$\d+::uuid/);
    expect(a.text).toMatch(new RegExp(`order by o\\.id limit ${PENDING_PAGE}$`));
    expect(a.params).toContain(OUT);
    const f = toQ(pendingMovesSql({ docs: [{ areaId: SRC, ver: 1 }], afterId: null }));
    expect(f.text).not.toMatch(/o\.id >/);
    expect(f.text).toMatch(/order by o\.id limit/);
    expect(toQ(pendingMovesSql({ olderThanMs: 5 })).text).toMatch(/order by o\.at limit/);
  });
});

describe('[TP6301-03 · F-1616] 실행 중인 이동은 이동 키별 DB 잠금으로 — 나이 기준을 넘겨도 다른 인스턴스가 되돌리지 않는다', () => {
  /** 인스턴스 A의 이동 — 넣기(move_in)가 걸쇠에서 기다린다 */
  function slowMove(gate: Promise<void>) {
    const calls: string[] = [];
    const run = (async (_d: unknown, _a: string, _v: number, b: unknown) => {
      const r = b as BatchRequest;
      calls.push(r.kind);
      if (r.kind === 'move_in') await gate;
      return ok(r.kind === 'move_out' ? OUT : IN);
    }) as unknown as Parameters<typeof runMove>[3];
    return { calls, run };
  }

  it('[ERD-06] F-1616 두 인스턴스 경합 — A가 이동 중(잠금)이면 B의 주기 처리 · 문서 열기는 나이가 찼어도 되돌리지 않고 막기만, A는 넣기를 커밋', async () => {
    const locks = sharedLocks();
    const rows: Rows = { rows: [] };
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    const m = slowMove(gate);
    const a = instance({ rows: { rows: [] }, locks, run: m.run });
    const doc = baseDoc();
    moveOutEntity(doc, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
    const b = instance({ rows, locks, ctls: new Map([[docName(SRC, 1), fakeCtl(doc)]]) });
    const moving = runMove({ ...a.deps, moveRecovery: a.rec } as unknown as BatchDeps, body, 'r1', m.run);
    while (!m.calls.includes('move_in')) await new Promise((r) => setTimeout(r, 2));
    expect(locks.held.has(KEY)).toBe(true);
    // 실행 지연이 나이 기준을 넘었다(aged true)
    rows.rows = [pend({ aged: true })];
    expect(await b.rec.sweep(0)).toEqual({ found: 1, recovered: 0, failed: 0 });
    expect(await b.rec.onOpen(SRC, 1)).toEqual({ found: 1, recovered: 0, failed: 0 });
    expect(b.calls).toEqual([]); // 되돌리지 않음
    expect(locks.tries).toContain(`${KEY}:0`); // 복구 쪽은 기다리지 않고 한 번만 시도
    expect(b.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY); // 막기만
    open();
    const r = await moving;
    expect(r.status).toBe(200);
    expect(m.calls).toEqual(['move_out', 'move_in']);
    expect(locks.held.has(KEY)).toBe(false); // 끝나면 놓는다
    // A가 끝난 뒤(잠금 없음)에도 남은 미완료면 B가 이어서 복구한다
    rows.rows = [pend({ aged: true })];
    expect(await b.rec.sweep(0)).toEqual({ found: 1, recovered: 1, failed: 0 });
    expect(b.calls).toEqual(['move_revert']);
    expect(locks.held.has(KEY)).toBe(false);
  });

  it('[ERD-06] F-1616 같은 키 재요청 — 다른 인스턴스가 잠금을 쥔 동안 기다리고, 기한(batchTimeoutMs) 안에 못 잡으면 아무것도 하지 않고 503', async () => {
    const locks = sharedLocks();
    const release = (await locks.acquire(KEY, 0))!;
    const s = instance({ rows: { rows: [pend({ aged: true })] }, locks });
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r2');
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ code: 'unavailable', reverted: false, message: expect.stringContaining('진행 중') });
    expect(s.calls).toEqual([]);
    expect(locks.tries).toContain(`${KEY}:50`);
    expect(s.rec.active(KEY)).toBe(false); // 프로세스 안 차례도 돌려준다
    await release();
  });

  it('[ERD-06] F-1616 잠금 조회가 실패하면 복구하지 않는다(막기 유지 · failed) · 이동도 503', async () => {
    const broken: MoveLocks = { acquire: async () => { throw new Error('db down'); } };
    const doc = baseDoc();
    moveOutEntity(doc, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
    const s = instance({ rows: { rows: [pend({ aged: true })] }, locks: broken, ctls: new Map([[docName(SRC, 1), fakeCtl(doc)]]) });
    expect(await s.rec.sweep(0)).toEqual({ found: 1, recovered: 0, failed: 1 });
    expect(s.calls).toEqual([]);
    expect(s.holds.has(KEY)).toBe(true);
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r3');
    expect(r.status).toBe(503);
  });

  it('[ERD-06] F-1616 pgMoveLocks — 세션 advisory lock을 한 연결에 쥐고(try) 놓을 때 풀고 돌려준다 · 못 잡으면 연결을 돌려주고 null · 풀기 실패면 연결을 버린다', async () => {
    const log: string[] = [];
    let owner: number | null = null;
    let next = 0;
    const pool = {
      async connect() {
        const id = ++next;
        return {
          async query(text: string, params: unknown[]) {
            log.push(`${id}:${text.includes('unlock') ? 'unlock' : 'try'}:${String(params[0])}`);
            if (text.includes('unlock')) { if (id === 3) throw new Error('gone'); owner = null; return { rows: [{ ok: true }] }; }
            if (owner === null || owner === id) { owner = id; return { rows: [{ ok: true }] }; }
            return { rows: [{ ok: false }] };
          },
          release(err?: unknown) { log.push(`${id}:release${err ? ':err' : ''}`); },
          on() { return this; },
          removeListener() { return this; },
        };
      },
    };
    const locks = pgMoveLocks(pool, 1);
    const r1 = await locks.acquire('k', 0);
    expect(r1).not.toBeNull();
    expect(await locks.acquire('k', 0)).toBeNull();
    expect(log).toContain('2:release');
    expect(log.some((l) => /pg_try_advisory_lock|try:neodb:move:k/.test(l))).toBe(true);
    await r1!();
    await r1!(); // 두 번 불러도 한 번만
    expect(log.filter((l) => l === '1:unlock:neodb:move:k')).toHaveLength(1);
    const r3 = await locks.acquire('k', 0);
    await r3!();
    expect(log).toContain('3:release:err');
  });
});

describe('[TP6301-03 · F-1616] COLLAB_MOVE_RECOVER_AGE_MS 최소값', () => {
  const base = { DATABASE_URL: 'postgres://u:p@localhost/db' } as Record<string, string>;
  it('[F-1616] 0 · 1000 미만은 시작 때 거부 · 1000 이상은 그대로', () => {
    expect(() => loadConfig({ ...base, COLLAB_MOVE_RECOVER_AGE_MS: '0' })).toThrow(/COLLAB_MOVE_RECOVER_AGE_MS/);
    expect(() => loadConfig({ ...base, COLLAB_MOVE_RECOVER_AGE_MS: '999' })).toThrow(/COLLAB_MOVE_RECOVER_AGE_MS/);
    expect(loadConfig({ ...base, COLLAB_MOVE_RECOVER_AGE_MS: '1000' }).moveRecoverAgeMs).toBe(1000);
    expect(loadConfig({ ...base, COLLAB_BATCH_TIMEOUT_MS: '100' }).moveRecoverAgeMs).toBeGreaterThanOrEqual(1000);
  });
});
