// T-P2-403b 수정 1 단위 — 리뷰 지적 TP2403b-01 · 02 · 03 · 06 · 08(collab 쪽). DB 없이(저장소 · 트랜잭션은 흉내).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, createDoc, deleteEntity, docName, liveItems, type BatchReply, type BatchRequest } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { BatchWaitError, DocCtl } from '../src/doc-ctl.js';
import { runBatch, type BatchDeps } from '../src/batch/run.js';
import { CommitUnknownError, type BatchKindHandler } from '../src/batch/types.js';
import { importExcelKind, importNameClashes } from '../src/batch/kinds/import-excel.js';
import type { Store, UpdateRow } from '../src/store.js';
import { startRpc, type RpcServer } from '../src/rpc/server.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const NAME = docName(AREA, 1);
const cfgOf = (env: Record<string, string> = {}) => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_BATCH_TIMEOUT_MS: '2000', ...env });

function fakeStore(o: { committed?: boolean | 'throw' } = {}) {
  const rows: UpdateRow[] = [];
  const store = {
    async saveBatch(_a: string, _v: number, r: readonly UpdateRow[]) { rows.push(...r); },
    async readUpdates() { return []; },
    async insertCheckpoint() { /* 보지 않음 */ },
    async load() { return { cp: null, ups: [] }; },
    async baseSnapshot() { return null; },
    async lastDailyFirst() { return null; },
    async readTarget() { return { systemCode: 'HR', state: 'edit' as const }; },
    async batchCommitted() { if (o.committed === 'throw') throw new Error('DB 끊김'); return o.committed ?? false; },
    db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ execute: async () => ({ rows: [] }) }) },
  };
  return { store: store as unknown as Store, rows };
}
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });
function makeCtl(store: Store) {
  const doc = new Document(NAME);
  const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfgOf());
  ctl.attach();
  ctls.push(ctl);
  return { ctl, doc };
}

const BATCH = '00000000-0000-4000-8000-0000000000bb';
const reqOf = (kind: BatchRequest['kind'], payload: unknown = { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] }): BatchRequest => ({
  kind, requestKey: `${kind}:${BATCH}:1`, baseSeq: 0, expect: { importBatchId: BATCH, importBatchRev: 1 },
  actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload,
});
/** 시험용 종류 — 엔터티 하나를 더한다. replay를 정해 줄 수 있다 */
const testKind = (replay: BatchReply | null = null): BatchKindHandler => ({
  kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
  async replay() { return replay; },
  build(doc) { addEntity(doc, { id: 'new-e', name: '묶음', phys: 'NEW_M' }); return { createdIds: ['new-e'], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: null }; },
  async check() { /* 없음 */ },
  async businessTx() { /* 없음 */ },
});
function depsOf(store: Store, ctl: DocCtl, kind: BatchKindHandler, o: Partial<BatchDeps> = {}): BatchDeps & { logs: string[]; opened: number } {
  const logs: string[] = [];
  const d = {
    store, cfg: cfgOf(), ctls: new Map([[NAME, ctl]]), kinds: new Map([[kind.kind, kind]]), log: (m: string) => logs.push(m), logs, opened: 0,
    isShuttingDown: () => false,
    openDoc: async () => { d.opened++; return { disconnect: async () => undefined }; },
    ...o,
  };
  return d;
}

describe('TP2403b-01 — 커밋 결과 불명 · 재응답이 문서보다 앞섬', () => {
  it('[TP2403b-01][F-422] 커밋 결과 불명 → 저장 행이 있으면 쓰기 문을 연 채 두지 않고 문서에 반영(순번 앞당김) · 200', async () => {
    const f = fakeStore({ committed: true });
    const { ctl, doc } = makeCtl(f.store);
    const deps = depsOf(f.store, ctl, testKind(), { runTx: async () => { throw new CommitUnknownError(new Error('COMMIT 중 연결 끊김')); } });
    const r = await runBatch(deps, AREA, 1, reqOf('bulk'), null);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ seqFrom: 1, seqTo: 1, replayed: false });
    expect(ctl.lastSeq).toBe(1);
    expect(liveItems(doc).entities.map((e) => e.id)).toEqual(['new-e']);
    expect(ctl.dead).toBe(false);
    expect(ctl.writeGate).toBeNull();
  });

  it('[TP2403b-01] 커밋 결과 불명 → 저장 행이 없거나 확인할 수 없으면 문서를 무효화(다음 접속에서 DB로 다시 적재) · 503', async () => {
    for (const committed of [false, 'throw'] as const) {
      const f = fakeStore({ committed });
      const { ctl, doc } = makeCtl(f.store);
      const deps = depsOf(f.store, ctl, testKind(), { runTx: async () => { throw new CommitUnknownError(new Error('끊김')); } });
      const r = await runBatch(deps, AREA, 1, reqOf('bulk'), null);
      expect(r).toMatchObject({ status: 503, body: { code: 'unavailable' } });
      expect(ctl.dead).toBe(true);
      expect(liveItems(doc).entities).toEqual([]); // 확인 못 한 묶음은 메모리에 반영하지 않는다
      expect(ctl.writeGate).toBeNull();
    }
  });

  it('[TP2403b-01] 재응답한 묶음의 순번이 열린 문서보다 앞서면(문서가 DB보다 뒤처짐) 문서를 무효화한다 · 문서에 있으면 그대로', async () => {
    const reply: BatchReply = { seqFrom: 5, seqTo: 5, changeBatchId: 'c', createdIds: [], linkedRelIds: [], replayed: true };
    const f = fakeStore();
    const { ctl } = makeCtl(f.store);
    const r = await runBatch(depsOf(f.store, ctl, testKind(reply)), AREA, 1, reqOf('bulk'), null);
    expect(r).toMatchObject({ status: 200, body: { replayed: true, seqTo: 5 } });
    expect(ctl.dead).toBe(true);
    const g = makeCtl(fakeStore().store);
    g.ctl.lastSeq = 5;
    await runBatch(depsOf(fakeStore().store, g.ctl, testKind(reply)), AREA, 1, reqOf('bulk'), null);
    expect(g.ctl.dead).toBe(false);
  });
});

describe('TP2403b-02 — 묶음 차례', () => {
  it('[TP2403b-02][F-422] 대기 B가 시간 초과로 빠져도 C는 진행 중인 A가 끝날 때까지 기다린다 · A가 끝나면 A 문을 기다리던 쓰기가 풀린다', async () => {
    const { ctl } = makeCtl(fakeStore().store);
    const endA = await ctl.batchBegin(Date.now() + 5000);
    const gateA = ctl.writeGate!;
    let writerPassed = false;
    void gateA.then(() => { writerPassed = true; });
    const b = ctl.batchBegin(Date.now() + 50);
    let cStarted = false;
    const c = ctl.batchBegin(Date.now() + 5000).then((e) => { cStarted = true; return e; });
    await expect(b).rejects.toBeInstanceOf(BatchWaitError);
    await new Promise((r) => setTimeout(r, 60));
    expect(cStarted).toBe(false); // 고치기 전: B가 자기 차례를 풀어 C가 A의 쓰기 문을 덮었다
    expect(ctl.writeGate).toBe(gateA);
    endA();
    await new Promise((r) => setTimeout(r, 10));
    expect(writerPassed).toBe(true);
    (await c)();
    expect(cStarted).toBe(true);
    expect(ctl.writeGate).toBeNull();
  });
});

describe('TP2403b-08 — 정상 종료와 진행 중인 묶음', () => {
  let rpc: RpcServer | null = null;
  afterEach(async () => { await rpc?.close(100); rpc = null; });

  it('[TP2403b-08] 응답 소켓이 먼저 닫혀도 처리기가 끝날 때까지 inflight가 남고, drain은 처리기 완료를 기다린다', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'collab-rpc-fix1-')), 'secret');
    writeFileSync(file, 's1\n');
    let finish!: () => void;
    const handled = new Promise<void>((r) => { finish = r; });
    let entered = false;
    rpc = await startRpc({
      host: '127.0.0.1', port: 0, secretFile: file, log: () => undefined,
      routes: [{ match: (p) => (p === '/x' ? {} : null), maxBytes: 1024, handle: async () => { entered = true; await handled; return { status: 200, body: {} }; } }],
    });
    const ac = new AbortController();
    const call = fetch(`http://127.0.0.1:${rpc.port}/x`, { method: 'POST', headers: { 'x-neodb-rpc-secret': 's1', 'content-type': 'application/json' }, body: '{}', signal: ac.signal }).catch(() => null);
    while (!entered) await new Promise((r) => setTimeout(r, 5));
    ac.abort(); // api 쪽 시간 초과 — 소켓이 닫힌다
    await call;
    await new Promise((r) => setTimeout(r, 50));
    expect(rpc.inflight).toBe(1); // 고치기 전: 소켓 close에서 0으로 내려가 종료가 묶음 완료를 기다리지 않았다
    expect(await rpc.drain(30)).toBe(false);
    const d = rpc.drain(2000);
    finish();
    expect(await d).toBe(true);
    expect(rpc.inflight).toBe(0);
  });

  it('[TP2403b-08] 종료 취소 신호 — 차례를 기다리던 묶음은 바로 빠지고(BatchWaitError), 신호가 이미 켜졌으면 문서를 열지 않고 503', async () => {
    const f = fakeStore();
    const { ctl } = makeCtl(f.store);
    const endA = await ctl.batchBegin(Date.now() + 5000);
    const ac = new AbortController();
    const t0 = Date.now();
    const b = ctl.batchBegin(Date.now() + 5000, ac.signal);
    ac.abort();
    await expect(b).rejects.toBeInstanceOf(BatchWaitError);
    expect(Date.now() - t0).toBeLessThan(1000);
    endA();
    const deps = depsOf(f.store, ctl, testKind(), { signal: ac.signal });
    const r = await runBatch(deps, AREA, 1, reqOf('bulk'), null);
    expect(r).toMatchObject({ status: 503, body: { code: 'unavailable' } });
    expect(deps.opened).toBe(0);
  });
});

describe('TP2403b-03 · 06 — import_excel 이름 충돌 · 되살리기 감시', () => {
  const ctx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000cc', at: '2026-12-08T00:00:00.000Z' };
  const col = (phys: string, pk = false) => ({ phys, logical: phys, t: 'V', len: '5', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
  const payloadOf = (tables: Array<{ phys: string; logical: string; action?: 'add' | 'revive'; revive?: { source: 'deleted' | 'confirmed'; entityId: string } }>) => ({
    batchId: BATCH, fileHash: 'h', fileName: 'f.xlsx',
    draft: { tables: tables.map((t) => ({ phys: t.phys, logical: t.logical, desc: null, logicalAlts: [], descAlts: [], columns: [col('ID', true)] })) },
    plan: { tables: tables.map((t) => ({ phys: t.phys, action: t.action ?? 'add', revive: t.revive ?? null })), relations: [] },
    otherEntities: {}, reviveEntities: {},
  });

  it('[TP2403b-03][RV-R02] 이름 비교 — 물리명 또는 논리명(정규형)이 같으면 충돌 · 되살리는 엔터티 자신은 뺀다 · 빈 논리명은 물리명', () => {
    const p = payloadOf([{ phys: 'EMP_M', logical: '사원' }, { phys: 'OLD_M', logical: '옛날', action: 'revive', revive: { source: 'deleted', entityId: 'old' } }, { phys: 'BLANK_M', logical: '' }]);
    expect(importNameClashes(p as never, [
      { id: 'a', phys: 'emp_m', name: '다른' }, // 물리명
      { id: 'b', phys: 'X_M', name: ' 사원 ' }, // 논리명(앞뒤 공백 · 대소문자)
      { id: 'old', phys: 'OLD_M', name: '옛날' }, // 되살리는 자신
      { id: 'c', phys: 'Y_M', name: 'blank_m' }, // 빈 논리명 = 물리명
      { id: 'd', phys: 'Z_M', name: '상관없음' },
    ])).toEqual(['a', 'b', 'c']);
  });

  it('[TP2403b-03] 대상 문서에 같은 논리명(참조 엔터티 아님)이 생겼으면 재검토 same-name — 참조 엔터티는 보지 않는다', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(doc, { id: 'same-logical', name: '사원', phys: 'PERSON_M' });
    addEntity(doc, { id: 'ref', name: '부서', phys: 'REF_M', ref: { area: 'other', id: 'x' } });
    const b = importExcelKind.build(doc, reqOf('import_excel', payloadOf([{ phys: 'EMP_M', logical: '사원' }, { phys: 'DEPT_M', logical: '부서' }])), ctx);
    expect(b.review).toEqual([{ id: 'same-logical', kind: 'entity', why: 'same-name' }]); // 고치기 전: 물리명만 봐서 빈 배열
  });

  it('[TP2403b-06][ARCH-13.1] 지운 엔터티를 되살리면 그 엔터티의 기존 속성 id도 동료 편집 보호 대상이다', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(doc, { id: 'old', name: '옛날', phys: 'OLD_M', attrs: [{ id: 'old-a1', name: '키', phys: 'ID', pk: true }, { id: 'old-a2', name: '이름', phys: 'NM' }] });
    deleteEntity(doc, 'old', { by: 'u' });
    const b = importExcelKind.build(doc, reqOf('import_excel', payloadOf([{ phys: 'OLD_M', logical: '옛날', action: 'revive', revive: { source: 'deleted', entityId: 'old' } }])), ctx);
    expect(b.review).toEqual([]);
    expect(Object.fromEntries(b.watch)).toEqual({ old: 'entity', 'old-a1': 'attr', 'old-a2': 'attr' }); // 고치기 전: { old: 'entity' }만
    expect(Y.encodeStateVector(doc).length).toBeGreaterThan(0);
  });
});
