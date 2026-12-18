// T-P6-G7B · F-1176 — 중지 타입 저장 잠금: 타입 사용 중지 · 옮기기(api — types.rules 배타 자문 잠금)와 모델 저장이 겹쳐도 중지 타입을 쓰는 갱신은 저장되지 않는다.
//  · 쓰기 판정: 사용 중지한 타입을 새로 쓰는 갱신 = reject CONFLICT_STATE · detail.reason 'retired'(api 타입 중지 거절과 같은 코드) · DB 행 0
//  · 동시성: 사용 중지 트랜잭션이 잠금을 쥔 채 진행 중일 때 저장 → 저장은 기다린다(ACK 없음) → 중지 커밋 뒤 거절(행 0) · 교착 없음
//  · 타입을 쓰지 않는 저장은 잠금을 기다리지 않는다
//  · 수정 1(TP6G7B-01 · 02 · 03): 타입 매핑 수정(types.rules 배타 → 시스템 행) ‖ 저장 교착 없음 · dom 칸의 중지 타입 · 시점 되돌리기(묶음)의 중지 타입
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import { SCHEMA_VER, addAttribute, addEntity, batchPath, createDoc, docName, entitiesMap, setAttr, type BatchRequest } from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'g7b-secret';
let w: World;
let app: CollabServer;
const open: TestClient[] = [];
const rows = async (area: string) => Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1`, [area]))[0]!.n);
async function connectSynced(name: string) {
  const c = await TestClient.open({ url: app.url, name, cookie: w.tok.mod, origin: `http://127.0.0.1:${app.port}` });
  open.push(c);
  await waitFor(() => c.of('ack').length > 0, 5000, `첫 동기화 ACK(${name})`);
  return c;
}
/** 시험 타입 — 추가 타입(사용) */
async function newType(ab: string, name: string) {
  await w.sql(`insert into types.logical_types (ab, name, arg, kind, status) values ($1, $2, '', 'add', '사용')`, [ab, name]);
}
const savedAcks = (c: TestClient) => c.of('ack').length;
/** DB 갱신을 모두 재생한 문서의 속성 타입(중복 없음 · 정렬) */
async function serverTypes(area: string): Promise<string[]> {
  const doc = new Y.Doc();
  for (const u of await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 order by ver, seq`, [area])) Y.applyUpdate(doc, new Uint8Array(u.update));
  const out = new Set<string>();
  entitiesMap(doc).forEach((e) => {
    const attrs = e.get('attrs');
    if (attrs instanceof Y.Map) attrs.forEach((a) => { const t = a instanceof Y.Map ? a.get('type') : undefined; if (typeof t === 'string') out.add(t); });
  });
  return [...out].sort();
}

/** 비동기 조건이 참이 될 때까지(고정 대기 없이 짧게 다시 본다) */
async function until(pred: () => Promise<boolean>, ms: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!(await pred())) {
    if (Date.now() - t0 > ms) throw new Error(`${what}을(를) ${ms}ms 안에 만족하지 못했습니다`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
/** 이 백엔드(pid)를 기다리는 다른 세션이 있는가 — 실제 잠금 대기(pg_blocking_pids) */
const blockedBy = async (pid: number) => Number((await w.sql<{ n: string }>(`select count(*) as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))`, [pid]))[0]!.n) > 0;
async function post(areaId: string, body: unknown) {
  const res = await fetch(`${app.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, 1)}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-g7b' }, body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
}

beforeAll(async () => {
  w = await startWorld();
  const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-g7b-')), 'secret');
  writeFileSync(secretFile, `${SECRET}\n`);
  app = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '10000' }), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  await app?.shutdown();
  await w?.stop();
});

describe('F-1176 중지 타입 저장 잠금', () => {
  it('[F-1176] 사용 중지한 타입을 새로 쓰는 갱신(새 속성 · 타입 바꿈) = reject CONFLICT_STATE · detail retired · 행 0, 사용 중 타입은 저장', async () => {
    await newType('QZA', 'G7B중지타입');
    await newType('QZB', 'G7B사용타입');
    await w.sql(`update types.logical_types set status = '중지' where ab = 'QZA'`);
    const area = await w.newArea('HR', '중지타입저장');
    const c = await connectSynced(docName(area, 1));
    // 사용 중 타입 — 저장된다
    const a0 = c.acked;
    addEntity(c.doc, { id: 'e-t1', name: '타입엔터티' });
    const aid = addAttribute(c.doc, 'e-t1', { name: '사용속성', type: 'QZB' });
    await waitFor(() => c.acked >= a0 + 2, 5000, '사용 타입 저장 ACK(엔터티 · 속성 갱신 둘)'); // 두 갱신이 따로 저장될 수 있다
    const n0 = await rows(area);
    expect(n0).toBeGreaterThan(0);
    expect(await serverTypes(area)).toEqual(['QZB']);
    // 새 속성에 중지 타입
    addAttribute(c.doc, 'e-t1', { name: '중지속성', type: 'QZA' });
    await waitFor(() => c.of('reject').length > 0, 5000, '중지 타입 새 속성 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-t1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
    // 있던 속성의 타입을 중지 타입으로 바꿈 — 새 연결(거부받은 클라이언트는 문서를 다시 받는다)
    c.destroy();
    const c2 = await connectSynced(docName(area, 1));
    expect(c2.doc.getMap('entities').has('e-t1')).toBe(true);
    setAttr(c2.doc, 'e-t1', aid, { type: 'QZA' });
    await waitFor(() => c2.of('reject').length > 0, 5000, '타입 바꿈 거부');
    expect(c2.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-t1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
    expect(await serverTypes(area), 'DB 갱신에 중지 타입 없음').toEqual(['QZB']);
  });

  it('[F-1176] 동시성 — 사용 중지 트랜잭션(types.rules 배타 잠금)이 진행 중일 때의 저장은 기다렸다가 중지 커밋 뒤 거절(행 0 · ACK 없음) · 교착 없음 · 타입 없는 저장은 기다리지 않음', async () => {
    await newType('QZC', 'G7B경합타입');
    const area = await w.newArea('HR', '중지타입경합');
    const c = await connectSynced(docName(area, 1));
    addEntity(c.doc, { id: 'e-r1', name: '경합엔터티' });
    await waitFor(() => c.of('ack').length > 1, 5000, '엔터티 저장');
    const n0 = await rows(area);
    // api setStatus와 같은 순서 — 자문 잠금(배타) → 행 바꿈, 커밋은 붙든다
    const api = await w.pg.pool.connect();
    try {
      await api.query('begin');
      await api.query(`select pg_advisory_xact_lock(hashtext('types.rules'))`);
      await api.query(`update types.logical_types set status = '중지', rev = rev + 1 where ab = 'QZC'`);
      // 타입을 쓰지 않는 저장은 잠금과 상관없이 저장된다
      const a1 = savedAcks(c);
      const t0 = Date.now();
      addEntity(c.doc, { id: 'e-r2', name: '타입없는엔터티' });
      await waitFor(() => savedAcks(c) > a1, 5000, '타입 없는 저장 — 잠금을 기다리지 않음');
      expect(Date.now() - t0).toBeLessThan(3000);
      const n1 = await rows(area);
      // 이 갱신의 쓰기 판정은 아직 커밋되지 않은 중지를 보지 못한다(사용) — 저장 트랜잭션이 공유 잠금에서 기다린다
      const a2 = savedAcks(c);
      addAttribute(c.doc, 'e-r1', { name: '경합속성', type: 'QZC' });
      await new Promise((r) => setTimeout(r, 1500));
      expect(savedAcks(c), '중지 트랜잭션이 끝날 때까지 ACK 없음').toBe(a2);
      const waiting = await w.sql<{ n: string }>(`select count(*) as n from pg_locks where locktype = 'advisory' and not granted`);
      expect(Number(waiting[0]!.n), '저장이 자문 잠금에서 기다린다').toBeGreaterThan(0);
      await api.query('commit');
      // 중지 커밋 뒤 — 저장 거절(문서를 내려 다시 적재) · 행 그대로
      await waitFor(() => c.closeReasons.includes('owner-conflict'), 10_000, '저장 거절 뒤 문서 내림');
      expect(savedAcks(c) === a2 || c.of('reject').some((r) => r.reason === 'CONFLICT_STATE')).toBe(true);
      expect(await rows(area)).toBe(n1);
      expect(n1).toBeGreaterThan(n0);
    } finally {
      await api.query('rollback').catch(() => undefined);
      api.release();
    }
    // 다시 붙은 문서에는 거절된 속성이 없다
    c.destroy();
    const c2 = await connectSynced(docName(area, 1));
    const attrs = (c2.doc.getMap('entities').get('e-r1') as { get(k: string): unknown } | undefined)?.get('attrs') as { size: number } | undefined;
    expect(attrs?.size ?? 0).toBe(0);
  });

  it('[TP6G7B-01] 타입 매핑 수정(catalog.service updateTypeMap 순서 — types.rules 배타 → 시스템 행 FOR NO KEY UPDATE) ‖ 타입 쓰는 저장 = 교착 없음 · 저장은 매핑 커밋 뒤 ACK', async () => {
    await newType('QZE', 'G7B매핑경합');
    const area = await w.newArea('HR', '매핑경합');
    const c = await connectSynced(docName(area, 1));
    addEntity(c.doc, { id: 'e-m1', name: '매핑엔터티' });
    await waitFor(() => savedAcks(c) > 1, 5000, '엔터티 저장');
    const n0 = await rows(area);
    const api = await w.pg.pool.connect();
    try {
      await api.query('begin');
      await api.query(`set local lock_timeout = '15s'`);
      const pid = Number((await api.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid);
      await api.query(`select pg_advisory_xact_lock(hashtext('types.rules'))`); // lockTypeRules
      const a0 = savedAcks(c);
      addAttribute(c.doc, 'e-m1', { name: '매핑속성', type: 'QZE' });
      // 저장 트랜잭션이 이 매핑 트랜잭션을 실제로 기다린다(고정 시간 대기가 아니라 pg_blocking_pids)
      await until(() => blockedBy(pid), 10_000, '저장이 types.rules에서 기다림');
      expect(savedAcks(c), '매핑 커밋 전 ACK 없음').toBe(a0);
      // lockSystem — 저장이 시스템 행을 먼저 잡고 있으면 여기서 교착(40P01)이 난다. collab은 교착으로 끊긴 저장을 다시 시도해 결국 ACK하므로
      // ACK만으로는 교착을 못 본다 — 교착 감지(deadlock_timeout 1s)보다 짧은 lock_timeout으로 ‘저장이 시스템 행을 쥐고 있지 않다’를 직접 단언한다
      await api.query(`set local lock_timeout = '500ms'`);
      await expect(api.query(`select code from catalog.systems where code = 'HR' for no key update`), '저장이 시스템 행을 쥔 채 types.rules를 기다리지 않는다').resolves.toBeDefined();
      await api.query('commit');
      await waitFor(() => savedAcks(c) > a0, 10_000, '매핑 커밋 뒤 저장 ACK');
      expect(c.of('reject')).toEqual([]);
      expect(c.closeReasons).not.toContain('owner-conflict');
      expect(await rows(area)).toBeGreaterThan(n0);
      expect(await serverTypes(area)).toEqual(['QZE']);
    } finally {
      await api.query('rollback').catch(() => undefined);
      api.release();
    }
  });

  it('[TP6G7B-02] dom 칸에만 중지 타입 축약(도메인명) — 새 속성 · dom만 바꿈 모두 reject CONFLICT_STATE · retired · 행 0', async () => {
    await newType('QZG', 'G7B도메인중지');
    await w.sql(`update types.logical_types set status = '중지' where ab = 'QZG'`);
    const area = await w.newArea('HR', '도메인중지타입');
    const c = await connectSynced(docName(area, 1));
    const a0 = c.acked;
    addEntity(c.doc, { id: 'e-d1', name: '도메인엔터티' });
    const aid = addAttribute(c.doc, 'e-d1', { name: '평범속성', dom: '코드V' });
    await waitFor(() => c.acked >= a0 + 2, 5000, '엔터티 · 속성 저장(갱신 둘)');
    const n0 = await rows(area);
    addAttribute(c.doc, 'e-d1', { name: '도메인속성', dom: '코드QZG' });
    await waitFor(() => c.of('reject').length > 0, 5000, 'dom 중지 타입 새 속성 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-d1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
    c.destroy();
    const c2 = await connectSynced(docName(area, 1));
    setAttr(c2.doc, 'e-d1', aid, { dom: '번호QZG' });
    await waitFor(() => c2.of('reject').length > 0, 5000, 'dom만 바꿈 거부');
    expect(c2.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-d1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0);
  });

  it('[TP6G7B-RR1-01] 옛 중지 축약명이 남은 기존 속성(D-110) — 도메인만 바꿈 · 지움은 저장, 같은 속성의 type을 다른 중지 타입으로 = reject retired', async () => {
    await newType('QZK', 'G7B옛중지');
    await newType('QZL', 'G7B또중지');
    await newType('QZM', 'G7B옛중지옆사용');
    const area = await w.newArea('HR', '옛중지축약명');
    const c = await connectSynced(docName(area, 1));
    const a0 = c.acked;
    addEntity(c.doc, { id: 'e-o1', name: '옛타입엔터티' });
    const aid = addAttribute(c.doc, 'e-o1', { name: '옛속성', type: 'QZK', dom: '코드QZK' });
    await waitFor(() => c.acked >= a0 + 2, 5000, '사용 중일 때 저장(갱신 둘)');
    // 사용 중지(D-110 — 이미 쓰던 속성에는 옛 축약명이 남는다)
    await w.sql(`update types.logical_types set status = '중지' where ab in ('QZK', 'QZL')`);
    const n0 = await rows(area);
    const a1 = c.acked;
    setAttr(c.doc, 'e-o1', aid, { dom: '' });
    await waitFor(() => c.acked >= a1 + 1, 5000, '도메인만 지움 저장 ACK');
    expect(await rows(area)).toBe(n0 + 1);
    const a2 = c.acked;
    setAttr(c.doc, 'e-o1', aid, { dom: '명QZM' });
    await waitFor(() => c.acked >= a2 + 1, 5000, '도메인만 바꿈 저장 ACK');
    expect(await rows(area)).toBe(n0 + 2);
    expect(c.of('reject')).toEqual([]);
    setAttr(c.doc, 'e-o1', aid, { type: 'QZL' });
    await waitFor(() => c.of('reject').length > 0, 5000, 'type을 다른 중지 타입으로 거부');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'CONFLICT_STATE', detail: { entityId: 'e-o1', reason: 'retired' } });
    expect(await rows(area)).toBe(n0 + 2);
  });

  it('[TP6G7B-03] 이전 시점에만 남은 타입을 중지한 뒤 그 시점으로 되돌리기(checkpoint_restore 묶음) = 422 rejected · type_retired · 문서 · DB 그대로', async () => {
    await newType('QZH', 'G7B시점타입');
    await newType('QZI', 'G7B바꾼타입');
    const area = await w.newArea('HR', '시점되돌리기중지');
    const eid = `cp-${area}`, aid = `cp-a-${area}`;
    const doc = createDoc({ systemCode: 'HR', area, ver: 1 });
    addEntity(doc, { id: eid, name: '시점엔터티', phys: 'CP_M', attrs: [{ id: aid, name: '시점속성', phys: 'CP_A', type: 'QZH' }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [area, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    const c = await connectSynced(docName(area, 1));
    const a0 = savedAcks(c);
    setAttr(c.doc, eid, aid, { type: 'QZI' });
    await waitFor(() => savedAcks(c) > a0, 5000, '타입 바꿈 저장');
    // 이제 QZH는 이전 시점에만 남는다 — 쓰는 곳 없음으로 중지된 상태
    await w.sql(`update types.logical_types set status = '중지' where ab = 'QZH'`);
    const n0 = await rows(area);
    const cps = Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_checkpoints where area_id = $1`, [area]))[0]!.n);
    const base = Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1`, [area]))[0]!.s ?? 0);
    const sessRev = Number((await w.sql<{ r: string }>(`select sess_rev as r from iam.users where id = 'mod'`))[0]!.r);
    const req: BatchRequest = {
      kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(area, 1, 'mod', randomUUID()), baseSeq: base,
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: '시험 mod', sessRev },
      origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: '작업본 전체 되돌리기', kind: 'work', target: `${area}:1`, why: '시점', sysCode: 'HR', after: { cpId: 'x' } },
      payload: { source: { kind: 'checkpoint', seq: 0, cpKind: 'manual' }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' },
    } as BatchRequest;
    const r = await post(area, req);
    expect(r.status, JSON.stringify(r.body)).toBe(422);
    expect(r.body).toMatchObject({ code: 'rejected', issues: [{ code: 'type_retired', path: `entities.${eid}.attrs.${aid}` }] });
    expect(await rows(area)).toBe(n0);
    expect(Number((await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_checkpoints where area_id = $1`, [area]))[0]!.n), '시점 체크포인트도 남기지 않음').toBe(cps);
    expect(((entitiesMap(c.doc).get(eid)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(aid)!).get('type')).toBe('QZI');
  });

  it('[F-1176] 저장 지연 — 타입을 쓰는 저장 20번의 평균(공유 자문 잠금 포함)을 남긴다', async () => {
    await newType('QZD', 'G7B지연타입');
    const area = await w.newArea('HR', '중지타입지연');
    const c = await connectSynced(docName(area, 1));
    addEntity(c.doc, { id: 'e-l', name: '지연엔터티' });
    await waitFor(() => c.of('ack').length > 1, 5000, '엔터티 저장');
    const typed: number[] = [], plain: number[] = [];
    for (let i = 0; i < 20; i++) {
      for (const [list, fn] of [[typed, () => addAttribute(c.doc, 'e-l', { name: `지연${i}`, type: 'QZD' })], [plain, () => addEntity(c.doc, { id: `e-p${i}`, name: `평${i}` })]] as const) {
        const a = savedAcks(c);
        const t = performance.now();
        fn();
        await waitFor(() => savedAcks(c) > a, 5000, '저장 ACK');
        list.push(performance.now() - t);
      }
    }
    const avg = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10;
    console.log(`[F-1176 저장 지연] 타입 쓰는 저장 평균 ${avg(typed)}ms · 타입 없는 저장 평균 ${avg(plain)}ms (20번씩)`);
    expect(typed).toHaveLength(20);
  });
});
