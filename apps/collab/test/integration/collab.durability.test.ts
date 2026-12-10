// T-P2-403 통합 — 내구성 · 동시성: 다중 클라이언트(손실 0 · seq 빈틈 없음 · ACK 합) · 강제 종료 뒤 재시작(자식 프로세스) · 쓰기 주인 충돌 ·
// 체크포인트 종류 · schema_ver 범위 밖 적재 거부 · 항목 변경 색인 · 묶음 확인(F-379) · 크기 · 빈도 상한 · 연결 없는 문서 내리기.
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createDb } from '@neodb/db';
import { addAttr, addEntity, canonicalize, createDoc, docName, entitiesMap, toSnapshot } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

/** 비동기 조건(DB 조회 등)을 만족할 때까지 기다린다 — 시간 대신 조건(F-603) */
async function waitForAsync(pred: () => Promise<boolean>, ms: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!(await pred())) {
    if (Date.now() - t0 > ms) throw new Error(`${what}을(를) ${ms}ms 안에 만족하지 못했습니다`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
let w: World;
let app: CollabServer;
const open: TestClient[] = [];
const extra: CollabServer[] = [];
const children: ChildProcess[] = [];

async function client(srv: { url: string; port: number }, who: string, name: string): Promise<TestClient> {
  const c = await TestClient.open({ url: srv.url, name, cookie: w.tok[who], origin: `http://127.0.0.1:${srv.port}` });
  open.push(c);
  return c;
}
const q = <T,>(text: string, p: unknown[] = []) => w.sql<T>(text, p);

beforeAll(async () => {
  w = await startWorld();
  app = await startCollab(w.cfg(), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  for (const ch of children) if (ch.exitCode === null) ch.kill('SIGKILL');
  for (const s of extra) await s.shutdown().catch(() => undefined);
  await app?.shutdown();
  await w?.stop();
});

describe('다중 클라이언트', () => {
  it('[RP-R02][ARCH-13.1] 3명 × 200 갱신 동시 → 세 문서 같음 · seq 1..N 빈틈 없음 · ACK 합 = 반영 쓰기 수 · 손실 0', async () => {
    const area = await w.newArea('HR', '동시');
    const name = docName(area, 1);
    const who = ['mod', 'mod2', 'mod3'];
    const cs = await Promise.all(who.map((u) => client(app, u, name)));
    const PER = 200;
    const t0 = performance.now();
    await Promise.all(cs.map(async (c, i) => {
      for (let k = 0; k < PER; k++) {
        addEntity(c.doc, { id: `e-c${i}-${String(k).padStart(3, '0')}`, name: `엔터티${i}-${k}` });
        if (k % 20 === 19) await new Promise((r) => setImmediate(r));
      }
    }));
    const ctl = app.ctls.get(name)!;
    await waitFor(() => ctl.stats.stored >= 3 * PER && cs.every((c) => c.acked >= PER + 1) && cs.every((c) => entitiesMap(c.doc).size === 3 * PER), 30_000, '모두 저장 · 수렴');
    const ms = performance.now() - t0;
    const seqs = (await q<{ seq: string }>(`select seq from model.ydoc_updates where area_id = $1 order by seq`, [area])).map((r) => Number(r.seq));
    const ackSum = cs.reduce((s, c) => s + c.acked, 0);
    const snaps = new Set(cs.map((c) => canonicalize(toSnapshot(c.doc))));
    const ids = new Set(cs.flatMap((c) => [...entitiesMap(c.doc).keys()]));
    const report = {
      clients: cs.length, updatesSent: 3 * PER, stored: seqs.length, gapless: seqs.every((s, i) => s === i + 1),
      ackSumClients: ackSum, ackSumServer: ctl.stats.acks, lost: 3 * PER - ids.size, distinctDocs: snaps.size, rejected: ctl.stats.rejected, unjudged: ctl.stats.unjudged, ms: Math.round(ms),
    };
    console.info('[동시성]', JSON.stringify(report));
    expect(report).toMatchObject({ clients: 3, updatesSent: 600, stored: 600, gapless: true, lost: 0, distinctDocs: 1, rejected: {}, unjudged: 0 });
    // ACK = 저장한 쓰기 600 + 각 연결의 첫 동기화 응답(서버가 이미 가진 내용 — ACK만) 3
    expect(report.ackSumClients).toBe(report.ackSumServer);
    expect(report.ackSumServer).toBe(603);
    expect(canonicalize(toSnapshot(ctl.document))).toBe([...snaps][0]);
  });
});

describe('충돌 · 재시작 내구성(자식 프로세스)', () => {
  function startChild(env: Record<string, string>): Promise<{ ch: ChildProcess; port: number; log: string[] }> {
    const ch = spawn(process.execPath, ['--import', 'tsx', 'apps/collab/src/main.ts'], {
      cwd: ROOT,
      env: { ...process.env, TSX_TSCONFIG_PATH: 'apps/collab/tsconfig.json', DATABASE_URL: w.appUrl, COLLAB_PORT: '0', COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(ch);
    const log: string[] = [];
    return new Promise((resolve, reject) => {
      const on = (d: Buffer) => {
        for (const line of d.toString().split(/\r?\n/)) {
          if (!line) continue;
          log.push(line);
          const m = /^COLLAB_LISTENING (\d+)/.exec(line);
          if (m) resolve({ ch, port: Number(m[1]), log });
        }
      };
      ch.stdout!.on('data', on);
      ch.stderr!.on('data', on);
      ch.on('exit', (code) => reject(new Error(`collab 자식 프로세스가 끝남(${code}): ${log.join('\n')}`)));
      setTimeout(() => reject(new Error(`collab 자식 프로세스 기동 시간 초과: ${log.join('\n')}`)), 60_000);
    });
  }

  it('[RP-R02][ARCH-13.1] ACK 받은 뒤 강제 종료(SIGKILL) → 다시 시작 → ACK 받은 편집을 모두 포함 · 체크포인트 + 재생 = 전체 재생', async () => {
    const area = await w.newArea('HR', '재시작');
    const name = docName(area, 1);
    const env = { COLLAB_CHECKPOINT_EVERY: '50' };
    const first = await startChild(env);
    const c = await client({ url: `ws://127.0.0.1:${first.port}`, port: first.port }, 'mod', name);
    const N = 180;
    for (let k = 0; k < N; k++) {
      addEntity(c.doc, { id: `e-${String(k).padStart(3, '0')}`, name: `엔터티${k}` });
      // 30건마다 그 묶음의 ACK까지 기다린다 — 대기열이 비는 틱이 생겨 periodic 체크포인트가 뜬다(F-603: 예전 20ms 대기는 부하에서 틱이 안 생겼다)
      if (k % 30 === 29) await waitFor(() => c.acked >= k + 2, 20_000, `ACK ${k + 1}`);
    }
    await waitFor(() => c.acked >= N + 1, 20_000, 'ACK');
    // periodic 저장은 저장 흐름을 막지 않아(기다리지 않음) ACK 뒤에 DB에 닿는다 — 꼬리 · 강제 종료 전에 조건으로 기다린다(F-603)
    const periodicCount = async () => (await q<{ n: string }>(`select count(*)::text as n from model.ydoc_checkpoints where area_id = $1 and kind = 'periodic'`, [area]))[0]!.n;
    await waitForAsync(async () => Number(await periodicCount()) >= 2, 20_000, 'periodic 체크포인트 2개');
    // 마지막 체크포인트 뒤 꼬리(checkpointEvery보다 적게) — 재시작이 체크포인트 + 재생을 지나게
    for (let k = 0; k < 10; k++) addEntity(c.doc, { id: `e-tail-${k}`, name: `꼬리${k}` });
    await waitFor(() => c.acked >= N + 11, 20_000, 'ACK 꼬리');
    const ackedSeq = c.lastAckSeq;
    first.ch.kill('SIGKILL');
    await new Promise((r) => first.ch.once('exit', r));
    c.destroy();
    const cps = await q<{ seq: string; kind: string }>(`select seq, kind from model.ydoc_checkpoints where area_id = $1 order by seq`, [area]);
    expect(cps.filter((x) => x.kind === 'periodic').length).toBeGreaterThanOrEqual(2); // seq 0 + 대기열이 빈 틱의 periodic

    const second = await startChild(env);
    const t0 = performance.now();
    const c2 = await client({ url: `ws://127.0.0.1:${second.port}`, port: second.port }, 'mod', name);
    const reloadMs = performance.now() - t0;
    const have = [...entitiesMap(c2.doc).keys()].filter((k) => k.startsWith('e-'));
    // 체크포인트 + 재생 = seq 0부터 전체 재생
    const all = await q<{ seq: string; update: Buffer }>(`select seq, update from model.ydoc_updates where area_id = $1 order by seq`, [area]);
    const cp0 = (await q<{ state: Buffer }>(`select state from model.ydoc_checkpoints where area_id = $1 and seq = 0`, [area]))[0]!;
    const full = new Y.Doc();
    full.transact(() => { Y.applyUpdate(full, cp0.state); for (const u of all) Y.applyUpdate(full, u.update); });
    const loadLine = second.log.find((l) => l.includes('적재'));
    const replayed = Number(/재생 ([0-9]+)건/.exec(loadLine ?? '')?.[1] ?? -1);
    const report = { acked: N + 10, replayed, ackedSeq, afterRestart: have.length, lost: N + 10 - have.length, rows: all.length, checkpoints: cps.length, reloadMs: Math.round(reloadMs), serverLoad: loadLine };
    console.info('[재시작]', JSON.stringify(report));
    expect(report.lost).toBe(0);
    expect(report.replayed).toBeGreaterThan(0);
    expect(Number(all.at(-1)!.seq)).toBeGreaterThanOrEqual(ackedSeq);
    expect(canonicalize(toSnapshot(c2.doc))).toBe(canonicalize(toSnapshot(full)));
    // 재시작한 서버는 순번을 이어 간다(DB 최대값 + 1부터 빈틈 없이)
    addEntity(c2.doc, { id: 'e-after', name: '재시작 뒤' });
    await waitFor(() => c2.of('ack').some((a) => a.seq === all.length + 1), 5000, '이어지는 순번');
    // 정상 종료(SIGTERM)는 Windows에서 자식 프로세스에 신호로 전달되지 않아 같은 프로세스 시험(collab.server.test.ts ‘정상 종료’)으로 확인한다
    second.ch.kill('SIGKILL');
  }, 120_000);
});

describe('쓰기 주인 충돌(seqConflict — 결론 10)', () => {
  it('[RP-R02][ARCH-13.1] 두 서버가 같은 문서를 쓰면 두 번째 저장이 멈추고 owner-conflict로 닫힌다 — DB에는 첫 서버의 행만', async () => {
    const area = await w.newArea('HR', '쓰기주인');
    const name = docName(area, 1);
    const b = await startCollab(w.cfg(), () => undefined);
    extra.push(b);
    const ca = await client(app, 'mod', name);
    const cb = await client(b, 'mod2', name);
    addEntity(ca.doc, { id: 'e-a', name: 'A 서버' });
    await waitFor(() => ca.acked >= 2, 5000, 'A 저장');
    addEntity(cb.doc, { id: 'e-b', name: 'B 서버' });
    await waitFor(() => cb.closeReasons.includes('owner-conflict'), 5000, 'owner-conflict');
    const r = await q<{ seq: string; user_id: string }>(`select seq, user_id from model.ydoc_updates where area_id = $1 order by seq`, [area]);
    expect(r.map((x) => x.user_id)).toEqual(['mod']);
    expect(cb.acked).toBe(1); // 첫 동기화 ACK만 — B의 쓰기는 ACK 없음
    // B 서버는 그 문서를 내렸다 — 다시 붙으면 DB에서 새로 적재해 A의 편집을 본다
    await waitFor(() => !b.ctls.has(name) || b.ctls.get(name)!.dead === false, 5000, 'B 문서 내림');
  });
});

describe('체크포인트 · 적재', () => {
  it('[RP-R02][ARCH-13.1] 빈 버전 = seq 0 periodic(createDoc) · 그날 첫 저장 직전 daily_first · 시점 체크포인트 4종(내부 함수) · schema_ver 기록', async () => {
    const area = await w.newArea('HR', '시점');
    const name = docName(area, 1);
    const c = await client(app, 'mod', name);
    const cp0 = await q<{ seq: string; kind: string; schema_ver: number }>(`select seq, kind, schema_ver from model.ydoc_checkpoints where area_id = $1`, [area]);
    expect(cp0).toEqual([{ seq: '0', kind: 'periodic', schema_ver: 1 }]);
    addEntity(c.doc, { id: 'e-1', name: '첫 편집' });
    await waitFor(() => c.acked >= 2, 5000, '저장');
    const ctl = app.ctls.get(name)!;
    const got: Record<string, number> = {};
    for (const kind of ['before_import', 'before_bulk', 'before_restore', 'submit'] as const) got[kind] = await ctl.checkpoint(kind, { label: `${kind} 시험`, by: 'mod' });
    const rows = await q<{ seq: string; kind: string; label: string | null; by: string | null; schema_ver: number }>(
      `select seq, kind, label, by, schema_ver from model.ydoc_checkpoints where area_id = $1 order by seq, kind`, [area]);
    expect(rows).toEqual([
      { seq: '0', kind: 'daily_first', label: null, by: null, schema_ver: 1 },
      { seq: '0', kind: 'periodic', label: null, by: null, schema_ver: 1 },
      ...['before_bulk', 'before_import', 'before_restore', 'submit'].map((k) => ({ seq: '1', kind: k, label: `${k} 시험`, by: 'mod', schema_ver: 1 })),
    ]);
    expect(Object.values(got)).toEqual([1, 1, 1, 1]);
    // 같은 날 두 번째 저장에는 daily_first가 다시 생기지 않는다
    addEntity(c.doc, { id: 'e-2', name: '두 번째' });
    await waitFor(() => c.acked >= 3, 5000, '저장 2');
    expect((await q(`select 1 from model.ydoc_checkpoints where area_id = $1 and kind = 'daily_first'`, [area])).length).toBe(1);
  });

  it('[RP-R02] 체크포인트 schema_ver가 지원 범위 밖이면 적재 거부(load-failed — F-280과 같은 규칙)', async () => {
    const area = await w.newArea('HR', '미래판');
    const state = Buffer.from(Y.encodeStateAsUpdate(createDoc({ systemCode: 'HR', area, ver: 1 })));
    await q(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'periodic', $2, 99)`, [area, state]);
    const r = await TestClient.tryOpen({ url: app.url, name: docName(area, 1), cookie: w.tok.mod, origin: `http://127.0.0.1:${app.port}` });
    open.push(r.client);
    expect(r.denied).toBe('load-failed');
  });

  it('[RP-R02] 항목 변경 색인 — 갱신 하나의 항목 키(속성 안정 id)를 그 순번 · 사용자로 한 행씩', async () => {
    const area = await w.newArea('HR', '색인');
    const name = docName(area, 1);
    const c = await client(app, 'mod', name);
    addEntity(c.doc, { id: 'e-x', name: '엔터티' });
    await waitFor(() => c.acked >= 2, 5000, '저장');
    addAttr(c.doc, 'e-x', { id: 'a-x1', name: '속성' });
    await waitFor(() => c.acked >= 3, 5000, '저장 2');
    const rows = await q<{ item_key: string; seq: string; user_id: string }>(`select item_key, seq, user_id from model.item_changes where area_id = $1 order by seq, item_key`, [area]);
    expect(rows).toEqual([{ item_key: 'e-x', seq: '1', user_id: 'mod' }, { item_key: 'a-x1', seq: '2', user_id: 'mod' }]);
    // 수정 1(TP2403-06): 새 엔터티와 속성을 한 트랜잭션에서 → 같은 seq에 엔터티 행과 속성 행
    addEntity(c.doc, { id: 'e-y', name: '함께', attrs: [{ id: 'a-y1', name: '하나' }, { id: 'a-y2', name: '둘' }] });
    await waitFor(() => c.acked >= 4, 5000, '저장 3');
    const r3 = await q<{ item_key: string }>(`select item_key from model.item_changes where area_id = $1 and seq = 3 order by item_key`, [area]);
    expect(r3.map((r) => r.item_key)).toEqual(['a-y1', 'a-y2', 'e-y']);
  });

  it('[RP-R02] 묶음 확인(F-379 보완) — 묶음 행의 (영역, 버전)이 문서와 같을 때만 참', async () => {
    const id = '11111111-2222-4333-8444-555555555555';
    await q(`insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'bulk', 'mod', 1)`, [id, w.areas.hr]);
    expect(await app.store.batchMatches(id, w.areas.hr, 1)).toBe(true);
    expect(await app.store.batchMatches(id, w.areas.hr2, 1)).toBe(false);
    expect(await app.store.batchMatches(id, w.areas.hr, 2)).toBe(false);
    expect(await app.store.batchMatches('99999999-2222-4333-8444-555555555555', w.areas.hr, 1)).toBe(false);
  });
});

describe('수정 1 — 저장 멈춤 · 실패 뒤 재시도(TP2403-07)', () => {
  it('[RP-R02][ARCH-13.1] 저장이 오류 없이 멈추면(표 잠금) 기한 뒤 save-failed · 조회 전용, 풀리면 결과를 확인해 seq 연속 · 커밋 뒤 ACK · 다시 쓰기', async () => {
    const s = await startCollab(w.cfg({ COLLAB_SAVE_FAIL_MS: '800', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_RETRY_BASE_MS: '50', COLLAB_RETRY_MAX_MS: '200' }), () => undefined);
    extra.push(s);
    const area = await w.newArea('HR', '저장멈춤');
    const c = await client(s, 'mod', docName(area, 1));
    addEntity(c.doc, { id: 'e-0', name: '처음' });
    await waitFor(() => c.acked >= 2, 5000, '처음 저장');
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_updates in access exclusive mode');
    try {
      addEntity(c.doc, { id: 'e-1', name: '멈춘 동안' });
      await waitFor(() => c.of('save-failed').length > 0, 5000, 'save-failed');
      expect(c.readOnly).toBe(true);
      expect(c.acked).toBe(2); // 커밋 전에는 ACK 없음
      addEntity(c.doc, { id: 'e-2', name: '잠긴 동안' });
      await waitFor(() => c.of('reject').some((r) => r.reason === 'read-only'), 5000, '조회 전용 거부');
    } finally {
      await lock.query('commit');
      lock.release();
    }
    await waitFor(() => c.acked >= 3 && c.readOnly === false, 8000, '복구 · ACK');
    expect(c.lastAckSeq).toBe(2);
    // 거부된 편집(e-2)을 품은 문서는 그대로 쓸 수 없다(복구 사본으로 떼고 다시 받기 — 406) — 새 연결로 이어 쓴다
    const c2 = await client(s, 'mod', docName(area, 1));
    addEntity(c2.doc, { id: 'e-3', name: '복구 뒤' });
    await waitFor(() => c2.acked >= 2, 5000, '복구 뒤 저장');
    const seqs = (await q<{ seq: string }>(`select seq from model.ydoc_updates where area_id = $1 order by seq`, [area])).map((r) => Number(r.seq));
    expect(seqs).toEqual([1, 2, 3]);
    expect(c2.lastAckSeq).toBe(3);
  });

  it('[RP-R02][ARCH-13.1] 저장이 오류로 실패하면(권한 회수) ACK 없이 다시 시도하고, 고쳐지면 순번 빈틈 없이 저장 · 그 뒤 ACK', async () => {
    const s = await startCollab(w.cfg({ COLLAB_SAVE_FAIL_MS: '60000', COLLAB_RETRY_BASE_MS: '50', COLLAB_RETRY_MAX_MS: '200' }), () => undefined);
    extra.push(s);
    const area = await w.newArea('HR', '저장실패');
    const c = await client(s, 'mod', docName(area, 1));
    addEntity(c.doc, { id: 'e-0', name: '처음' });
    await waitFor(() => c.acked >= 2, 5000, '처음 저장');
    await q('revoke insert on model.ydoc_updates from neodb_app');
    try {
      for (let k = 1; k <= 3; k++) addEntity(c.doc, { id: `e-${k}`, name: `실패 중 ${k}` });
      await new Promise((r) => setTimeout(r, 500));
      expect(c.acked).toBe(2);
    } finally {
      await q('grant insert on model.ydoc_updates to neodb_app');
    }
    await waitFor(() => c.acked >= 5, 8000, '다시 시도 뒤 ACK');
    const seqs = (await q<{ seq: string }>(`select seq from model.ydoc_updates where area_id = $1 order by seq`, [area])).map((r) => Number(r.seq));
    expect(seqs).toEqual([1, 2, 3, 4]);
    expect(c.lastAckSeq).toBe(4);
  });
});

describe('상한 · 내리기', () => {
  it('[RP-R02][ARCH-13.1] 갱신 크기 상한 넘음 = update-too-large · 빈도 상한 넘음 = rate-limited(저장 없음) · 연결 없는 문서는 붙든 뒤 내림', async () => {
    const s = await startCollab(w.cfg({ COLLAB_MAX_UPDATE_BYTES: '2000', COLLAB_RATE_PER_SEC: '1', COLLAB_RATE_BURST: '3', COLLAB_RATE_STRIKES: '100', COLLAB_UNLOAD_IDLE_MS: '400' }), () => undefined);
    extra.push(s);
    const area = await w.newArea('HR', '상한');
    const name = docName(area, 1);
    const c = await client(s, 'mod', name);
    addEntity(c.doc, { id: 'e-big', name: '큰', desc: 'x'.repeat(5000) });
    await waitFor(() => c.of('reject').length >= 1, 5000, '크기 거부');
    expect(c.of('reject')[0]!.reason).toBe('update-too-large');
    c.destroy();
    const c2 = await client(s, 'mod', name);
    for (let k = 0; k < 6; k++) addEntity(c2.doc, { id: `e-r${k}`, name: `빈도${k}` });
    await waitFor(() => c2.of('reject').some((r) => r.reason === 'rate-limited') && c2.acked >= 4, 5000, '빈도 거부 · 버스트만큼 저장');
    const stored = Number((await q<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1`, [area]))[0]!.n);
    expect(stored).toBe(3); // 버스트 3
    c2.destroy();
    await new Promise((r) => setTimeout(r, 150));
    expect(s.ctls.has(name)).toBe(true); // 연결이 없어도 붙들고 있다
    await waitFor(() => !s.ctls.has(name), 5000, '내림');
  });
});

describe('수정 4 — DB 작업 실행 기한(TP2403R3-02)', () => {
  /**
   * 표를 잠가 collab의 조회 · 넣기를 끝나지 않게 만든 채 holdMs 동안 pg_stat_activity를 본다.
   * 실행 기한(statement_timeout)이 있으면 서버가 그 작업을 취소하므로 한 작업이 기한보다 오래 남지 않고, 다시 시도해도 동시에 1개 이하다.
   */
  async function watchWhileLocked(table: string, holdMs: number, during: () => Promise<void>) {
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query(`lock table model.${table} in access exclusive mode`);
    const lockPid = Number((await lock.query('select pg_backend_pid() as p')).rows[0].p);
    let maxAgeMs = 0, maxVerify = 0, maxCp = 0, sawVerify = false, sawCp = false;
    let stop = false;
    // 앱 계정의 작업은 슈퍼유저만 볼 수 있다(소유 계정에는 query · state가 가려진다)
    const su = createDb(w.pg.container.getConnectionUri(), 1);
    const sampler = (async () => {
      while (!stop) {
        const rows = (await su.pool.query(
          `select query, extract(epoch from (clock_timestamp() - query_start)) * 1000 as age from pg_stat_activity where state = 'active' and pid <> $1 and pid <> pg_backend_pid() and query ilike '%ydoc_%'`, [lockPid])).rows as { query: string; age: string }[];
        const verify = rows.filter((r) => /select seq, update from model\.ydoc_updates/i.test(r.query)).length;
        const cp = rows.filter((r) => /insert into "model"\."ydoc_checkpoints"/i.test(r.query)).length;
        if (verify > 0) sawVerify = true;
        if (cp > 0) sawCp = true;
        maxVerify = Math.max(maxVerify, verify);
        maxCp = Math.max(maxCp, cp);
        for (const r of rows) maxAgeMs = Math.max(maxAgeMs, Number(r.age));
        await new Promise((r) => setTimeout(r, 40));
      }
    })();
    try {
      await during();
      await new Promise((r) => setTimeout(r, holdMs));
    } finally {
      stop = true;
      await sampler;
      await su.pool.end();
      await lock.query('commit');
      lock.release();
    }
    return { maxAgeMs, maxVerify, maxCp, sawVerify, sawCp };
  }
  const env = {
    COLLAB_DB_STATEMENT_TIMEOUT_MS: '300', COLLAB_SAVE_OP_TIMEOUT_MS: '100', COLLAB_RETRY_BASE_MS: '20', COLLAB_RETRY_MAX_MS: '50', COLLAB_SAVE_FAIL_MS: '60000',
  };

  it('[RP-R02][ARCH-13.1] 저장 · 확인 조회가 끝나지 않으면 실행 기한(COLLAB_DB_STATEMENT_TIMEOUT_MS)에 서버가 취소 → 같은 순번으로 다시 시도, 풀리면 저장 · ACK 재개(동시 확인 조회 1 이하)', async () => {
    const srv = await startCollab(w.cfg(env), () => undefined);
    extra.push(srv);
    const area = await w.newArea('HR', '확인조회기한');
    const c = await client(srv, 'mod', docName(area, 1));
    addEntity(c.doc, { id: 'e-1', name: '먼저' });
    await waitFor(() => c.acked >= 2, 5000, '첫 저장');
    const before = c.acked;
    const r = await watchWhileLocked('ydoc_updates', 1500, async () => { addEntity(c.doc, { id: 'e-2', name: '잠금 중' }); });
    expect(r.maxAgeMs).toBeLessThan(1000); // 기한 없으면 잠금 내내(1.5초) 남는다
    expect(r.sawVerify).toBe(true);
    expect(r.maxVerify).toBeLessThanOrEqual(1);
    await waitFor(() => c.acked > before, 5000, '잠금 뒤 저장 ACK');
    const seqs = (await q<{ seq: string }>('select seq from model.ydoc_updates where area_id = $1 order by seq', [area])).map((x) => Number(x.seq));
    expect(seqs).toEqual(seqs.map((_, i) => i + 1)); // 빈틈 없음
  });

  it('[RP-R02][ARCH-13.1] 체크포인트 넣기가 끝나지 않으면 실행 기한에 취소 → 다시 넣기, 풀리면 체크포인트 · 뒤 갱신 저장 · ACK 재개', async () => {
    const srv = await startCollab(w.cfg(env), () => undefined);
    extra.push(srv);
    const area = await w.newArea('HR', '체크포인트기한');
    const name = docName(area, 1);
    const c = await client(srv, 'mod', name);
    addEntity(c.doc, { id: 'e-1', name: '먼저' });
    await waitFor(() => c.acked >= 2, 5000, '첫 저장');
    const before = c.acked;
    let cp: Promise<number> | undefined;
    const r = await watchWhileLocked('ydoc_checkpoints', 1500, async () => {
      cp = srv.ctls.get(name)!.checkpoint('before_import', { label: '기한', by: 'mod' });
      addEntity(c.doc, { id: 'e-2', name: '체크포인트 뒤' }); // 대기열에서 체크포인트 뒤
    });
    expect(r.maxAgeMs).toBeLessThan(1000);
    expect(r.sawCp).toBe(true);
    expect(r.maxCp).toBeLessThanOrEqual(1);
    await expect(cp).resolves.toBeGreaterThan(0);
    await waitFor(() => c.acked > before, 5000, '체크포인트 뒤 저장 ACK');
    expect((await q('select 1 from model.ydoc_checkpoints where area_id = $1 and kind = $2', [area, 'before_import'])).length).toBe(1);
  });
});
