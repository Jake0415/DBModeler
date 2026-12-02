// 측정 — 동시성 시나리오를 여러 번 돌려 고정 지연 분포와 손실 · 거부 수를 모으고, 재시작 복구 시간을 잰다.
// 실행: npm run bench  → result.json. 스키마 spike_collab을 만들고 끝나면 지운다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { SpikeClient, waitFor } from './client.ts';
import { createSchema, dropSchema, makePool, schemaExists } from './db.ts';
import { SCHEMA, SPIKE_DIR } from './env.ts';
import { Api, docName, startServer } from './harness.ts';
import type { ServerHandle } from './harness.ts';
import { buildModel, stateHash } from './model.ts';
import type { StatusBody } from './protocol.ts';
import { percentile, runPinRound } from './scenario.ts';
import type { PinRound } from './scenario.ts';

const ROUNDS = Number(process.env.ROUNDS ?? 10);
const UPDATES = 200;
const ENTITIES = 300;

const dist = (v: number[]) => ({ p50: percentile(v, 0.5), p95: percentile(v, 0.95), max: percentile(v, 1) });
const sum = (rs: PinRound[], f: (r: PinRound) => number) => rs.reduce((s, r) => s + f(r), 0);
const round1 = (n: number) => +n.toFixed(1);
const pkgVersion = (name: string): string => JSON.parse(fs.readFileSync(path.join(SPIKE_DIR, 'node_modules', name, 'package.json'), 'utf8')).version;

function summarize(rs: PinRound[]) {
  const hashMismatch = rs.filter(
    (r) => r.replayHash !== r.pinHash || r.serverHash !== r.pinHash || r.submitCheckpointHash !== r.pinHash || r.clientHashes.some((h) => h !== r.pinHash),
  ).length;
  return {
    clients: rs[0].clients,
    updatesPerClient: rs[0].updatesPerClient,
    entities: rs[0].entities,
    rounds: rs.length,
    sent: sum(rs, (r) => r.sent),
    accepted: sum(rs, (r) => r.accepted),
    rejected: sum(rs, (r) => r.rejected),
    /** 고정이 진행되는 동안 겨루다 거부된 것 · 고정 응답 뒤에 보내 거부된 것 */
    rejectedInFlight: sum(rs, (r) => r.rejectedInFlight),
    rejectedAfterPinResponse: sum(rs, (r) => r.sentAfterPinResponse),
    unknown: sum(rs, (r) => r.unknown),
    /** 손실: 반영했다고 답했는데 고정 상태에 없는 갱신 */
    lost: sum(rs, (r) => r.lostAccepted),
    /** 샘: 거부했다고 답했는데 고정 상태에 있는 갱신 · 고정 순번 뒤에 저장된 행 · 문 닫힌 뒤 문서에 반영된 갱신 */
    leaked: sum(rs, (r) => r.leakedRejected),
    rowsAfterPin: sum(rs, (r) => r.rowsAfterPin),
    serverLeakedWrites: sum(rs, (r) => r.serverLeakedWrites),
    serverStashed: sum(rs, (r) => r.serverStashed),
    seqGaps: sum(rs, (r) => r.seqGaps),
    /** 서버가 센 거부 수 − 클라이언트가 받은 거부 수 */
    rejectCountDiff: sum(rs, (r) => r.serverRejectedPinned - r.rejected),
    /** 저장 ACK를 못 받은 반영 메시지 */
    unackedAccepted: sum(rs, (r) => r.acceptedMessages - r.ackedMessages),
    /** 해시가 하나라도 어긋난 회차(로그 재생 · 서버 문서 · submit 체크포인트 · 다시 받은 클라이언트) */
    hashMismatchRounds: hashMismatch,
    pinMs: dist(rs.map((r) => r.pinRoundTripMs)),
    pinServerMs: {
      total: dist(rs.map((r) => r.pinServerMs.total)),
      flush: dist(rs.map((r) => r.pinServerMs.flush)),
      hash: dist(rs.map((r) => r.pinServerMs.hash)),
      commit: dist(rs.map((r) => r.pinServerMs.commit)),
    },
    updateLogBytesPerRound: Math.round(sum(rs, (r) => r.updateBytes) / rs.length),
  };
}

async function status(server: ServerHandle, doc: string): Promise<StatusBody> {
  const r = await server.rpc<StatusBody>('GET', `/status?doc=${encodeURIComponent(doc)}&load=1&hash=1`);
  if (r.status !== 200) throw new Error(`status RPC ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

/** 편집 뒤 강제 종료 → 다시 띄워 문서를 적재한다. checkpointEvery로 재생할 갱신 수를 바꾼다. */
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
    /** 준비된 서버에 첫 클라이언트가 접속 · 인증 · 적재 · 동기화를 마칠 때까지 */
    firstClientSyncMs: round1(firstSyncMs),
    /** 재시작 복구 = 기동 + 첫 클라이언트 동기화 */
    recoveryMs: round1(s2.bootMs + firstSyncMs),
    hashEqual: after.hash === before.hash && first.hash() === before.hash,
    statusEqual: after.status === before.status && after.pinSeq === before.pinSeq && after.pinHash === before.pinHash,
    pinHashEqual: pinHash === null ? null : after.hash === pinHash,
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
    replayed: st.load?.replayed ?? -1,
    hashEqual: st.hash === stateHash(editors[0]),
  };
}

/** 회수 전파 지연: NOTIFY 커밋 → 그 세션의 연결이 끊겼다는 통지를 받을 때까지 */
async function revokeLatency(api: Api, server: ServerHandle, samples: number) {
  const doc = docName('bench-revoke');
  const ms: number[] = [];
  for (let i = 0; i < samples; i++) {
    const token = await api.viewer(`viewer${i}`, doc);
    const c = await SpikeClient.open({ url: server.wsUrl, doc, token });
    const t0 = performance.now();
    await api.revoke(token);
    await waitFor(() => c.closeReasons.includes('session-revoked'), 5_000, '회수 끊김');
    ms.push(performance.now() - t0);
    c.destroy();
  }
  return { samples, ms: dist(ms) };
}

const pool = makePool(4);
await createSchema(pool);
const api = new Api(pool);
const started = performance.now();
try {
  const server = await startServer();
  const concurrency = [];
  for (const n of [5, 10]) {
    const rounds: PinRound[] = [];
    for (let r = 0; r < ROUNDS; r++) rounds.push(await runPinRound(server, api, { clients: n, updates: UPDATES, entities: ENTITIES, pinAt: 0.5 }));
    const s = summarize(rounds);
    concurrency.push(s);
    console.log(`동시성 ${n}×${UPDATES} × ${ROUNDS}회: 보냄 ${s.sent} 반영 ${s.accepted} 거부 ${s.rejected}(겨루다 ${s.rejectedInFlight}) 손실 ${s.lost} 샘 ${s.leaked} 해시 어긋남 ${s.hashMismatchRounds} · 고정 지연 p50 ${s.pinMs.p50} p95 ${s.pinMs.p95}ms`);
  }
  const quiescedRounds: PinRound[] = [];
  for (let r = 0; r < Math.max(3, Math.floor(ROUNDS / 2)); r++) quiescedRounds.push(await runPinRound(server, api, { clients: 10, updates: UPDATES, entities: ENTITIES, pinAt: 'after' }));
  const quiesced = { ...summarize(quiescedRounds), liveDocsMatchingPinHash: sum(quiescedRounds, (r) => r.liveCleanMatch), liveDocs: sum(quiescedRounds, (r) => r.liveCleanClients) };
  console.log(`저장 뒤 고정 10×${UPDATES} × ${quiescedRounds.length}회: 거부 ${quiesced.rejected} 손실 ${quiesced.lost} · 살아 있는 문서 일치 ${quiesced.liveDocsMatchingPinHash}/${quiesced.liveDocs} · 고정 지연 p50 ${quiesced.pinMs.p50}ms`);
  // 사람이 편집하는 속도에 가까운 흐름(한 사람이 초당 20건)에서의 고정 지연
  const humanRounds: PinRound[] = [];
  for (let r = 0; r < Math.max(3, Math.floor(ROUNDS / 2)); r++) humanRounds.push(await runPinRound(server, api, { clients: 10, updates: 40, entities: ENTITIES, pinAt: 0.5, paceMs: 50 }));
  const humanPace = { paceMs: 50, ...summarize(humanRounds) };
  console.log(`사람 속도 10×40(50ms 간격) × ${humanRounds.length}회: 반영 ${humanPace.accepted} 거부 ${humanPace.rejected} 손실 ${humanPace.lost} · 고정 지연 p50 ${humanPace.pinMs.p50} p95 ${humanPace.pinMs.p95}ms`);
  const revoke = await revokeLatency(api, server, 20);
  console.log(`회수 전파: p50 ${revoke.ms.p50} p95 ${revoke.ms.p95}ms`);
  await server.kill();

  const restart = {
    replayOnly: await restartCase(api, 1_000_000, false),
    withCheckpoints: await restartCase(api, 500, false),
    pinned: await restartCase(api, 500, true),
  };
  for (const [k, v] of Object.entries(restart)) console.log(`재시작(${k}): 복구 ${v.recoveryMs}ms = 기동 ${v.bootMs} + 첫 동기화 ${v.firstClientSyncMs} · 적재 ${v.loadMs}ms(재생 ${v.loadReplayedUpdates}건) · 해시 같음 ${v.hashEqual} · 상태 같음 ${v.statusEqual}`);
  const scale = [await replayScale(api, 2_000), await replayScale(api, 20_000)];
  for (const s of scale) console.log(`재생 ${s.updates}건: 적재 ${s.loadMs}ms · 로그 ${s.updateLogBytes}B · 해시 같음 ${s.hashEqual}`);

  const model = new Y.Doc();
  buildModel(model, ENTITIES);
  const result = {
    task: 'T-P1-14 collab 고정 · 제출 스파이크',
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
    // 지시서가 요구한 값(클라이언트 수 · 갱신 수 · 손실 수 · 거부 수 · 고정 지연 p50/p95 · 재시작 복구 ms)
    summary: concurrency.map((c) => ({
      clients: c.clients,
      updatesPerClient: c.updatesPerClient,
      rounds: c.rounds,
      updatesSent: c.sent,
      lost: c.lost,
      rejected: c.rejected,
      rejectedEqualsSentAfterPin: c.rejectCountDiff === 0 && c.leaked === 0 && c.rowsAfterPin === 0 && c.unknown === 0,
      hashMismatchRounds: c.hashMismatchRounds,
      pinMsP50: c.pinMs.p50,
      pinMsP95: c.pinMs.p95,
    })),
    restartRecoveryMs: { replayOnly: restart.replayOnly.recoveryMs, withCheckpoints: restart.withCheckpoints.recoveryMs, pinned: restart.pinned.recoveryMs },
    concurrency,
    humanPace,
    quiesced,
    revoke,
    restart,
    replayScale: scale,
    benchSeconds: round1((performance.now() - started) / 1000),
  };
  fs.writeFileSync(path.join(SPIKE_DIR, 'result.json'), JSON.stringify(result, null, 1) + '\n');
  console.log(`result.json 기록 · ${result.benchSeconds}s`);
} finally {
  await dropSchema(pool);
  console.log(`스키마 ${SCHEMA} 지움: ${!(await schemaExists(pool))}`);
  await pool.end();
}
process.exit(0);
