// T-P2-406s 단위 — 반영 순번 알림 { t: 'seq' }: 저장 커밋 뒤 · 서버 묶음 반영 뒤 · 첫 동기화 직후. DB 없이(저장소는 흉내).
// 순서: 문서에 쌓인 Y 갱신 방송(Document.flush → broadcastUpdate)이 seq 알림보다 먼저 나간다 · 저장 실패면 알림 없음.
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseNotice } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl, type Conn } from '../src/doc-ctl.js';
import type { Store, UpdateRow } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-000000000001';

function fakeStore(o: { failSaves?: number } = {}) {
  let saves = 0;
  const rows: UpdateRow[] = [];
  const store = {
    async saveBatch(_a: string, _v: number, r: readonly UpdateRow[]) { saves++; if (saves <= (o.failSaves ?? 0)) throw new Error('저장 실패(흉내)'); rows.push(...r); },
    async readUpdates() { return []; },
    async insertCheckpoint() { /* 보지 않음 */ },
    async load() { return { cp: null, ups: [] }; },
    async baseSnapshot() { return null; },
    async lastDailyFirst() { return null; },
  };
  return { store: store as unknown as Store, rows };
}
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });
function makeCtl(store: Store) {
  const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_SAVE_FAIL_MS: '600000' });
  const doc = new Document(`model:${AREA}:1`);
  const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfg);
  ctl.attach();
  ctls.push(ctl);
  // 나가는 순서 기록 — Y 갱신 방송('u') · 서버 알림(알림 t, seq면 'seq:<n>')
  const out: string[] = [];
  const bu = doc.broadcastUpdate.bind(doc);
  vi.spyOn(doc, 'broadcastUpdate').mockImplementation((u: Uint8Array) => { out.push('u'); return bu(u); });
  const bs = doc.broadcastStateless.bind(doc);
  vi.spyOn(doc, 'broadcastStateless').mockImplementation((p: string, f?: Parameters<Document['broadcastStateless']>[1]) => {
    const n = parseNotice(p);
    out.push(n?.t === 'seq' ? `seq:${n.seq}` : String(n?.t));
    return bs(p, f);
  });
  // 붙은 연결 흉내 — ready는 첫 동기화 뒤(sendSeq를 받은) 연결, fresh는 등록만 되고 첫 동기화 전인 연결(TP2406s-01)
  const freshOut: string[] = [];
  const conn = (rec: string[]) => ({ sendStateless: (p: string) => { const n = parseNotice(p); rec.push(n?.t === 'seq' ? `seq:${n.seq}` : String(n?.t)); } }) as unknown as Conn;
  const ready = conn(out), fresh = conn(freshOut);
  vi.spyOn(ctl, 'connections').mockReturnValue([ready, fresh]);
  ctl.sendSeq(ready);
  out.length = 0; // 첫 동기화 알림(seq:0)은 따로 시험한다
  return { ctl, doc, out, freshOut };
}
const until = async (p: () => boolean, ms = 2000) => { const t = Date.now(); while (!p()) { if (Date.now() - t > ms) throw new Error('시간 초과'); await new Promise((r) => setTimeout(r, 5)); } };
const seqs = (out: string[]) => out.filter((x) => x.startsWith('seq:'));

describe('저장 커밋 뒤 반영 순번 알림(T-P2-406s)', () => {
  it('[ARCH-13.1] 갱신 저장 뒤 Y 갱신 방송 → seq 알림(저장 순번) 순서 · 여러 갱신을 한 저장으로 묶으면 마지막 순번 하나', async () => {
    const f = fakeStore();
    const { ctl, doc, out } = makeCtl(f.store);
    ctl.stage(); // 사용자 갱신 + 보정처럼 한 묶음(같은 커밋)
    doc.getMap('m').set('a', 1);
    doc.getMap('m').set('b', 2);
    ctl.unstage();
    await ctl.flush();
    expect(f.rows.map((r) => r.seq)).toEqual([1, 2]);
    expect(seqs(out)).toEqual(['seq:2']);
    const iu = out.lastIndexOf('u'), is = out.indexOf('seq:2');
    expect(iu).toBeGreaterThanOrEqual(0);
    expect(iu).toBeLessThan(is);
    doc.getMap('m').set('c', 3);
    await ctl.flush();
    expect(seqs(out)).toEqual(['seq:2', 'seq:3']);
  });

  it('[ARCH-13.1] 저장 실패 동안은 seq 알림이 없다 — 다시 시도가 커밋된 뒤에만', async () => {
    const f = fakeStore({ failSaves: 2 });
    const { ctl, doc, out } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await until(() => (ctl as unknown as { failures: number }).failures >= 1);
    expect(seqs(out)).toEqual([]);
    await until(() => f.rows.length === 1);
    await until(() => seqs(out).length === 1);
    expect(seqs(out)).toEqual(['seq:1']);
  });

  it('[ARCH-13.1] 갱신 없는 저장(ACK만)은 seq 알림이 없다', async () => {
    const f = fakeStore();
    const { ctl, out } = makeCtl(f.store);
    ctl.enqueueAck({} as Conn);
    await ctl.flush();
    expect(seqs(out)).toEqual([]);
  });
});

describe('첫 동기화 전 연결에는 방송 seq 없음(TP2406s-01)', () => {
  it('[ARCH-13.1] 등록만 된 연결(sendSeq 전)은 저장 커밋 · 묶음 반영의 seq를 받지 않는다 · sendSeq 뒤부터 받는다', async () => {
    const f = fakeStore();
    const { ctl, doc, out, freshOut } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await ctl.flush();
    const src = new Document('src2');
    src.getMap('m').set('x', 1);
    const { encodeStateAsUpdate } = await import('yjs');
    ctl.applyBatch(encodeStateAsUpdate(src), 5, 4, { t: 'batch', kind: 'bulk', changeBatchId: 'cb', seqTo: 5 });
    src.destroy();
    expect(seqs(out)).toEqual(['seq:1', 'seq:5']);
    expect(freshOut).toEqual([]);
    const fresh = ctl.connections()[1]!;
    ctl.sendSeq(fresh); // 첫 동기화 응답 뒤 — 그 연결의 첫 seq
    doc.getMap('m').set('b', 2);
    await ctl.flush();
    expect(freshOut).toEqual(['seq:5', 'seq:6']);
  });
});

describe('서버 묶음 반영 뒤 반영 순번 알림(T-P2-406s)', () => {
  it('[ARCH-13.1] applyBatch — Y 갱신 방송 → batch 알림 → seq 알림(묶음 마지막 순번)', async () => {
    const f = fakeStore();
    const { ctl, out } = makeCtl(f.store);
    const src = new Document('src');
    src.getMap('m').set('x', 1);
    const { encodeStateAsUpdate } = await import('yjs');
    ctl.applyBatch(encodeStateAsUpdate(src), 7, 6, { t: 'batch', kind: 'bulk', changeBatchId: 'cb', seqTo: 7 });
    expect(out).toEqual(['u', 'batch', 'seq:7']);
    src.destroy();
  });
});

describe('첫 동기화 직후 반영 순번 알림(T-P2-406s)', () => {
  it('[ARCH-13.1] sendSeq — 그 연결에만 지금 저장 순번 · 닫은 연결(review-hidden 등)에는 보내지 않는다', async () => {
    const f = fakeStore();
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await ctl.flush();
    const sent: string[] = [];
    const c = { sendStateless: (p: string) => { sent.push(p); } } as unknown as Conn;
    ctl.sendSeq(c);
    expect(sent.map((p) => parseNotice(p))).toEqual([{ t: 'seq', seq: 1 }]);
    const shut = { sendStateless: (p: string) => { sent.push(p); }, close: () => undefined } as unknown as Conn;
    ctl.closeConn(shut, 4403, 'review-hidden');
    ctl.sendSeq(shut);
    expect(sent).toHaveLength(1);
  });
});
