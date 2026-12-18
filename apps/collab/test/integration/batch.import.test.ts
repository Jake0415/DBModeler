// T-P2-403b 통합 — 서버 묶음 적용 끝점을 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres로.
// 기존 영역 가져오기(한 커밋 — 갱신 · before_import · change_batches · 묶음 행 · 감사) · 멱등 · 감사 실패 되돌림 · 묶음 중 동시 편집 ·
// 동료 편집 보호 · 쓰기 검증 거부 · review 423 · 재검사 403 · 연결 없는 문서 · 재시작 · 가져오기 취소(removeIds만) · 시험용 종류 시간 초과 · F-495.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import {
  addEntity, addRelation, batchPath, batchRequestKey, canonicalize, createDoc, deleteEntity, docName, entitiesMap, liveItems, relationsMap, SCHEMA_VER, type BatchRequest,
} from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { replayUpdate } from '../../src/doc-ctl.js';
import type { BatchKindHandler } from '../../src/batch/types.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'batch-test-secret';
const sha = (s: string) => s.padEnd(64, '0').slice(0, 64);
const fixture = JSON.parse(readFileSync(new URL('../../../../packages/model-doc/test/fixtures/batch-import-request.json', import.meta.url), 'utf8')) as BatchRequest;

/** 시험용 종류(bulk 자리 — 이 시험에서만 등록): build가 엔터티 하나를 더하고, 모드에 따라 업무 단계에서 기다리거나 끊어진 관계를 만든다 */
let testMode: 'ok' | 'slow' | 'dangling' = 'ok';
const testKind: BatchKindHandler = {
  kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
  async replay() { return null; },
  build(doc) {
    const id = randomUUID();
    doc.transact(() => {
      addEntity(doc, { id, name: '시험 묶음', phys: `T_${id.slice(0, 8)}` });
      if (testMode === 'dangling') addRelation(doc, { id: randomUUID(), from: id, to: 'no-such-entity', kind: 'nonid' });
    });
    return { createdIds: [id], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: '시험 묶음 전' };
  },
  async check() { /* 업무 상태 없음 */ },
  async businessTx() { if (testMode === 'slow') await new Promise((r) => setTimeout(r, 1_500)); },
};

describe('통합: 서버 묶음 적용 끝점(T-P2-403b)', () => {
  let w: World;
  let srv: CollabServer;
  let secretFile: string;
  const clients: TestClient[] = [];
  const env = () => ({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '1000' });
  const start = (extra: Record<string, string> = {}) => startCollab(w.cfg({ ...env(), ...extra }), () => undefined, { kinds: [testKind] });
  const open = async (who: string, areaId: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);

  async function post(areaId: string, body: unknown, o: { secret?: string; ver?: number; s?: CollabServer } = {}) {
    const res = await fetch(`${(o.s ?? srv).rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, o.ver ?? 1)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': o.secret ?? SECRET, 'x-request-id': 'rid-403b' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }

  /** 기존 영역(엔터티 GRD_M 하나 — seq 0 체크포인트) + 가져오기 묶음 행 · 초안 */
  async function existingArea(name: string) {
    const areaId = await w.newArea('HR', name);
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: `grd-${areaId}`, name: '직급', phys: 'GRD_M', attrs: [{ id: `grd-cd-${areaId}`, name: '직급코드', phys: 'GRD_CD', pk: true, nn: true }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    return areaId;
  }
  async function importBatch(areaId: string, tables: string[], o: { who?: string; target?: boolean; revive?: Record<string, string> } = {}) {
    const id = randomUUID();
    const draft = { ver: 1, tables: tables.map((t) => ({ phys: t, logical: `표 ${t}`, desc: null, logicalAlts: [], descAlts: [], columns: [
      { phys: 'ID', logical: '아이디', t: 'VARCHAR2', len: '10', scale: null, pk: true, required: true, defaultValue: null, desc: null, fkCand: null },
      { phys: 'GRD_CD', logical: '직급코드', t: 'VARCHAR2', len: '5', scale: null, pk: false, required: false, defaultValue: "'A'", desc: null, fkCand: null },
    ] })) };
    const plan = {
      tables: tables.map((t) => (o.revive?.[t] ? { phys: t, action: 'revive', revive: { source: 'deleted', entityId: o.revive[t] } } : { phys: t, action: 'add', revive: null })),
      relations: o.target === false ? [] : tables.map((t) => ({ child: t, parentKind: 'target', parentPhys: 'GRD_M', parentAreaId: areaId, parentEntityId: `grd-${areaId}`, columns: [{ col: 'GRD_CD', parentCol: 'GRD_CD' }], status: 'new', take: true })),
    };
    await w.sql(`insert into intake.batches (id, kind, system_code, target, area_id, status, rev, by, file_name, file_key, file_sha256, file_bytes, base_ver, base_seq)
      values ($1, 'model_def', 'HR', 'existing_area', $2, 'ready', 1, $3, '정의서.xlsx', 'k', $4, 10, 1, 0)`, [id, areaId, o.who ?? 'mod', sha(id.replace(/-/g, ''))]);
    await w.sql(`insert into intake.model_drafts (batch_id, draft_ver, draft, plan, plan_seq) values ($1, 1, $2, $3, 0)`, [id, JSON.stringify(draft), JSON.stringify(plan)]);
    return { id, draft, plan };
  }
  async function importReq(areaId: string, b: { id: string; draft: unknown; plan: unknown }, o: { who?: string; baseSeq?: number; rev?: number; act?: string } = {}): Promise<BatchRequest> {
    const who = o.who ?? 'mod';
    const rev = o.rev ?? 1;
    return {
      ...fixture, requestKey: batchRequestKey('import_excel', b.id, rev), baseSeq: o.baseSeq ?? 0,
      expect: { importBatchId: b.id, importBatchRev: rev, planSeq: 0 },
      actor: { id: who, name: `시험 ${who}`, sessRev: await sessRev(who) },
      audit: { act: o.act ?? '모델 엑셀 가져오기', kind: 'work', target: `정의서.xlsx (${b.id})`, why: `기존 업무 영역 ${areaId} · 추가만 · 테이블 n`, sysCode: 'HR', after: { batchId: b.id } },
      payload: { batchId: b.id, fileHash: 'h', fileName: '정의서.xlsx', draft: b.draft, plan: b.plan, otherEntities: {}, reviveEntities: {} },
    } as BatchRequest;
  }
  const count = async (t: string, where: string, p: unknown[]) => Number((await w.sql<{ n: string }>(`select count(*) as n from ${t} where ${where}`, p))[0]!.n);

  beforeAll(async () => {
    w = await startWorld();
    secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-403b-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await start();
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[RV-R02][F-422][ARCH-13.5] 기존 영역 가져오기 — 연결된 두 클라이언트에 반영 · 순번 연속 · before_import = 직전 순번 · change_batches · 묶음 행 applied · 감사가 한 커밋', async () => {
    const areaId = await existingArea('가져오기 대상');
    const a = await open('mod', areaId), b = await open('mod2', areaId);
    a.doc.transact(() => { addEntity(a.doc, { name: '먼저 그린 것', phys: 'PRE_M' }); });
    await waitFor(() => a.lastAckSeq === 1, 10_000, '먼저 그린 것 저장');
    const ib = await importBatch(areaId, ['EMP_M']);
    const r = await post(areaId, await importReq(areaId, ib, { baseSeq: 1 }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ seqFrom: 2, seqTo: 2, replayed: false });
    const cb = r.body!.changeBatchId as string;
    expect((r.body!.linkedRelIds as string[]).length).toBe(1);
    for (const c of [a, b]) {
      await waitFor(() => liveItems(c.doc).entities.some((e) => e.phys === 'EMP_M'), 10_000, '가져온 엔터티 방송');
      await waitFor(() => c.of('batch').length > 0, 10_000, 'batch 알림');
      expect(c.of('batch')[0]).toEqual({ t: 'batch', kind: 'import_excel', changeBatchId: cb, seqTo: 2 });
    }
    const emp = liveItems(a.doc).entities.find((e) => e.phys === 'EMP_M')!;
    expect(emp.attrs.find((x) => x.phys === 'GRD_CD')!.defaultValue).toBe("'A'"); // F-417 칸도 서버 묶음으로
    const seqs = (await w.sql<{ seq: string; batch_id: string | null; user_id: string | null }>(`select seq, batch_id, user_id from model.ydoc_updates where area_id = $1 order by seq`, [areaId]));
    expect(seqs.map((x) => Number(x.seq))).toEqual([1, 2]);
    expect(seqs[1]).toMatchObject({ batch_id: cb, user_id: 'mod' });
    expect(await w.sql(`select seq, label, by from model.ydoc_checkpoints where area_id = $1 and kind = 'before_import'`, [areaId])).toEqual([{ seq: '1', label: '엑셀 가져오기 전 — 정의서.xlsx', by: 'mod' }]);
    const [cbr] = await w.sql<{ kind: string; seq_from: string; created_ids: string[]; file_hash: string }>(`select kind, seq_from, created_ids, file_hash from model.change_batches where id = $1`, [cb]);
    expect(cbr).toMatchObject({ kind: 'import_excel', seq_from: '2', file_hash: 'h' });
    expect(cbr!.created_ids).toContain(emp.id);
    expect(await w.sql(`select status, rev, change_batch_id from intake.batches where id = $1`, [ib.id])).toEqual([{ status: 'applied', rev: '2', change_batch_id: cb }]);
    const [au] = await w.sql<{ act: string; actor_id: string; sys_code: string; after: Record<string, unknown> }>(`select act, actor_id, sys_code, after from audit.events where target like $1`, [`%${ib.id}%`]);
    expect(au).toMatchObject({ act: '모델 엑셀 가져오기', actor_id: 'mod', sys_code: 'HR', after: { batchId: ib.id, changeBatchId: cb, seqFrom: 2, seqTo: 2, requestId: 'req-1' } }); // 요청 본문의 origin.requestId가 우선(없으면 X-Request-Id)
    expect(await count('model.item_changes', 'area_id = $1 and seq = 2 and batch_id = $2', [areaId, cb])).toBeGreaterThan(0);
    // 묶음 뒤 사용자 쓰기는 다음 순번으로 이어진다
    b.doc.transact(() => { addEntity(b.doc, { name: '뒤에 그린 것', phys: 'POST_M' }); });
    await waitFor(() => b.lastAckSeq === 3, 10_000, '묶음 뒤 저장');
    expect(canonicalize(liveItems(a.doc))).toBe(canonicalize(liveItems(b.doc)));
  });

  it('[F-1650][TP5209-01] import_dbcat — change_batches kind import_dbcat · 시점 ‘DB 카탈로그 가져오기 전 — <파일>’ · 같은 묶음 안에서 가져온 테이블 보기(추가한 엔터티만 · imp = 묶음 id)', async () => {
    const areaId = await existingArea('DB 카탈로그 가져오기 대상');
    const a = await open('mod', areaId);
    a.doc.transact(() => { addEntity(a.doc, { name: '먼저 그린 것', phys: 'PRE_M' }); });
    await waitFor(() => a.lastAckSeq === 1, 10_000, '먼저 그린 것 저장');
    const ib = await importBatch(areaId, ['DBC_EMP_M', 'DBC_DEPT_M']); // 같은 시스템 다른 영역(앞 시험)의 EMP_M과 이름이 겹치지 않게
    const file = 'DB 카탈로그 CAT-HR-OP-1', viewName = '가져온 테이블 (DB 카탈로그 CAT-HR-OP-1)';
    const base = await importReq(areaId, ib, { act: 'DB 카탈로그에서 모델로 가져오기', baseSeq: 1 });
    const r = await post(areaId, {
      ...base, kind: 'import_dbcat', requestKey: batchRequestKey('import_dbcat', ib.id, 1),
      payload: { ...(base.payload as Record<string, unknown>), fileName: file, view: { name: viewName } },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const cb = r.body!.changeBatchId as string;
    await waitFor(() => a.of('batch').length > 0 && liveItems(a.doc).views.some((v) => v.name === viewName), 10_000, '보기 방송');
    expect(a.of('batch')[0]).toEqual({ t: 'batch', kind: 'import_dbcat', changeBatchId: cb, seqTo: 2 });
    const items = liveItems(a.doc);
    const emp = items.entities.find((e) => e.phys === 'DBC_EMP_M')!, dept = items.entities.find((e) => e.phys === 'DBC_DEPT_M')!;
    const view = items.views.find((v) => v.name === viewName)!;
    expect(view.imp).toBe(ib.id);
    // 계획 순서(DBC_EMP_M · DBC_DEPT_M)대로 · 기존 엔터티(GRD_M · PRE_M)는 넣지 않는다
    expect(view.pos.map((p) => p.entity).sort()).toEqual([emp.id, dept.id].sort());
    expect(view.pos.find((p) => p.entity === emp.id)).toEqual({ entity: emp.id, x: 60, y: 60 });
    expect(view.pos.find((p) => p.entity === dept.id)).toEqual({ entity: dept.id, x: 440, y: 60 });
    const [cbr] = await w.sql<{ kind: string; created_ids: string[] }>(`select kind, created_ids from model.change_batches where id = $1`, [cb]);
    expect(cbr!.kind).toBe('import_dbcat');
    expect(cbr!.created_ids).toEqual(expect.arrayContaining([emp.id, dept.id]));
    expect(cbr!.created_ids).not.toContain(view.id); // 가져오기 취소(removeIds)는 엔터티 · 속성 · 관계만
    expect(await w.sql(`select seq, label from model.ydoc_checkpoints where area_id = $1 and kind = 'before_import'`, [areaId])).toEqual([{ seq: '1', label: `DB 카탈로그 가져오기 전 — ${file}` }]);
    // 보기도 같은 갱신(순번 2) · 같은 묶음의 항목 변경
    expect(await count('model.item_changes', 'area_id = $1 and seq = 2 and batch_id = $2 and item_key = $3', [areaId, cb, view.id])).toBe(1);
    expect(await w.sql(`select status, change_batch_id from intake.batches where id = $1`, [ib.id])).toEqual([{ status: 'applied', change_batch_id: cb }]);
  });

  it('[F-1672][TP6302-02][ARCH-13.1] DB 카탈로그 가져오기 취소 — 그 묶음이 만든 보기를 동료가 고쳤으면 409 plan_changed(review kind view) · 보기 그대로, 다시 계획하면 같은 grp로 지운다', async () => {
    const areaId = await existingArea('가져온 보기 취소');
    const ib = await importBatch(areaId, ['VW_EMP_M']);
    const viewName = '가져온 테이블 (DB 카탈로그 CAT-HR-OP-9)';
    const base = await importReq(areaId, ib, { act: 'DB 카탈로그에서 모델로 가져오기' });
    const r = await post(areaId, {
      ...base, kind: 'import_dbcat', requestKey: batchRequestKey('import_dbcat', ib.id, 1),
      payload: { ...(base.payload as Record<string, unknown>), fileName: 'DB 카탈로그 CAT-HR-OP-9', view: { name: viewName } },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = await open('mod', areaId);
    await waitFor(() => liveItems(c.doc).views.some((v) => v.name === viewName), 10_000, '보기 적재');
    const emp = liveItems(c.doc).entities.find((e) => e.phys === 'VW_EMP_M')!;
    const view = liveItems(c.doc).views.find((v) => v.name === viewName)!;
    // 접속 때 클라이언트 동기화 쓰기(서버가 이미 가진 내용 — doc-ctl enqueueAck)의 ACK를 먼저 받는다(G6 F-1672 시간 초과):
    // 이 ACK가 늦으면 seq0이 0으로 읽히고, 그 ACK와 아래 편집의 ACK가 한 번에 묶여({ seq: 2, n: 2 }) ‘seq0 + 1’이 오지 않는다.
    await waitFor(() => c.acked >= 1, 10_000, '접속 동기화 ACK');
    const seq0 = c.lastAckSeq;
    c.doc.getMap<Y.Map<unknown>>('views').get(view.id)!.set('name', '동료가 고친 보기');
    await waitFor(() => c.lastAckSeq === seq0 + 1, 10_000, '보기 고침 저장');
    const undo = async (baseSeq: number) => post(areaId, {
      ...fixture, kind: 'restore', requestKey: batchRequestKey('restore', ib.id, 2), baseSeq, expect: { importBatchId: ib.id, importBatchRev: 2 },
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: 'DB 카탈로그 가져오기 취소', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
      payload: { changeBatchId: r.body!.changeBatchId as string, alsoRemove: [], removeIds: [emp.id, ...emp.attrs.map((a) => a.id)] },
    });
    expect(await undo(seq0)).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: view.id, kind: 'view', why: 'changed' }] } });
    expect(liveItems(c.doc).views.map((v) => v.id)).toContain(view.id);
    expect(liveItems(c.doc).entities.map((e) => e.id)).toContain(emp.id);
    // 고친 것을 본 뒤(기준 순번 = 고침 뒤) 다시 취소하면 엔터티와 함께 보기도 같은 grp로 지운다
    const ok = await undo(seq0 + 1);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const grp = ok.body!.changeBatchId as string;
    await waitFor(() => !liveItems(c.doc).views.some((v) => v.id === view.id), 10_000, '보기 지움 방송');
    expect((c.doc.getMap<Y.Map<unknown>>('views').get(view.id)!.get('del') as { grp: string }).grp).toBe(grp);
    expect((entitiesMap(c.doc).get(emp.id)!.get('del') as { grp: string }).grp).toBe(grp);
  });

  it('[F-805] 영역의 첫 편집이 엑셀 가져오기면 — 같은 커밋에 작성 상태 기록 doing · rev 1 · 시작일(T-P3-013에서 바뀜)', async () => {
    const areaId = await existingArea('가져오기 첫편집');
    const ib = await importBatch(areaId, ['WT_M']);
    const r = await post(areaId, await importReq(areaId, ib, { baseSeq: 0 }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await w.sql(`select work_st, work_rev, work_start_at from model.model_versions where area_id = $1 and ver = 1`, [areaId]))
      .toEqual([{ work_st: 'doing', work_rev: '1', work_start_at: expect.any(Date) }]);
  });

  it('[F-422] 같은 requestKey 두 번 → 묶음 하나 · 두 번째는 replayed(DB 근거)', async () => {
    const areaId = await existingArea('멱등');
    const ib = await importBatch(areaId, ['IDEM_M']);
    const req = await importReq(areaId, ib);
    const r1 = await post(areaId, req), r2 = await post(areaId, req);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ replayed: true, changeBatchId: r1.body!.changeBatchId, seqFrom: r1.body!.seqFrom, createdIds: r1.body!.createdIds });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(1);
    // rev가 다른 요청(같은 묶음) = 409 stale
    const stale = await post(areaId, await importReq(areaId, ib, { rev: 5 }));
    expect(stale).toMatchObject({ status: 409, body: { code: 'stale' } });
  });

  it('[ARCH-13.5][F-422] 감사 넣기 실패 → 500 audit_failed · 모델 행 · 업무 상태 · 문서 모두 그대로(한 트랜잭션)', async () => {
    const areaId = await existingArea('감사 실패');
    const c = await open('mod', areaId);
    const before = canonicalize(liveItems(c.doc));
    await w.sql(`create or replace function public.t403b_fail_audit() returns trigger language plpgsql as $$ begin if new.act like '%실패주입%' then raise exception 'audit inject'; end if; return new; end $$`);
    await w.sql(`create trigger t403b_fail_audit before insert on audit.events for each row execute function public.t403b_fail_audit()`);
    try {
      const ib = await importBatch(areaId, ['AUD_M']);
      const r = await post(areaId, await importReq(areaId, ib, { act: '감사 실패주입' }));
      expect(r).toMatchObject({ status: 500, body: { code: 'audit_failed' } });
      expect(await count('model.ydoc_updates', 'area_id = $1', [areaId])).toBe(0);
      expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
      expect(await count('model.ydoc_checkpoints', `area_id = $1 and kind = 'before_import'`, [areaId])).toBe(0);
      expect(await w.sql(`select status, rev from intake.batches where id = $1`, [ib.id])).toEqual([{ status: 'ready', rev: '1' }]);
      await new Promise((r) => setTimeout(r, 100));
      expect(canonicalize(liveItems(c.doc))).toBe(before);
      // 다시 보내면(감사 정상) 반영된다
      const ok = await post(areaId, await importReq(areaId, ib));
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      await waitFor(() => liveItems(c.doc).entities.some((e) => e.phys === 'AUD_M'), 10_000, '다시 보낸 묶음');
    } finally {
      await w.sql(`drop trigger t403b_fail_audit on audit.events`);
    }
  });

  it.each([['보통 서버', false], ['느린 서버(F-1180)', true]] as const)('[F-422][ARCH-13.1] 묶음 중 동시 편집(%s) — 3명 × 100 갱신 + 묶음 1건 → 세 문서 같음 · 순번 빈틈없음 · ACK된 쓰기 손실 0', async (_name, slow) => {
    const areaId = await existingArea(`동시 편집 ${slow ? '느림' : '보통'}`);
    // F-1180: 느린 서버 흉내 — 셋째 연결은 세션 조회가 늦어 첫 동기화 ACK가 접속 뒤에 오고 편집도 맨 뒤로 밀리며, 마지막 갱신의 저장도 늦다
    const sid3 = createHash('sha256').update(w.tok.mod3!).digest('hex');
    const { liveSessions, saveBatch } = srv.store;
    const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let letFirst!: () => void;
    let first: Promise<void> | null = new Promise<void>((r) => { letFirst = r; });
    if (slow) {
      srv.store.liveSessions = async (ids) => {
        if (ids.includes(sid3)) await (first ?? nap(10));
        return liveSessions.call(srv.store, ids);
      };
      srv.store.saveBatch = async (a, v, rows, cp) => {
        if (rows.at(-1)!.seq === 301) await nap(300);
        return saveBatch.call(srv.store, a, v, rows, cp);
      };
    }
    onTestFinished(() => { letFirst(); Object.assign(srv.store, { liveSessions, saveBatch }); });
    const cs = [await open('mod', areaId), await open('mod2', areaId), await open('mod3', areaId)];
    if (slow) expect(cs[2]!.acked).toBe(0); // 접속은 끝났지만 첫 동기화 ACK는 아직 — 이때의 ACK 수를 기준으로 세면 편집 99건에서 멈춘다
    letFirst();
    first = null;
    // 첫 동기화 응답의 ACK(연결마다 1)까지 받은 뒤에 편집한다 — 늦게 온 첫 ACK를 편집의 ACK로 세지 않게
    await Promise.all(cs.map((c) => waitFor(() => c.acked === 1, 10_000, '첫 동기화 ACK')));
    const table = slow ? 'CONC_SLOW_M' : 'CONC_M'; // 같은 시스템의 다른 영역과 이름이 겹치지 않게
    const ib = await importBatch(areaId, [table]);
    const req = await importReq(areaId, ib);
    const edits = cs.map(async (c, i) => {
      for (let k = 0; k < 100; k++) {
        c.doc.transact(() => { addEntity(c.doc, { name: `편집 ${i}-${k}`, phys: `E${i}_${k}` }); });
        if (k % 10 === 0) await new Promise((r) => setTimeout(r, 2));
      }
    });
    const [r] = await Promise.all([post(areaId, req), ...edits]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await Promise.all(cs.map((c) => waitFor(() => c.acked >= 1 + 100, 30_000, '편집 100건 ACK')));
    // 모두 ACK를 받은 바로 그때 저장소에 있는 것(열린 문서를 거치지 않고) — 아래에서 세 사람의 문서와 견준다
    const saved = await srv.store.load(areaId, 1);
    for (const c of cs) {
      expect(c.of('reject')).toEqual([]);
      expect(c.acked).toBe(1 + 100); // 갱신 하나 = ACK 하나
    }
    const n = 300 + 1;
    await Promise.all(cs.map((c) => waitFor(() => liveItems(c.doc).entities.length === 1 + 300 + 1, 30_000, '세 문서 수렴')));
    const docs = cs.map((c) => canonicalize(liveItems(c.doc)));
    expect(new Set(docs).size).toBe(1);
    const seqs = (await w.sql<{ seq: string }>(`select seq from model.ydoc_updates where area_id = $1 order by seq`, [areaId])).map((x) => Number(x.seq));
    expect(seqs.length).toBe(n); // 사용자 갱신 300 + 서버 묶음 1 — 행 하나 = 반영 하나(손실 · 중복 없음)
    expect(seqs).toEqual(seqs.map((_x, i) => i + 1));
    // ACK된 쓰기가 저장소에서 다시 읽은 문서에 모두 있다(자료 손실 0)
    const reread = new Y.Doc();
    Y.applyUpdate(reread, replayUpdate(saved.cp?.state ?? null, saved.ups.map((u) => u.update))!);
    expect(canonicalize(liveItems(reread))).toBe(docs[0]);
    const names = new Set(liveItems(reread).entities.map((e) => e.phys));
    for (let i = 0; i < 3; i++) for (let k = 0; k < 100; k++) expect(names.has(`E${i}_${k}`)).toBe(true);
    expect(names.has(table)).toBe(true);
    console.info(`[T-P2-403b] 동시 편집 — 클라이언트 3 · 갱신 300 · 묶음 1 · 순번 1..${seqs.length} 빈틈 0 · 손실 0`);
  });

  it('[ARCH-13.1][RV-R02] 동료 편집 보호 — 기준 순번 뒤 부모 엔터티를 고쳤으면 409 plan_changed(review) · 관련 없는 편집만이면 적용', async () => {
    const areaId = await existingArea('동료 편집');
    const c = await open('mod2', areaId);
    entitiesMap(c.doc).get(`grd-${areaId}`)!.set('name', '직급(고침)');
    await waitFor(() => c.lastAckSeq === 1, 10_000, '부모 고침 저장');
    const ib = await importBatch(areaId, ['PROT_M']);
    const r = await post(areaId, await importReq(areaId, ib, { baseSeq: 0 }));
    expect(r).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: `grd-${areaId}`, kind: 'entity', why: 'changed' }] } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    // 관련 없는 편집(다른 엔터티) — 순번이 달라도 적용
    c.doc.transact(() => { addEntity(c.doc, { name: '상관없음', phys: 'OTHER_M' }); });
    await waitFor(() => c.lastAckSeq === 2, 10_000, '관련 없는 편집 저장');
    const ok = await post(areaId, await importReq(areaId, ib, { baseSeq: 1 }));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it('[TP2403b-03][RV-R02] 시스템 잠금 아래 최종 이름 검사 — api 계획 뒤 같은 시스템 다른 영역에 같은 물리명 · 논리명이 커밋됐으면 409 plan_changed(same-name) · 아무것도 쓰지 않음', async () => {
    const areaId = await existingArea('이름 충돌 대상');
    const other = await existingArea('이름 충돌 다른 영역');
    const ib = await importBatch(areaId, ['CLASH_M', 'CLASH2_M']);
    // 계획 뒤 다른 영역에 같은 물리명(CLASH_M) · 같은 논리명(‘표 CLASH2_M’)이 커밋됨 — 갱신 행으로(collab이 저장한 것과 같은 모양)
    const d = new Y.Doc();
    Y.applyUpdate(d, (await w.sql<{ state: Buffer }>(`select state from model.ydoc_checkpoints where area_id = $1`, [other]))[0]!.state);
    const sv = Y.encodeStateVector(d);
    d.transact(() => {
      addEntity(d, { id: `clash-${other}`, name: '다른 이름', phys: 'clash_m' });
      addEntity(d, { id: `clash2-${other}`, name: '표 CLASH2_M', phys: 'SOMETHING_M' });
      addEntity(d, { id: `ref-${other}`, name: '참조', phys: 'CLASH_M', ref: { area: areaId, id: 'x' } }); // 참조 엔터티는 보지 않는다
    });
    await w.sql(`insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 1, 1, $2)`, [other, Buffer.from(Y.encodeStateAsUpdate(d, sv))]);
    const r = await post(areaId, await importReq(areaId, ib));
    expect(r).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: `clash-${other}`, kind: 'entity', why: 'same-name' }, { id: `clash2-${other}`, kind: 'entity', why: 'same-name' }] } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    expect(await count('intake.batches', `id = $1 and status = 'ready'`, [ib.id])).toBe(1);
  });

  it('[ARCH-13.1] 쓰기 검증 거부 422(저장 · 방송 없음) · review 423 · 재검사 실패 403(행 0) · 형식 400 · 비밀 401 · 모르는 종류 400', async () => {
    const areaId = await existingArea('거부');
    const c = await open('mod', areaId);
    const bulk = (who: string, rev: number): BatchRequest => ({
      ...fixture, kind: 'bulk', requestKey: `bulk:${randomUUID()}`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: who, name: who, sessRev: rev }, audit: { act: '시험 묶음', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
    } as BatchRequest);
    testMode = 'dangling';
    const rej = await post(areaId, bulk('mod', await sessRev('mod')));
    testMode = 'ok';
    expect(rej.status).toBe(422);
    expect(rej.body).toMatchObject({ code: 'rejected', issues: [expect.objectContaining({ code: 'dangling-relation' })] });
    expect(await count('model.ydoc_updates', 'area_id = $1', [areaId])).toBe(0);
    expect(c.of('batch')).toEqual([]);
    expect((await post(w.areas.review, bulk('mod', await sessRev('mod')))).body).toMatchObject({ code: 'locked' });
    expect((await post(areaId, bulk('mod', (await sessRev('mod')) + 9))).body).toMatchObject({ code: 'revoked' });
    expect((await post(areaId, bulk('bizout', await sessRev('bizout')))).body).toMatchObject({ code: 'forbidden' });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    expect((await post(areaId, { kind: 'import_excel' })).status).toBe(400);
    expect((await post(areaId, bulk('mod', 1), { secret: 'wrong' })).status).toBe(401);
    expect((await post(w.areas.gone, bulk('mod', await sessRev('mod')))).status).toBe(404);
    // 정상 시험용 묶음은 적용된다(공통 흐름)
    const ok = await post(areaId, bulk('mod', await sessRev('mod')));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await w.sql(`select kind from model.ydoc_checkpoints where area_id = $1 and kind = 'before_bulk'`, [areaId])).toHaveLength(1);
  });

  it('[F-422] 시험용 종류 — 묶음 기한을 넘기면 되돌리고 503 · 문서 그대로 · 쓰기 문이 다시 열린다', async () => {
    const areaId = await existingArea('시간 초과');
    const c = await open('mod', areaId);
    const before = canonicalize(liveItems(c.doc));
    testMode = 'slow';
    const r = await post(areaId, { ...fixture, kind: 'bulk', requestKey: 'bulk:slow', baseSeq: 0, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: 'mod', sessRev: await sessRev('mod') }, payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] } });
    testMode = 'ok';
    expect(r).toMatchObject({ status: 503, body: { code: 'unavailable' } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    expect(canonicalize(liveItems(c.doc))).toBe(before);
    c.doc.transact(() => { addEntity(c.doc, { name: '뒤', phys: 'AFTER_M' }); });
    await waitFor(() => c.lastAckSeq === 1, 10_000, '시간 초과 뒤 쓰기');
  });

  it('[RV-R02][F-427][F-443] 가져오기 취소 — removeIds만 지운다(고친 항목 남음 · alsoRemove로 고른 하나만 지움) · before_restore · restore 묶음 · undone_by', async () => {
    const areaId = await existingArea('취소');
    const ib = await importBatch(areaId, ['UNDO_A', 'UNDO_B'], { target: false });
    const r = await post(areaId, await importReq(areaId, ib));
    expect(r.status).toBe(200);
    const cb = r.body!.changeBatchId as string;
    const c = await open('mod', areaId);
    const ents = liveItems(c.doc).entities;
    const ua = ents.find((e) => e.phys === 'UNDO_A')!, ub = ents.find((e) => e.phys === 'UNDO_B')!;
    // UNDO_B의 속성 하나를 고친다(가져온 뒤 고친 항목 — api가 남김으로 계산), 다른 하나는 alsoRemove로 함께 지우기를 골랐다고 친다
    ((entitiesMap(c.doc).get(ub.id)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(ub.attrs[0]!.id)!).set('name', '고친 속성');
    await waitFor(() => c.lastAckSeq === 2, 10_000, '고침 저장');
    const removeIds = [ua.id, ...ua.attrs.map((a) => a.id), ub.attrs[1]!.id];
    const req = {
      ...fixture, kind: 'restore', requestKey: batchRequestKey('restore', ib.id, 2), baseSeq: 2, expect: { importBatchId: ib.id, importBatchRev: 2 },
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: '모델 엑셀 가져오기 취소', kind: 'work', target: `정의서.xlsx (${ib.id})`, why: `항목 ${removeIds.length} · 관계 0 지움`, sysCode: 'HR' },
      payload: { changeBatchId: cb, alsoRemove: [ub.attrs[1]!.id], removeIds },
    };
    const u = await post(areaId, req);
    expect(u.status, JSON.stringify(u.body)).toBe(200);
    const rcb = u.body!.changeBatchId as string;
    await waitFor(() => !liveItems(c.doc).entities.some((e) => e.id === ua.id), 10_000, '취소 반영');
    const left = liveItems(c.doc).entities.find((e) => e.id === ub.id)!;
    expect(left.attrs.map((a) => a.id)).toEqual([ub.attrs[0]!.id]); // 고친 속성 남음 · 고른 하나만 지움
    expect(await w.sql(`select kind, seq_from from model.change_batches where id = $1`, [rcb])).toEqual([{ kind: 'restore', seq_from: '3' }]);
    expect(await w.sql(`select undone_by from model.change_batches where id = $1`, [cb])).toEqual([{ undone_by: rcb }]);
    expect(await w.sql(`select status, rev from intake.batches where id = $1`, [ib.id])).toEqual([{ status: 'undone', rev: '3' }]);
    expect(await w.sql(`select seq from model.ydoc_checkpoints where area_id = $1 and kind = 'before_restore'`, [areaId])).toEqual([{ seq: '2' }]);
    const del = (entitiesMap(c.doc).get(ua.id)!.get('del') as { grp: string }).grp;
    expect(del).toBe(rcb);
    // 같은 키로 다시 = replayed
    expect((await post(areaId, req)).body).toMatchObject({ replayed: true, changeBatchId: rcb });
  });

  it('[F-649] 가져오기 취소 재검토 이유 — 이미 있던 관계를 고쳤으면 changed, 그 뒤에 새로 이은 관계는 new-relation', async () => {
    const areaId = await existingArea('취소 이유');
    const ib = await importBatch(areaId, ['WHY_A'], { target: false });
    const r = await post(areaId, await importReq(areaId, ib));
    const c = await open('mod', areaId);
    const ua = liveItems(c.doc).entities.find((e) => e.phys === 'WHY_A')!;
    const rel = addRelation(c.doc, { from: `grd-${areaId}`, to: ua.id, kind: 'nonid' });
    await waitFor(() => c.lastAckSeq === 2, 10_000, '관계 저장');
    relationsMap(c.doc).get(rel)!.set('name', '고친 관계');
    await waitFor(() => c.lastAckSeq === 3, 10_000, '관계 고침 저장');
    const undo = async (baseSeq: number) => post(areaId, {
      ...fixture, kind: 'restore', requestKey: batchRequestKey('restore', ib.id, 2), baseSeq, expect: { importBatchId: ib.id, importBatchRev: 2 },
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: '모델 엑셀 가져오기 취소', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
      payload: { changeBatchId: r.body!.changeBatchId as string, alsoRemove: [], removeIds: [ua.id, ...ua.attrs.map((a) => a.id)] },
    });
    expect(await undo(2)).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: rel, kind: 'relation', why: 'changed' }] } });
    const rel2 = addRelation(c.doc, { from: `grd-${areaId}`, to: ua.id, kind: 'nonid' });
    await waitFor(() => c.lastAckSeq === 4, 10_000, '새 관계 저장');
    expect(await undo(3)).toMatchObject({ status: 409, body: { review: [{ id: rel2, kind: 'relation', why: 'new-relation' }] } });
  });

  it('[F-501][26 §8-2][26 §8-1] 가져오기 → 취소 → 다시 가져오기(revive) — 관계 id · FK 짝 같음 · 중복 관계 0 · 다시 취소하면 같은 id로 제자리 지움', async () => {
    const areaId = await existingArea('되살리기');
    const undoReq = async (ib: { id: string }, cb: string, removeIds: string[], baseSeq: number) => ({
      ...fixture, kind: 'restore', requestKey: batchRequestKey('restore', ib.id, 2), baseSeq, expect: { importBatchId: ib.id, importBatchRev: 2 },
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: '모델 엑셀 가져오기 취소', kind: 'work', target: `정의서.xlsx (${ib.id})`, why: `항목 ${removeIds.length}`, sysCode: 'HR' },
      payload: { changeBatchId: cb, alsoRemove: [], removeIds },
    });
    const seqOf = async () => Number((await w.sql<{ s: string | null }>(`select max(seq_to) as s from model.change_batches where area_id = $1`, [areaId]))[0]!.s ?? 0);
    const createdOf = async (cb: string) => (await w.sql<{ created_ids: string[] }>(`select created_ids from model.change_batches where id = $1`, [cb]))[0]!.created_ids;
    // 취소 대상 = 저장된 묶음 항목(created_ids) 중 지금 살아 있는 것(api undoRemoveSet — 고친 항목 · 함께 지우기 없음일 때와 같음, TP2707f-04)
    const removeOf = async (cb: string, doc: Y.Doc) => {
      const l = liveItems(doc), ids = new Set([...l.entities.flatMap((e) => [e.id, ...e.attrs.map((a) => a.id)]), ...l.relations.map((x) => x.id)]);
      return (await createdOf(cb)).filter((id) => ids.has(id));
    };
    const b1 = await importBatch(areaId, ['RV_A']);
    const r1 = await post(areaId, await importReq(areaId, b1));
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    const c = await open('mod', areaId);
    const a1 = liveItems(c.doc).entities.find((e) => e.phys === 'RV_A')!;
    const rel1 = liveItems(c.doc).relations.find((x) => x.to === a1.id)!;
    expect(r1.body!.linkedRelIds).toEqual([rel1.id]);
    const u1 = await post(areaId, await undoReq(b1, r1.body!.changeBatchId as string, await removeOf(r1.body!.changeBatchId as string, c.doc), await seqOf()));
    expect(u1.status, JSON.stringify(u1.body)).toBe(200);
    await waitFor(() => liveItems(c.doc).relations.length === 0, 10_000, '취소 반영');

    const b2 = await importBatch(areaId, ['RV_A'], { revive: { RV_A: a1.id } });
    const r2 = await post(areaId, await importReq(areaId, b2, { baseSeq: await seqOf() }));
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    expect(r2.body!.linkedRelIds).toEqual([rel1.id]);
    await waitFor(() => liveItems(c.doc).relations.length === 1, 10_000, '다시 가져오기 반영');
    const live = liveItems(c.doc);
    expect(live.entities.find((e) => e.phys === 'RV_A')!.attrs.map((a) => a.id)).toEqual(a1.attrs.map((a) => a.id));
    expect(live.relations[0]).toMatchObject({ id: rel1.id, from: rel1.from, to: a1.id, fk: rel1.fk });
    expect(relationsMap(c.doc).size).toBe(1); // 지운 채 남은 옛 관계 · 새 관계 중복 없음
    // 되살린 관계는 두 번째 묶음 몫 — 저장된 created_ids · 문서 imp(TP2707f-04)
    const cb2 = r2.body!.changeBatchId as string;
    expect(await createdOf(cb2)).toContain(rel1.id);
    expect(relationsMap(c.doc).get(rel1.id)!.get('imp')).toBe(b2.id);

    const rm2 = await removeOf(cb2, c.doc);
    expect(rm2).toContain(rel1.id);
    const u2 = await post(areaId, await undoReq(b2, cb2, rm2, await seqOf()));
    expect(u2.status, JSON.stringify(u2.body)).toBe(200);
    await waitFor(() => liveItems(c.doc).relations.length === 0, 10_000, '다시 취소 반영');
    expect((relationsMap(c.doc).get(rel1.id)!.get('del') as { grp: string }).grp).toBe(u2.body!.changeBatchId);
    expect(relationsMap(c.doc).size).toBe(1);
    expect(await w.sql(`select undone_by from model.change_batches where id = $1`, [cb2])).toEqual([{ undone_by: u2.body!.changeBatchId }]);
    expect(await w.sql(`select status, rev from intake.batches where id = $1`, [b2.id])).toEqual([{ status: 'undone', rev: '3' }]);
  });

  it('[TP2707f-R1-01][ARCH-13.1] 동료 편집 보호 — 부모만 되살릴 때 함께 돌아올 자식 FK 속성만 기준 순번 뒤 고쳤으면 409 plan_changed(review = 그 속성)', async () => {
    const areaId = await existingArea('FK 속성 보호');
    const c = await open('mod2', areaId);
    c.doc.transact(() => {
      addEntity(c.doc, { id: `px-${areaId}`, name: '부모', phys: 'PX_M', attrs: [{ id: `px-id-${areaId}`, name: '아이디', phys: 'ID', pk: true, nn: true }] });
      addEntity(c.doc, { id: `cx-${areaId}`, name: '자식', phys: 'CX_M', attrs: [{ id: `cx-no-${areaId}`, name: '번호', phys: 'NO', pk: true }, { id: `cx-pid-${areaId}`, name: '부모아이디', phys: 'P_ID' }] });
      addRelation(c.doc, { id: `rx-${areaId}`, from: `px-${areaId}`, to: `cx-${areaId}`, kind: 'nonid', fk: [{ child: `cx-pid-${areaId}`, parent: `px-id-${areaId}` }] });
    });
    await waitFor(() => c.lastAckSeq === 1, 10_000, '모델 저장');
    // 부모를 지우며 자식 FK 속성도 함께 지움(같은 grp)
    deleteEntity(c.doc, `px-${areaId}`, { by: 'mod2', grp: 'g-px', childFk: 'delete' });
    await waitFor(() => c.lastAckSeq === 2, 10_000, '부모 삭제 저장');
    // 미리 보기(기준 순번 2) 뒤 동료가 지운 자식 FK 속성 하나만 고친다
    ((entitiesMap(c.doc).get(`cx-${areaId}`)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(`cx-pid-${areaId}`)!).set('name', '동료 고침');
    await waitFor(() => c.lastAckSeq === 3, 10_000, 'FK 속성 고침 저장');
    const b = await importBatch(areaId, ['PX_M'], { target: false, revive: { PX_M: `px-${areaId}` } });
    const r = await post(areaId, await importReq(areaId, b, { baseSeq: 2 }));
    expect(r).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: `cx-pid-${areaId}`, kind: 'attr', why: 'changed' }] } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(0);
    // 같은 계획을 최신 기준 순번으로 다시 보내면 적용되고 관계 · FK 속성이 같은 id로 돌아온다
    const ok = await post(areaId, await importReq(areaId, b, { baseSeq: 3 }));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    await waitFor(() => liveItems(c.doc).relations.some((x) => x.id === `rx-${areaId}`), 10_000, '되살리기 반영');
    expect(liveItems(c.doc).entities.find((e) => e.id === `cx-${areaId}`)!.attrs.map((a) => a.id)).toContain(`cx-pid-${areaId}`);
  });

  it('[TP2707f-02][ARCH-13.1] 동료 편집 보호 — 기준 순번 뒤 되살릴 지운 관계만 고쳤으면 다시 가져오기는 409 plan_changed(review = 그 관계)', async () => {
    const areaId = await existingArea('관계 보호');
    const b1 = await importBatch(areaId, ['RW_A']);
    const r1 = await post(areaId, await importReq(areaId, b1));
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    const c = await open('mod2', areaId);
    const a1 = liveItems(c.doc).entities.find((e) => e.phys === 'RW_A')!;
    const relId = liveItems(c.doc).relations.find((x) => x.to === a1.id)!.id;
    const undo = {
      ...fixture, kind: 'restore', requestKey: batchRequestKey('restore', b1.id, 2), baseSeq: 1, expect: { importBatchId: b1.id, importBatchRev: 2 },
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: '모델 엑셀 가져오기 취소', kind: 'work', target: `정의서.xlsx (${b1.id})`, why: '항목', sysCode: 'HR' },
      payload: { changeBatchId: r1.body!.changeBatchId, alsoRemove: [], removeIds: [a1.id, ...a1.attrs.map((a) => a.id), relId] },
    };
    expect((await post(areaId, undo)).status).toBe(200);
    await waitFor(() => liveItems(c.doc).relations.length === 0, 10_000, '취소 반영');
    // 미리 보기(기준 순번 2) 뒤 동료가 지운 관계 하나만 고친다
    relationsMap(c.doc).get(relId)!.set('name', '동료 고침');
    await waitFor(() => c.lastAckSeq === 3, 10_000, '관계 고침 저장');
    const b2 = await importBatch(areaId, ['RW_A'], { revive: { RW_A: a1.id } });
    const r2 = await post(areaId, await importReq(areaId, b2, { baseSeq: 2 }));
    expect(r2).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: relId, kind: 'relation', why: 'changed' }] } });
    expect(await count('model.change_batches', 'area_id = $1 and kind = $2', [areaId, 'import_excel'])).toBe(1);
  });

  it('[RV-R02][ARCH-13.1] 연결 없는 문서도 적재해 적용 → 접속하면 보인다 · 재시작 뒤 적재에 묶음이 들어 있다', async () => {
    const areaId = await existingArea('연결 없음');
    const ib = await importBatch(areaId, ['NOCONN_M']);
    const r = await post(areaId, await importReq(areaId, ib));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = await open('mod', areaId);
    expect(liveItems(c.doc).entities.some((e) => e.phys === 'NOCONN_M')).toBe(true);
    c.destroy();
    await srv.shutdown();
    srv = await start();
    const c2 = await open('mod2', areaId);
    expect(liveItems(c2.doc).entities.some((e) => e.phys === 'NOCONN_M')).toBe(true);
    expect(srv.ctls.get(docName(areaId, 1))!.lastSeq).toBe(1);
  });

  it('[F-495] 풀 연결의 statement_timeout은 시작 매개변수 · 적재는 문장 취소(57014)면 적재 기한 안에서 다시 시도한다', async () => {
    const s2 = await start({ COLLAB_DB_STATEMENT_TIMEOUT_MS: '300', COLLAB_LOAD_TIMEOUT_MS: '8000' });
    try {
      expect((await s2.store.pool.query('show statement_timeout')).rows[0].statement_timeout).toBe('300ms');
      const areaId = await existingArea('적재 재시도');
      const owner = await w.pg.owner.pool.connect();
      try {
        await owner.query('begin');
        await owner.query('lock table model.ydoc_checkpoints in access exclusive mode');
        const opening = TestClient.open({ url: s2.url, name: docName(areaId, 1), cookie: w.tok.mod });
        await new Promise((r) => setTimeout(r, 1_200)); // 시도 기한(300ms)을 여러 번 넘김
        await owner.query('commit');
        const c = await opening;
        clients.push(c);
        expect(liveItems(c.doc).entities.map((e) => e.phys)).toEqual(['GRD_M']);
      } finally {
        owner.release();
      }
    } finally {
      await s2.shutdown();
    }
  });
});
