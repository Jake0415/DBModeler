// T-P2-403b 수정 2 단위 — 재리뷰 지적 TP2403b-08(종료 정리 전 처리기 끝 확인) · TP2403b-R1-01(빠른 재응답이 진행 중 묶음의 반영을 앞지르지 않음).
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import { docName, type BatchReply, type BatchRequest } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { runBatch, type BatchDeps } from '../src/batch/run.js';
import { stopBatches } from '../src/batch/shutdown.js';
import type { BatchKindHandler } from '../src/batch/types.js';
import type { Store } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const NAME = docName(AREA, 1);
const BATCH = '00000000-0000-4000-8000-0000000000bb';
const cfgOf = () => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_BATCH_TIMEOUT_MS: '2000' });
const store = {
  async saveBatch() { /* 없음 */ }, async readUpdates() { return []; }, async insertCheckpoint() { /* 없음 */ },
  async load() { return { cp: null, ups: [] }; }, async baseSnapshot() { return null; }, async lastDailyFirst() { return null; },
  async readTarget() { return { systemCode: 'HR', state: 'edit' as const }; }, async batchCommitted() { return false; },
  db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ execute: async () => ({ rows: [] }) }) },
} as unknown as Store;
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });
function makeCtl() {
  const doc = new Document(NAME);
  const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfgOf());
  ctl.attach();
  ctls.push(ctl);
  return ctl;
}
const req: BatchRequest = {
  kind: 'bulk', requestKey: `bulk:${BATCH}:1`, baseSeq: 0, expect: { importBatchId: BATCH, importBatchRev: 1 },
  actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
};
const replayKind = (reply: BatchReply): BatchKindHandler => ({
  kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
  async replay() { return reply; },
  build() { throw new Error('재응답 경로에서 만들지 않는다'); },
  async check() { /* 없음 */ }, async businessTx() { /* 없음 */ },
});
const depsOf = (ctl: DocCtl, kind: BatchKindHandler): BatchDeps => ({
  store, cfg: cfgOf(), ctls: new Map([[NAME, ctl]]), kinds: new Map([[kind.kind, kind]]), log: () => undefined,
  isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }),
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reply: BatchReply = { seqFrom: 5, seqTo: 5, changeBatchId: 'c', createdIds: [], linkedRelIds: [], replayed: true };

describe('TP2403b-R1-01 — 빠른 재응답과 진행 중인 묶음', () => {
  it('[TP2403b-R1-01][ARCH-13.1] 최초 요청이 DB 커밋 뒤 아직 문서에 반영하기 전이면 — 재응답은 쓰기 문이 열릴 때까지 기다린 뒤 순번을 본다(정상 문서를 무효화하지 않음)', async () => {
    const ctl = makeCtl();
    const endA = await ctl.batchBegin(Date.now() + 5000); // 최초 요청 — 커밋됐지만 반영 전(쓰기 문 닫힘)
    let done = false;
    const r = runBatch(depsOf(ctl, replayKind(reply)), AREA, 1, req, null).then((x) => { done = true; return x; });
    await sleep(30);
    // 고치기 전: 순번 차이(0 < 5)만 보고 바로 무효화해 접속자를 끊었다
    expect(ctl.dead).toBe(false);
    expect(done).toBe(false);
    ctl.lastSeq = 5; // 최초 요청이 반영(applyBatch)한 뒤 쓰기 문을 연다
    endA();
    expect(await r).toMatchObject({ status: 200, body: { replayed: true, seqTo: 5 } });
    expect(ctl.dead).toBe(false);
  });

  it('[TP2403b-R1-01][TP2403b-01] 쓰기 문이 열린 뒤에도 문서가 그 묶음보다 뒤처지면(최초 요청이 반영 못 함) 그때 무효화한다', async () => {
    const ctl = makeCtl();
    const endA = await ctl.batchBegin(Date.now() + 5000);
    const r = runBatch(depsOf(ctl, replayKind(reply)), AREA, 1, req, null);
    await sleep(10);
    endA();
    expect(await r).toMatchObject({ status: 200, body: { replayed: true } });
    expect(ctl.dead).toBe(true);
  });
});

describe('TP2403b-08 — 종료 정리 전에 처리기 끝 확인', () => {
  it('[TP2403b-08] 취소 신호 뒤 두 번째 기한을 넘겨도 처리기가 끝날 때까지 돌아오지 않는다(그 전에 문서 · 풀 정리 금지)', async () => {
    let inflight = 1, finish!: () => void;
    const handled = new Promise<void>((r) => { finish = r; }).then(() => { inflight = 0; });
    const rpc = {
      get inflight() { return inflight; },
      cancelPending: () => 0,
      drain: async (ms: number) => Promise.race([handled.then(() => true), sleep(ms).then(() => inflight === 0)]),
    };
    let aborted = false, back = false;
    const logs: string[] = [];
    const p = stopBatches(rpc, () => { aborted = true; }, 10, (m) => logs.push(m), 20).then(() => { back = true; });
    await sleep(120);
    expect(aborted).toBe(true);
    // 고치기 전: 두 번째 기한(여기 20ms)을 넘기면 커밋 · 되돌림 · 반영 확인 없이 돌아와 종료 정리를 시작했다
    expect(back).toBe(false);
    finish();
    await p;
    expect(back).toBe(true);
    expect(logs.some((m) => m.includes('취소'))).toBe(true);
  });

  it('[TP2403b-08] 기한 안에 끝나면 취소하지 않는다', async () => {
    const rpc = { inflight: 0, drain: async () => true, cancelPending: () => 0 };
    let aborted = false;
    await stopBatches(rpc, () => { aborted = true; }, 10, () => undefined, 20);
    expect(aborted).toBe(false);
  });
});
