// 동시성 시나리오 — 클라이언트 N명이 갱신 M건씩 보내는 도중에 고정을 건다.
// 시험(test/concurrency.test.ts)은 불변식을 단언하고, 측정(src/bench.ts)은 같은 시나리오를 여러 번 돌려 지연을 잰다.
import * as Y from 'yjs';
import { SpikeClient, waitFor } from './client.ts';
import { SCHEMA } from './env.ts';
import { docName } from './harness.ts';
import type { Api, ServerHandle } from './harness.ts';
import { markKeys, stateHash } from './model.ts';
import type { PinBody, StatusBody } from './protocol.ts';

export interface PinRoundOptions {
  clients: number;
  updates: number;
  entities: number;
  /** 전체 갱신의 이 비율을 보냈을 때 고정을 요청한다(0 ~ 0.9). 'after' = 모두 저장된 뒤 고정 */
  pinAt: number | 'after';
  /** 클라이언트 하나가 갱신을 보내는 간격(ms). 기본 = 클라이언트 수 × 0.2(전체 초당 약 5천 건 — 시험 프로세스가 버티는 부하) */
  paceMs?: number;
}

/** 편집 도중 고정에서, 클라이언트마다 마지막 이 비율은 고정 응답을 받은 뒤에 보낸다 — 반드시 거부돼야 하는 몫 */
const TAIL = 0.1;

export interface PinRound {
  clients: number;
  updatesPerClient: number;
  entities: number;
  /** 선에 실린 표식 갱신 수 · 서버가 반영함/반영 안 함으로 답한 수 · 판정을 못 받은 수 */
  sent: number;
  accepted: number;
  rejected: number;
  unknown: number;
  sentBeforePinRequest: number;
  /** 고정 응답 뒤에 보낸 수(반드시 거부) · 고정이 진행되는 동안 겨루다 거부된 수 */
  sentAfterPinResponse: number;
  rejectedInFlight: number;
  baseSeq: number;
  pinSeq: number;
  /** ydoc_updates: 고정 순번까지 · 고정 순번 뒤 · 순번 빈 칸 */
  rowsUpToPin: number;
  rowsAfterPin: number;
  seqGaps: number;
  /** 반영했다고 답했는데 고정 상태에 없는 표식(손실) · 거부했다고 답했는데 고정 상태에 있는 표식(샘) */
  lostAccepted: number;
  leakedRejected: number;
  marksInPinned: number;
  serverRejectedPinned: number;
  serverLeakedWrites: number;
  serverStashed: number;
  /** 저장 ACK로 확인된 쓰기 메시지 수 · 서버가 반영했다고 답한 쓰기 메시지 수(동기화 악수 포함) */
  ackedMessages: number;
  acceptedMessages: number;
  maxAckedSeq: number;
  pinHash: string;
  /** 갱신 로그만 고정 순번까지 재생한 상태 · 서버 메모리 문서 · submit 체크포인트의 해시 */
  replayHash: string;
  serverHash: string;
  submitCheckpointHash: string;
  /** 다시 받은(재동기화) 클라이언트 문서의 해시 — 클라이언트마다 하나 */
  clientHashes: string[];
  /** 거부가 없던 클라이언트 수 · 그중 살아 있는 문서가 고정 해시와 같은 수 */
  liveCleanClients: number;
  liveCleanMatch: number;
  /** 고정 지연: 요청 → 응답(시험 쪽에서 잰 왕복) · 서버 안 구간 */
  pinRoundTripMs: number;
  pinServerMs: PinBody['ms'];
  /** 갱신 로그 크기(바이트) */
  updateBytes: number;
}

const tick = () => new Promise<void>((r) => setImmediate(r));

function editAttr(d: Y.Doc, i: number, j: number, entities: number): void {
  if (entities === 0) return;
  const e = d.getMap('entities').get(`e${(i * 37 + j) % entities}`) as Y.Map<unknown> | undefined;
  const attrs = e?.get('attrs') as Y.Array<Y.Map<unknown>> | undefined;
  if (!attrs) return;
  attrs.get(j % attrs.length).set('name', `c${i}u${j}`);
}

export async function runPinRound(server: ServerHandle, api: Api, o: PinRoundOptions): Promise<PinRound> {
  const doc = docName('conc');
  if (o.entities > 0) await api.seedDoc(doc, o.entities);
  const tokens: string[] = [];
  for (let i = 0; i < o.clients; i++) tokens.push(await api.editor(`user${i}`, doc));
  const clients = await Promise.all(tokens.map((token) => SpikeClient.open({ url: server.wsUrl, doc, token })));
  const fresh: SpikeClient[] = [];
  try {
    const base = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}`);
    if (base.status !== 200) throw new Error(`status RPC ${base.status}: ${JSON.stringify(base.body)}`);
    const baseSeq = base.body.lastSeq;

    type Pinned = { status: number; body: PinBody; ms: number };
    const midFlight = o.pinAt !== 'after';
    const total = o.clients * o.updates;
    const tail = midFlight ? Math.max(1, Math.floor(o.updates * TAIL)) : 0;
    const threshold = midFlight ? Math.max(1, Math.floor(total * (o.pinAt as number))) : Infinity;
    const paceMs = o.paceMs ?? o.clients * 0.2;
    let sent = 0;
    let sentBeforePinRequest = 0;
    let sentAfterPinResponse = 0;
    let pinning: Promise<Pinned> | null = null;
    const firePin = (): Promise<Pinned> => {
      sentBeforePinRequest = sent;
      const t0 = performance.now();
      pinning = server.rpc<PinBody>('POST', '/pin', { doc, key: 'submit-1' }).then((r) => ({ ...r, ms: performance.now() - t0 }));
      return pinning;
    };
    const start = performance.now();
    await Promise.all(
      clients.map(async (c, i) => {
        const send = (j: number) => {
          c.mark(`c${i}:${j}`, (d) => editAttr(d, i, j, o.entities));
          sent++;
        };
        // 일정한 속도로 보낸다 — 고정 요청은 이 흐름 한가운데에 들어간다
        for (let j = 0; j < o.updates - tail; j++) {
          send(j);
          if (pinning === null && sent >= threshold) void firePin();
          const due = start + (j + 1) * paceMs;
          do await tick();
          while (performance.now() < due);
        }
        if (!midFlight) return;
        // 마지막 몫은 고정 응답을 받은 뒤에 — 고정된 뒤의 쓰기는 보낸 만큼 거부돼야 한다
        await (pinning ?? firePin());
        for (let j = o.updates - tail; j < o.updates; j++) {
          send(j);
          sentAfterPinResponse++;
          await tick();
        }
      }),
    );
    if (!midFlight) {
      await Promise.all(clients.map((c) => c.saved(30_000)));
      void firePin();
    }
    const pin = await (pinning as unknown as Promise<Pinned>);
    if (pin.status !== 200) throw new Error(`pin RPC ${pin.status}: ${JSON.stringify(pin.body)}`);
    await Promise.all(clients.map((c) => c.saved(30_000)));

    const accepted = new Set(clients.flatMap((c) => c.acceptedKeys));
    const rejected = new Set(clients.flatMap((c) => c.rejectedKeys));
    const unknown = clients.reduce((s, c) => s + c.unknownKeys.length, 0);

    // collab과 독립인 검산: 갱신 로그만 고정 순번까지 재생
    const pinned = await api.replay(doc, pin.body.seq);
    const marks = new Set(markKeys(pinned.ydoc));
    const rows = await api.updateRows(doc);
    const submit = await api.pool.query(
      `SELECT state FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 AND kind = 'submit' AND seq = $2`,
      [doc, pin.body.seq],
    );
    const submitDoc = new Y.Doc();
    if (submit.rows[0]) Y.applyUpdate(submitDoc, submit.rows[0].state);

    const st = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&hash=1`);
    if (st.status !== 200) throw new Error(`status RPC ${st.status}`);

    // 거부가 없던 클라이언트: 살아 있는 문서가 방송만으로 고정 상태에 닿는다
    const clean = clients.filter((c) => c.rejectedKeys.length === 0 && c.unknownKeys.length === 0);
    let liveCleanMatch = 0;
    for (const c of clean) {
      await waitFor(() => c.hash() === pin.body.hash, 10_000, '살아 있는 문서가 고정 상태에 닿음').then(
        () => liveCleanMatch++,
        () => undefined,
      );
    }
    // 재동기화: 새 문서로 다시 받는다(거부된 편집은 클라이언트의 복구 사본 몫 — §13.1 ‘거부의 뜻’)
    for (const token of tokens) fresh.push(await SpikeClient.open({ url: server.wsUrl, doc, token }));

    return {
      clients: o.clients,
      updatesPerClient: o.updates,
      entities: o.entities,
      sent: clients.reduce((s, c) => s + c.sentKeys.length, 0),
      accepted: accepted.size,
      rejected: rejected.size,
      unknown,
      sentBeforePinRequest,
      sentAfterPinResponse,
      rejectedInFlight: rejected.size - sentAfterPinResponse,
      baseSeq,
      pinSeq: pin.body.seq,
      rowsUpToPin: pinned.rows,
      rowsAfterPin: await api.rowsAfter(doc, pin.body.seq),
      seqGaps: rows.gaps,
      lostAccepted: [...accepted].filter((k) => !marks.has(k)).length,
      leakedRejected: [...rejected].filter((k) => marks.has(k)).length,
      marksInPinned: marks.size,
      serverRejectedPinned: st.body.stats?.rejected.pinned ?? -1,
      serverLeakedWrites: st.body.stats?.leakedWrites ?? -1,
      serverStashed: st.body.stats?.stashed ?? -1,
      ackedMessages: clients.reduce((s, c) => s + c.ackedCount, 0),
      acceptedMessages: clients.reduce((s, c) => s + c.statusTrue, 0),
      maxAckedSeq: Math.max(...clients.map((c) => c.ackedSeq)),
      pinHash: pin.body.hash,
      replayHash: stateHash(pinned.ydoc),
      serverHash: st.body.hash ?? '',
      submitCheckpointHash: submit.rows[0] ? stateHash(submitDoc) : '',
      clientHashes: fresh.map((c) => c.hash()),
      liveCleanClients: clean.length,
      liveCleanMatch,
      pinRoundTripMs: pin.ms,
      pinServerMs: pin.body.ms,
      updateBytes: pinned.bytes,
    };
  } finally {
    for (const c of [...clients, ...fresh]) c.destroy();
  }
}

export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1);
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

export async function runCrashRound(_api: Api, _o: CrashRoundOptions): Promise<never> {
  throw new Error('미구현: runCrashRound');
}

export async function measureRevoke(_api: Api, _server: ServerHandle, _samples: number): Promise<never> {
  throw new Error('미구현: measureRevoke');
}
