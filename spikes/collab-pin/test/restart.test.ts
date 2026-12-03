// 재시작 — 서버 프로세스를 끝내고 다시 띄운다. 고정 여부 · 문서 상태는 DB로 복구된다(설계 §13.1 ‘재시작 안전’).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import type pg from 'pg';
import { SpikeClient, sleep } from '../src/client.ts';
import { makePool } from '../src/db.ts';
import { Api, docName, startServer } from '../src/harness.ts';
import type { ServerHandle } from '../src/harness.ts';
import { stateHash } from '../src/model.ts';
import type { PinBody, StatusBody } from '../src/protocol.ts';
import { runCrashRound } from '../src/scenario.ts';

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
    expect(st.pending).toEqual({ structs: 0, ds: 0 }); // 다시 만든 문서에 보류(pending)가 없다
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

  test('편집 도중 강제 종료 → 재시작: 저장 ACK를 받은 갱신은 하나도 잃지 않고, 종료 전에 보냈지만 저장되지 못한 편집과 오프라인 편집이 각각 모두 복구된다', async () => {
    // 종료 요청과 같은 틱에 클라이언트마다 5건을 더 보낸다 — 가는 중(또는 메모리에만 있는 채)에 서버가 죽는 편집을 만든다
    const r = await runCrashRound(api, { clients: 5, entities: 50, killAtAcked: 100, burst: 5, offlineEdits: 20 });
    console.log(
      `[재시작 · 편집 도중] 종료 전 전송 ${r.sentBeforeKill}(ACK ${r.ackedBeforeKill} · 미확인 ${r.unackedAtKill}) · 종료 직후 로그 ${r.durableAfterCrash}(ACK 받은 것 손실 ${r.ackedLost} · ACK 없이 저장 ${r.durableButUnacked})` +
        ` · 종료 전 미저장 ${r.notDurableAtCrash} → 복구 ${r.recoveredPreKill} · 오프라인 ${r.offlineWritten} → 복구 ${r.recoveredOffline} · 기동 ${r.bootMs.toFixed(0)}ms · 적재 ${r.loadMs.toFixed(1)}ms · 재동기화 ${r.resyncMs.toFixed(0)}ms`,
    );
    expect(r.violations).toEqual([]);
    // ── 종료 요청 직전: 편집이 흐르는 도중이었다(보냈지만 ACK를 못 받은 것이 있다)
    expect(r.ackedBeforeKill).toBeGreaterThanOrEqual(100);
    expect(r.unackedAtKill).toBe(r.sentBeforeKill - r.ackedBeforeKill);
    expect(r.unackedAtKill).toBeGreaterThanOrEqual(1);
    // ── 종료 직후의 DB: ACK 받은 갱신 손실 0 · 순번 빈 칸 0
    expect(r.ackedLost).toBe(0);
    expect(r.seqGapsAfterCrash).toBe(0);
    expect(r.durableAfterCrash + r.notDurableAtCrash).toBe(r.sentBeforeKill);
    // ── 종료 전에 보냈는데 종료 직후 DB에 없던 편집: 실제로 있었고(1건 이상), 재접속 뒤 전부 DB에 들어왔다 — 오프라인 편집과 따로 센다
    expect(r.notDurableAtCrash).toBeGreaterThanOrEqual(1);
    expect(r.recoveredPreKill).toBe(r.notDurableAtCrash);
    // ── 서버가 죽어 있는 동안의 편집: 그동안 선에 실린 프레임 0 · 재시작 뒤 전부 DB에 들어왔다
    expect(r.offlineWritten).toBe(5 * 20);
    expect(r.offlineFramesBeforeRestart).toBe(0);
    expect(r.recoveredOffline).toBe(r.offlineWritten);
    // ── 최종: 종료 전 전송분 + 오프라인분이 빠짐 · 군더더기 없이 로그에 있고, 모든 클라이언트 · 서버 · 로그 재생이 같은 상태다
    expect(r.finalMarks).toBe(r.sentBeforeKill + r.offlineWritten);
    expect(r.unexpectedMarks).toBe(0);
    expect(r.seqGapsFinal).toBe(0);
    expect(r.clientsMatchingServer).toBe(5);
    expect(r.replayHashEqual).toBe(true);
    // 재시작한 서버의 작업용 사본(적재 때 만들고, 재접속 동기화 묶음을 먼저 적용해 본 사본)도 같은 상태다
    expect(r.shadowHashEqual).toBe(true);
    expect(r.serverShadowDrift).toBe(0);
    expect(r.serverLeakedWrites).toBe(0);
    expect(r.serverPending).toBe(0);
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
