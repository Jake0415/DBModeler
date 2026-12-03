// 직렬화 — 같은 문서의 여러 연결이 같은 틱에 쓰기를 보내도, 한 쓰기의 ‘사본 판정 → 실제 적용’ 사이에 다른 연결의 판정이 끼어들지 않는다(재리뷰 TP114-19).
// Hocuspocus 4.9.0은 연결마다 큐를 두고 메시지를 처리하며, beforeSync 훅을 기다린(await) 뒤에야 실제 문서에 적용한다(MessageReceiver.readSyncMessage).
// 한 소켓에 실린 여러 연결(주소 = 문서 이름\0세션)의 프레임이 한 TCP 조각으로 오면 같은 틱에 연결별 큐로 배분되어, 훅을 기다리는 자리마다 엇갈린다.
// 그대로 두면(수정 전): 앞 연결의 묶음에 기댄 묶음이 잘못 거부되고, 같은 묶음을 다시 보낸 연결이 저장 ACK를 못 받고, 지원하지 않는 하위형이 작업용 사본에만
// 남긴 내용에 기대어 ‘통째로 반영될 수 없는 묶음’이 판정을 통과해 일부만 저장 · 방송된다(설계 §13.1 ‘거부의 뜻’ 1 위반 — 사후 검사는 그것을 되돌리지 못한다).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import * as Y from 'yjs';
import { SpikeClient, handUpdate, sleep, waitFor, waitForAsync } from '../src/client.ts';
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

describe('쓰기 구간은 예외 · 끊김에서도 풀린다', () => {
  test('자격 확인에서 끊기는 연결(세션 만료)의 쓰기가 같은 틱에 섞여도 그 메시지는 구간에 들어가지 않고, 같은 틱의 서로 기대는 쓰기는 모두 반영된다', async () => {
    const doc = docName('serial-expired');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    await api.grant('lee', doc, 'edit');
    const TTL = 2_000;
    const issuedAt = Date.now();
    const sGone = await m.open(doc, await api.session('lee', TTL));
    const kim = await api.editor('kim', doc);
    const s1 = await m.open(doc, kim);
    const s2 = await m.open(doc, kim);
    await sleep(Math.max(0, issuedAt + TTL + 300 - Date.now())); // 세션이 만료될 때까지 — 연결은 붙은 채다(다음 메시지 수신 때 끊긴다)
    const before = (await status(doc)).stats?.serial;
    const [u1, u2] = chainOf(['e1', 'e2']);
    const [uGone] = chainOf(['gone']);

    m.sendTogether([sGone.frame('update', uGone), s1.frame('update', u1), s2.frame('update', u2)]);
    await m.judged([
      [sGone, 1],
      [s1, 1],
      [s2, 1],
    ]);
    await drained(w, [b, s1, s2], 'drained');

    expect({ gone: seen(sGone), s1: seen(s1), s2: seen(s2) }).toEqual({
      gone: { status: [], acks: 0, notices: [], closed: ['session-expired'] }, // 판정에 이르지 못하고 끊겼다(beforeHandleMessage)
      s1: OK,
      s2: OK,
    });
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      closedSession: st.stats?.closed.session,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 3, marksInLog: ['drained', 'e1', 'e2'], pending: NO_PENDING, stashed: 0, drift: 0, closedSession: 1, hashes: true });
    // 구간에 들어간 것은 s1 · s2 · 뒤따르는 쓰기 셋뿐이다(끊긴 메시지는 들어가지 않았다). 기다린 것은 s2 하나
    const now = st.stats?.serial;
    expect({ entered: (now?.entered ?? NaN) - (before?.entered ?? NaN), waited: (now?.waited ?? NaN) - (before?.waited ?? NaN), unjudged: now?.unjudged }).toEqual({ entered: 3, waited: 1, unjudged: 0 });
    for (const who of [w, b, s1, s2]) expect(marksOf(who)).toEqual(['drained', 'e1', 'e2']);
  });

  test('스스로 닫은 연결의 큐에 남아 있던 쓰기도 구간에서 차례로 판정받고(Hocuspocus는 연결을 닫을 때 그 연결의 큐를 비우지 않는다), 구간은 풀린다', async () => {
    const doc = docName('serial-closed');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const sA = await m.open(doc, kim);
    const sB = await m.open(doc, kim);
    const sStay = await m.open(doc, kim);
    const before = (await status(doc)).stats?.serial;
    const [u1, u2] = chainOf(['c1', 'c2']);

    // 한 조각: 두 연결이 저마다 [닫기 → 쓰기]를 보낸다. 쓰기는 그 연결이 서버에서 떼어진 뒤에 처리되고, 뒤 연결의 쓰기는 앞 연결의 쓰기에 기댄다
    m.sendTogether([sA.closeFrame(), sA.frame('update', u1), sB.closeFrame(), sB.frame('update', u2)]);
    await waitFor(() => sA.closeReasons.length > 0 && sB.closeReasons.length > 0, 5_000, '닫기 응답');
    await drained(w, [b, sStay], 'drained');

    // 떼어진 연결의 쓰기도 평소처럼 판정받는다(반영) — 저장 ACK는 붙어 있는 연결에만 가므로 받지 못한다
    const LEFT = { status: [true], acks: 0, notices: [], closed: ['provider_initiated'] };
    expect({ a: seen(sA), b: seen(sB) }).toEqual({ a: LEFT, b: LEFT });
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      outOfSync: st.stats?.rejected.outOfSync,
      kim: st.connectionList.filter((c) => c.userId === 'kim').map((c) => c.id),
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 3, marksInLog: ['c1', 'c2', 'drained'], pending: NO_PENDING, stashed: 0, drift: 0, outOfSync: 0, kim: [sStay.connId], hashes: true });
    // 두 쓰기가 실제로 겹쳤고(뒤의 것이 기다렸다), 구간은 풀려 뒤따르는 쓰기가 들어갔다
    const now = st.stats?.serial;
    expect({ entered: (now?.entered ?? NaN) - (before?.entered ?? NaN), waited: (now?.waited ?? NaN) - (before?.waited ?? NaN), unjudged: now?.unjudged }).toEqual({ entered: 3, waited: 1, unjudged: 0 });
    for (const who of [w, b, sStay]) expect(marksOf(who)).toEqual(['c1', 'c2', 'drained']);
  });

  test('한 틱에 쓰기를 보내고 곧바로 끊긴 소켓: 보낸 쓰기는 판정대로 저장되고, 그 뒤 같은 문서의 쓰기가 평소대로 돈다(구간이 잡힌 채 남지 않는다)', async () => {
    const doc = docName('serial-hangup');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const s1 = await m.open(doc, kim);
    const sBad = await m.open(doc, kim);
    const s2 = await m.open(doc, kim);
    const tab = new Y.Doc();
    const [u1, u2] = chainOf(['h1', 'h2'], tab);
    const bad = handUpdate('cyclic', true);

    m.sendTogether([s1.frame('update', u1), sBad.frame('update', bad), s2.frame('update', u2)]);
    m.end(); // 서버는 이 조각을 읽은 뒤에야 소켓이 닫힌 것을 안다 — 판정 · 저장 ACK를 받을 연결은 그때 이미 없다
    await waitForAsync(async () => (await status(doc)).connectionList.every((c) => c.userId !== 'kim'), 5_000, '끊긴 소켓의 연결들이 서버에서 빠짐');
    await drained(w, [b], 'drained-1');

    let st = await status(doc);
    let log = await api.replay(doc);
    // 받은 묶음 둘(서로 기댄다)은 저장됐고, 거부 묶음의 독립 편집 x는 어디에도 없다
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      outOfSync: st.stats?.rejected.outOfSync,
      connections: st.connections,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: 3, marksInLog: ['drained-1', 'h1', 'h2'], pending: NO_PENDING, stashed: 0, drift: 0, outOfSync: 1, connections: 2, hashes: true });
    expect(st.stats?.serial).toMatchObject({ waited: 2, maxWaiting: 2, unjudged: 0 });
    expect(marksOf(b)).toEqual(['drained-1', 'h1', 'h2']);

    // 그 뒤 새 소켓의 한 틱 묶음도 평소대로 — 끊긴 소켓이 보낸 편집 바로 뒤에 이어지는 편집 둘
    const m2 = await mux();
    const t1 = await m2.open(doc, kim);
    const t2 = await m2.open(doc, kim);
    const [u3, u4] = chainOf(['h3', 'h4'], tab);
    m2.sendTogether([t1.frame('update', u3), t2.frame('update', u4)]);
    await m2.judged([
      [t1, 1],
      [t2, 1],
    ]);
    await drained(w, [b, t1, t2], 'drained-2');
    expect([seen(t1), seen(t2)]).toEqual([OK, OK]);
    st = await status(doc);
    log = await api.replay(doc);
    expect({ marksInLog: marksOf({ doc: log.ydoc }), pending: st.pending, hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash }).toEqual({
      marksInLog: ['drained-1', 'drained-2', 'h1', 'h2', 'h3', 'h4'],
      pending: NO_PENDING,
      hashes: true,
    });
    expect(st.stats?.serial).toMatchObject({ waited: 3, unjudged: 0 });
  });

  test('한 조각에 연결마다 쓰기가 둘씩: 연결 안에서는 보낸 순서대로, 문서에서는 한 번에 하나씩 — 여덟 쓰기가 서로 기대는 채로 모두 반영된다', async () => {
    const CONNS = 4;
    const doc = docName('serial-two-each');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const ss: MuxSession[] = [];
    for (let k = 0; k < CONNS; k++) ss.push(await m.open(doc, kim));
    const before = (await status(doc)).stats?.serial;
    // 탭 하나의 연속 편집 여덟 — 앞의 넷을 연결 넷에 하나씩, 이어서 뒤의 넷을 같은 순서로(뒤의 것은 앞의 것 모두에 기댄다)
    const keys = Array.from({ length: CONNS * 2 }, (_, i) => `t${i}`);
    const ups = chainOf(keys);

    m.sendTogether(ups.map((u, i) => ss[i % CONNS].frame('update', u)));
    await m.judged(ss.map((s) => [s, 2]));
    await drained(w, [b, ...ss], 'drained');

    const TWICE = { status: [true, true], acks: 2, notices: [], closed: [] };
    expect(ss.map(seen)).toEqual(ss.map(() => TWICE));
    const st = await status(doc);
    const log = await api.replay(doc);
    expect({
      rows: (await api.updateRows(doc)).count,
      marksInLog: marksOf({ doc: log.ydoc }),
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
      outOfSync: st.stats?.rejected.outOfSync,
      hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
    }).toEqual({ rows: CONNS * 2 + 1, marksInLog: ['drained', ...keys].sort(), pending: NO_PENDING, stashed: 0, drift: 0, outOfSync: 0, hashes: true });
    // 첫 넷: 뒤의 셋이 기다린다. 뒤 넷: 연결마다 자기 첫 쓰기가 끝난 뒤에 구간에 오는데 그때는 다른 연결의 쓰기가 쥐고 있다 — 넷 모두 기다린다
    const now = st.stats?.serial;
    expect({ entered: (now?.entered ?? NaN) - (before?.entered ?? NaN), waited: (now?.waited ?? NaN) - (before?.waited ?? NaN), maxWaiting: now?.maxWaiting, unjudged: now?.unjudged }).toEqual({
      entered: CONNS * 2 + 1,
      waited: CONNS - 1 + CONNS,
      maxWaiting: CONNS - 1,
      unjudged: 0,
    });
    for (const who of [w, b, ...ss]) expect(marksOf(who)).toEqual(['drained', ...keys].sort());
  });

  test('한 틱에 겹치는 쓰기가 흐르는 도중 고정: 반영했다고 답한 쓰기는 모두 고정 순번까지 저장돼 있고, 거부한 쓰기는 아무것도 남기지 않는다(문 닫기도 쓰기 구간에서 한다)', async () => {
    const CONNS = 4;
    const AFTER = 5; // 고정 응답을 받은 뒤에 더 보내는 묶음 수 — 모두 거부돼야 한다
    const doc = docName('serial-pin-race');
    const w = await open(doc, await api.editor('park', doc));
    const b = await open(doc, await api.editor('choi', doc));
    const m = await mux();
    const kim = await api.editor('kim', doc);
    const ss: MuxSession[] = [];
    for (let k = 0; k < CONNS; k++) ss.push(await m.open(doc, kim));
    const tab = new Y.Doc();
    const keysOf: string[][] = ss.map(() => []);
    let pinned: { status: number; body: PinBody } | null = null;
    let pinning: Promise<unknown> | null = null;
    let bursts = 0;
    let after = 0;
    // 묶음마다 탭 하나의 연속 편집 넷을 연결 넷에 나눠 싣는다 — 뒤의 것은 앞의 것에 기댄다(묶음을 넘어서도). 한 건이라도 잘못 거부되면 그 뒤가 줄줄이 걸린다
    while (after < AFTER) {
      if (bursts >= 2_000) throw new Error('고정 응답이 오지 않는다');
      const keys = ss.map((_, k) => `r${bursts}:${k}`);
      const ups = chainOf(keys, tab);
      m.sendTogether(ss.map((s, k) => s.frame('update', ups[k])));
      keys.forEach((key, k) => keysOf[k].push(key));
      bursts++;
      if (bursts === 20) pinning = server.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' }).then((r) => (pinned = r));
      if (pinned !== null) after++;
      await sleep(1);
    }
    await pinning;
    await m.judged(ss.map((s) => [s, bursts]));
    const p = pinned as unknown as { status: number; body: PinBody };
    expect(p.status, JSON.stringify(p.body)).toBe(200);

    // 문은 묶음과 묶음 사이에서 닫혔다: 연결마다 '반영 … 반영, 거부 … 거부'이고 넘어가는 자리가 네 연결 모두 같다
    const accepted = ss[0].statuses.filter(Boolean).length;
    expect(accepted).toBeGreaterThanOrEqual(1);
    expect(bursts - accepted).toBeGreaterThanOrEqual(AFTER);
    await waitFor(() => ss.every((s) => s.ackedCount === accepted), 5_000, '반영된 쓰기의 저장 ACK');
    await sleep(150);
    const THEN_PINNED = { status: [...Array(accepted).fill(true), ...Array(bursts - accepted).fill(false)], acks: accepted, notices: Array(bursts - accepted).fill('pinned'), closed: [] };
    expect(ss.map(seen)).toEqual(ss.map(() => THEN_PINNED));

    const acceptedKeys = keysOf.flatMap((keys) => keys.slice(0, accepted)).sort();
    const st = await status(doc);
    const log = await api.replay(doc, p.body.seq);
    expect({
      pinSeq: p.body.seq,
      rowsUpToPin: log.rows,
      rowsAfterPin: await api.rowsAfter(doc, p.body.seq),
      marksInPinned: marksOf({ doc: log.ydoc }),
      replayHash: stateHash(log.ydoc),
      serverHash: st.hash,
      shadowHash: st.shadowHash,
    }).toEqual({ pinSeq: accepted * CONNS, rowsUpToPin: accepted * CONNS, rowsAfterPin: 0, marksInPinned: acceptedKeys, replayHash: p.body.hash, serverHash: p.body.hash, shadowHash: p.body.hash });
    expect({
      rejectedPinned: st.stats?.rejected.pinned,
      outOfSync: st.stats?.rejected.outOfSync,
      leaked: st.stats?.leakedWrites,
      pending: st.pending,
      stashed: st.stats?.stashed,
      drift: st.stats?.shadow.drift,
    }).toEqual({ rejectedPinned: (bursts - accepted) * CONNS, outOfSync: 0, leaked: 0, pending: NO_PENDING, stashed: 0, drift: 0 });
    // 묶음마다 뒤의 세 프레임이 차례를 기다렸다 — 고정 중에 거부된 묶음도 같은 구간에서 판정받는다.
    // 판정을 기다리지 않고 이어 보내므로, 서버가 바쁜 사이 두 묶음이 한 번의 읽기로 합쳐지면 뒤 묶음은 네 프레임이 모두 기다린다(바로 위 시험) — 그래서 범위로 본다
    expect(st.stats?.serial).toMatchObject({ maxWaiting: CONNS - 1, unjudged: 0 });
    const waited = st.stats?.serial.waited ?? NaN;
    expect(waited).toBeGreaterThanOrEqual(bursts * (CONNS - 1));
    expect(waited).toBeLessThan(bursts * CONNS);
    // 방송: 다른 참가자도, 같은 소켓의 연결들도 고정 상태 그대로다
    for (const who of [w, b, ...ss]) expect(marksOf(who)).toEqual(acceptedKeys);
  });
});

describe('닫힌 연결의 큐에 남은 쓰기와 문서 내리기', () => {
  /** 적재하지 않고 본다 — 그 문서가 서버 메모리에 있는가(loaded) */
  async function peek(doc: string): Promise<StatusBody> {
    const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}`);
    expect(r.status, `status RPC: ${JSON.stringify(r.body)}`).toBe(200);
    return r.body;
  }
  /** 채움 프레임들 — 흘려 보내는 stateless notes개 + 읽기(SyncStep1) reads개. 종류마다 처리에 드는 틱 수가 달라, 섞으면 뒤따르는 쓰기가 도는 때를 촘촘히 옮긴다 */
  const fill = (s: MuxSession, notes: number, reads: number): Uint8Array[] => [
    ...Array.from({ length: notes }, () => s.fillerFrame('note')),
    ...Array.from({ length: reads }, () => s.fillerFrame('read')),
  ];

  test('문서의 마지막 연결들이 [닫기 → 쓰기]를 한 조각으로 보내 문서 내리기와 겹쳐도: 반영했다고 답한 쓰기는 모두 저장돼 있고, 답하지 않았거나 거부한 쓰기는 아무것도 남기지 않는다', async () => {
    // 한 소켓의 두 연결이 그 문서에 붙은 전부다. 둘 다 스스로 닫고(CLOSE 메시지) 같은 조각에 쓰기를 잇는다 — Hocuspocus는 닫힌 연결의 큐에 남은 메시지를 계속 처리한다.
    //  B: 닫기 → 채움 → A의 편집에 기댄 쓰기. A의 쓰기보다 먼저 돌면 거부된다(반영 0) — 그러면 B의 큐가 끝난 때 붙은 연결도 저장할 것도 없어
    //     B의 끊김 처리가 곧바로 문서를 내리기 시작한다. 문서 내리기는 다른 닫힌 연결(A)의 큐에 남은 메시지를 기다리지 않는다.
    //  A: 닫기 → 채움 → 쓰기. 채움만큼 늦게 돈다 — 내리기보다 먼저 · 내리는 도중 · 내려간 뒤.
    // 채움을 두 종류로 A는 0 ~ 3개씩, B는 0 ~ 1개씩 — 64가지를 한 번에 훑는다. 수정 전 서버(Hocuspocus 4.9.0)에서 어긋나는 자리는 두 군데다(둘 다 ‘반영함’ 답 + 저장 0행):
    //  · A의 쓰기가 판정을 통과한 뒤, 적용되기 전에 문서가 내려간다(A의 stateless 채움이 B보다 둘 많고 읽기 채움 수가 같을 때) — 구간을 쥔 동안 문서를 붙들어야 막힌다
    //  · 문서는 내려갔는데 서버의 문서 표에는 아직 남아 있는 사이에 A의 쓰기가 판정받는다(A는 읽기 채움만 B보다 둘 많고 B는 stateless 채움 하나) — 내려간 문서인지 봐야 막힌다
    interface Case {
      id: string;
      doc: string;
      sA: MuxSession;
      sB: MuxSession;
      send: () => void;
    }
    const cases: Case[] = [];
    for (let an = 0; an <= 3; an++) {
      for (let ar = 0; ar <= 3; ar++) {
        for (let bn = 0; bn <= 1; bn++) {
          for (let br = 0; br <= 1; br++) {
            const id = `A${an}n${ar}r-B${bn}n${br}r`;
            const doc = docName(`serial-unload-${id}`);
            const kim = await api.editor('kim', doc);
            const m = await mux();
            const sA = await m.open(doc, kim);
            const sB = await m.open(doc, kim);
            const [u1, u2] = chainOf(['x1', 'x2']);
            const frames = [sA.closeFrame(), ...fill(sA, an, ar), sA.frame('update', u1), sB.closeFrame(), ...fill(sB, bn, br), sB.frame('update', u2)];
            cases.push({ id, doc, sA, sB, send: () => void m.sendTogether(frames) });
          }
        }
      }
    }
    for (const c of cases) c.send();
    // 모든 문서가 내려갈 때까지 — 받은 쓰기가 있으면 저장한 뒤에 내려간다
    await waitForAsync(
      async () => {
        for (const c of cases) if ((await peek(c.doc)).loaded) return false;
        return true;
      },
      20_000,
      '문서가 모두 내려감',
    );
    await sleep(100);

    const got: { id: string; doc: string; a: boolean[]; b: boolean[]; inLog: string[]; rows: number }[] = [];
    for (const c of cases) {
      const log = await api.replay(c.doc);
      got.push({ id: c.id, doc: c.doc, a: c.sA.statuses, b: c.sB.statuses, inLog: marksOf({ doc: log.ydoc }), rows: (await api.updateRows(c.doc)).count });
    }
    // 로그에 있는 것 = ‘반영했다’는 답을 받은 쓰기. 그보다 많지도(거부했거나 답하지 않은 쓰기가 저장됨) 적지도(반영했다더니 없음) 않다
    const said = (g: (typeof got)[number]): string[] => [...(g.a[0] === true ? ['x1'] : []), ...(g.b[0] === true ? ['x2'] : [])];
    expect(got.map((g) => ({ id: g.id, a: g.a, b: g.b, inLog: g.inLog, rows: g.rows }))).toEqual(got.map((g) => ({ id: g.id, a: g.a, b: g.b, inLog: said(g), rows: said(g).length })));
    // 훑은 범위가 경계를 실제로 걸쳤다: 내리기보다 먼저 돌아 저장된 쓰기도, 문서가 내려간 뒤에 와서 답 없이 버려진 쓰기도 있다
    const stored = got.find((g) => g.a[0] === true);
    const dropped = got.find((g) => g.a.length === 0);
    expect({ stored: stored !== undefined, dropped: dropped !== undefined }).toEqual({ stored: true, dropped: true });

    // 그 뒤 다시 열면 평소대로다: 저장된 것만 보이고(적재 = 로그 재생), 새 쓰기가 저장 · ACK되고, 자체 검사는 0이다
    for (const g of [stored, dropped]) {
      if (g === undefined) continue;
      const w = await open(g.doc, await api.editor('park', g.doc));
      expect({ id: g.id, marks: marksOf(w) }).toEqual({ id: g.id, marks: g.inLog });
      w.mark('after');
      await w.saved();
      const st = await status(g.doc);
      const log = await api.replay(g.doc);
      expect({
        id: g.id,
        marksInLog: marksOf({ doc: log.ydoc }),
        pending: st.pending,
        stashed: st.stats?.stashed,
        drift: st.stats?.shadow.drift,
        unjudged: st.stats?.serial.unjudged,
        hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash,
      }).toEqual({ id: g.id, marksInLog: [...g.inLog, 'after'].sort(), pending: NO_PENDING, stashed: 0, drift: 0, unjudged: 0, hashes: true });
    }
  });

  test('탭을 닫는 순간 — 쓰기 셋과 WebSocket 닫기 프레임이 한 조각으로 와도 셋 다 저장된다: 답을 보내려다 떼어진 연결의 남은 쓰기도 받고, 문서는 그것을 저장한 뒤에 내려간다', async () => {
    const doc = docName('serial-tabclose');
    const kim = await api.editor('kim', doc);
    const m = await mux();
    const sA = await m.open(doc, kim);
    const sB = await m.open(doc, kim);
    // 탭 하나의 연속 편집 셋을 두 연결에 나눠 싣는다(뒤의 것은 앞의 것 바로 뒤에 이어진다). 이 문서에 붙은 연결은 이 둘뿐이다.
    // 서버는 프레임 셋을 큐에 넣은 그 틱에 소켓이 닫히는 중임을 안다 — 첫 쓰기의 답을 보내려는 순간 그 연결이 떼어지고, 남은 쓰기는 '떼어진 연결의 쓰기'로 처리된다
    const [u1, u2, u3] = chainOf(['t1', 't2', 't3']);
    m.sendTogetherAndClose([sA.frame('update', u1), sB.frame('update', u2), sA.frame('update', u3)]);
    await waitForAsync(async () => !(await peek(doc)).loaded, 10_000, '문서가 내려감');

    const log = await api.replay(doc);
    expect({ rows: (await api.updateRows(doc)).count, marksInLog: marksOf({ doc: log.ydoc }) }).toEqual({ rows: 3, marksInLog: ['t1', 't2', 't3'] });
    // 다시 열면 셋 다 있다
    const w = await open(doc, await api.editor('park', doc));
    expect(marksOf(w)).toEqual(['t1', 't2', 't3']);
    const st = await status(doc);
    expect({ pending: st.pending, drift: st.stats?.shadow.drift, hashes: st.hash === stateHash(log.ydoc) && st.shadowHash === st.hash }).toEqual({ pending: NO_PENDING, drift: 0, hashes: true });
  });
});

describe('연결 id · 탐침', () => {
  test('연결마다 다른 id를 받고(한 소켓의 연결들도), 탐침 응답은 요청한 그 연결로만 온다 — 조회 권한 연결도 답을 받고, 모르는 요청 · 깨진 요청은 흘려 보낸다', async () => {
    const doc = docName('serial-probe');
    const a = await open(doc, await api.editor('kim', doc));
    const v = await open(doc, await api.viewer('lee', doc));
    const m = await mux();
    const park = await api.editor('park', doc);
    const s1 = await m.open(doc, park);
    const s2 = await m.open(doc, park);
    a.mark('m1');
    await a.saved();
    await waitFor(() => [v, s1, s2].every((x) => x.hasMark('m1')), 5_000, '방송 도착');
    await waitFor(() => s1.connId !== null && s2.connId !== null, 5_000, '연결 id 알림');

    // 서버가 붙인 id: 연결마다 다르다 — 같은 소켓 · 같은 세션의 두 연결도. 상태 RPC에 같은 id로 보인다
    const ids = [a.connId, v.connId, s1.connId, s2.connId];
    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(4);
    const st = await status(doc);
    expect(st.connectionList.map((c) => ({ ...c })).sort((x, y) => x.id.localeCompare(y.id))).toEqual(
      [
        { id: a.connId, userId: 'kim', readOnly: false },
        { id: v.connId, userId: 'lee', readOnly: true },
        { id: s1.connId, userId: 'park', readOnly: false },
        { id: s2.connId, userId: 'park', readOnly: false },
      ].sort((x, y) => (x.id as string).localeCompare(y.id as string)),
    );

    // 모르는 요청 · 깨진 요청은 흘려 보낸다(서버는 그대로 돈다). 그 뒤의 탐침은 답을 받는다
    a.provider.sendStateless('JSON이 아니다 {');
    a.provider.sendStateless(JSON.stringify({ t: 'probe' })); // nonce 없음
    a.provider.sendStateless(JSON.stringify({ t: 'unknown', nonce: 'x' }));
    a.provider.sendStateless(JSON.stringify(null));
    const ra = await a.probe();
    const rv = await v.probe();
    const want = { status: 'edit', seq: 1, hash: st.hash };
    expect({ conn: ra.conn, userId: ra.userId, status: ra.status, seq: ra.seq, hash: ra.hash }).toEqual({ conn: a.connId, userId: 'kim', ...want });
    expect({ conn: rv.conn, userId: rv.userId, status: rv.status, seq: rv.seq, hash: rv.hash }).toEqual({ conn: v.connId, userId: 'lee', ...want });
    // 응답은 그 연결로만: a · v가 물은 것은 같은 문서의 다른 연결(한 소켓의 두 연결 포함)에 가지 않았다
    await sleep(100);
    expect([s1.probes.length, s2.probes.length]).toEqual([0, 0]);
    expect((await status(doc)).connections).toBe(4);
  });
});
