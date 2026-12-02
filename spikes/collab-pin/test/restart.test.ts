// 재시작 — 서버 프로세스를 끝내고 다시 띄운다. 고정 여부 · 문서 상태는 DB로 복구된다(설계 §13.1 ‘재시작 안전’).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import { SpikeClient, sleep, waitFor, waitForAsync } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { markKeys, stateHash } from '../src/model.ts';
import type { PinBody, StatusBody } from '../src/protocol.ts';

let pool: pg.Pool;
let api: Api;
const servers: ServerHandle[] = [];
const clients: SpikeClient[] = [];

async function boot(env: Parameters<typeof startServer>[0] = {}): Promise<ServerHandle> {
  const s = await startServer(env);
  servers.push(s);
  return s;
}
async function open(on: ServerHandle, doc: string, token: string): Promise<SpikeClient> {
  const c = await SpikeClient.open({ url: on.wsUrl, doc, token });
  clients.push(c);
  return c;
}
async function status(on: ServerHandle, doc: string): Promise<StatusBody> {
  const r = await on.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  expect(r.status, `status RPC: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}

beforeAll(() => {
  pool = makePool(3);
  api = new Api(pool);
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.destroy();
  for (const s of servers.splice(0)) await s.kill();
});
afterAll(async () => {
  await pool?.end();
});

describe('재시작 복구', () => {
  test('고정한 뒤 강제 종료 → 재시작: 고정 상태 · 순번 · 해시가 같고 쓰기는 여전히 거부된다', async () => {
    const doc = docName('restart-pinned');
    await api.seedDoc(doc, 300);
    const tokens = [await api.editor('kim', doc), await api.editor('park', doc), await api.editor('lee', doc)];
    const s1 = await boot({ checkpointEvery: 50 });
    const cs = await Promise.all(tokens.map((t) => open(s1, doc, t)));
    cs.forEach((c, i) => {
      for (let j = 0; j < 60; j++) c.mark(`c${i}:${j}`);
    });
    await Promise.all(cs.map((c) => c.saved()));
    const pinned = await s1.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' });
    expect(pinned.status, JSON.stringify(pinned.body)).toBe(200);
    expect(pinned.body.seq).toBe(180);
    await s1.kill();

    const s2 = await boot({ checkpointEvery: 50 });
    const st = await status(s2, doc);
    expect(st.status).toBe('pinned');
    expect(st.pinSeq).toBe(180);
    expect(st.pinHash).toBe(pinned.body.hash);
    expect(st.pinKey).toBe('submit-1');
    expect(st.lastSeq).toBe(180);
    expect(st.hash).toBe(pinned.body.hash); // 체크포인트 + 재생으로 다시 만든 문서가 고정 해시와 같다
    console.log(`[재시작 · 고정] 기동 ${s2.bootMs.toFixed(0)}ms · 문서 적재 ${st.load?.ms.toFixed(1)}ms(체크포인트 순번 ${st.load?.checkpointSeq} + 재생 ${st.load?.replayed}건)`);

    // 재시작 뒤에도 편집 권한 연결이 읽기 전용이고 쓰기가 거부된다
    const c = await open(s2, doc, tokens[0]);
    expect(c.scope).toBe('readonly');
    expect(c.hash()).toBe(pinned.body.hash);
    c.mark('after-restart');
    await c.settled();
    expect(c.rejectedKeys).toEqual(['after-restart']);
    expect(c.rejectNotices.map((n) => n.reason)).toEqual(['pinned']);
    expect(await api.rowsAfter(doc, 180)).toBe(0);
    // 응답을 못 받은 API가 같은 멱등 키로 다시 요청하면 같은 결과를 받는다
    const again = await s2.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ seq: 180, hash: pinned.body.hash, replay: true });
    // DB에서 복구된 고정도 해제하면 편집이 재개된다
    expect((await s2.rpc('POST', '/release', { doc, key: 'submit-1' })).status).toBe(200);
    const d = await open(s2, doc, tokens[1]);
    expect(d.scope).toBe('read-write');
    d.mark('after-release');
    await d.saved();
    expect(d.ackedSeq).toBe(181);
  });

  test('편집 도중 강제 종료 → 재시작: 저장 ACK를 받은 갱신은 하나도 잃지 않고, 재접속 동기화로 모두 수렴한다', async () => {
    const doc = docName('restart-crash');
    const N = 5;
    const KILL_AT_ACKED = 100; // 저장 ACK가 이만큼 쌓이면 서버를 죽인다 — 그때도 편집은 계속 흐르고 있다
    const OFFLINE_EDITS = 20; // 서버가 죽어 있는 동안 클라이언트마다 더 하는 편집
    await api.seedDoc(doc, 50);
    const tokens: string[] = [];
    for (let i = 0; i < N; i++) tokens.push(await api.editor(`user${i}`, doc));
    const s1 = await boot();
    const cs = await Promise.all(tokens.map((t) => open(s1, doc, t)));

    let written = 0;
    let dead = false;
    let killed: Promise<void> | null = null;
    let ackedAtKill: string[] = [];
    const writers = cs.map(async (c, i) => {
      let j = 0;
      const write = () => {
        c.mark(`c${i}:${j++}`);
        written++;
      };
      while (!dead) {
        write();
        if (killed === null && cs.reduce((s, x) => s + x.ackedKeys.length, 0) >= KILL_AT_ACKED) {
          killed = s1.kill().then(() => {
            // 서버가 죽은 시점까지 ACK로 확인된 표식 — 이것들은 반드시 DB에 있어야 한다
            ackedAtKill = cs.flatMap((x) => x.ackedKeys);
            dead = true;
          });
        }
        await sleep(1);
        if (j > 5_000) throw new Error('ACK가 쌓이지 않는다');
      }
      for (let k = 0; k < OFFLINE_EDITS; k++) write();
    });
    await Promise.all(writers);
    await killed;
    expect(ackedAtKill.length).toBeGreaterThanOrEqual(KILL_AT_ACKED);
    expect(ackedAtKill.length).toBeLessThan(written); // 편집이 흐르는 도중에 죽었다(ACK 못 받은 편집이 있다)

    // 죽은 직후의 DB: ACK 받은 갱신 손실 0 · 순번 빈 칸 0
    const afterCrash = await api.replay(doc);
    const durable = new Set(markKeys(afterCrash.ydoc));
    expect(ackedAtKill.filter((k) => !durable.has(k))).toEqual([]);
    expect((await api.updateRows(doc)).gaps).toBe(0);

    // 같은 포트로 다시 띄운다 → provider가 다시 붙고 동기화가 서버에 없는 편집을 채운다
    const s2 = await boot({ wsPort: s1.wsPort });
    await waitFor(() => cs.every((c) => c.socketCloses >= 1 && c.synced), 20_000, '재접속 · 동기화');
    await Promise.all(cs.map((c) => c.saved(20_000)));
    let st = await status(s2, doc);
    await waitForAsync(
      async () => {
        st = await status(s2, doc);
        return cs.every((c) => c.hash() === st.hash);
      },
      10_000,
      '모든 클라이언트 · 서버 수렴',
    );
    expect(new Set(cs.map((c) => c.hash()))).toEqual(new Set([st.hash]));
    const final = await api.replay(doc);
    expect(markKeys(final.ydoc)).toHaveLength(written); // 쓴 편집이 모두 있다(ACK 전에 끊긴 것 · 서버가 죽어 있던 동안의 것 포함)
    expect(stateHash(final.ydoc)).toBe(st.hash);
    expect(st.stats?.leakedWrites).toBe(0);
    console.log(`[재시작 · 편집 도중] ACK 받은 ${ackedAtKill.length}건 손실 0 · 재시작 뒤 전체 ${written}건 수렴 · 기동 ${s2.bootMs.toFixed(0)}ms · 적재 ${st.load?.ms.toFixed(1)}ms`);
  });

  test('정상 종료 → 재시작: 체크포인트 + 그 뒤 갱신 재생으로 같은 상태가 된다', async () => {
    const doc = docName('restart-clean');
    await api.seedDoc(doc, 300);
    const s1 = await boot({ checkpointEvery: 100 });
    const a = await open(s1, doc, await api.editor('kim', doc));
    const b = await open(s1, doc, await api.editor('park', doc));
    for (let round = 0; round < 3; round++) {
      for (let j = 0; j < 50; j++) {
        a.mark(`a${round}:${j}`);
        b.mark(`b${round}:${j}`);
      }
      await Promise.all([a.saved(), b.saved()]);
      await sleep(50);
    }
    // 체크포인트 뒤에 재생할 갱신을 남긴다
    for (let j = 0; j < 30; j++) a.mark(`tail:${j}`);
    await a.saved();
    const before = await status(s1, doc);
    expect(before.lastSeq).toBe(330);
    await s1.shutdown();

    const s2 = await boot({ checkpointEvery: 100 });
    const after = await status(s2, doc);
    expect(after.hash).toBe(before.hash);
    expect(after.lastSeq).toBe(330);
    expect(after.status).toBe('edit');
    expect(after.load?.checkpointSeq).toBeGreaterThanOrEqual(100);
    expect(after.load!.checkpointSeq + after.load!.replayed).toBe(330);
    expect(after.load?.replayed).toBeGreaterThan(0);
    expect(stateHash((await api.replay(doc)).ydoc)).toBe(before.hash);
    // 다시 붙은 클라이언트가 같은 상태를 받고, 순번이 이어진다
    const c = await open(s2, doc, await api.session('kim'));
    expect(c.hash()).toBe(before.hash);
    c.mark('after-restart');
    await c.saved();
    expect(c.ackedSeq).toBe(331);
    console.log(`[재시작 · 정상 종료] 기동 ${s2.bootMs.toFixed(0)}ms · 적재 ${after.load?.ms.toFixed(1)}ms(체크포인트 순번 ${after.load?.checkpointSeq} + 재생 ${after.load?.replayed}건)`);
  });
});
