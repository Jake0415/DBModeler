// 측정 — 동시성 시나리오를 여러 번 돌려 고정 지연 분포와 손실 · 거부 수를 모으고, 재시작 복구 시간을 잰다.
// 실행: npm run bench  → result.json. 스키마 spike_collab을 만들고 끝나면 지운다.
// 회차마다 검산(src/verify.ts)을 먼저 하고 그 결과를 violations에 남긴다. 어긋난 회차가 하나라도 있으면 종료 코드 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { SpikeClient, handUpdate, waitFor } from './client.ts';
import { createSchema, dropSchema, makePool, schemaExists } from './db.ts';
import { SCHEMA, SPIKE_DIR } from './env.ts';
import { Api, docName, startServer } from './harness.ts';
import type { ServerHandle } from './harness.ts';
import { buildModel, stateHash } from './model.ts';
import type { StatusBody } from './protocol.ts';
import { WRITE_LATENCY, measureRevoke, measureWriteLatency, runCrashRound, runPinRound } from './scenario.ts';
import type { CrashRound, FineDist, PinRound, PinRoundOptions, WriteLatency } from './scenario.ts';
import { summarizeCrashRounds, summarizePinRounds } from './verify.ts';

const ROUNDS = Number(process.env.ROUNDS ?? 10);
const UPDATES = 200;
const ENTITIES = 300;

const round1 = (n: number) => +n.toFixed(1);
const pkgVersion = (name: string): string => JSON.parse(fs.readFileSync(path.join(SPIKE_DIR, 'node_modules', name, 'package.json'), 'utf8')).version;

interface LatencyBaseline extends WriteLatency {
  measuredAt: string;
}
/** 직렬화 전 서버(f9e4ae8)를 같은 방법으로 잰 값 — 만드는 법은 src/bench-latency.ts 머리말 */
function readBaseline(): LatencyBaseline | null {
  const file = path.join(SPIKE_DIR, 'baseline-f9e4ae8.json');
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as LatencyBaseline) : null;
}
const signed = (n: number | undefined): string => (n === undefined ? '없음' : `${n >= 0 ? '+' : ''}${n.toFixed(3)}`);
const diff = (now: FineDist, base: FineDist) => ({ p50: +(now.p50 - base.p50).toFixed(3), p95: +(now.p95 - base.p95).toFixed(3) });

/** 이번 측정을 기준값과 견준다. 독립 편집만 보냈으므로 거부 0 · 판정 없이 반영 0이어야 한다(어긋나면 violations). */
function compareLatency(now: WriteLatency, base: LatencyBaseline | null) {
  const s = now.serial;
  const violations: string[] = [];
  if (now.separateSockets.rejected !== 0 || now.sameSocket.rejected !== 0) violations.push(`거부된 쓰기: 소켓이 따로 ${now.separateSockets.rejected} · 한 소켓 ${now.sameSocket.rejected}`);
  if (s === null) violations.push('서버에 쓰기 구간 통계가 없다');
  else {
    if (s.unjudged !== 0) violations.push(`판정 없이 반영된 연결발 갱신 ${s.unjudged}`);
    // 한 조각에 연결 K개의 쓰기 하나씩 — 묶음마다 뒤의 K − 1개가 기다린다
    const expectWaited = now.sameSocket.bursts * now.sameSocket.rounds * (now.sameSocket.connections - 1);
    if (s.waited !== expectWaited) violations.push(`기다린 쓰기 ${s.waited} ≠ 묶음 수 × (연결 수 − 1) = ${expectWaited}`);
  }
  return {
    options: WRITE_LATENCY,
    now,
    baseline: base === null ? null : { commit: 'f9e4ae8', measuredAt: base.measuredAt, separateSockets: base.separateSockets, sameSocket: base.sameSocket },
    /** now − baseline(ms, 양수 = 느려짐). 값이 실행마다 0.1ms 안팎으로 흔들리는 크기라, 부호보다 크기를 본다 */
    changeMs:
      base === null
        ? null
        : {
            separateSockets: { judgedP50: diff(now.separateSockets.judgedMs, base.separateSockets.judgedMs).p50, judgedP95: diff(now.separateSockets.judgedMs, base.separateSockets.judgedMs).p95, ackedP50: diff(now.separateSockets.ackedMs, base.separateSockets.ackedMs).p50, ackedP95: diff(now.separateSockets.ackedMs, base.separateSockets.ackedMs).p95 },
            sameSocket: { judgedP50: diff(now.sameSocket.judgedMs, base.sameSocket.judgedMs).p50, judgedP95: diff(now.sameSocket.judgedMs, base.sameSocket.judgedMs).p95, firstP50: diff(now.sameSocket.firstInBurstMs, base.sameSocket.firstInBurstMs).p50, lastP50: diff(now.sameSocket.lastInBurstMs, base.sameSocket.lastInBurstMs).p50 },
          },
    /** 쓰기 구간 통계(한 소켓 측정 문서들의 합)를 건당으로: 구간을 쥔 시간 · 기다린 쓰기 하나가 기다린 시간(µs) */
    serialPerWrite: s === null ? null : { heldUsAvg: +((s.heldMs * 1000) / Math.max(1, s.entered)).toFixed(1), heldUsMax: +(s.heldMaxMs * 1000).toFixed(1), waitUsAvg: +((s.waitMs * 1000) / Math.max(1, s.waited)).toFixed(1), waitUsMax: +(s.waitMaxMs * 1000).toFixed(1) },
    violations,
  };
}

async function status(server: ServerHandle, doc: string): Promise<StatusBody> {
  const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  if (r.status !== 200) throw new Error(`status RPC ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

async function pinRounds(server: ServerHandle, api: Api, n: number, o: PinRoundOptions) {
  const rounds: PinRound[] = [];
  for (let r = 0; r < n; r++) rounds.push(await runPinRound(server, api, o));
  return summarizePinRounds(rounds);
}

/** 모두 저장된 뒤 강제 종료 → 다시 띄워 문서를 적재한다(복구 시간 측정용). checkpointEvery로 재생할 갱신 수를 바꾼다. */
async function restartCase(api: Api, checkpointEvery: number, pinBeforeKill: boolean) {
  const doc = docName('bench-restart');
  await api.seedDoc(doc, ENTITIES);
  const s1 = await startServer({ checkpointEvery });
  const tokens: string[] = [];
  for (let i = 0; i < 10; i++) tokens.push(await api.editor(`user${i}`, doc));
  const cs = await Promise.all(tokens.map((token) => SpikeClient.open({ url: s1.wsUrl, doc, token })));
  for (let j = 0; j < UPDATES; j++) {
    cs.forEach((c, i) => c.mark(`c${i}:${j}`));
    if (j % 20 === 19) await Promise.all(cs.map((c) => c.saved(30_000)));
  }
  await Promise.all(cs.map((c) => c.saved(30_000)));
  let pinHash: string | null = null;
  if (pinBeforeKill) {
    const p = await s1.rpc<{ hash: string }>('POST', '/pin', { doc, key: 'submit-1' });
    if (p.status !== 200) throw new Error(`pin RPC ${p.status}`);
    pinHash = p.body.hash;
  }
  const before = await status(s1, doc);
  for (const c of cs) c.destroy();
  await s1.kill();

  const s2 = await startServer({ checkpointEvery });
  const t0 = performance.now();
  const first = await SpikeClient.open({ url: s2.wsUrl, doc, token: tokens[0] });
  const firstSyncMs = performance.now() - t0;
  const after = await status(s2, doc);
  const out = {
    checkpointEvery,
    pinnedBeforeKill: pinBeforeKill,
    updatesInLog: before.lastSeq,
    /** 프로세스 시작 → 접속 받을 준비 */
    bootMs: round1(s2.bootMs),
    /** 문서 적재(체크포인트 읽기 + 이후 갱신 재생) */
    loadMs: round1(after.load?.ms ?? -1),
    loadFetchMs: round1(after.load?.fetchMs ?? -1),
    loadApplyMs: round1(after.load?.applyMs ?? -1),
    loadCheckpointSeq: after.load?.checkpointSeq ?? -1,
    loadCheckpointBytes: after.load?.checkpointBytes ?? -1,
    loadReplayedUpdates: after.load?.replayed ?? -1,
    loadReplayedBytes: after.load?.replayedBytes ?? -1,
    /** 적재한 문서에서 작업용 사본을 만드는 데 든 시간(loadMs 안에 들어 있다) */
    loadShadowMs: round1(after.load?.shadowMs ?? -1),
    /** 준비된 서버에 첫 클라이언트가 접속 · 인증 · 적재 · 동기화를 마칠 때까지 */
    firstClientSyncMs: round1(firstSyncMs),
    /** 재시작 복구 = 기동 + 첫 클라이언트 동기화 */
    recoveryMs: round1(s2.bootMs + firstSyncMs),
    hashEqual: after.hash === before.hash && first.hash() === before.hash,
    statusEqual: after.status === before.status && after.pinSeq === before.pinSeq && after.pinHash === before.pinHash,
    pinHashEqual: pinHash === null ? null : after.hash === pinHash,
    pendingAfterLoad: after.pending ? after.pending.structs + after.pending.ds : -1,
  };
  first.destroy();
  await s2.kill();
  return out;
}

/** 갱신 로그 길이에 따른 재생 시간 — 갱신을 로컬에서 만들어 DB에 바로 넣고 적재만 잰다(§13.1 W-10 용량 측정의 일부). */
async function replayScale(api: Api, updates: number) {
  const doc = docName('bench-replay');
  const seed = new Y.Doc();
  buildModel(seed, ENTITIES);
  const seedState = Buffer.from(Y.encodeStateAsUpdate(seed));
  await api.pool.query(`INSERT INTO ${SCHEMA}.doc_state (doc) VALUES ($1)`, [doc]);
  await api.pool.query(`INSERT INTO ${SCHEMA}.ydoc_checkpoints (doc, seq, kind, state, schema_ver) VALUES ($1, 0, 'periodic', $2, 1)`, [doc, seedState]);
  // 편집자 10명이 각자 문서에서 번갈아 편집한 것처럼 갱신을 만든다
  const editors = Array.from({ length: 10 }, () => {
    const d = new Y.Doc();
    Y.applyUpdate(d, seedState);
    return d;
  });
  const log: Buffer[] = [];
  editors.forEach((d) => d.on('update', (u: Uint8Array, origin: unknown) => origin !== 'remote' && log.push(Buffer.from(u))));
  for (let k = 0; k < updates; k++) {
    const d = editors[k % editors.length];
    const before = log.length;
    d.transact(() => {
      const e = d.getMap('entities').get(`e${(k * 37) % ENTITIES}`) as Y.Map<unknown>;
      const attrs = e.get('attrs') as Y.Array<Y.Map<unknown>>;
      attrs.get(k % attrs.length).set('name', `편집${k}`);
      d.getMap('marks').set(`k${k}`, 1);
    });
    for (const other of editors) if (other !== d) Y.applyUpdate(other, log[before], 'remote');
  }
  for (let i = 0; i < log.length; i += 1000) {
    const chunk = log.slice(i, i + 1000);
    await api.pool.query(
      `INSERT INTO ${SCHEMA}.ydoc_updates (doc, seq, update) SELECT $1, t.seq, t.update FROM unnest($2::bigint[], $3::bytea[]) AS t(seq, update)`,
      [doc, chunk.map((_, j) => i + j + 1), chunk],
    );
  }
  const server = await startServer({ checkpointEvery: 1_000_000 });
  const st = await status(server, doc);
  await server.kill();
  return {
    updates,
    updateLogBytes: log.reduce((s, u) => s + u.byteLength, 0),
    seedStateBytes: seedState.byteLength,
    finalStateBytes: Y.encodeStateAsUpdate(editors[0]).byteLength,
    loadMs: round1(st.load?.ms ?? -1),
    loadFetchMs: round1(st.load?.fetchMs ?? -1),
    loadApplyMs: round1(st.load?.applyMs ?? -1),
    /** 적재한 문서에서 작업용 사본을 만드는 데 든 시간(loadMs 안에 들어 있다) */
    loadShadowMs: round1(st.load?.shadowMs ?? -1),
    replayed: st.load?.replayed ?? -1,
    hashEqual: st.hash === stateHash(editors[0]),
    shadowHashEqual: st.shadowHash === st.hash,
    /** 쓰기 한 건을 받는 데 드는 Yjs 적용 시간(µs, 이 프로세스에서 같은 갱신 로그로 잰 것): 실제 문서에만 적용 · 사본에 먼저 적용해 보고 → 실제 문서 → 사본이 따라 적용 */
    applyUsPerUpdate: applyCost(seedState, log),
  };
}

/**
 * 작업용 사본이 쓰기 경로에 더하는 CPU 비용 — 서버 · 소켓 · DB 없이 Yjs 적용만 잰다(같은 갱신 로그, 3번 가운데 가장 빠른 값).
 *  plain = 실제 문서에만 적용 · withShadow = 서버가 하는 순서대로(사본에 통째로 적용해 보고 → 실제 문서에 적용 → 그 갱신을 사본이 따라 적용)
 * 두 경우 모두 실제 문서에 갱신 수신자(update 리스너)가 있다 — 서버의 실제 문서에는 사본이 없어도 저장 · 방송용 수신자가 언제나 있고,
 * Yjs는 수신자가 있을 때만 트랜잭션의 갱신을 인코딩한다. 수신자 없이 재면 그 인코딩 비용이 사본의 비용으로 잘못 얹힌다(재리뷰 TP114-22).
 */
function applyCost(seedState: Uint8Array, log: Uint8Array[]): { plain: number; withShadow: number } {
  const run = (shadowed: boolean): number => {
    const real = new Y.Doc();
    Y.applyUpdate(real, seedState);
    const shadow = new Y.Doc();
    if (shadowed) Y.applyUpdate(shadow, seedState);
    // 수신자는 두 경우 모두 있다(서버의 저장 · 방송 자리) — 사본이 있을 때만 그 갱신을 사본에 따라 적용한다
    real.on('update', (u: Uint8Array) => {
      if (shadowed) Y.applyUpdate(shadow, u);
    });
    const t0 = performance.now();
    for (const u of log) {
      if (shadowed) Y.applyUpdate(shadow, u);
      Y.applyUpdate(real, u);
    }
    return ((performance.now() - t0) * 1000) / log.length;
  };
  const best = (shadowed: boolean): number => +Math.min(run(shadowed), run(shadowed), run(shadowed)).toFixed(2);
  return { plain: best(false), withShadow: best(true) };
}

/**
 * 사본에서 걸리는 묶음(서로 기대는 구조체 + 혼자서는 반영될 수 있는 독립 편집)을 n번 보낸다 — 300 엔터티 문서.
 * 잰다: 거부마다 사본을 다시 만드는 시간. 확인한다: 그 묶음들이 저장 · 방송 · 저장 ACK를 하나도 남기지 않았는가(어긋나면 violations).
 */
async function shadowRejects(server: ServerHandle, api: Api, n: number) {
  const doc = docName('bench-shadow');
  await api.seedDoc(doc, ENTITIES);
  const a = await SpikeClient.open({ url: server.wsUrl, doc, token: await api.editor('kim', doc) });
  const b = await SpikeClient.open({ url: server.wsUrl, doc, token: await api.editor('park', doc) });
  try {
    a.mark('before');
    await a.saved();
    const rowsBefore = (await api.updateRows(doc)).count;
    const acksBefore = a.ackedCount;
    for (let i = 0; i < n; i++) {
      a.sendRaw('update', `cyclic+x:${i}`, handUpdate('cyclic', true));
      await a.settled();
    }
    // 뒤따르는 평소 쓰기가 다른 연결에 도착한 때까지 — 서버는 연결마다 차례로 보내므로, 그때 x가 없으면 방송되지 않은 것이다
    a.mark('after');
    await a.saved();
    await waitFor(() => b.hasMark('after'), 5_000, '뒤따르는 쓰기가 다른 연결에 전달');
    const st = await status(server, doc);
    const sh = st.stats?.shadow ?? { trials: -1, rejected: -1, rebuilds: -1, rebuildMs: -1, rebuildMaxMs: -1, drift: -1 };
    const out = {
      entities: ENTITIES,
      bundles: n,
      /** 적용하기 전에 거부한 수(SyncStatus '반영 안 함' + out-of-sync 알림) */
      rejectedBeforeApply: a.rejectedKeys.length,
      rejectNotices: a.rejectNotices.filter((x) => x.reason === 'out-of-sync').length,
      /** 그 묶음들이 남긴 저장 행 · 저장 ACK · 다른 참가자가 받은 독립 편집 — 모두 0이어야 한다 */
      rowsFromBundles: (await api.updateRows(doc)).count - rowsBefore - 1,
      acksFromBundles: a.ackedCount - acksBefore - 1,
      broadcastToOther: b.hasMark('x') ? 1 : 0,
      trials: sh.trials,
      trialRejected: sh.rejected,
      rebuilds: sh.rebuilds,
      /** 사본을 실제 문서에서 다시 만드는 시간(거부 한 번마다) */
      rebuildMsAvg: +(sh.rebuildMs / Math.max(1, sh.rebuilds)).toFixed(2),
      rebuildMsMax: +sh.rebuildMaxMs.toFixed(2),
      drift: sh.drift,
      stashed: st.stats?.stashed ?? -1,
      shadowHashEqual: st.shadowHash === st.hash,
      replayHashEqual: stateHash((await api.replay(doc)).ydoc) === st.hash,
    };
    const violations: string[] = [];
    if (out.rejectedBeforeApply !== n || out.rejectNotices !== n || out.trialRejected !== n || out.rebuilds !== n) violations.push(`거부 ${out.rejectedBeforeApply} · 알림 ${out.rejectNotices} · 사본에서 걸림 ${out.trialRejected} · 다시 만듦 ${out.rebuilds} ≠ 보낸 묶음 ${n}`);
    if (out.rowsFromBundles !== 0 || out.acksFromBundles !== 0 || out.broadcastToOther !== 0) violations.push(`거부한 묶음이 남긴 것: 저장 ${out.rowsFromBundles}행 · ACK ${out.acksFromBundles} · 방송 ${out.broadcastToOther}`);
    if (out.drift !== 0 || out.stashed !== 0 || !out.shadowHashEqual || !out.replayHashEqual) violations.push(`자체 검사: drift ${out.drift} · stashed ${out.stashed} · 사본 해시 같음 ${out.shadowHashEqual} · 로그 재생 해시 같음 ${out.replayHashEqual}`);
    return { ...out, violations };
  } finally {
    a.destroy();
    b.destroy();
  }
}

const pool = makePool(4);
await createSchema(pool);
const api = new Api(pool);
const started = performance.now();
let failed = 0;
try {
  const server = await startServer();
  const HALF = Math.max(3, Math.floor(ROUNDS / 2));
  const line = (name: string, s: ReturnType<typeof summarizePinRounds>) =>
    console.log(
      `${name} × ${s.rounds}회: 보냄 ${s.sent} = 요청 전 ${s.sentBeforePinRequest} + 대기 중 ${s.sentDuringPin} + 응답 뒤 ${s.sentAfterPinResponse}` +
        ` · 반영 ${s.accepted} · 거부 ${s.rejected}(대기 중 ${s.rejectedDuringPin} · 응답 뒤 ${s.rejectedAfterPinResponse}) · 서버 pinning 중 처리 ${s.serverRejectedWhilePinning}(회차 최소 ${s.minServerRejectedWhilePinning})` +
        ` · 손실 ${s.lost} · 샘 ${s.leaked} · 참가자 활성 문서 일치 ${s.activeDocsMatchingPin}/${s.participants}(활성 연결을 연결 id로 확인 ${s.participantsWithIdentifiedConnection}/${s.participants} · 그 연결이 받은 해시 일치 ${s.probeHashesMatchingPin}/${s.participants} · 교체 ${s.replacedConnections}) · 어긋난 회차 ${s.violationRounds}` +
        ` · 고정 지연 p50 ${s.pinMs.p50} p95 ${s.pinMs.p95}ms · 실제 전송 p50 초당 ${Math.round(s.achievedSendRatePerSec.p50)}건`,
    );
  const concurrency = [];
  for (const n of [5, 10]) {
    const s = await pinRounds(server, api, ROUNDS, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 0.3 });
    concurrency.push(s);
    line(`동시성 ${n}×${UPDATES}`, s);
  }
  // 사람이 편집하는 속도에 가까운 흐름(한 사람이 50ms마다 한 건)에서의 고정
  const humanPace = await pinRounds(server, api, HALF, { clients: 10, updates: 40, entities: ENTITIES, pinAt: 0.5, paceMs: 50 });
  line('사람 속도 10×40(50ms 간격)', humanPace);
  const quiesced = await pinRounds(server, api, HALF, { clients: 10, updates: UPDATES, entities: ENTITIES, pinAt: 'after' });
  line(`저장 뒤 고정 10×${UPDATES}`, quiesced);
  // 사본에서 걸리는 묶음: 거부마다 사본을 다시 만드는 시간 + 그 묶음이 저장 · 방송 · ACK를 남기지 않았는지
  const shadow = await shadowRejects(server, api, 20);
  console.log(
    `작업용 사본 — 걸리는 묶음 ${shadow.bundles}건: 적용 전 거부 ${shadow.rejectedBeforeApply} · 저장 ${shadow.rowsFromBundles}행 · ACK ${shadow.acksFromBundles} · 방송 ${shadow.broadcastToOther}` +
      ` · 사본 다시 만들기 평균 ${shadow.rebuildMsAvg}ms 최대 ${shadow.rebuildMsMax}ms · drift ${shadow.drift} · 어긋남 ${shadow.violations.length}`,
  );
  const revoke = await measureRevoke(api, server, 20);
  console.log(
    `회수: 요청 시작 → 클라이언트가 끊김을 알아챔 p50 ${revoke.requestStartToCloseObservedMs.p50} p95 ${revoke.requestStartToCloseObservedMs.p95}ms` +
      ` · 그 가운데 커밋 전송 → 끊김 p50 ${revoke.commitSentToCloseObservedMs.p50} p95 ${revoke.commitSentToCloseObservedMs.p95}ms` +
      ` · 커밋 응답 → 끊김 p50 ${revoke.commitAckToCloseObservedMs.p50} p95 ${revoke.commitAckToCloseObservedMs.p95}ms`,
  );
  // 같은 문서 쓰기 지연 — 문서별 직렬화(쓰기 구간)가 쓰기 경로에 더하는 비용. 기준값은 직렬화 전 서버(f9e4ae8)를 같은 방법으로 잰 것(npm run bench:latency)
  const latency = await measureWriteLatency(server, api, WRITE_LATENCY);
  const baseline = readBaseline();
  const writeLatency = compareLatency(latency, baseline);
  console.log(
    `같은 문서 쓰기 지연 — 소켓이 따로(${latency.separateSockets.clients}명 · 초당 ${latency.separateSockets.sendRatePerSec}건): 판정 p50 ${latency.separateSockets.judgedMs.p50} p95 ${latency.separateSockets.judgedMs.p95}ms · 저장 ACK p50 ${latency.separateSockets.ackedMs.p50} p95 ${latency.separateSockets.ackedMs.p95}ms` +
      ` · 한 소켓의 연결 ${latency.sameSocket.connections}개가 한 조각으로: 판정 p50 ${latency.sameSocket.judgedMs.p50} p95 ${latency.sameSocket.judgedMs.p95}ms(첫 프레임 p50 ${latency.sameSocket.firstInBurstMs.p50} · 마지막 p50 ${latency.sameSocket.lastInBurstMs.p50})` +
      ` · 거부 ${latency.separateSockets.rejected + latency.sameSocket.rejected} · 구간: 들어감 ${latency.serial?.entered ?? '없음'} · 기다림 ${latency.serial?.waited ?? '없음'} · 판정 없이 반영 ${latency.serial?.unjudged ?? '없음'}` +
      (baseline ? ` · 기준값(${baseline.measuredAt}) 대비 판정 p50 ${signed(writeLatency.changeMs?.separateSockets.judgedP50)} / ${signed(writeLatency.changeMs?.sameSocket.judgedP50)}ms` : ' · 기준값 파일 없음'),
  );
  await server.kill();

  // 편집이 흐르는 도중 강제 종료 → 재시작: 종료 전 미저장분 복구와 오프라인분 복구를 따로 센다
  const crashRounds: CrashRound[] = [];
  for (let r = 0; r < HALF; r++) crashRounds.push(await runCrashRound(api, { clients: 5, entities: 50, killAtAcked: 100, burst: 5, offlineEdits: 20 }));
  const crash = summarizeCrashRounds(crashRounds);
  console.log(
    `편집 도중 강제 종료 × ${crash.rounds}회: 종료 전 전송 ${crash.sentBeforeKill}(ACK ${crash.ackedBeforeKill} · 미확인 ${crash.unackedAtKill}) · ACK 받은 것 손실 ${crash.ackedLost}` +
      ` · 종료 전 미저장 ${crash.notDurableAtCrash} → 복구 ${crash.recoveredPreKill}(회차 최소 ${crash.minNotDurableAtCrash}) · 오프라인 ${crash.offlineWritten} → 복구 ${crash.recoveredOffline} · 어긋난 회차 ${crash.violationRounds}`,
  );

  const restart = {
    replayOnly: await restartCase(api, 1_000_000, false),
    withCheckpoints: await restartCase(api, 500, false),
    pinned: await restartCase(api, 500, true),
  };
  for (const [k, v] of Object.entries(restart)) console.log(`재시작(${k}): 복구 ${v.recoveryMs}ms = 기동 ${v.bootMs} + 첫 동기화 ${v.firstClientSyncMs} · 적재 ${v.loadMs}ms(재생 ${v.loadReplayedUpdates}건) · 해시 같음 ${v.hashEqual} · 상태 같음 ${v.statusEqual}`);
  const scale = [await replayScale(api, 2_000), await replayScale(api, 20_000)];
  for (const s of scale) console.log(`재생 ${s.updates}건: 적재 ${s.loadMs}ms(사본 만들기 ${s.loadShadowMs}ms) · 로그 ${s.updateLogBytes}B · 해시 같음 ${s.hashEqual} · 쓰기 한 건 적용 ${s.applyUsPerUpdate.plain}µs → 사본 포함 ${s.applyUsPerUpdate.withShadow}µs`);

  const pinSets = [...concurrency, humanPace, quiesced];
  failed = pinSets.reduce((n, s) => n + s.violationRounds, 0) + crash.violationRounds + (shadow.violations.length > 0 ? 1 : 0) + (writeLatency.violations.length > 0 ? 1 : 0);
  const model = new Y.Doc();
  buildModel(model, ENTITIES);
  const result = {
    task: 'T-P1-14 collab 고정 · 제출 스파이크 (수정 3)',
    measuredAt: new Date().toISOString(),
    environment: {
      node: process.version,
      os: `${os.type()} ${os.release()}`,
      cpu: `${os.cpus()[0].model.trim()} × ${os.cpus().length}`,
      postgres: (await pool.query('SHOW server_version')).rows[0].server_version,
      packages: { '@hocuspocus/server': pkgVersion('@hocuspocus/server'), '@hocuspocus/provider': pkgVersion('@hocuspocus/provider'), yjs: pkgVersion('yjs'), pg: pkgVersion('pg') },
      note: '서버(자식 프로세스) · 클라이언트(시험 프로세스) · PostgreSQL(도커)이 한 PC에서 돈다',
    },
    document: {
      entities: ENTITIES,
      attrs: [...model.getMap('entities').values()].reduce((s: number, e) => s + ((e as Y.Map<unknown>).get('attrs') as Y.Array<unknown>).length, 0),
      relations: model.getMap('relations').size,
      stateBytes: Y.encodeStateAsUpdate(model).byteLength,
    },
    /** 검산에 걸린 회차 수(동시성 · 강제 종료 전부 + 작업용 사본 거부 측정 + 쓰기 지연 측정) — 0이어야 한다. 0이 아니면 npm run bench가 종료 코드 1로 끝난다 */
    violationRounds: failed,
    // 지시서가 요구한 값(클라이언트 수 · 갱신 수 · 손실 수 · 거부 수 · 고정 지연 p50/p95 · 재시작 복구 ms) + 수정 1에서 더한 입증 항목
    summary: concurrency.map((c) => ({
      clients: c.clients,
      updatesPerClient: c.updatesPerClient,
      rounds: c.rounds,
      updatesSent: c.sent,
      /** 선에 실린 순간으로 나눈 전송 수 — 응답 대기 중 = 경쟁 구간 */
      sentBeforePinRequest: c.sentBeforePinRequest,
      sentDuringPin: c.sentDuringPin,
      sentAfterPinResponse: c.sentAfterPinResponse,
      /** 서버가 pinning 상태에서 처리(거부)한 쓰기 */
      serverRejectedWhilePinning: c.serverRejectedWhilePinning,
      roundsWithOverlap: c.roundsWithOverlap,
      /** 고정 응답이 올 때까지 전송이 끊기지 않은 회차 수 */
      roundsWithWindowCovered: c.roundsWithWindowCovered,
      lost: c.lost,
      maxLostInOneRound: c.maxLostInOneRound,
      rejected: c.rejected,
      rejectedAfterPinResponse: c.rejectedAfterPinResponse,
      /** 모든 회차에서 응답 뒤 거부 = 응답 뒤 전송 */
      afterResponseRejectedEqualsSentInEveryRound: c.roundsWhereAfterResponseNotAllRejected === 0,
      /** 참가자 활성 문서(받지 않은 편집을 떼어 내고 서버본을 다시 받은 뒤)가 고정 해시와 같은 수 / 참가자 수 */
      activeDocsMatchingPin: c.activeDocsMatchingPin,
      /** 활성 연결을 그 연결 자체로 확인한 참가자 수(서버가 본 그 사용자의 연결 = 활성 연결의 id 하나 · 그 연결의 탐침 응답이 같은 id) / 참가자 수 */
      participantsWithIdentifiedConnection: c.participantsWithIdentifiedConnection,
      /** 그 연결이 받은 탐침 응답의 서버 문서 해시가 고정 해시와 같은 참가자 수 / 참가자 수 */
      probeHashesMatchingPin: c.probeHashesMatchingPin,
      /** 받지 않은 편집이 있어 연결을 교체한 참가자 수 */
      replacedConnections: c.replacedConnections,
      participants: c.participants,
      hashMismatchRounds: c.hashMismatchRounds,
      violationRounds: c.violationRounds,
      pinMsP50: c.pinMs.p50,
      pinMsP95: c.pinMs.p95,
    })),
    crashSummary: {
      rounds: crash.rounds,
      ackedLost: crash.ackedLost,
      /** 종료 전에 보냈는데 종료 직후 로그에 없던 편집 → 재접속 뒤 복구(오프라인 편집과 따로) */
      notDurableAtCrash: crash.notDurableAtCrash,
      recoveredPreKill: crash.recoveredPreKill,
      roundsWithoutPreKillUnsaved: crash.roundsWithoutPreKillUnsaved,
      offlineWritten: crash.offlineWritten,
      recoveredOffline: crash.recoveredOffline,
    },
    restartRecoveryMs: { replayOnly: restart.replayOnly.recoveryMs, withCheckpoints: restart.withCheckpoints.recoveryMs, pinned: restart.pinned.recoveryMs },
    concurrency,
    humanPace,
    quiesced,
    /** 작업용 사본에서 걸리는 묶음 20건: 저장 · 방송 · ACK 0 확인 + 거부마다 사본을 다시 만드는 시간 */
    shadow,
    /**
     * 같은 문서 쓰기 지연(문서별 직렬화의 비용) — now = 이번 서버, baseline = 직렬화 전 서버(커밋 f9e4ae8)를 같은 방법으로 잰 값(baseline-f9e4ae8.json),
     * changeMs = now − baseline(양수 = 느려짐). serialPerWrite = 쓰기 구간 통계를 건당으로 나눈 값(µs)
     */
    writeLatency,
    /** 세션 회수 → 연결 끊김. 값의 이름이 잰 구간이다(시험 프로세스의 한 시계로 잰 시각의 차) */
    revoke,
    crash,
    restart,
    replayScale: scale,
    benchSeconds: round1((performance.now() - started) / 1000),
  };
  fs.writeFileSync(path.join(SPIKE_DIR, 'result.json'), JSON.stringify(result, null, 1) + '\n');
  console.log(`result.json 기록 · ${result.benchSeconds}s · 검산에 걸린 회차 ${failed}`);
} finally {
  await dropSchema(pool);
  console.log(`스키마 ${SCHEMA} 지움: ${!(await schemaExists(pool))}`);
  await pool.end();
}
if (failed > 0) console.error(`검산에 걸린 회차가 ${failed}개 있다 — result.json의 violations를 본다`);
process.exit(failed > 0 ? 1 : 0);
