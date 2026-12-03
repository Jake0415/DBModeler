// 내구 저장 · 저장 ACK · 체크포인트 · 고정(확정 신청) — 설계 §13.1.
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import * as Y from 'yjs';
import { SpikeClient, sleep, waitFor, waitForAsync } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { SCHEMA } from '../src/env.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { markKeys, stateHash } from '../src/model.ts';
import type { ErrorBody, PinBody, StatusBody } from '../src/protocol.ts';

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
async function pin(doc: string, key: string): Promise<PinBody> {
  const r = await server.rpc<PinBody>('POST', '/pin', { doc, key });
  expect(r.status, `pin RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}

beforeAll(async () => {
  pool = makePool(3);
  api = new Api(pool);
  server = await startServer({ checkpointEvery: 50 });
});
afterEach(() => {
  for (const c of clients.splice(0)) c.destroy();
});
afterAll(async () => {
  await server?.kill();
  await pool?.end();
});

describe('내구 저장 · 저장 ACK', () => {
  test('갱신은 빈 칸 없는 증가 순번으로 저장되고, 클라이언트는 내구 저장된 순번을 ACK로 받는다', async () => {
    const doc = docName('ack');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    for (let j = 0; j < 20; j++) a.mark(`a:${j}`);
    for (let j = 0; j < 10; j++) b.mark(`b:${j}`);
    await Promise.all([a.saved(), b.saved()]);

    expect(a.acceptedKeys).toHaveLength(20);
    expect(b.acceptedKeys).toHaveLength(10);
    expect(a.ackedKeys).toHaveLength(20);
    expect(b.ackedKeys).toHaveLength(10);
    expect(await api.updateRows(doc)).toEqual({ count: 30, minSeq: 1, maxSeq: 30, gaps: 0 });
    // ACK로 받은 순번은 실제 저장된 순번을 넘지 않고, 마지막 ACK는 마지막 순번이다
    expect(Math.max(a.ackedSeq, b.ackedSeq)).toBe(30);
    const st = await status(doc);
    expect(st.durableSeq).toBe(30);
    expect(st.stats?.stored).toBe(30);
    // 갱신 로그만 재생한 상태 = 서버 문서 = 두 클라이언트 문서
    const replay = await api.replay(doc);
    expect(stateHash(replay.ydoc)).toBe(st.hash);
    await waitFor(() => a.hash() === st.hash && b.hash() === st.hash, 5_000, '두 클라이언트 수렴');
  });

  test('주기 체크포인트의 상태는 정확히 그 순번까지의 갱신을 재생한 상태와 같다', async () => {
    const doc = docName('checkpoint');
    const a = await open(doc, await api.editor('kim', doc));
    for (let round = 0; round < 3; round++) {
      for (let j = 0; j < 60; j++) a.mark(`r${round}:${j}`);
      await a.saved();
      await sleep(50); // 조용해진 틈에 체크포인트가 찍힌다
    }
    const cps = await pool.query(`SELECT seq, kind, state, schema_ver FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 ORDER BY seq`, [doc]);
    expect(cps.rows.length).toBeGreaterThanOrEqual(1);
    for (const cp of cps.rows) {
      expect(cp.kind).toBe('periodic');
      expect(cp.seq).toBeGreaterThanOrEqual(50);
      const fromCheckpoint = new Y.Doc();
      Y.applyUpdate(fromCheckpoint, cp.state);
      const fromLog = await api.replay(doc, cp.seq);
      expect(stateHash(fromCheckpoint)).toBe(stateHash(fromLog.ydoc));
      expect(markKeys(fromCheckpoint)).toHaveLength(cp.seq);
    }
    // 체크포인트 뒤에도 갱신은 지우지 않는다(버전 확정까지 보관 — §13.1)
    expect((await api.updateRows(doc)).count).toBe(180);
  });
});

describe('쓰기 주인은 하나(§13.1)', () => {
  test('쓰기 주인이 둘이면 두 번째 프로세스의 저장은 순번 충돌로 멈춘다 — 저장 ACK가 나가지 않고 로그는 상하지 않는다', async () => {
    const doc = docName('two-owners');
    const second = await startServer();
    try {
      const a = await open(doc, await api.editor('kim', doc)); // 첫 프로세스에 붙은 편집자
      const b = await SpikeClient.open({ url: second.wsUrl, doc, token: await api.editor('park', doc) }); // 두 번째 프로세스
      clients.push(b);
      a.mark('owner-1');
      await a.saved();
      expect(a.ackedSeq).toBe(1);

      // 두 번째 프로세스는 자기 메모리 문서에는 반영하지만(SyncStatus), 같은 순번을 쓰려다 PK(doc, seq)에 막힌다
      b.mark('owner-2');
      await b.settled();
      expect(b.acceptedKeys).toEqual(['owner-2']);
      await sleep(700); // 다시 시도해도 계속 막힌다
      expect(b.ackedKeys).toEqual([]);
      expect(b.unackedCount).toBe(1); // 화면에서는 계속 '저장 중'
      expect(await api.updateRows(doc)).toEqual({ count: 1, minSeq: 1, maxSeq: 1, gaps: 0 });
      expect(markKeys((await api.replay(doc)).ydoc)).toEqual(['owner-1']);
      // 대기 갱신을 저장하지 못하므로 그 프로세스에서는 고정도 실패하고 풀린다
      const p = await second.rpc<ErrorBody>('POST', '/pin', { doc, key: 'submit-1' });
      expect(p.status).toBe(500);
      expect(p.body.released).toBe(true);
      expect((await api.docState(doc))?.status).toBe('edit');
    } finally {
      await second.kill();
    }
  });
});

describe('고정(확정 신청) — 고정 → 순번 · 해시 → 실패 시 해제', () => {
  test('고정은 고정 순번 · 상태 해시를 돌려주고 DB에 남는다. 같은 멱등 키는 같은 결과, 다른 키는 409', async () => {
    const doc = docName('pin');
    const a = await open(doc, await api.editor('kim', doc));
    for (let j = 0; j < 3; j++) a.mark(`m${j}`);
    await a.settled();

    const p1 = await pin(doc, 'submit-1');
    expect(p1.replay).toBe(false);
    expect(p1.seq).toBe(3);
    expect(p1.hash).toMatch(/^[0-9a-f]{64}$/);
    // 해시는 반영된 내용만 본다 — 그래서 고정은 문서에 보류(pending)가 없을 때만 성립하고, 응답이 그것을 밝힌다
    expect(p1.pending).toEqual({ structs: 0, ds: 0 });
    // 고정 응답 시점에 대기 중이던 갱신은 모두 내구 저장돼 있다
    expect(await api.updateRows(doc)).toEqual({ count: 3, minSeq: 1, maxSeq: 3, gaps: 0 });
    expect(stateHash((await api.replay(doc, p1.seq)).ydoc)).toBe(p1.hash);
    expect(await api.docState(doc)).toEqual({ status: 'pinned', pin_seq: 3, pin_hash: p1.hash, pin_key: 'submit-1' });
    const submit = await pool.query(`SELECT state FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 AND kind = 'submit' AND seq = 3`, [doc]);
    expect(submit.rowCount).toBe(1);
    await waitFor(() => a.state?.status === 'pinned', 5_000, '고정 알림');
    expect(a.state).toEqual({ status: 'pinned', pinSeq: 3, pinHash: p1.hash });

    const p2 = await pin(doc, 'submit-1');
    expect(p2).toMatchObject({ seq: 3, hash: p1.hash, replay: true });
    const other = await server.rpc<ErrorBody>('POST', '/pin', { doc, key: 'submit-2' });
    expect(other.status).toBe(409);
  });

  test('접속이 없는 문서도 고정된다(문서를 적재해 해시를 계산)', async () => {
    const doc = docName('pin-idle');
    const seed = await api.seedDoc(doc, 20);
    const p = await pin(doc, 'submit-1');
    expect(p.seq).toBe(0);
    expect(p.hash).toBe(seed.hash);
    expect((await api.docState(doc))?.status).toBe('pinned');
  });

  test('해제하면 편집이 재개되고 순번이 이어진다. 거부된 편집 위에 쌓은 갱신은 out-of-sync로 거부된다', async () => {
    const doc = docName('release');
    const tokenA = await api.editor('kim', doc);
    const a = await open(doc, tokenA);
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    await pin(doc, 'submit-1');
    a.mark('rejected-during-pin');
    await a.settled();
    expect(a.rejectedKeys).toEqual(['rejected-during-pin']);

    const rel = await server.rpc<{ released: boolean }>('POST', '/release', { doc, key: 'submit-1' });
    expect(rel.status, JSON.stringify(rel.body)).toBe(200);
    expect(rel.body.released).toBe(true);
    await waitFor(() => a.state?.status === 'edit' && b.state?.status === 'edit', 5_000, '해제 알림');
    expect(await api.docState(doc)).toEqual({ status: 'edit', pin_seq: null, pin_hash: null, pin_key: null });

    // 거부된 편집이 없는 클라이언트는 그대로 이어서 쓴다 — 순번은 고정 순번 다음부터
    b.mark('b-after-release');
    await b.saved();
    expect(b.ackedKeys).toEqual(['b-after-release']);
    expect(b.ackedSeq).toBe(2);
    // 서버가 받지 않은 편집을 가진 문서로 계속 쓰면: 조용히 사라지지 않고 거부로 알려진다(저장 ACK도 오지 않는다)
    a.mark('on-top-of-rejected');
    await a.settled();
    expect(a.rejectedKeys).toEqual(['rejected-during-pin', 'on-top-of-rejected']);
    expect(a.rejectNotices.map((n) => n.reason)).toEqual(['pinned', 'out-of-sync']);
    expect(a.ackedKeys).toEqual(['m1']);
    // 문서를 새로 받으면(거부된 편집은 복구 사본 몫) 다시 쓴다
    const a2 = await open(doc, tokenA);
    a2.mark('a-fresh');
    await a2.saved();
    expect(a2.ackedSeq).toBe(3);

    const st = await status(doc);
    expect(st.status).toBe('edit');
    expect(st.stats?.stashed).toBe(0);
    expect(st.stats?.leakedWrites).toBe(0);
    const replay = await api.replay(doc);
    expect(markKeys(replay.ydoc).sort()).toEqual(['a-fresh', 'b-after-release', 'm1']);
    expect(stateHash(replay.ydoc)).toBe(st.hash);
    // 해제는 멱등
    const again = await server.rpc<{ released: boolean }>('POST', '/release', { doc, key: 'submit-1' });
    expect(again.status).toBe(200);
    expect(again.body.released).toBe(false);
  });

  test('거부 편집이 있는 참가자의 연결 교체: 복구 사본을 보관한 뒤 편집하던 연결을 닫고 서버본을 새로 받는다 — 서버가 본 그 참가자의 연결은 새 연결 하나(연결 id로 대조)이고, 해시는 그 연결이 받은 응답에서 읽는다', async () => {
    const doc = docName('pin-replace');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();
    const p = await pin(doc, 'submit-1');
    a.mark('a-rejected');
    b.mark('b-rejected');
    await Promise.all([a.settled(), b.settled()]);
    expect([a.rejectedKeys, b.rejectedKeys]).toEqual([['a-rejected'], ['b-rejected']]);
    /** 서버가 본 그 사용자의 연결 id들 */
    const idsOf = async (user: string): Promise<string[]> => (await status(doc)).connectionList.filter((c) => c.userId === user).map((c) => c.id);
    // 서버는 연결마다 id를 붙여 그 연결에 알려 준다 — 상태 RPC에 같은 id로 보인다
    expect([typeof a.connId, typeof b.connId]).toEqual(['string', 'string']);
    expect([await idsOf('kim'), await idsOf('park')]).toEqual([[a.connId], [b.connId]]);

    // a: 복구 사본을 보관하고 → 편집하던 연결을 닫고 → 같은 세션으로 서버본을 새로 받는다
    const copy = a.recoveryCopy();
    const a2 = await a.replace();
    clients.push(a2);
    expect(copy.keys).toEqual(['a-rejected']);
    expect(typeof a2.connId).toBe('string');
    expect(a2.connId).not.toBe(a.connId);
    await waitForAsync(async () => !(await idsOf('kim')).includes(a.connId as string), 5_000, '닫은 연결이 서버에서 빠짐');
    // 서버가 본 kim의 연결은 새 연결 하나 — 수가 아니라 그 연결의 id로 본다
    expect(await idsOf('kim')).toEqual([a2.connId]);
    // 그 연결로 물어 그 연결로 받은 응답: 같은 연결 id · 서버 문서 해시 = 고정 해시. 그 연결의 문서도 고정 상태다(거부 편집 없음)
    const reply = await a2.probe();
    expect({ conn: reply.conn, userId: reply.userId, status: reply.status, seq: reply.seq, hash: reply.hash, local: a2.hash(), hasRejected: a2.hasMark('a-rejected') }).toEqual({
      conn: a2.connId,
      userId: 'kim',
      status: 'pinned',
      seq: p.seq,
      hash: p.hash,
      local: p.hash,
      hasRejected: false,
    });
    // 닫은 옛 연결로는 물을 수 없다(응답 없음)
    await expect(a.probe(300)).rejects.toThrow(/탐침 응답/);

    // 변형 1(닫지 않고 새로 열기): 서버에는 b의 옛 연결과 새 연결이 둘 다 있다 — '교체'가 아니다
    const b2 = await b.reopen();
    clients.push(b2);
    expect((await idsOf('park')).sort()).toEqual([b.connId as string, b2.connId as string].sort());
    expect({ hash: b2.hash(), oldHasRejected: b.hasMark('b-rejected'), oldHash: b.hash() === p.hash }).toEqual({ hash: p.hash, oldHasRejected: true, oldHash: false });

    // 변형 2(옛 연결은 남고, 새 연결은 서버본을 받은 직후 끊김): 서버가 본 park의 연결은 **하나**이고 끊긴 새 연결의 문서 해시도 고정 해시와 같다 —
    // 수와 해시만 보면 '교체됨'으로 보인다. 그 하나가 새 연결이 아니라는 것은 연결 id로만, 새 연결이 죽었다는 것은 그 연결의 응답(없음)으로만 드러난다
    b2.destroy();
    await waitForAsync(async () => (await idsOf('park')).length === 1, 5_000, '끊은 새 연결이 서버에서 빠짐');
    const st = await status(doc);
    expect({ count: st.connectionsByUser.park, ids: await idsOf('park'), deadDocHash: b2.hash() === p.hash }).toEqual({ count: 1, ids: [b.connId], deadDocHash: true });
    expect(await idsOf('park')).not.toContain(b2.connId);
    await expect(b2.probe(300)).rejects.toThrow(/탐침 응답/);
    // 살아 있는 옛 연결은 자기 id로 답한다 — 그 연결의 문서에는 거부 편집이 그대로 있다
    expect((await b.probe()).conn).toBe(b.connId);
    expect(b.hasMark('b-rejected')).toBe(true);
  });

  test('해제 뒤 같은 문서로 재접속하면 동기화가 막혔던 편집을 다시 보내 반영된다(클라이언트 정책의 근거)', async () => {
    const doc = docName('release-resync');
    const token = await api.editor('kim', doc);
    const a = await open(doc, token);
    a.mark('m1');
    await a.saved();
    await pin(doc, 'submit-1');
    a.mark('held-during-pin');
    await a.settled();
    expect(a.rejectedKeys).toEqual(['held-during-pin']);
    expect((await server.rpc('POST', '/release', { doc, key: 'submit-1' })).status).toBe(200);

    const sameDoc = new Y.Doc();
    Y.applyUpdate(sameDoc, Y.encodeStateAsUpdate(a.doc));
    const c = await open(doc, token, sameDoc);
    await c.saved();
    const replay = await api.replay(doc);
    expect(markKeys(replay.ydoc).sort()).toEqual(['held-during-pin', 'm1']);
    expect((await api.updateRows(doc)).maxSeq).toBe(2);
  });

  test('고정 커밋이 실패하면(DB 잠금) 고정이 풀리고 편집이 재개된다. 시도 중의 쓰기는 거부된다', async () => {
    const doc = docName('pin-fail');
    const a = await open(doc, await api.editor('kim', doc));
    const b = await open(doc, await api.editor('park', doc));
    a.mark('m1');
    await a.saved();

    // 다른 트랜잭션이 버전 상태 행을 잡고 있다 → collab의 고정 커밋이 lock_timeout으로 실패한다
    const lock = await pool.connect();
    try {
      await lock.query('BEGIN');
      await lock.query(`SELECT 1 FROM ${SCHEMA}.doc_state WHERE doc = $1 FOR UPDATE`, [doc]);
      const attempt = server.rpc<ErrorBody>('POST', '/pin', { doc, key: 'submit-1' });
      await sleep(300);
      a.mark('during-attempt');
      await a.settled();
      expect(a.rejectedKeys).toEqual(['during-attempt']);
      const r = await attempt;
      expect(r.status).toBe(500);
      expect(r.body.released).toBe(true);
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
    }
    expect(await api.docState(doc)).toEqual({ status: 'edit', pin_seq: null, pin_hash: null, pin_key: null });
    await waitFor(() => b.state?.status === 'edit', 5_000, '해제 알림');
    b.mark('after-failed-pin');
    await b.saved();
    expect(b.ackedKeys).toEqual(['after-failed-pin']);
    const st = await status(doc);
    expect(st.status).toBe('edit');
    expect(st.stats?.leakedWrites).toBe(0);
    // 시도 중의 쓰기는 서버가 pinning 상태(문 닫음 ~ DB 커밋 전)에서 처리한 것으로 따로 세어진다
    expect(st.stats?.rejected).toMatchObject({ pinned: 1, whilePinning: 1 });
    expect(markKeys((await api.replay(doc)).ydoc).sort()).toEqual(['after-failed-pin', 'm1']);
    // 풀린 뒤 다시 고정할 수 있다
    const p = await pin(doc, 'submit-2');
    expect(p.seq).toBe(2);
  });
});
