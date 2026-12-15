// T-P5-403 통합 — 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres(0000 ~ 마지막 마이그레이션).
// lib_flag 묶음(D-169 §7): 등록 → before_bulk 시점 · change_batches bulk + request_key · 접속자 문서에 lib = true · 같은 키 재응답 · 해제(칸 삭제) ·
// 참조 · 지운 엔터티 400(issues ref · deleted). 서브타입 칸 쓰기 거부: reject MODEL_SUBTYPE_INVALID + detail(저장 안 됨).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import { SCHEMA_VER, addEntity, batchPath, createDoc, deleteEntity, docName, entitiesMap, movePath, setEntitySubtype, type LibFlagPayload } from '@neodb/model-doc';
import type { BatchRequest } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { runBatchTx } from '../../src/batch/tx.js';
import { libFlagKind } from '../../src/batch/kinds/lib-flag.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'w2-403-secret';
const SRC = '00000000-0000-4000-8000-0000000000aa';

describe('통합: W2 모델 문서 칸(T-P5-403)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const open = async (who: string, areaId: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);
  const lastSeq = async (areaId: string) => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = 1`, [areaId]))[0]!.s ?? 0);

  async function post(areaId: string, body: unknown, route = batchPath(COLLAB_RPC_PREFIX, areaId, 1)) {
    const res = await fetch(`${srv.rpcUrl}${route}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-403' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }
  const libReq = async (areaId: string, payload: LibFlagPayload, key: string, who = 'mod') => ({
    kind: 'lib_flag', requestKey: `lib_flag:${areaId}:${key}`, baseSeq: await lastSeq(areaId),
    expect: { importBatchId: null, importBatchRev: null }, actor: { id: who, name: `시험 ${who}`, sessRev: await sessRev(who) },
    origin: { ip: '127.0.0.1', ua: null, requestId: null },
    audit: { act: payload.lib ? '공통 엔터티 등록' : '공통 엔터티 등록 해제', kind: 'work', target: payload.entityId, why: '', sysCode: 'HR' },
    payload,
  });

  /** 영역 — 고객(PK · 구분) · 개인고객 · 지운 엔터티 · 참조 사본. seq 0 체크포인트 */
  async function area(name: string) {
    const areaId = await w.newArea('HR', name);
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: 'e-sup', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-pk', name: '고객번호', phys: 'CUST_NO', pk: true }, { id: 'a-disc', name: '구분', phys: 'CUST_GB' }] });
    addEntity(doc, { id: 'e-k1', name: '개인고객', phys: 'TB_PCUST' });
    addEntity(doc, { id: 'e-del', name: '지운것' });
    deleteEntity(doc, 'e-del', { by: 'mod' });
    addEntity(doc, { id: 'e-ref', name: '코드', phys: 'TB_CD', ref: { area: SRC, id: 'e-src', ver: 1 } });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    return areaId;
  }

  beforeAll(async () => {
    w = await startWorld();
    const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-403-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[BH-model-549] lib_flag 등록 · 재응답 · 해제 — before_bulk 시점 · change_batches bulk + request_key · 접속자 문서 반영', async () => {
    const areaId = await area('공통-등록');
    const a = await open('mod', areaId);
    const reg = await libReq(areaId, { entityId: 'e-k1', lib: true }, 'k1-on');
    const r = await post(areaId, reg);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ replayed: false, applied: 1 });
    await waitFor(() => entitiesMap(a.doc).get('e-k1')?.get('lib') === true, 10_000, '등록 반영');
    const cb = await w.sql<{ kind: string; request_key: string }>(`select kind, request_key from model.change_batches where id = $1`, [r.body!.changeBatchId]);
    expect(cb).toEqual([{ kind: 'bulk', request_key: reg.requestKey }]);
    const cp = await w.sql<{ kind: string; label: string }>(`select kind, label from model.ydoc_checkpoints where area_id = $1 and kind = 'before_bulk'`, [areaId]);
    expect(cp).toEqual([{ kind: 'before_bulk', label: '공통 엔터티 등록 전' }]);
    // 같은 키 = 재응답(다시 쓰지 않음)
    const again = await post(areaId, reg);
    expect(again.body).toMatchObject({ replayed: true, changeBatchId: r.body!.changeBatchId });
    // 해제 = 칸 삭제
    const off = await post(areaId, await libReq(areaId, { entityId: 'e-k1', lib: false }, 'k1-off'));
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    await waitFor(() => entitiesMap(a.doc).get('e-k1')?.has('lib') === false, 10_000, '해제 반영');
  });

  it('[BH-model-549] 참조 · 지운 · 없는 엔터티는 400 bad_request(issues ref · deleted) — 문서 · 순번 그대로', async () => {
    const areaId = await area('공통-거부');
    await open('mod', areaId);
    const seq0 = await lastSeq(areaId);
    for (const [id, code] of [['e-ref', 'ref'], ['e-del', 'deleted'], ['e-none', 'deleted']] as const) {
      const r = await post(areaId, await libReq(areaId, { entityId: id, lib: true }, `bad-${id}`));
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      expect(r.body).toMatchObject({ code: 'bad_request', issues: [{ code, path: `entities.${id}` }] });
    }
    expect(await lastSeq(areaId)).toBe(seq0);
  });

  it('[BH-model-548] 서브타입 칸 쓰기 — 전제를 어기면 reject MODEL_SUBTYPE_INVALID + detail(저장 안 됨), 맞는 정의는 저장', async () => {
    const areaId = await area('서브타입');
    const a = await open('mod', areaId);
    const seq0 = await lastSeq(areaId);
    setEntitySubtype(a.doc, 'e-sup', { kind: 'incl', disc: null, kids: [], phys: 'split' });
    await waitFor(() => a.of('reject').length > 0, 10_000, '거부');
    expect(a.of('reject')[0]).toMatchObject({ reason: 'MODEL_SUBTYPE_INVALID', detail: { entityId: 'e-sup', reason: 'noKids' } });
    expect(await lastSeq(areaId)).toBe(seq0);
    const b = await open('mod2', areaId);
    setEntitySubtype(b.doc, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1'] });
    await waitFor(() => b.lastAckSeq > seq0, 10_000, '저장 ACK');
    expect(b.of('reject')).toEqual([]);
    expect(await lastSeq(areaId)).toBe(b.lastAckSeq);
    const saved = await w.sql<{ n: string }>(`select count(*) as n from model.ydoc_updates where area_id = $1 and ver = 1 and seq > $2`, [areaId, seq0]);
    expect(Number(saved[0]!.n)).toBe(1);
  });

  for (const [waiting, first] of [['e-sup', 'e-k1'], ['e-k1', 'e-sup']] as const) {
    it(`[ERD-06][TP5403-07] ${waiting}의 move_in 대기 중 ${first}가 먼저 커밋되면 저장된 상위가 승격된 하위 id를 잇는다`, async () => {
      const src = await area(`이동원본-${waiting}`);
      const a = await open('mod', src);
      setEntitySubtype(a.doc, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1'] });
      await waitFor(() => a.lastAckSeq > 0, 5000, '원본 서브타입 저장');
      const tgt = await w.newArea('HR', `이동대상-${waiting}`);
      const saved = createDoc({ systemCode: 'HR', area: tgt, ver: 1 });
      addEntity(saved, { id: 'loc-k1', name: '개인고객', phys: 'TB_PCUST', ref: { area: src, id: 'e-k1', ver: 1 } });
      await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [tgt, Buffer.from(Y.encodeStateAsUpdate(saved)), SCHEMA_VER]);
      await open('mod', tgt);
      const move = async (entityId: string) => post(src, {
        kind: 'move', requestKey: `${src}-${entityId}`, entityId, from: { areaId: src, ver: 1, baseSeq: await lastSeq(src) }, to: { areaId: tgt, ver: 1 },
        actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') }, origin: { ip: '127.0.0.1', ua: null, requestId: null },
        audit: { act: '엔터티 영역 이동', kind: 'work', target: entityId, why: '서브타입 이동', sysCode: 'HR' },
      }, movePath(COLLAB_RPC_PREFIX));

      // 첫 요청이 대상 쓰기 차례를 얻기 직전에 멈춘다. 다른 이동이 커밋된 뒤에만 실제 차례를 신청한다.
      const ctl = srv.ctls.get(docName(tgt, 1))!;
      const begin = ctl.batchBegin.bind(ctl);
      let release!: () => void;
      const hold = new Promise<void>((resolve) => { release = resolve; });
      const gate = vi.spyOn(ctl, 'batchBegin').mockImplementationOnce(async (...args) => { await hold; return begin(...args); });
      const pending = move(waiting);
      try {
        await waitFor(() => gate.mock.calls.length === 1, 5000, '첫 move_in 쓰기 차례 대기');
        const r = await move(first);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(r.body).toMatchObject({ in: { seqTo: 1 }, replayed: false });
      } finally { release(); gate.mockRestore(); }
      const r = await pending;
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ in: { seqTo: 2 }, replayed: false });
      const updates = await w.sql<{ update: Buffer }>('select update from model.ydoc_updates where area_id = $1 and ver = 1 order by seq', [tgt]);
      expect(updates).toHaveLength(2);
      for (const row of updates) Y.applyUpdate(saved, row.update);
      expect(entitiesMap(saved).get('loc-k1')!.has('ref')).toBe(false);
      expect(entitiesMap(saved).get('e-sup')!.get('sub')).toMatchObject({ kids: ['loc-k1'] });
    });
  }

  it('[BH-model-549] 수정 1 TP5403-01 — 편집자가 공동 편집으로 lib를 바꾸면 reject lib-modified(저장 안 됨), lib_flag 묶음은 같은 칸을 바꾼다', async () => {
    const areaId = await area('공통-손편집');
    const a = await open('mod', areaId);
    const seq0 = await lastSeq(areaId);
    a.doc.transact(() => { entitiesMap(a.doc).get('e-k1')!.set('lib', true); });
    await waitFor(() => a.of('reject').length > 0, 10_000, '거부');
    expect(a.of('reject')[0]).toMatchObject({ reason: 'lib-modified', issues: [{ code: 'lib-modified', path: 'entities.e-k1.lib' }] });
    expect(await lastSeq(areaId)).toBe(seq0);
    const ctl = srv.ctls.get(docName(areaId, 1))!;
    expect(entitiesMap(ctl.document).get('e-k1')!.has('lib')).toBe(false);
    const r = await post(areaId, await libReq(areaId, { entityId: 'e-k1', lib: true }, 'hand-ok'));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(entitiesMap(ctl.document).get('e-k1')!.get('lib')).toBe(true);
  });

  it('[BH-model-549] 수정 1 TP5403-02 — 같은 키에 다른 본문은 409 stale(request_key_reused), 권한을 잃은 뒤(세션 rev 바뀜) 같은 키 재요청은 403(200 아님)', async () => {
    const areaId = await area('공통-재응답');
    await open('mod3', areaId);
    const reg = await libReq(areaId, { entityId: 'e-k1', lib: true }, 'k-re', 'mod3');
    const first = await post(areaId, reg);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect((await post(areaId, reg)).body).toMatchObject({ replayed: true, changeBatchId: first.body!.changeBatchId });
    for (const other of [{ ...reg, payload: { entityId: 'e-k1', lib: false } }, { ...reg, payload: { entityId: 'e-sup', lib: true } }]) {
      const o = await post(areaId, other);
      expect(o.status, JSON.stringify(o.body)).toBe(409);
      expect(o.body).toMatchObject({ code: 'stale' });
      expect(String(o.body!.message)).toMatch(/^request_key_reused/);
    }
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod3'`);
    const gone = await post(areaId, reg);
    expect(gone.status, JSON.stringify(gone.body)).toBe(403);
    expect(gone.body).toMatchObject({ code: 'revoked' });
  });

  it('[BH-model-549] 수정 2 TP5403-02 — 사전 조회 뒤 첫 요청이 커밋된 경합: 저장 트랜잭션 안 재응답도 영역 · 버전을 견줘 다른 영역 · 같은 키는 409 request_key_reused', async () => {
    const a1 = await area('공통-경합1');
    const a2 = await area('공통-경합2');
    await open('mod', a1);
    const reg1 = await libReq(a1, { entityId: 'e-k1', lib: true }, 'k-race');
    const first = await post(a1, reg1);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    // 다른 영역의 같은 키 요청이 사전 조회(replayWithin)를 지난 뒤 위 첫 요청이 커밋된 상황 — 저장 트랜잭션(runBatchTx)만 다시 본다
    const reg2 = { ...(await libReq(a2, { entityId: 'e-k1', lib: true }, 'k-race')), requestKey: reg1.requestKey };
    const ctx = { areaId: a2, ver: 1, changeBatchId: '00000000-0000-4000-8000-00000000c0de', at: new Date().toISOString() };
    const run = runBatchTx({
      db: w.pg.db, areaId: a2, ver: 1, req: reg2 as unknown as BatchRequest, handler: libFlagKind, ctx,
      built: { createdIds: [], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: null },
      update: new Uint8Array(), keys: [], seq: 1, cpSeq: 0, cpState: new Uint8Array(), deadline: Date.now() + 5000,
    });
    await expect(run).rejects.toMatchObject({ code: 'stale' });
    await expect(run).rejects.toThrow(/request_key_reused/);
    const n = await w.sql<{ n: string }>(`select count(*) as n from model.change_batches where area_id = $1`, [a2]);
    expect(Number(n[0]!.n)).toBe(0);
  });
});
