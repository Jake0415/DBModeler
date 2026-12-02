// 부분 반영 · 보류(pending) — 받은 갱신은 통째로 반영되거나 통째로 거부된다(설계 §13.1 ‘거부의 뜻’: CRDT 갱신은 일부만 받을 수 없다).
// Yjs는 의존(앞선 편집 · 기준 위치 · 삭제 대상)이 없는 구조체를 문서의 보류 칸에 쌓고, 나머지만 반영한 채 'update' 이벤트를 낸다.
// 그대로 두면: 반영된 일부만 로그에 저장 · 방송되는데 메시지 전체에 저장 ACK가 나가고, 보류분은 체크포인트 · 동기화 응답에 섞여 나간다.
// 그래서 쓰기 메시지는 실제 문서에 적용하기 전에 묶음 전체를 검증한다 — 거부되면 그 묶음에서 저장 0 · 방송 0 · ACK 0(‘거부의 뜻’ 1).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { SpikeClient, sleep, waitFor } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { markKeys, stateHash } from '../src/model.ts';
import type { PinBody, StatusBody } from '../src/protocol.ts';

let pool: pg.Pool;
let api: Api;
let server: ServerHandle;
const clients: SpikeClient[] = [];

async function open(doc: string, token: string, ydoc?: Y.Doc): Promise<SpikeClient> {
  const c = await SpikeClient.open({ url: server.wsUrl, doc, token, ydoc });
  clients.push(c);
  return c;
}
async function status(doc: string): Promise<StatusBody> {
  const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  expect(r.status, `status RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}
/** 문서의 복제본(다른 clientID) — 다른 탭 · 다른 기기 흉내 */
function replica(of: Y.Doc): Y.Doc {
  const d = new Y.Doc();
  Y.applyUpdate(d, Y.encodeStateAsUpdate(of));
  return d;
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
/** 이 메시지를 서버가 어떻게 처리했는지 한눈에 — 판정 · 저장 ACK · 서버 보류 · 저장 행 · 로그 재생 표식 */
async function outcome(doc: string, c: SpikeClient, key: string) {
  await c.settled();
  await sleep(200); // 저장 ACK가 나간다면 도착할 시간
  const st = await status(doc);
  return {
    verdict: c.rejectedKeys.includes(key) ? '거부' : c.acceptedKeys.includes(key) ? '반영' : '판정 없음',
    acked: c.ackedKeys.includes(key),
    serverPending: st.pending,
    stashed: st.stats?.stashed,
    rows: (await api.updateRows(doc)).count,
    marksInLog: markKeys((await api.replay(doc)).ydoc).sort(),
    logMatchesServer: stateHash((await api.replay(doc)).ydoc) === st.hash,
  };
}
const NO_PENDING = { structs: 0, ds: 0 };

beforeAll(async () => {
  pool = makePool(3);
  api = new Api(pool);
  server = await startServer();
});
afterEach(() => {
  for (const c of clients.splice(0)) c.destroy();
});
afterAll(async () => {
  await server?.kill();
  await pool?.end();
});

/** a의 문서에만 있고 서버에는 없는 편집 'r'을 만든다 — 고정 중에 거부된 편집(해제 뒤에도 서버는 모른다) */
async function withRejectedEdit(doc: string): Promise<{ a: SpikeClient; b: SpikeClient }> {
  const a = await open(doc, await api.editor('kim', doc));
  const b = await open(doc, await api.editor('park', doc));
  a.mark('m1');
  await a.saved();
  const p = await server.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' });
  expect(p.status, JSON.stringify(p.body)).toBe(200);
  a.mark('r');
  await a.settled();
  expect(a.rejectedKeys).toEqual(['r']);
  expect((await server.rpc('POST', '/release', { doc, key: 'submit-1' })).status).toBe(200);
  await waitFor(() => a.state?.status === 'edit' && b.state?.status === 'edit', 5_000, '해제 알림');
  return { a, b };
}

/**
 * 작성자 1001 · 1002의 첫 편집 하나씩을 손으로 인코딩한다(Yjs v1 갱신 형식). 정상 클라이언트는 만들 수 없는 모양이다.
 *  · cyclic: 서로 기댄다(1001의 편집은 1002의 편집 뒤에, 1002의 편집은 1001의 편집 뒤에). 의존이 모두 '이 갱신 안'에 있어 구조체별
 *    사전 검사를 통과하지만, Yjs는 어느 쪽도 먼저 반영하지 못해 둘 다 보류한다.
 *  · chain: 1002의 편집만 1001의 편집에 기댄다(1001의 편집은 marks.y = 1 — 누구에게도 기대지 않는다). 기대는 쪽을 먼저 실어도
 *    Yjs가 의존 순서대로 둘 다 반영한다(대조군 — cyclic과 다른 것은 의존의 방향뿐이다).
 * withIndependent면 누구에게도 기대지 않는 편집(작성자 1003, marks.x = 1)을 함께 싣는다 — 그 편집은 혼자서는 반영될 수 있다.
 */
function handUpdate(shape: 'cyclic' | 'chain', withIndependent: boolean): Uint8Array {
  const ANY = 8; // ContentAny
  const e = encoding.createEncoder();
  /** 최상위 맵 marks의 키 하나에 1을 쓰는 구조체(기대는 것 없음) */
  const rootMark = (client: number, key: string) => {
    encoding.writeVarUint(e, 1); // 구조체 수
    encoding.writeVarUint(e, client);
    encoding.writeVarUint(e, 0); // 시작 clock
    encoding.writeUint8(e, ANY | 32); // 기준 위치 없음 · 맵 키 있음
    encoding.writeVarUint(e, 1); // 부모 = 이름 있는 최상위 형
    encoding.writeVarString(e, 'marks');
    encoding.writeVarString(e, key);
    encoding.writeVarUint(e, 1);
    encoding.writeAny(e, 1);
  };
  /** other의 첫 편집 바로 뒤에 놓이는 구조체(other의 그 편집에 기댄다) */
  const after = (client: number, other: number) => {
    encoding.writeVarUint(e, 1);
    encoding.writeVarUint(e, client);
    encoding.writeVarUint(e, 0);
    encoding.writeUint8(e, ANY | 128); // 왼쪽 기준 위치 있음
    encoding.writeVarUint(e, other);
    encoding.writeVarUint(e, 0);
    encoding.writeVarUint(e, 1);
    encoding.writeAny(e, 1);
  };
  encoding.writeVarUint(e, withIndependent ? 3 : 2); // 작성자 수
  if (withIndependent) rootMark(1003, 'x');
  after(1002, 1001);
  if (shape === 'cyclic') after(1001, 1002);
  else rootMark(1001, 'y');
  encoding.writeVarUint(e, 0); // 삭제 없음
  return encoding.toUint8Array(e);
}
/** 손으로 만든 갱신을 Yjs가 읽은 모양 — [작성자, clock, 기대는 작성자] */
const shapeOf = (u: Uint8Array) => Y.decodeUpdate(u).structs.map((x) => [x.id.client, x.id.clock, (x as Y.Item).origin?.client ?? null]);

describe('부분 반영 — 일부는 반영되고 일부는 의존이 없어 보류되는 갱신', () => {
  test('한 갱신에 반영 가능한 편집과 서버에 없는 편집에 기댄 편집이 섞여 있으면 통째로 거부한다 — 저장 ACK 없음 · 서버 보류 0 · 저장 0행', async () => {
    const doc = docName('partial-mixed');
    const { a, b } = await withRejectedEdit(doc);
    // 다른 탭: a의 문서(거부된 r 포함)를 그대로 가진 복제본에서 한 트랜잭션으로 두 편집
    const tab = replica(a.doc);
    const [mixed] = capture(tab, () =>
      tab.transact(() => {
        tab.getMap('marks').set('independent', 1); // 서버가 가진 것만으로 반영될 수 있다
        tab.getMap('marks').set('r', 2); // 서버에 없는 r 위에 덮어쓴다 → r에 기댄다(작성자가 다르다 — 작성자별 시작 clock으로는 안 보인다)
      }),
    );
    // 자체 확인: 이 갱신을 서버 상태(r 없음)에 그냥 적용하면 일부만 반영되고 일부는 보류된다
    const probe = (await api.replay(doc)).ydoc;
    Y.applyUpdate(probe, mixed);
    expect(markKeys(probe).sort()).toEqual(['independent', 'm1']);
    expect(probe.store.pendingStructs).not.toBeNull();

    a.sendRaw('update', 'mixed', mixed);
    expect(await outcome(doc, a, 'mixed')).toEqual({ verdict: '거부', acked: false, serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'], logMatchesServer: true });
    expect(a.rejectNotices.map((n) => n.reason)).toEqual(['pinned', 'out-of-sync']);
    expect(b.hasMark('independent')).toBe(false); // 반영 가능한 쪽도 방송되지 않았다
    expect((await status(doc)).stats?.rejected.outOfSync).toBe(1);
    // 서버가 새 접속에 주는 상태에 보류분이 섞여 나가지 않는다
    const fresh = await open(doc, await api.session('park'));
    expect(markKeys(fresh.doc)).toEqual(['m1']);
    expect(fresh.doc.store.pendingStructs).toBeNull();
    expect(fresh.doc.store.pendingDs).toBeNull();
  });

  test('같은 작성자의 가운데 편집이 빠진 묶음(건너뜀 포함)은 통째로 거부한다 — 시작 clock은 이어져 있어도', async () => {
    const doc = docName('partial-hole');
    const a = await open(doc, await api.editor('kim', doc));
    a.mark('m1');
    await a.saved();
    const other = replica(a.doc);
    const ups = capture(other, () => {
      for (const k of ['k0', 'k1', 'k2']) other.getMap('marks').set(k, 1);
    });
    const holed = Y.mergeUpdates([ups[0], ups[2]]); // [k0][건너뜀][k2]
    expect(Y.decodeUpdate(holed).structs.map((s) => s.constructor.name)).toEqual(['Item', 'Skip', 'Item']);

    a.sendRaw('update', 'holed', holed);
    expect(await outcome(doc, a, 'holed')).toEqual({ verdict: '거부', acked: false, serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'], logMatchesServer: true });
  });

  test('서버에 없는 편집을 지우는 갱신(삭제만 담김)은 거부되고 보류로 남지 않는다 — 뒤따르는 다른 쓰기 · 동기화에 영향이 없다', async () => {
    const doc = docName('partial-delete');
    const { a, b } = await withRejectedEdit(doc);
    const tab = replica(a.doc);
    const [delOnly] = capture(tab, () => tab.getMap('marks').delete('r'));
    const decoded = Y.decodeUpdate(delOnly);
    expect(decoded.structs).toHaveLength(0);
    expect(decoded.ds.clients.size).toBe(1);

    a.sendRaw('update', 'delete-only', delOnly);
    expect(await outcome(doc, a, 'delete-only')).toEqual({ verdict: '거부', acked: false, serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'], logMatchesServer: true });
    // 그 뒤 다른 연결의 쓰기는 평소대로 반영 · 저장 · ACK된다
    b.mark('b-after');
    await b.saved();
    expect(b.ackedKeys).toEqual(['b-after']);
    // 바뀐 것이 없는 재접속 동기화가 '보류가 남았다'로 잘못 걸리지 않는다
    const again = await open(doc, await api.session('park'), replica(b.doc));
    await again.saved();
    const st = await status(doc);
    expect({ stashed: st.stats?.stashed, outOfSync: st.stats?.rejected.outOfSync, pending: st.pending }).toEqual({ stashed: 0, outOfSync: 1, pending: NO_PENDING });
    expect(again.rejectNotices).toEqual([]);
  });

  test('재접속 동기화 묶음(SyncStep2)에 보류분이 섞여 있으면 통째로 거부한다 — 일부만 저장하고 ACK하지 않는다', async () => {
    const doc = docName('partial-sync');
    const token = await api.editor('kim', doc);
    const a = await open(doc, token);
    a.mark('m1');
    await a.saved();
    // 오프라인 문서: 서버 상태 + 오프라인 편집 하나 + 풀리지 않는 보류 구조체(다른 복제본의 둘째 편집만 받았다)
    const offline = replica(a.doc);
    offline.getMap('marks').set('offline-ok', 1);
    const ghost = replica(a.doc);
    const g = capture(ghost, () => {
      ghost.getMap('marks').set('g', 1);
      ghost.getMap('marks').set('g', 2);
    });
    Y.applyUpdate(offline, g[1]);
    expect(offline.store.pendingStructs).not.toBeNull();

    const c = await open(doc, token, offline); // 첫 동기화의 SyncStep2에 offline-ok와 보류분이 함께 실린다
    await c.settled();
    await sleep(200);
    const st = await status(doc);
    expect({
      syncStep2: c.statusFalse === 1 ? '거부' : '반영',
      acks: c.ackedCount,
      notices: c.rejectNotices.map((n) => n.reason),
      serverPending: st.pending,
      stashed: st.stats?.stashed,
      rows: (await api.updateRows(doc)).count,
      marksInLog: markKeys((await api.replay(doc)).ydoc),
    }).toEqual({ syncStep2: '거부', acks: 0, notices: ['out-of-sync'], serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'] });
    expect(a.hasMark('offline-ok')).toBe(false);
  });

  test('서로 기대는 구조체만 든 갱신은 실제 문서에 적용하기 전에 거부한다 — 반영 0 · 저장 0행 · ACK 0 · 뒤따르는 쓰기는 평소대로', async () => {
    const doc = docName('partial-cycle');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    const cyclic = handUpdate('cyclic', false);
    // 자체 확인: 손으로 만든 갱신이 Yjs가 읽는 모양이고, 그냥 적용하면 하나도 반영되지 않은 채 둘 다 보류된다
    expect(shapeOf(cyclic)).toEqual([
      [1002, 0, 1001],
      [1001, 0, 1002],
    ]);
    const probe = (await api.replay(doc)).ydoc;
    Y.applyUpdate(probe, cyclic);
    expect(markKeys(probe)).toEqual(['m1']);
    expect(probe.store.pendingStructs).not.toBeNull();

    a.sendRaw('update', 'cyclic', cyclic);
    expect(await outcome(doc, a, 'cyclic')).toEqual({ verdict: '거부', acked: false, serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'], logMatchesServer: true });
    // 적용하기 전에 거부했다 — '반영함'으로 답한 뒤 그 답을 뒤집는 알림이 아니다(SyncStatus가 처음부터 '반영 안 함')
    expect({ statusFalse: a.statusFalse, notices: a.rejectNotices }).toEqual({ statusFalse: 1, notices: [{ reason: 'out-of-sync', seq: 1 }] });
    // 보낸 쪽에서는 받지 않은 편집으로 남는다 — 복구 사본에 들어간다(설계 §13.1 ‘거부의 뜻’ 2)
    expect(a.recoveryCopy().keys).toEqual(['cyclic']);
    // 뒤따르는 쓰기 · 바뀐 것 없는 동기화가 잘못 걸리지 않는다
    a.mark('a-after');
    b.mark('b-after');
    await Promise.all([a.saved(), b.saved()]);
    expect(a.ackedKeys).toEqual(['m1', 'a-after']);
    const again = await open(doc, await api.session('park'), replica(b.doc));
    await again.saved();
    const st = await status(doc);
    expect({ stashed: st.stats?.stashed, outOfSync: st.stats?.rejected.outOfSync, pending: st.pending, hash: st.hash }).toEqual({ stashed: 0, outOfSync: 1, pending: NO_PENDING, hash: stateHash((await api.replay(doc)).ydoc) });
    expect(again.rejectNotices).toEqual([]);
  });

  test('그런 갱신에 혼자서는 반영될 수 있는 독립 편집이 함께 실려 있어도 통째로 거부한다 — 그 묶음에서 추가 저장 0행 · 다른 참가자에게 방송 0 · ACK 0', async () => {
    const doc = docName('partial-cycle-mixed');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    const mixed = handUpdate('cyclic', true);
    // 자체 확인: 그냥 적용하면 독립 편집(x)만 반영되고 서로 기대는 둘은 보류된다 — 일부만 받을 수 있는 묶음이다
    const probe = (await api.replay(doc)).ydoc;
    Y.applyUpdate(probe, mixed);
    expect(markKeys(probe).sort()).toEqual(['m1', 'x']);
    expect(probe.store.pendingStructs).not.toBeNull();

    const acksBefore = a.ackedCount;
    a.sendRaw('update', 'cyclic+x', mixed);
    // 저장 0행(rows는 m1의 1행 그대로) · 로그에 x 없음 · 저장 ACK 없음 · 서버 문서에 보류 없음
    expect(await outcome(doc, a, 'cyclic+x')).toEqual({ verdict: '거부', acked: false, serverPending: NO_PENDING, stashed: 0, rows: 1, marksInLog: ['m1'], logMatchesServer: true });
    expect({ acks: a.ackedCount - acksBefore, statusFalse: a.statusFalse, notices: a.rejectNotices }).toEqual({ acks: 0, statusFalse: 1, notices: [{ reason: 'out-of-sync', seq: 1 }] });
    expect((await status(doc)).stats?.rejected.outOfSync).toBe(1);
    // 방송 0: 그 뒤에 보낸 평소 쓰기가 b에 도착한 때에도(서버는 연결마다 차례로 보낸다) 독립 편집 x는 b에 없다
    a.mark('a-after');
    await a.saved();
    await waitFor(() => b.hasMark('a-after'), 5_000, '뒤따르는 쓰기가 다른 연결에 전달');
    expect(b.hasMark('x')).toBe(false);
    expect(markKeys(b.doc).sort()).toEqual(['a-after', 'm1']);
    // 서버가 새 접속에 주는 상태에도 x · 보류분이 없다
    const fresh = await open(doc, await api.session('park'));
    expect(markKeys(fresh.doc).sort()).toEqual(['a-after', 'm1']);
    expect(fresh.doc.store.pendingStructs).toBeNull();
    // 보낸 쪽에서는 받지 않은 편집으로 남는다 — 복구 사본에 들어간다
    expect(a.recoveryCopy().keys).toEqual(['cyclic+x']);
    const st = await status(doc);
    expect({ rows: (await api.updateRows(doc)).count, stashed: st.stats?.stashed, hash: st.hash }).toEqual({ rows: 2, stashed: 0, hash: stateHash((await api.replay(doc)).ydoc) });
  });

  test('거부가 되풀이돼도 작업용 사본은 실제 문서와 같다 — 거부한 묶음의 흔적(독립 편집 · 보류)이 남지 않아 다음 판정이 흔들리지 않는다', async () => {
    const doc = docName('partial-shadow');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    for (let i = 0; i < 3; i++) {
      a.sendRaw('update', `cyclic+x:${i}`, handUpdate('cyclic', true));
      await a.settled();
      // 거부 뒤에도 두 연결의 평소 쓰기는 반영 · 저장 · ACK된다(사본에 보류가 남아 있으면 이 쓰기부터 걸린다)
      a.mark(`a${i}`);
      b.mark(`b${i}`);
      await Promise.all([a.saved(), b.saved()]);
    }
    expect(a.rejectedKeys).toEqual(['cyclic+x:0', 'cyclic+x:1', 'cyclic+x:2']);
    expect(a.rejectNotices.map((n) => n.reason)).toEqual(['out-of-sync', 'out-of-sync', 'out-of-sync']);
    expect(a.ackedKeys).toEqual(['m1', 'a0', 'a1', 'a2']);
    expect(b.ackedKeys).toEqual(['b0', 'b1', 'b2']);
    const st = await status(doc);
    // 사본에 적용해 본 쓰기 메시지 = 받은 9건(접속 때의 동기화 응답 2 + m1 · a0 ~ a2 · b0 ~ b2) + 사본에서 걸린 3건.
    // 걸릴 때마다 사본을 실제 문서에서 다시 만든다. 사본이 문서와 어긋난 적은 없다(drift 0)
    expect(a.statusTrue + b.statusTrue).toBe(9);
    expect(st.stats?.shadow).toMatchObject({ trials: 12, rejected: 3, rebuilds: 3, drift: 0 });
    expect({ stashed: st.stats?.stashed, outOfSync: st.stats?.rejected.outOfSync, pending: st.pending, rows: (await api.updateRows(doc)).count }).toEqual({ stashed: 0, outOfSync: 3, pending: NO_PENDING, rows: 7 });
    // 사본 = 실제 문서 = 갱신 로그 재생(x는 어디에도 없다)
    expect(st.shadowHash).toBe(st.hash);
    expect(st.hash).toBe(stateHash((await api.replay(doc)).ydoc));
    expect(markKeys((await api.replay(doc)).ydoc)).not.toContain('x');
  });

  test('대조군: 같은 모양의 손 인코딩 묶음이라도 의존이 한 방향이면(서로 기대지 않으면) 통째로 반영 · 저장 · ACK · 방송된다', async () => {
    const doc = docName('partial-chain');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    const chain = handUpdate('chain', true);
    // 기대는 쪽(1002)이 기댈 대상(1001)보다 먼저 실려 있고, 의존은 묶음 안에만 있다(서버는 1001 · 1002 · 1003을 모른다)
    expect(shapeOf(chain)).toEqual([
      [1003, 0, null],
      [1002, 0, 1001],
      [1001, 0, null],
    ]);

    a.sendRaw('update', 'chain+x', chain);
    expect(await outcome(doc, a, 'chain+x')).toEqual({ verdict: '반영', acked: true, serverPending: NO_PENDING, stashed: 0, rows: 2, marksInLog: ['m1', 'x', 'y'], logMatchesServer: true });
    expect(a.rejectNotices).toEqual([]);
    await waitFor(() => b.hasMark('x') && b.hasMark('y'), 5_000, '묶음이 다른 연결에 전달');
  });

  test('대조군: 작성자가 섞인 묶음이라도 의존이 묶음 안이나 서버에 다 있으면 통째로 반영 · 저장 · ACK된다', async () => {
    const doc = docName('partial-ok');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    // 탭1이 k = 1, 탭2가 그 위에 k = 2(탭1의 편집에 기댄다) — 둘을 한 묶음으로, 의존 순서를 뒤집어 넣는다
    const tab1 = replica(a.doc);
    const [u1] = capture(tab1, () => tab1.getMap('marks').set('k', 1));
    const tab2 = replica(tab1);
    const [u2] = capture(tab2, () => tab2.getMap('marks').set('k', 2));
    const bundle = Y.mergeUpdates([u2, u1]);
    expect(new Set(Y.decodeUpdate(bundle).structs.map((s) => s.id.client)).size).toBe(2);

    a.sendRaw('update', 'bundle', bundle);
    expect(await outcome(doc, a, 'bundle')).toEqual({ verdict: '반영', acked: true, serverPending: NO_PENDING, stashed: 0, rows: 2, marksInLog: ['k', 'm1'], logMatchesServer: true });
    expect((await api.replay(doc)).ydoc.getMap('marks').get('k')).toBe(2);
    await waitFor(() => b.doc.getMap('marks').get('k') === 2, 5_000, '묶음이 다른 연결에 전달');
  });
});
