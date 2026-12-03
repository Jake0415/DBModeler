// 직렬화 — 같은 문서의 여러 연결이 같은 틱에 쓰기를 보내도, 한 쓰기의 ‘사본 판정 → 실제 적용’ 사이에 다른 연결의 판정이 끼어들지 않는다(재리뷰 TP114-19).
// Hocuspocus 4.9.0은 연결마다 큐를 두고 메시지를 처리하며, beforeSync 훅을 기다린(await) 뒤에야 실제 문서에 적용한다(MessageReceiver.readSyncMessage).
// 한 소켓에 실린 여러 연결(주소 = 문서 이름\0세션)의 프레임이 한 TCP 조각으로 오면 같은 틱에 연결별 큐로 배분되어, 훅을 기다리는 자리마다 엇갈린다.
// 그대로 두면(수정 전): 앞 연결의 묶음에 기댄 묶음이 잘못 거부되고, 같은 묶음을 다시 보낸 연결이 저장 ACK를 못 받고, 지원하지 않는 하위형이 작업용 사본에만
// 남긴 내용에 기대어 ‘통째로 반영될 수 없는 묶음’이 판정을 통과해 일부만 저장 · 방송된다(설계 §13.1 ‘거부의 뜻’ 1 위반 — 사후 검사는 그것을 되돌리지 못한다).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import * as Y from 'yjs';
import { SpikeClient, handUpdate, sleep, waitFor } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { markKeys, stateHash } from '../src/model.ts';
import { MuxSocket } from '../src/mux.ts';
import type { MuxSession } from '../src/mux.ts';
import type { PinBody, StatusBody } from '../src/protocol.ts';

/** 이 시험 파일의 서버가 받는 갱신 크기 상한 — 한 조각(60KB 미만)에 ‘상한을 넘는 갱신’을 함께 실으려고 작게 잡는다 */
const MAX_UPDATE_BYTES = 4_096;

let pool: pg.Pool;
let api: Api;
let server: ServerHandle;
const clients: SpikeClient[] = [];
const muxes: MuxSocket[] = [];

async function open(doc: string, token: string): Promise<SpikeClient> {
  const c = await SpikeClient.open({ url: server.wsUrl, doc, token });
  clients.push(c);
  return c;
}
/** 소켓 하나 — 여기에 같은 문서의 연결을 여럿 싣는다 */
async function mux(): Promise<MuxSocket> {
  const m = await MuxSocket.connect(server.wsUrl);
  muxes.push(m);
  return m;
}
async function status(doc: string): Promise<StatusBody> {
  const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  expect(r.status, `status RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}
/** fn이 만든 트랜잭션들의 갱신을 차례로 */
function capture(d: Y.Doc, fn: () => void): Uint8Array[] {
  const ups: Uint8Array[] = [];
  const on = (u: Uint8Array) => ups.push(u);
  d.on('update', on);
  fn();
  d.off('update', on);
  return ups;
}
/** 탭 하나에서 표식을 하나씩 쓴 갱신들 — 같은 작성자라 뒤의 것은 앞의 것 바로 뒤에 이어진다(앞의 것이 없는 문서에서는 통째로 보류된다) */
function chainOf(keys: string[], d = new Y.Doc()): Uint8Array[] {
  return capture(d, () => {
    for (const k of keys) d.getMap('marks').set(k, 1);
  });
}
/** 연결 하나가 서버에서 받은 것 — 판정(SyncStatus) · 저장 ACK 수 · 거부 알림 · 끊김 사유 */
const seen = (s: MuxSession) => ({ status: s.statuses, acks: s.ackedCount, notices: s.rejectNotices.map((n) => n.reason), closed: s.closeReasons });
const marksOf = (who: { doc: Y.Doc }): string[] => markKeys(who.doc).sort();
type Observer = SpikeClient | MuxSession;
/**
 * 나갈 저장 ACK · 방송이 다 나가고 도착할 때까지: 뒤따르는 평소 쓰기(key)가 저장되고(서버의 저장 대기열은 한 줄이다) 다른 연결들에 도착한 때.
 * 이때에도 없는 ACK · 방송은 나가지 않은 것이다. 끊긴 연결은 기다리지 않는다.
 */
async function drained(writer: SpikeClient, observers: Observer[], key: string): Promise<void> {
  writer.mark(key);
  await writer.saved();
  await waitFor(() => observers.every((o) => o.closeReasons.length > 0 || o.hasMark(key)), 5_000, '뒤따르는 쓰기가 다른 연결들에 전달');
  await sleep(100);
}
const NO_PENDING = { structs: 0, ds: 0 };
const OK = { status: [true], acks: 1, notices: [], closed: [] };

beforeAll(async () => {
  pool = makePool(3);
  api = new Api(pool);
  server = await startServer({ maxUpdateBytes: MAX_UPDATE_BYTES });
});
afterEach(() => {
  for (const c of clients.splice(0)) c.destroy();
  for (const m of muxes.splice(0)) m.destroy();
});
afterAll(async () => {
  await server?.kill();
  await pool?.end();
});

describe('한 소켓에 실린 같은 문서의 여러 연결 — 같은 틱에 배분된 쓰기', () => {
  test('세 연결의 쓰기가 서로 기대어도(앞 연결의 묶음이 아직 실제 문서에 없어도) 모두 반영 · 저장 · ACK된다 — 뒤 연결의 판정은 앞선 쓰기의 적용이 끝난 뒤에 한다', async () => {
    const doc = docName('serial-dep');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const s1 = await m.open(doc, kim);
    const s2 = await m.open(doc, kim);
    const s3 = await m.open(doc, kim);
    // 탭 하나의 편집 둘(같은 작성자 — 둘째는 첫째 바로 뒤에 이어진다) + 다른 탭이 첫 편집 위에 덮어쓴 편집(작성자가 다르다 — 기준 위치로 기댄다)
    const tab1 = new Y.Doc();
    const [u1, u2] = chainOf(['dep1', 'dep2'], tab1);
    const tab2 = new Y.Doc();
    Y.applyUpdate(tab2, u1);
    const [u3] = capture(tab2, () => tab2.getMap('marks').set('dep1', 2));
    // 자체 확인: u2 · u3은 u1이 없는 문서에서는 하나도 반영되지 않고 보류된다 — u1에 기댄다
    for (const u of [u2, u3]) {
      const probe = new Y.Doc();
      Y.applyUpdate(probe, u);
      expect({ marks: markKeys(probe), pending: probe.store.pendingStructs !== null }).toEqual({ marks: [], pending: true });
    }

    m.sendTogether([s1.frame('update', u1), s2.frame('update', u2), s3.frame('update', u3)]);
    await m.judged([
      [s1, 1],
      [s2, 1],
      [s3, 1],
    ]);
    await drained(w, [b, s1, s2, s3], 'drained');

    expect([s1, s2, s3].map(seen)).toEqual([OK, OK, OK]);
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      dep1: log.ydoc.getMap('marks').get('dep1'),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      outOfSync: st.stats?.rejected.outOfSync,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 4, marksInLog: ['dep1', 'dep2', 'drained'], dep1: 2, pending: NO_PENDING, stashed: 0, drift: 0, outOfSync: 0, hashes: true });
    // 방송: 다른 소켓의 참가자도, 같은 소켓의 세 연결도 같은 내용을 받았다
    for (const who of [w, b, s1, s2, s3]) expect(who.doc.getMap('marks').toJSON()).toEqual({ dep1: 2, dep2: 1, drained: 1 });
    // 실제로 겹쳤는가: 세 프레임이 한 틱에 배분돼, 뒤의 둘은 앞선 쓰기의 적용이 끝나기를 기다렸다
    expect(st.stats?.serial).toMatchObject({ waited: 2, maxWaiting: 2, unjudged: 0 });
  });

  test('새 묶음 · 거부 묶음 · 읽기 전용 연결의 쓰기 · 같은 묶음의 중복 · 앞 묶음에 기댄 묶음이 한 틱에: 거부 묶음은 저장 · 방송 · ACK 0, 받은 묶음은 모두 반영, 보류 0', async () => {
    const doc = docName('serial-mixed');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const sNew = await m.open(doc, kim);
    const sBad = await m.open(doc, kim);
    const sView = await m.open(doc, await api.viewer('lee', doc));
    const sDup = await m.open(doc, kim);
    const sDep = await m.open(doc, kim);
    const [uNew, uDep] = chainOf(['new', 'dep']);
    const [uView] = chainOf(['view']);
    const bad = handUpdate('cyclic', true); // 서로 기대는 구조체 + 혼자서는 반영될 수 있는 독립 편집 x

    m.sendTogether([sNew.frame('update', uNew), sBad.frame('update', bad), sView.frame('update', uView), sDup.frame('update', uNew), sDep.frame('update', uDep)]);
    await m.judged([
      [sNew, 1],
      [sBad, 1],
      [sView, 1],
      [sDup, 1],
      [sDep, 1],
    ]);
    await drained(w, [b, sNew, sBad, sView, sDup, sDep], 'drained');

    expect({ new: seen(sNew), bad: seen(sBad), view: seen(sView), dup: seen(sDup), dep: seen(sDep) }).toEqual({
      new: OK,
      bad: { status: [false], acks: 0, notices: ['out-of-sync'], closed: [] },
      view: { status: [false], acks: 0, notices: ['read-only'], closed: [] },
      dup: OK, // 서버가 이미 가진 내용 — 새 저장 행 없이, 앞선 갱신이 저장된 뒤 ACK만 받는다
      dep: OK, // 기대는 묶음(uNew)이 같은 틱의 다른 연결에서 왔어도, 그 적용이 끝난 뒤에 판정받는다
    });
    const st = await status(doc);
    const log = await api.replay(doc);
    // 저장 3행 = new · dep · drained. 거부 묶음의 독립 편집 x와 읽기 전용 연결의 편집은 로그에 없다
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 3, marksInLog: ['dep', 'drained', 'new'], pending: NO_PENDING, stashed: 0, hashes: true });
    expect(st.stats?.rejected).toMatchObject({ outOfSync: 1, readOnly: 1 });
    // 방송 0: 뒤따르는 쓰기(drained)가 도착한 때에도 x · view는 어느 연결에도 없다(같은 소켓의 다른 연결 포함)
    for (const who of [w, b, sNew, sBad, sView, sDup, sDep]) expect(marksOf(who)).toEqual(['dep', 'drained', 'new']);
    // 사본에서 걸린 것은 거부 묶음 하나뿐이고(그때 한 번 다시 만든다), 사본이 실제 문서와 어긋난 적은 없다
    expect(st.stats?.shadow).toMatchObject({ rejected: 1, rebuilds: 1, drift: 0 });
    // 실제로 겹쳤는가: 다섯 프레임이 한 틱에 배분돼 뒤의 넷이 차례를 기다렸다
    expect(st.stats?.serial).toMatchObject({ waited: 4, maxWaiting: 4, unjudged: 0 });
  });

  test('지원하지 않는 동기화 하위형은 작업용 사본에 닿지 않는다 — 같은 틱의 다른 연결이 그 내용에 기대어 판정을 통과하지 못한다(거부 묶음의 저장 · 방송 · ACK 0 · 서버 보류 0)', async () => {
    const doc = docName('serial-subtype');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const sOdd = await m.open(doc, kim);
    const sBad = await m.open(doc, kim);
    const root = handUpdate('root', false); // 1001의 첫 편집(marks.y) — 혼자서 반영될 수 있는 갱신
    const bad = handUpdate('cyclic', true); // 1001 · 1002의 첫 편집이 서로 기댄다 + 독립 편집 x
    // 자체 확인: root를 이미 가진 문서에는 bad가 보류 없이 얹히고(1001의 편집은 '이미 있음'으로 건너뛴다), 없는 문서에는 x만 반영되고 나머지는 보류된다.
    // 그래서 root가 사본에만 들어가 있으면(실제 문서에는 없이) bad는 사본 판정을 통과하고 실제 문서에서는 일부만 반영된다
    const withRoot = new Y.Doc();
    Y.applyUpdate(withRoot, root);
    Y.applyUpdate(withRoot, bad);
    const without = new Y.Doc();
    Y.applyUpdate(without, bad);
    expect({ withRoot: [marksOf({ doc: withRoot }), withRoot.store.pendingStructs === null], without: [marksOf({ doc: without }), without.store.pendingStructs === null] }).toEqual({
      withRoot: [['x', 'y'], true],
      without: [['x'], false],
    });
    w.mark('before');
    await w.saved();

    // 하위형 3(서버가 받는 SyncStep1 · SyncStep2 · Update가 아니다)에 root를 실어 보내고, 같은 조각에 bad를 Update로 보낸다
    m.sendTogether([sOdd.frame(3, root), sBad.frame('update', bad)]);
    await m.judged([
      [sOdd, 1],
      [sBad, 1],
    ]);
    await drained(w, [b, sBad], 'drained');

    expect({ odd: seen(sOdd), bad: seen(sBad) }).toEqual({
      odd: { status: [], acks: 0, notices: [], closed: ['unsupported-sync-type'] }, // 판정하지도 적용하지도 않고 그 연결을 끊는다
      bad: { status: [false], acks: 0, notices: ['out-of-sync'], closed: [] }, // 적용 전에 거부 — 연결은 그대로다
    });
    const st = await status(doc);
    const log = await api.replay(doc);
    // 저장 2행 = before · drained. x(거부 묶음의 독립 편집)도 y(지원하지 않는 하위형에 실린 편집)도 로그에 없다
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 2, marksInLog: ['before', 'drained'], pending: NO_PENDING, stashed: 0, drift: 0, hashes: true });
    expect(st.stats?.rejected).toMatchObject({ unsupported: 1, outOfSync: 1 });
    // 방송 0 · 새 접속이 받는 상태에도 x · y · 보류분이 없다
    for (const who of [w, b, sBad]) expect(marksOf(who)).toEqual(['before', 'drained']);
    const fresh = await open(doc, await api.session('park'));
    expect({ marks: marksOf(fresh), pending: fresh.doc.store.pendingStructs }).toEqual({ marks: ['before', 'drained'], pending: null });
  });

  test('읽을 수 없는 갱신 · 크기 상한을 넘는 갱신이 같은 틱에 섞여 와도 그 연결만 끊기고, 같은 틱 · 그 뒤의 쓰기는 평소대로 반영 · 저장 · ACK된다(쓰기 구간이 잡힌 채 남지 않는다)', async () => {
    const doc = docName('serial-leak');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const sJunk = await m.open(doc, kim);
    const sOk1 = await m.open(doc, kim);
    const sBig = await m.open(doc, kim);
    const sOk2 = await m.open(doc, kim);
    const junk = new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1, 2, 3]); // Yjs가 읽다가 던지는 바이트
    expect(() => Y.decodeUpdate(junk)).toThrow();
    const bigDoc = new Y.Doc();
    const [tooBig] = capture(bigDoc, () => bigDoc.getMap('marks').set('big', 'x'.repeat(MAX_UPDATE_BYTES + 1_000)));
    expect(tooBig.byteLength).toBeGreaterThan(MAX_UPDATE_BYTES);
    const tab = new Y.Doc();
    const [a1, a2] = chainOf(['ok1', 'ok2'], tab);

    m.sendTogether([sJunk.frame('update', junk), sOk1.frame('update', a1), sBig.frame('update', tooBig), sOk2.frame('update', a2)]);
    await m.judged([
      [sJunk, 1],
      [sOk1, 1],
      [sBig, 1],
      [sOk2, 1],
    ]);
    await drained(w, [b, sOk1, sOk2], 'drained-1');
    expect({ junk: seen(sJunk), ok1: seen(sOk1), big: seen(sBig), ok2: seen(sOk2) }).toEqual({
      junk: { status: [], acks: 0, notices: [], closed: ['Reset Connection'] },
      ok1: OK,
      big: { status: [], acks: 0, notices: ['too-large'], closed: ['update-too-large'] },
      ok2: OK,
    });

    // 그 뒤에도 같은 문서의 쓰기가 평소대로 돈다 — 한 틱에 온 서로 기대는 둘
    const [a3, a4] = chainOf(['ok3', 'ok4'], tab);
    m.sendTogether([sOk1.frame('update', a3), sOk2.frame('update', a4)]);
    await m.judged([
      [sOk1, 2],
      [sOk2, 2],
    ]);
    await drained(w, [b, sOk1, sOk2], 'drained-2');
    expect([seen(sOk1), seen(sOk2)]).toEqual([
      { status: [true, true], acks: 2, notices: [], closed: [] },
      { status: [true, true], acks: 2, notices: [], closed: [] },
    ]);
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      tooLarge: st.stats?.rejected.tooLarge,
      unjudged: st.stats?.serial.unjudged,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ marksInLog: ['drained-1', 'drained-2', 'ok1', 'ok2', 'ok3', 'ok4'], pending: NO_PENDING, stashed: 0, drift: 0, tooLarge: 1, unjudged: 0, hashes: true });
    expect(marksOf(b)).toEqual(['drained-1', 'drained-2', 'ok1', 'ok2', 'ok3', 'ok4']);
  });

  test('고정 중에 한 틱으로 온 여러 연결의 쓰기는 모두 거부되고(고정 순번 뒤 저장 0행), 해제 뒤 같은 묶음은 서로 기대는 채로 모두 반영된다', async () => {
    const doc = docName('serial-pin');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const s1 = await m.open(doc, kim);
    const s2 = await m.open(doc, kim);
    const s3 = await m.open(doc, kim);
    w.mark('m1');
    await w.saved();
    const p = await server.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const [u1, u2, u3] = chainOf(['p1', 'p2', 'p3']);
    const burst = (): Uint8Array[] => [s1.frame('update', u1), s2.frame('update', u2), s3.frame('update', u3)];

    m.sendTogether(burst());
    await m.judged([
      [s1, 1],
      [s2, 1],
      [s3, 1],
    ]);
    await sleep(200);
    const REJECTED = { status: [false], acks: 0, notices: ['pinned'], closed: [] };
    expect([s1, s2, s3].map(seen)).toEqual([REJECTED, REJECTED, REJECTED]);
    expect({ rowsAfterPin: await api.rowsAfter(doc, p.body.seq), hash: (await status(doc)).hash }).toEqual({ rowsAfterPin: 0, hash: p.body.hash });

    expect((await server.rpc('POST', '/release', { doc, key: 'submit-1' })).status).toBe(200);
    await waitFor(() => w.state?.status === 'edit', 5_000, '해제 알림');
    m.sendTogether(burst());
    await m.judged([
      [s1, 2],
      [s2, 2],
      [s3, 2],
    ]);
    await drained(w, [b, s1, s2, s3], 'drained');
    const THEN_OK = { status: [false, true], acks: 1, notices: ['pinned'], closed: [] };
    expect([s1, s2, s3].map(seen)).toEqual([THEN_OK, THEN_OK, THEN_OK]);
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      rowsAfterPin: await api.rowsAfter(doc, p.body.seq),
      marksInLog: marksOf({ doc: log.ydoc }),
      rejectedPinned: st.stats?.rejected.pinned,
      outOfSync: st.stats?.rejected.outOfSync,
      leaked: st.stats?.leakedWrites,
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rowsAfterPin: 4, marksInLog: ['drained', 'm1', 'p1', 'p2', 'p3'], rejectedPinned: 3, outOfSync: 0, leaked: 0, pending: NO_PENDING, stashed: 0, drift: 0, hashes: true });
    expect(st.stats?.serial).toMatchObject({ waited: 4, unjudged: 0 });
    expect(marksOf(b)).toEqual(['drained', 'm1', 'p1', 'p2', 'p3']);
  });
});

describe('여러 소켓 · 여러 회차', () => {
  test('다중 연결 소켓 둘(연결 넷씩) + 평소 연결 둘 · 15회차: 회차마다 새 묶음 · 거부 묶음 · 중복 · 기댄 묶음을 한 틱에 — 받은 묶음은 모두 저장되고 거부 묶음은 아무것도 남기지 않는다', async () => {
    const ROUNDS = 15;
    const doc = docName('serial-soak');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const sockets = [];
    for (const i of [0, 1]) {
      const m = await mux();
      const token = await api.editor(`mux${i}`, doc);
      sockets.push({ i, m, tab: new Y.Doc(), sNew: await m.open(doc, token), sBad: await m.open(doc, token), sDup: await m.open(doc, token), sDep: await m.open(doc, token) });
    }
    const bad = handUpdate('cyclic', true);
    const expected = ['drained'];
    for (let r = 0; r < ROUNDS; r++) {
      for (const s of sockets) {
        const keys = [`s${s.i}:new${r}`, `s${s.i}:dep${r}`];
        const [uNew, uDep] = chainOf(keys, s.tab); // 회차를 넘어서도 이어진다 — 한 건이라도 잘못 거부되면 그 뒤가 줄줄이 걸린다
        expected.push(...keys);
        s.m.sendTogether([s.sNew.frame('update', uNew), s.sBad.frame('update', bad), s.sDup.frame('update', uNew), s.sDep.frame('update', uDep)]);
      }
      w.mark(`w${r}`);
      b.mark(`b${r}`);
      expected.push(`w${r}`, `b${r}`);
      await Promise.all(
        sockets.map((s) =>
          s.m.judged([
            [s.sNew, r + 1],
            [s.sBad, r + 1],
            [s.sDup, r + 1],
            [s.sDep, r + 1],
          ]),
        ),
      );
    }
    await Promise.all([w.saved(), b.saved()]);
    const sessions = sockets.flatMap((s) => [s.sNew, s.sBad, s.sDup, s.sDep]);
    await drained(w, [b, ...sessions], 'drained');
    expected.sort();

    const ALL_OK = { status: Array(ROUNDS).fill(true), acks: ROUNDS, notices: [], closed: [] };
    for (const s of sockets) {
      expect({ new: seen(s.sNew), bad: seen(s.sBad), dup: seen(s.sDup), dep: seen(s.sDep) }).toEqual({
        new: ALL_OK,
        bad: { status: Array(ROUNDS).fill(false), acks: 0, notices: Array(ROUNDS).fill('out-of-sync'), closed: [] },
        dup: ALL_OK,
        dep: ALL_OK,
      });
    }
    const st = await status(doc);
    const log = await api.replay(doc);
    expect(marksOf({ doc: log.ydoc })).toEqual(expected);
    // 저장 행 = 회차마다 (소켓 둘 × 새 묶음 · 기댄 묶음) + 평소 쓰기 둘, 그리고 drained. 중복 · 거부 묶음은 행을 남기지 않는다
    expect({
      rows: (await api.updateRows(doc)).count,
      outOfSync: st.stats?.rejected.outOfSync,
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      unjudged: st.stats?.serial.unjudged,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: ROUNDS * 6 + 1, outOfSync: ROUNDS * 2, pending: NO_PENDING, stashed: 0, drift: 0, unjudged: 0, hashes: true });
    // 방송: 모든 연결이 같은 내용을 받았다 — 거부 묶음의 독립 편집 x는 어디에도 없다
    for (const who of [w, b, ...sessions]) expect(marksOf(who)).toEqual(expected);
    // 실제로 겹쳤는가: 묶음마다 뒤의 세 프레임이 차례를 기다렸다
    expect(st.stats?.serial.waited).toBe(ROUNDS * 2 * 3);
  });
});
