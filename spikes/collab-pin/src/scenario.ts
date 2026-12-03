// 시나리오 — 시험(test/*.test.ts)은 불변식을 단언하고, 측정(src/bench.ts)은 같은 시나리오를 여러 번 돌려 숫자를 모은다.
//  · runPinRound  : 클라이언트 N명이 갱신 M건씩 보내는 도중(또는 모두 저장된 뒤)에 고정을 건다
//  · runCrashRound: 편집이 흐르는 도중 서버를 강제 종료하고 다시 띄운다
//  · measureRevoke: 세션 회수 → 연결 끊김까지의 지연을 구간별로 잰다
//  · measureWriteLatency: 같은 문서에 쓰는 지연 — 소켓이 따로인 클라이언트들 · 한 소켓에 실린 여러 연결(같은 틱에 겹치는 쓰기)
// 회차의 사실(Facts)은 여기서 모으고, 어긋남 판정은 src/verify.ts(순수 함수)가 한다.
import * as Y from 'yjs';
import { SpikeClient, sleep, waitFor, waitForAsync } from './client.ts';
import { SCHEMA } from './env.ts';
import { docName, startServer } from './harness.ts';
import type { Api, ServerHandle } from './harness.ts';
import { markKeys, stateHash } from './model.ts';
import { MuxSocket } from './mux.ts';
import type { MuxSession } from './mux.ts';
import type { DocStats, PinBody, StatusBody } from './protocol.ts';
import { checkCrashRound, checkPinRound, dist } from './verify.ts';
import type { CrashFacts, Dist, PinFacts } from './verify.ts';

export { percentile } from './verify.ts';

export interface PinRoundOptions {
  clients: number;
  updates: number;
  entities: number;
  /** 전체 갱신의 이 비율을 보냈을 때 고정을 요청한다(0 ~ 0.9). 'after' = 모두 저장된 뒤 고정 */
  pinAt: number | 'after';
  /**
   * 클라이언트 하나가 갱신을 보내려는 간격(ms). 기본 2ms — 5명이면 전체 초당 2,500건, 10명이면 5,000건을 **보내려는** 속도다.
   * 실제로 보낸 속도는 회차마다 잰다(pacedSends ÷ pacedSendMs).
   */
  paceMs?: number;
}

/** 편집 도중 고정에서, 클라이언트마다 마지막 이 비율은 고정 응답을 받은 뒤에 보낸다 — 반드시 거부돼야 하는 몫 */
const TAIL = 0.1;

export interface PinRound extends PinFacts {
  /** 이 회차의 검산 결과(src/verify.ts checkPinRound) — 비어 있어야 한다 */
  violations: string[];
}

/** 프레임이 선에 실린 순간의 구간: 고정 요청 전 · 요청 뒤 응답 대기 중 · 응답을 받은 뒤 */
type Phase = 'before' | 'during' | 'after';

const tick = () => new Promise<void>((r) => setImmediate(r));

function editAttr(d: Y.Doc, i: number, j: number, entities: number): void {
  if (entities === 0) return;
  const e = d.getMap('entities').get(`e${(i * 37 + j) % entities}`) as Y.Map<unknown> | undefined;
  const attrs = e?.get('attrs') as Y.Array<Y.Map<unknown>> | undefined;
  if (!attrs) return;
  attrs.get(j % attrs.length).set('name', `c${i}u${j}`);
}

async function statusOf(server: ServerHandle, doc: string, query = ''): Promise<StatusBody> {
  const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}${query}`);
  if (r.status !== 200) throw new Error(`status RPC ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

export async function runPinRound(server: ServerHandle, api: Api, o: PinRoundOptions): Promise<PinRound> {
  const doc = docName('conc');
  if (o.entities > 0) await api.seedDoc(doc, o.entities);
  const tokens: string[] = [];
  for (let i = 0; i < o.clients; i++) tokens.push(await api.editor(`user${i}`, doc));
  const clients = await Promise.all(tokens.map((token) => SpikeClient.open({ url: server.wsUrl, doc, token })));
  /** 서버본을 다시 받은 참가자 문서 · 보조 연결 — 끝에 닫는다 */
  const extra: SpikeClient[] = [];
  try {
    const baseSeq = (await statusOf(server, doc)).lastSeq;

    // 선에 실리는 프레임마다 그 순간의 구간을 붙인다(예정이 아니라 실제로 실린 때)
    let phase: Phase = 'before';
    for (const c of clients) c.wireTag = () => phase;

    type Pinned = { status: number; body: PinBody; ms: number };
    const midFlight = o.pinAt !== 'after';
    const total = o.clients * o.updates;
    const tail = midFlight ? Math.max(1, Math.floor(o.updates * TAIL)) : 0;
    const threshold = midFlight ? Math.max(1, Math.floor(total * (o.pinAt as number))) : Infinity;
    const paceMs = o.paceMs ?? 2;
    let sent = 0;
    /** 일정 속도로 보낸 몫의 첫 · 마지막 전송 시각 — 실제 전송률을 낸다(보내려던 속도와 다를 수 있다) */
    const paced = { sends: 0, first: 0, last: 0 };
    /** 지금 일정 속도로 보내고 있는 클라이언트 수 · 고정 응답을 받은 순간의 그 값 */
    const pacing = { now: 0, atPinResponse: 0 };
    const pin: { request: Promise<Pinned> | null } = { request: null };
    const firePin = (): Promise<Pinned> => {
      phase = 'during'; // 이 뒤로 선에 실리는 프레임은 '응답 대기 중' — 고정과 겨룬다
      const t0 = performance.now();
      pin.request = server.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' }).then((r) => {
        phase = 'after'; // 응답을 받았다 — 이 뒤로 보내는 것은 전부 거부돼야 한다
        pacing.atPinResponse = pacing.now;
        return { ...r, ms: performance.now() - t0 };
      });
      return pin.request;
    };
    const start = performance.now();
    await Promise.all(
      clients.map(async (c, i) => {
        let next = 0;
        const send = () => {
          const j = next++;
          c.mark(`c${i}:${j}`, (d) => editAttr(d, i, j, o.entities));
          sent++;
        };
        // 일정한 속도로, 클라이언트마다 조금씩 어긋나게 보낸다 — 전체로는 고르게 흐르고, 고정 요청은 그 한가운데에 들어간다.
        // 요청 뒤에도 같은 속도로 계속 보내므로 응답을 기다리는 동안 선에 실리는 프레임이 생긴다(경쟁 구간).
        // 예정한 몫을 다 보냈는데 아직 응답이 없으면 응답이 올 때까지 같은 속도로 더 보낸다(최대 updates건 더) —
        // 고정 구간이 끝날 때까지 쓰기가 끊기지 않게. 그래서 보낸 수는 clients × updates보다 많을 수 있다.
        const quota = o.updates - tail;
        pacing.now++;
        for (let j = 0; j < quota || (midFlight && phase === 'during' && j < quota + o.updates); j++) {
          const due = start + (j + i / o.clients) * paceMs;
          do await tick();
          while (performance.now() < due);
          send();
          paced.last = performance.now();
          if (paced.sends++ === 0) paced.first = paced.last;
          if (pin.request === null && sent >= threshold) void firePin();
        }
        pacing.now--;
        if (!midFlight) return;
        // 마지막 몫은 고정 응답을 받은 뒤에 — 고정된 뒤의 쓰기는 보낸 만큼 거부돼야 한다
        await (pin.request ?? firePin());
        for (let k = 0; k < tail; k++) {
          send();
          await tick();
        }
      }),
    );
    if (!midFlight) {
      await Promise.all(clients.map((c) => c.saved(30_000)));
      void firePin();
    }
    const pinned = await (pin.request as unknown as Promise<Pinned>);
    if (pinned.status !== 200) throw new Error(`pin RPC ${pinned.status}: ${JSON.stringify(pinned.body)}`);
    const pinSeq = pinned.body.seq;
    const pinHash = pinned.body.hash;
    await Promise.all(clients.map((c) => c.saved(30_000)));

    // ── 보낸 프레임: 구간 × 판정(키 단위)
    const accepted = new Set(clients.flatMap((c) => c.acceptedKeys));
    const rejected = new Set(clients.flatMap((c) => c.rejectedKeys));
    const unknown = clients.reduce((s, c) => s + c.unknownKeys.length, 0);
    const sentKeys = clients.flatMap((c) => c.sentKeys);
    const phaseOf = new Map<string, Phase>();
    for (const c of clients) for (const [key, tag] of c.sentTags) phaseOf.set(key, tag as Phase);
    const inPhase = (keys: Iterable<string>, p: Phase): number => {
      let n = 0;
      for (const k of keys) if (phaseOf.get(k) === p) n++;
      return n;
    };
    // 문은 한 번 닫히면 이 회차 안에서 다시 열리지 않는다 — 클라이언트마다 '반영 … 반영, 거부 … 거부' 순서여야 한다
    const nonMonotoneClients = clients.filter((c) => {
      let sawReject = false;
      for (const k of c.sentKeys) {
        if (rejected.has(k)) sawReject = true;
        else if (sawReject && accepted.has(k)) return true;
      }
      return false;
    }).length;

    // ── collab과 독립인 검산: 갱신 로그만 고정 순번까지 재생한다. 행마다 어떤 표식이 들어왔는지도 본다(키 ↔ 순번)
    const log = await api.replay(doc, pinSeq);
    const marks = new Set(markKeys(log.ydoc));
    const rows = await api.updateRows(doc);
    const rowsAfterPin = await api.rowsAfter(doc, pinSeq);
    const storedUpToPin = (k: string): boolean => {
      const seq = log.markSeq.get(k);
      return seq !== undefined && seq > baseSeq && seq <= pinSeq;
    };
    const rowKeys = [...log.markSeq].filter(([, seq]) => seq > baseSeq).map(([k]) => k);
    // 거부 키가 로그 어디에든 있는가 — 고정 순번 뒤에 행이 있으면 그 행까지 읽는다
    const whole = rowsAfterPin > 0 ? await api.replay(doc) : log;
    const submit = await api.pool.query(`SELECT state FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 AND kind = 'submit' AND seq = $2`, [doc, pinSeq]);
    const submitDoc = new Y.Doc();
    if (submit.rows[0]) Y.applyUpdate(submitDoc, submit.rows[0].state);
    const st = await statusOf(server, doc, '&hash=1');

    // ── 편집 참가자 문서
    // (가) 편집하던 그 문서: 방송으로 받은 반영분 + 자기 편집 전부. 정확히 '고정 상태 + 자기가 거부당한 편집'이어야 한다
    //      — 남의 반영 편집이 하나라도 빠졌거나 남의 거부 편집이 섞여 들어왔으면 다르다.
    const copies = clients.map((c) => c.recoveryCopy());
    const pinnedState = Y.encodeStateAsUpdate(log.ydoc);
    let liveDocsExact = 0;
    let liveDocsMatchingPinBeforeRecovery = 0;
    // 방송이 다 도착할 때까지(표식 수로 본다). 끝내 맞지 않으면 그대로 비교한다 — 어긋남은 아래 해시 비교가 잡는다.
    await Promise.all(clients.map((c, i) => waitFor(() => c.doc.getMap('marks').size === marks.size + copies[i].keys.length, 5_000, '참가자 문서에 반영분이 모두 도착').catch(() => undefined)));
    for (const [i, c] of clients.entries()) {
      const copy = copies[i];
      let expected = pinHash;
      if (copy.keys.length > 0) {
        const rebuilt = new Y.Doc();
        Y.applyUpdate(rebuilt, pinnedState);
        for (const u of copy.updates) Y.applyUpdate(rebuilt, u);
        expected = rebuilt.store.pendingStructs === null && rebuilt.store.pendingDs === null ? stateHash(rebuilt) : '(복구 사본이 고정 상태 위에 다 얹히지 않는다)';
      }
      const live = c.hash();
      if (live === expected) liveDocsExact++;
      if (live === pinHash) liveDocsMatchingPinBeforeRecovery++;
    }
    // (나) 활성 연결 교체: 받지 않은 편집이 있는 참가자는 복구 사본(copies — 위에서 보관했다)을 남기고, **편집하던 연결을 닫은 뒤**
    //      같은 세션으로 서버본을 새로 받는다(replace). 거부 편집이 섞인 Yjs 문서는 그 편집을 잊을 수 없으므로 문서째 버린다
    //      (설계 §13.1 ‘거부의 뜻’ 2). 받지 않은 편집이 없는 참가자는 편집하던 연결이 그대로 활성 연결이다.
    const replacedConnectionIds: (string | null)[] = clients.map(() => null);
    const active = await Promise.all(
      clients.map(async (c, i) => {
        if (copies[i].keys.length === 0) return c;
        replacedConnectionIds[i] = c.connId;
        const again = await c.replace();
        extra.push(again);
        return again;
      }),
    );
    // 참가자의 활성 연결을 **그 연결 자체로** 확인한다 — 연결 수가 아니라 서버가 그 연결에 붙여 알려 준 id로.
    //  ① 같은 때 서버가 본 그 사용자의 연결 id들(정확히 그 활성 연결 하나여야 한다) ② 그 연결로 서버에 물어 그 연결로 받은 응답(연결 id · 서버 문서 해시).
    // 닫은 옛 연결이 서버에서 빠질 때까지 기다린 뒤 한 번 읽는다(끝내 맞지 않으면 그대로 적는다 — 검산이 잡는다). 보조 연결은 이 뒤에 연다.
    const users = clients.map((_, i) => `user${i}`);
    const idsOf = (st: StatusBody, user: string): string[] => (st.connectionList ?? []).filter((x) => x.userId === user).map((x) => x.id);
    let swapped = await statusOf(server, doc);
    await waitForAsync(
      async () => {
        swapped = await statusOf(server, doc);
        return swapped.connections === clients.length && users.every((u, i) => idsOf(swapped, u).join() === active[i].connId);
      },
      5_000,
      '참가자마다 서버 연결 하나(활성 연결의 id)',
    ).catch(() => undefined);
    const probes = await Promise.all(active.map((c) => c.probe(2_000).catch(() => null)));
    // 그 활성 연결의 문서 해시
    const activeDocHashes = active.map((c) => c.hash());
    // 보조: 편집에 참가하지 않은 새 연결(조회 권한)
    const observer = await SpikeClient.open({ url: server.wsUrl, doc, token: await api.viewer('observer', doc) });
    extra.push(observer);

    const facts: PinFacts = {
      clients: o.clients,
      updatesPerClient: o.updates,
      entities: o.entities,
      midFlight,
      sent: sentKeys.length,
      sentBeforePinRequest: inPhase(sentKeys, 'before'),
      sentDuringPin: inPhase(sentKeys, 'during'),
      sentAfterPinResponse: inPhase(sentKeys, 'after'),
      sendersActiveAtPinResponse: pacing.atPinResponse,
      accepted: accepted.size,
      rejected: rejected.size,
      unknown,
      acceptedBeforePinRequest: inPhase(accepted, 'before'),
      acceptedDuringPin: inPhase(accepted, 'during'),
      acceptedAfterPinResponse: inPhase(accepted, 'after'),
      rejectedBeforePinRequest: inPhase(rejected, 'before'),
      rejectedDuringPin: inPhase(rejected, 'during'),
      rejectedAfterPinResponse: inPhase(rejected, 'after'),
      nonMonotoneClients,
      baseSeq,
      pinSeq,
      rowsUpToPin: log.rows,
      rowsAfterPin,
      seqGaps: rows.gaps,
      acceptedNotStoredUpToPin: [...accepted].filter((k) => !storedUpToPin(k)).length,
      rejectedStored: [...rejected].filter((k) => whole.markSeq.has(k)).length,
      rowsNotAccepted: log.rowsWithoutOneMark + rowKeys.filter((k) => !accepted.has(k)).length,
      lostAccepted: [...accepted].filter((k) => !marks.has(k)).length,
      leakedRejected: [...rejected].filter((k) => marks.has(k)).length,
      marksInPinned: marks.size,
      serverRejectedPinned: st.stats?.rejected.pinned ?? -1,
      serverRejectedWhilePinning: st.stats?.rejected.whilePinning ?? -1,
      serverLeakedWrites: st.stats?.leakedWrites ?? -1,
      serverStashed: st.stats?.stashed ?? -1,
      serverPending: st.pending ? st.pending.structs + st.pending.ds : -1,
      serverShadowDrift: st.stats?.shadow.drift ?? -1,
      ackedMessages: clients.reduce((s, c) => s + c.ackedCount, 0),
      acceptedMessages: clients.reduce((s, c) => s + c.statusTrue, 0),
      maxAckedSeq: Math.max(...clients.map((c) => c.ackedSeq)),
      pinHash,
      replayHash: stateHash(log.ydoc),
      serverHash: st.hash ?? '',
      serverShadowHash: st.shadowHash ?? '',
      submitCheckpointHash: submit.rows[0] ? stateHash(submitDoc) : '',
      participants: clients.length,
      participantsWithRejected: copies.filter((c) => c.keys.length > 0).length,
      liveDocsExact,
      liveDocsMatchingPinBeforeRecovery,
      recoveryCopyKeys: copies.reduce((s, c) => s + c.keys.length, 0),
      activeConnectionIds: active.map((c) => c.connId),
      replacedConnectionIds,
      serverConnectionIdsPerParticipant: users.map((u) => idsOf(swapped, u)),
      probeConnectionIds: probes.map((p) => p?.conn ?? null),
      probeHashes: probes.map((p) => p?.hash ?? null),
      serverConnectionsAtSwap: swapped.connections,
      activeDocHashes,
      activeDocsMatchingPin: activeDocHashes.filter((h) => h === pinHash).length,
      rejectedKeysInActiveDocs: active.reduce((s, c, i) => s + copies[i].keys.filter((k) => c.hasMark(k)).length, 0),
      freshHashes: [observer.hash()],
      paceMs,
      pacedSends: paced.sends,
      pacedSendMs: paced.last - paced.first,
      pinRoundTripMs: pinned.ms,
      pinServerMs: pinned.body.ms,
      updateBytes: log.bytes,
    };
    return { ...facts, violations: checkPinRound(facts) };
  } finally {
    for (const c of [...clients, ...extra]) c.destroy();
  }
}

export interface CrashRoundOptions {
  clients: number;
  entities: number;
  /** 저장 ACK가 이만큼 쌓이면 서버를 강제 종료한다 — 그때도 편집은 계속 흐르고 있다 */
  killAtAcked: number;
  /** 종료 요청과 같은 틱에 클라이언트마다 더 보내는 편집(가는 중에 서버가 죽는다) */
  burst: number;
  /** 서버가 죽어 있는 동안 클라이언트마다 더 하는 편집 */
  offlineEdits: number;
}

export interface CrashRound extends CrashFacts {
  /** 이 회차의 검산 결과(src/verify.ts checkCrashRound) — 비어 있어야 한다 */
  violations: string[];
}

/**
 * 편집이 흐르는 도중 서버 프로세스를 강제 종료하고 같은 포트로 다시 띄운다.
 * 세 가지를 따로 센다: (1) 종료 요청 전에 선에 실렸고 저장 ACK까지 받은 편집 — 종료 직후 로그에 다 있어야 한다
 * (2) 종료 요청 전에 선에 실렸지만 종료 직후 로그에 없는 편집 — 재접속 동기화로 들어와야 한다
 * (3) 서버가 죽어 있는 동안 한 편집(선에 실린 적 없음) — 재시작 뒤 들어와야 한다.
 */
export async function runCrashRound(api: Api, o: CrashRoundOptions): Promise<CrashRound> {
  const doc = docName('crash');
  await api.seedDoc(doc, o.entities);
  const tokens: string[] = [];
  for (let i = 0; i < o.clients; i++) tokens.push(await api.editor(`user${i}`, doc));
  const servers: ServerHandle[] = [await startServer()];
  const cs = await Promise.all(tokens.map((token) => SpikeClient.open({ url: servers[0].wsUrl, doc, token })));
  try {
    const written = cs.map(() => 0);
    const write = (i: number) => cs[i].mark(`c${i}:${written[i]++}`);
    const union = (f: (c: SpikeClient) => string[]) => new Set(cs.flatMap(f));
    const kill: { requested: Promise<void> | null; sent: Set<string>; acked: Set<string> } = { requested: null, sent: new Set(), acked: new Set() };
    await Promise.all(
      cs.map(async (_, i) => {
        while (kill.requested === null) {
          write(i);
          if (cs.reduce((s, c) => s + c.ackedKeys.length, 0) >= o.killAtAcked) {
            // 종료 요청 — 한 틱 안에서: 마지막 묶음을 선에 싣고 → 그때까지의 전송 · ACK 키 집합을 보관하고 → 강제 종료한다.
            // 묶음은 가는 중이거나 서버 메모리에만 있는 채로 서버가 죽는다(= 종료 직후 로그에 없는 종료 전 전송분).
            for (let b = 0; b < o.burst; b++) for (let k = 0; k < cs.length; k++) write(k);
            kill.sent = union((c) => c.sentKeys);
            kill.acked = union((c) => c.ackedKeys);
            kill.requested = servers[0].kill();
            break;
          }
          await sleep(1);
          if (written[i] > 5_000) throw new Error('ACK가 쌓이지 않는다');
        }
      }),
    );
    await kill.requested;
    // 프로세스가 끝났고 모든 클라이언트가 끊김을 알아챘다 — 이 뒤의 편집은 선에 실리지 않는다
    await waitFor(() => cs.every((c) => c.socketCloses >= 1), 10_000, '클라이언트가 끊김을 알아챔');
    const ackedByDeath = union((c) => c.ackedKeys);

    // ── 종료 직후의 DB
    const afterCrash = await api.replay(doc);
    const durable = new Set(markKeys(afterCrash.ydoc));
    const seqGapsAfterCrash = (await api.updateRows(doc)).gaps;
    const notDurable = [...kill.sent].filter((k) => !durable.has(k));

    // ── 서버가 죽어 있는 동안의 편집
    const framesBefore = cs.reduce((s, c) => s + c.updateFrames, 0);
    const offline: string[] = [];
    cs.forEach((c, i) => {
      for (let k = 0; k < o.offlineEdits; k++) {
        const key = `c${i}:off${k}`;
        c.mark(key);
        offline.push(key);
      }
    });
    const offlineFramesBeforeRestart = cs.reduce((s, c) => s + c.updateFrames, 0) - framesBefore;

    // ── 같은 포트로 다시 띄운다 → provider가 다시 붙고, 동기화가 서버에 없는 편집을 채운다
    const s2 = await startServer({ wsPort: servers[0].wsPort });
    servers.push(s2);
    const t0 = performance.now();
    await waitFor(() => cs.every((c) => c.synced), 30_000, '재접속 · 동기화');
    await Promise.all(cs.map((c) => c.saved(30_000)));
    const resyncMs = performance.now() - t0;
    let st = await statusOf(s2, doc, '&load=1&hash=1');
    await waitForAsync(
      async () => {
        st = await statusOf(s2, doc, '&load=1&hash=1');
        return cs.every((c) => c.hash() === st.hash);
      },
      10_000,
      '모든 클라이언트 · 서버 수렴',
    ).catch(() => undefined);
    const final = await api.replay(doc);
    const finalMarks = new Set(markKeys(final.ydoc));
    const expected = new Set([...kill.sent, ...offline]);

    const facts: CrashFacts = {
      clients: o.clients,
      sentBeforeKill: kill.sent.size,
      ackedBeforeKill: kill.acked.size,
      unackedAtKill: [...kill.sent].filter((k) => !kill.acked.has(k)).length,
      ackedByDeath: ackedByDeath.size,
      durableAfterCrash: durable.size,
      ackedLost: [...ackedByDeath].filter((k) => !durable.has(k)).length,
      seqGapsAfterCrash,
      notDurableAtCrash: notDurable.length,
      recoveredPreKill: notDurable.filter((k) => finalMarks.has(k)).length,
      durableButUnacked: [...durable].filter((k) => !ackedByDeath.has(k)).length,
      offlineWritten: offline.length,
      offlineFramesBeforeRestart,
      recoveredOffline: offline.filter((k) => finalMarks.has(k)).length,
      finalMarks: finalMarks.size,
      unexpectedMarks: [...finalMarks].filter((k) => !expected.has(k)).length,
      seqGapsFinal: (await api.updateRows(doc)).gaps,
      clientsMatchingServer: cs.filter((c) => c.hash() === st.hash).length,
      replayHashEqual: stateHash(final.ydoc) === st.hash,
      shadowHashEqual: st.shadowHash !== null && st.shadowHash === st.hash,
      serverLeakedWrites: st.stats?.leakedWrites ?? -1,
      serverPending: st.pending ? st.pending.structs + st.pending.ds : -1,
      serverShadowDrift: st.stats?.shadow.drift ?? -1,
      bootMs: s2.bootMs,
      loadMs: st.load?.ms ?? -1,
      resyncMs,
    };
    return { ...facts, violations: checkCrashRound(facts) };
  } finally {
    for (const c of cs) c.destroy();
    for (const s of servers) await s.kill();
  }
}

export interface RevokeSample {
  /** 회수 요청을 시작한 때(DB 연결 획득 전) → 클라이언트가 끊김을 알아챈 때 */
  requestStartToCloseObservedMs: number;
  /** 회수 요청을 시작한 때 → COMMIT 응답을 받은 때(API 쪽 트랜잭션: 연결 획득 · BEGIN · UPDATE · NOTIFY · COMMIT) */
  requestStartToCommitAckMs: number;
  /** COMMIT을 보낸 때 → 클라이언트가 끊김을 알아챈 때 — 커밋 뒤 전파 지연의 상한(커밋 실행 시간이 들어 있다) */
  commitSentToCloseObservedMs: number;
  /** COMMIT 응답을 받은 때 → 클라이언트가 끊김을 알아챈 때 — 하한(응답을 처리하기 전에 끊김을 먼저 알아채면 음수) */
  commitAckToCloseObservedMs: number;
}

/**
 * 세션 회수 → 그 세션의 연결이 끊김. 시험 프로세스의 한 시계(performance.now())로 네 시각을 찍어 구간별로 낸다.
 * 끊김을 알아챈 때 = provider가 서버의 CLOSE 메시지를 받아 onClose를 부른 순간(폴링으로 찾지 않는다).
 * DB가 커밋한 바로 그 순간은 밖에서 볼 수 없으므로, 커밋 뒤 전파 지연은 [COMMIT 응답 기준, COMMIT 전송 기준] 사이에 있다.
 */
export async function measureRevoke(
  api: Api,
  server: ServerHandle,
  samples: number,
): Promise<{ samples: number; closeObservedBy: 'event'; perSample: RevokeSample[] } & Record<keyof RevokeSample, Dist>> {
  const doc = docName('revoke-latency');
  const per: RevokeSample[] = [];
  for (let i = 0; i < samples; i++) {
    const token = await api.viewer(`viewer${i}`, doc);
    const c = await SpikeClient.open({ url: server.wsUrl, doc, token });
    try {
      const t = await api.revoke(token);
      await waitFor(() => c.closeReasons.includes('session-revoked'), 5_000, '회수 끊김');
      const closedAt = c.closeAt[c.closeReasons.indexOf('session-revoked')];
      per.push({
        requestStartToCloseObservedMs: closedAt - t.startedAt,
        requestStartToCommitAckMs: t.commitAckAt - t.startedAt,
        commitSentToCloseObservedMs: closedAt - t.commitSentAt,
        commitAckToCloseObservedMs: closedAt - t.commitAckAt,
      });
    } finally {
      c.destroy();
    }
  }
  const of = (k: keyof RevokeSample): Dist => dist(per.map((s) => s[k]));
  return {
    samples,
    closeObservedBy: 'event',
    requestStartToCloseObservedMs: of('requestStartToCloseObservedMs'),
    requestStartToCommitAckMs: of('requestStartToCommitAckMs'),
    commitSentToCloseObservedMs: of('commitSentToCloseObservedMs'),
    commitAckToCloseObservedMs: of('commitAckToCloseObservedMs'),
    perSample: per,
  };
}

/** 지연 분포(ms) — 1ms보다 작은 값을 다루므로 소수 셋째 자리까지 */
export interface FineDist {
  p50: number;
  p95: number;
  max: number;
  mean: number;
}
function fineDist(values: number[]): FineDist {
  const s = [...values].sort((a, b) => a - b);
  const at = (p: number): number => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3);
  return { p50: at(0.5), p95: at(0.95), max: at(1), mean: +(s.reduce((sum, v) => sum + v, 0) / s.length).toFixed(3) };
}

export interface WriteLatencyOptions {
  entities: number;
  rounds: number;
  /** (가) 소켓이 따로인 클라이언트 수 · 한 사람이 보내는 갱신 수 · 보내는 간격(ms) */
  clients: number;
  updates: number;
  paceMs: number;
  /** (나) 한 소켓에 실린 연결 수 · 한 조각으로 보내는 묶음 수 */
  connections: number;
  bursts: number;
}

export interface WriteLatency {
  /** (가) 소켓이 따로인 클라이언트들이 일정 간격으로 쓸 때: 프레임이 선에 실린 때 → 판정(SyncStatus)을 받은 때 · → 저장 ACK를 받은 때 */
  separateSockets: { clients: number; updatesPerClient: number; rounds: number; samples: number; rejected: number; sendRatePerSec: number; judgedMs: FineDist; ackedMs: FineDist };
  /**
   * (나) 한 소켓에 실린 연결 K개가 쓰기 하나씩을 한 조각(한 번의 TCP 쓰기)으로 보낼 때 — 서버에서 같은 틱에 겹친다:
   * 조각을 쓴 때 → 연결마다 판정을 받은 때. first · last = 조각의 첫 · 마지막 프레임을 보낸 연결
   */
  sameSocket: { connections: number; bursts: number; rounds: number; samples: number; rejected: number; judgedMs: FineDist; firstInBurstMs: FineDist; lastInBurstMs: FineDist };
  /** (나)를 돌린 문서들에서 서버가 센 쓰기 구간 통계의 합(직렬화가 없는 서버에는 이 통계가 없다 → null) */
  serial: DocStats['serial'] | null;
}

/**
 * 같은 문서 쓰기 지연 — 문서별 직렬화(쓰기 구간)가 쓰기 경로에 더하는 비용을 보려는 측정이다. 선(wire)에서 볼 수 있는 값만 쓰므로
 * 직렬화가 없는 앞 회차 서버에도 그대로 돌릴 수 있다(npm run bench:latency).
 * (나)의 연결들은 저마다 다른 탭(작성자)의 편집을 보낸다 — 서로 기대지 않으므로 직렬화가 없어도 모두 반영된다(같은 조건의 비교).
 */
export async function measureWriteLatency(server: ServerHandle, api: Api, o: WriteLatencyOptions): Promise<WriteLatency> {
  const judged: number[] = [];
  const acked: number[] = [];
  let rejectedSeparate = 0;
  const rates: number[] = [];
  const burst: number[] = [];
  const first: number[] = [];
  const last: number[] = [];
  let rejectedBurst = 0;
  let serial: DocStats['serial'] | null = null;
  for (let round = 0; round < o.rounds; round++) {
    // (가) 소켓이 따로인 클라이언트
    const doc = docName('latency');
    await api.seedDoc(doc, o.entities);
    const tokens: string[] = [];
    for (let i = 0; i < o.clients; i++) tokens.push(await api.editor(`user${i}`, doc));
    const clients = await Promise.all(tokens.map((token) => SpikeClient.open({ url: server.wsUrl, doc, token })));
    try {
      const start = performance.now();
      await Promise.all(
        clients.map(async (c, i) => {
          for (let j = 0; j < o.updates; j++) {
            const due = start + (j + i / o.clients) * o.paceMs;
            do await tick();
            while (performance.now() < due);
            c.mark(`c${i}:${j}`, (d) => editAttr(d, i, j, o.entities));
          }
        }),
      );
      rates.push((o.clients * o.updates * 1000) / (performance.now() - start));
      await Promise.all(clients.map((c) => c.saved(30_000)));
      for (const c of clients) {
        rejectedSeparate += c.rejectedKeys.length;
        for (const [key, wire] of c.wireAt) {
          const j = c.judgedAt.get(key);
          const a = c.ackedAt.get(key);
          if (j !== undefined) judged.push(j - wire);
          if (a !== undefined) acked.push(a - wire);
        }
      }
    } finally {
      for (const c of clients) c.destroy();
    }

    // (나) 한 소켓에 실린 연결 여럿
    const muxDoc = docName('latency-mux');
    await api.seedDoc(muxDoc, o.entities);
    const token = await api.editor('mux', muxDoc);
    const mux = await MuxSocket.connect(server.wsUrl);
    try {
      const conns: { session: MuxSession; tab: Y.Doc; next: Uint8Array }[] = [];
      for (let k = 0; k < o.connections; k++) conns.push({ session: await mux.open(muxDoc, token), tab: new Y.Doc(), next: new Uint8Array() });
      for (const c of conns) c.tab.on('update', (u: Uint8Array) => (c.next = u));
      for (let b = 0; b < o.bursts; b++) {
        const frames = conns.map((c, k) => {
          c.tab.getMap('marks').set(`k${k}:${b}`, 1);
          return c.session.frame('update', c.next);
        });
        const at = mux.sendTogether(frames);
        await mux.judged(conns.map((c) => [c.session, b + 1]));
        conns.forEach((c, k) => {
          const ms = c.session.statusAt[b] - at;
          burst.push(ms);
          if (k === 0) first.push(ms);
          if (k === conns.length - 1) last.push(ms);
        });
        await tick();
      }
      rejectedBurst += conns.reduce((sum, c) => sum + c.session.statuses.filter((ok) => !ok).length, 0);
      const st = await statusOf(server, muxDoc);
      const now = st.stats?.serial;
      if (now) {
        const sum: DocStats['serial'] = serial ?? { entered: 0, waited: 0, maxWaiting: 0, waitMs: 0, waitMaxMs: 0, heldMs: 0, heldMaxMs: 0, unjudged: 0 };
        serial = {
          entered: sum.entered + now.entered,
          waited: sum.waited + now.waited,
          maxWaiting: Math.max(sum.maxWaiting, now.maxWaiting),
          waitMs: sum.waitMs + now.waitMs,
          waitMaxMs: Math.max(sum.waitMaxMs, now.waitMaxMs),
          heldMs: sum.heldMs + now.heldMs,
          heldMaxMs: Math.max(sum.heldMaxMs, now.heldMaxMs),
          unjudged: sum.unjudged + now.unjudged,
        };
      }
    } finally {
      mux.destroy();
    }
  }
  return {
    separateSockets: {
      clients: o.clients,
      updatesPerClient: o.updates,
      rounds: o.rounds,
      samples: judged.length,
      rejected: rejectedSeparate,
      sendRatePerSec: Math.round(rates.reduce((s, v) => s + v, 0) / rates.length),
      judgedMs: fineDist(judged),
      ackedMs: fineDist(acked),
    },
    sameSocket: { connections: o.connections, bursts: o.bursts, rounds: o.rounds, samples: burst.length, rejected: rejectedBurst, judgedMs: fineDist(burst), firstInBurstMs: fineDist(first), lastInBurstMs: fineDist(last) },
    serial,
  };
}

/**
 * 측정(bench · bench:latency)이 함께 쓰는 조건 — 300 엔터티 문서 · 3회씩.
 * (가) 10명이 10ms 간격으로 200건씩(전체 초당 1,000건 — 서버가 밀리지 않는 속도라 지연이 대기열이 아니라 쓰기 한 건의 경로를 보여 준다)
 * (나) 한 소켓의 연결 8개가 한 조각으로 묶음 200번
 */
export const WRITE_LATENCY: WriteLatencyOptions = { entities: 300, rounds: 3, clients: 10, updates: 200, paceMs: 10, connections: 8, bursts: 200 };
