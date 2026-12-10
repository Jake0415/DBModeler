// T-P2-403b 통합 — api 가져오기 적용 · 취소가 collab 묶음 끝점을 부르는 이음매(collab-apply.client.ts)를 실제 DB(Testcontainers) + HTTP 가짜 collab으로.
// 두 앱은 서로를 가져올 수 없으므로 가짜 collab은 계약(@neodb/model-doc batch-protocol)으로 요청을 검사하고, collab 트랜잭션이 쓰는 행을 같은 모양으로 쓴다.
// api ↔ collab 실제 연결은 고정 예시(packages/model-doc/test/fixtures)를 두 쪽 시험이 함께 읽는 것으로 대신한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as Y from 'yjs';
import { insertAudit, schema } from '@neodb/db';
import { MODEL_DEF_HEADER_SPEC, type Role } from '@neodb/domain';
import {
  addEntity, buildImport, createDoc, deleteEntity, entitiesMap, itemKeysOfTransaction, liveItems, parseBatchRequest, relationsMap, SCHEMA_VER,
  type BatchRequest, type ImportExcelPayload, type RestorePayload,
} from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runReadModelDef } from '../../../worker/src/intake/read-model-def.js';
import { loadDoc } from '../../src/model-imports/plan-context.js';
import { ModelImportsService } from '../../src/model-imports/model-imports.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

const B = schema.intakeBatches, CB = schema.changeBatches, CP = schema.ydocCheckpoints, US = schema.userSystems;
const HEAD = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
/** 시험마다 다른 테이블 물리명(시스템 테이블명 유일 — 앞 시험이 가져온 이름은 SYSTEM_TABLE_TAKEN) */
let fileN = 0;
const fileOf = () => { const n = ++fileN, t = `EMP_${n}`, l = `사원${n}`; return { t, rows: [
  [t, l, '사원 기본', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
  [t, l, '사원 기본', 'GRD_CD', '직급코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'GRD_M', 'GRD_CD'],
] }; };
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] }, tmod: { roles: ['modeler'], systems: ['ERP'] }, tbiz: { roles: ['biz'], systems: ['ERP'] },
};
const SECRET = 'api-collab-secret';

async function xlsx(rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('테이블 설계');
  ws.addRow(HEAD);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
function multipart(fields: Record<string, string>, file: { name: string; data: Buffer }) {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'), Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

/** 가짜 collab의 동작 */
type Mode = 'apply' | 'plan_changed_once' | 'apply_then_drop' | 'unavailable' | 'stale';
interface Probe { fk: string; ver: string; batch: string }

describe('통합: 가져오기 적용 · 취소 — collab 묶음 끝점 이음매(T-P2-403b)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  let fake: Server;
  let mode: Mode = 'apply';
  let probeOn = false;
  const probes: Probe[] = [];
  const calls: { areaId: string; ver: number; body: unknown; valid: boolean; secret: string | undefined; rid: string | undefined }[] = [];
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: number; idem?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = { 'x-request-id': 'rid-api' };
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who ?? 'tbiz']! } });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  async function uploadReady(areaId: string): Promise<{ id: string; rev: number; t: string }> {
    const { t, rows } = fileOf();
    const m = multipart({ target: 'existing_area', areaId }, { name: '정의서.xlsx', data: await xlsx(rows) });
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/systems/ERP/model-imports', payload: m.payload, headers: { ...m.headers, 'idempotency-key': `u-${randomUUID()}` }, cookies: { neodb_sid: ck.tbiz! } });
    expect(res.statusCode, res.body).toBe(202);
    const id = res.json().id as string;
    expect(await runReadModelDef({ db: pg.db, filesDir: files }, id)).toBe('ready');
    const g = await req('GET', `/model-imports/${id}`);
    if (process.env.DBG403B) console.log('DBG', t, JSON.stringify((await req('GET', `/model-imports/${id}/issues?limit=50`)).body).slice(0, 600));
    return { id, rev: (g.body.batch as { rev: number }).rev, t };
  }
  async function existingArea(name: string) {
    const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const areaId = r.body.id as string;
    const doc = createDoc({ systemCode: 'ERP', area: areaId, ver: 1 });
    addEntity(doc, { id: randomUUID(), name: '직급', phys: 'GRD_M', attrs: [{ id: randomUUID(), name: '직급코드', phys: 'GRD_CD', type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
    await pg.db.insert(CP).values({ areaId, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
    return areaId;
  }

  /** 그 영역 작업본의 살아 있는 항목 id 전체(엔터티 · 속성 · 관계) */
  async function liveIdsOf(areaId: string): Promise<Set<string>> {
    const live = liveItems((await loadDoc(pg.db, areaId, 1))!.doc);
    return new Set([...live.entities.flatMap((e) => [e.id, ...e.attrs.map((a) => a.id)]), ...live.relations.map((r) => r.id)]);
  }

  /** 다른 DB 연결로 — 그 버전에 갱신 넣기(외래 키 → FOR KEY SHARE) · 버전 행 · 가져오기 묶음 행 FOR UPDATE NOWAIT(lock_timeout 2s) */
  async function probe(areaId: string, ver: number, batchId: string): Promise<Probe> {
    const c = await pg.owner.pool.connect();
    const one = async (q: string, p: unknown[]): Promise<string> => {
      try { await c.query('begin'); await c.query(`set local lock_timeout = '2s'`); await c.query(q, p); return 'ok'; } catch (e) { return (e as { code?: string }).code ?? 'error'; } finally { await c.query('rollback'); }
    };
    try {
      return {
        fk: await one(`insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, $2, 999999, '\\x00'::bytea)`, [areaId, ver]),
        ver: await one(`select 1 from model.model_versions where area_id = $1 and ver = $2 for update nowait`, [areaId, ver]),
        batch: await one(`select 1 from intake.batches where id = $1 for update nowait`, [batchId]),
      };
    } finally {
      c.release();
    }
  }

  /** collab 묶음 트랜잭션이 쓰는 것을 같은 모양으로(갱신 · change_batches · 항목 변경 · 업무 상태 · 감사) */
  async function emulate(areaId: string, ver: number, r: BatchRequest) {
    const cur = await loadDoc(pg.db, areaId, ver);
    const doc = new Y.Doc();
    if (cur) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cur.doc));
    const sv = Y.encodeStateVector(doc);
    const keys = new Set<string>();
    doc.on('afterTransaction', (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); });
    const cbId = randomUUID();
    let createdIds: string[] = [], linkedRelIds: string[] = [];
    if (r.kind === 'import_excel') {
      const p = r.payload as ImportExcelPayload;
      const b = buildImport(doc, { batchId: p.batchId, draft: p.draft, plan: p.plan, otherEntities: p.otherEntities, reviveEntities: p.reviveEntities });
      createdIds = b.createdIds; linkedRelIds = b.linkedRelIds;
    } else {
      const p = r.payload as RestorePayload;
      doc.transact(() => {
        for (const id of p.removeIds) {
          if (entitiesMap(doc).has(id)) { deleteEntity(doc, id, { by: r.actor.id, grp: cbId }); continue; }
          if (relationsMap(doc).has(id)) { relationsMap(doc).get(id)!.set('del', { at: 't', by: r.actor.id, grp: cbId }); continue; }
          entitiesMap(doc).forEach((e) => { const a = (e.get('attrs') as Y.Map<Y.Map<unknown>>).get(id); if (a) a.set('del', { at: 't', by: r.actor.id, grp: cbId }); });
        }
      });
    }
    const seq = (cur?.seq ?? 0) + 1;
    await pg.db.transaction(async (tx) => {
      await tx.insert(CB).values({ id: cbId, areaId, ver, kind: r.kind === 'restore' ? 'restore' : 'import_excel', by: r.actor.id, seqFrom: seq, seqTo: seq, createdIds, linkedRelIds });
      await tx.insert(schema.ydocUpdates).values({ areaId, ver, seq, userId: r.actor.id, batchId: cbId, update: Buffer.from(Y.encodeStateAsUpdate(doc, sv)) });
      if (keys.size) await tx.insert(schema.itemChanges).values([...keys].map((itemKey) => ({ areaId, ver, itemKey, seq, userId: r.actor.id, batchId: cbId })));
      if (r.kind === 'import_excel') await tx.update(B).set({ status: 'applied', appliedAt: new Date(), changeBatchId: cbId, rev: r.expect.importBatchRev! + 1 }).where(eq(B.id, r.expect.importBatchId!));
      else {
        await tx.update(CB).set({ undoneBy: cbId }).where(eq(CB.id, (r.payload as RestorePayload).changeBatchId));
        await tx.update(B).set({ status: 'undone', rev: r.expect.importBatchRev! + 1 }).where(eq(B.id, r.expect.importBatchId!));
      }
      await insertAudit(tx, { actor: { id: r.actor.id, name: r.actor.name }, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode, after: { ...(r.audit.after ?? {}), changeBatchId: cbId } });
    });
    return { seqFrom: seq, seqTo: seq, changeBatchId: cbId, createdIds, linkedRelIds, replayed: false };
  }

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-files-'));
    const secretFile = path.join(files, 'collab-secret');
    fs.writeFileSync(secretFile, `${SECRET}\nold\n`);
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    fake = createServer((rq, rs) => {
      const chunks: Buffer[] = [];
      rq.on('data', (c: Buffer) => chunks.push(c));
      rq.on('end', () => void (async () => {
        const m = /\/internal\/v1\/areas\/([^/]+)\/versions\/(\d+)\/batches$/.exec(rq.url ?? '');
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as BatchRequest;
        const areaId = m![1]!, ver = Number(m![2]);
        calls.push({ areaId, ver, body, valid: parseBatchRequest(body) !== null, secret: rq.headers['x-neodb-rpc-secret'] as string | undefined, rid: rq.headers['x-request-id'] as string | undefined });
        if (probeOn) probes.push(await probe(areaId, ver, body.expect.importBatchId!));
        const send = (status: number, b: unknown) => { rs.writeHead(status, { 'content-type': 'application/json' }); rs.end(JSON.stringify(b)); };
        if (mode === 'unavailable') return send(503, { code: 'unavailable' });
        if (mode === 'stale') return send(409, { code: 'stale' });
        if (mode === 'plan_changed_once' && calls.filter((c) => c.body.expect.importBatchId === body.expect.importBatchId).length === 1) return send(409, { code: 'plan_changed', review: [{ id: 'x', kind: 'entity', why: 'changed' }] });
        const reply = await emulate(areaId, ver, body);
        if (mode === 'apply_then_drop') { rq.socket.destroy(); return; }
        send(200, reply);
      })().catch((e) => { rs.writeHead(500); rs.end(String(e)); }));
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    process.env.FILES_DIR = files;
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    process.env.COLLAB_RPC_SECRET_FILE = secretFile;
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const s of o.systems) await pg.db.insert(US).values({ userId: id, systemCode: s });
    }
    for (const id of Object.keys(ACCOUNTS)) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' }, idem: 's-ERP' });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
  }, 300_000);
  afterAll(async () => {
    await api?.close(); await pg?.stop(); fake?.close();
    fs.rmSync(files, { recursive: true, force: true });
    delete process.env.FILES_DIR; delete process.env.COLLAB_RPC_URL; delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  it('[F-422][RV-R02] collab을 부르는 동안 api는 버전 행 · 가져오기 묶음 행을 잡고 있지 않다 — 다른 연결의 갱신 넣기(외래 키) · FOR UPDATE NOWAIT가 된다', async () => {
    const areaId = await existingArea('교착 재현');
    const { id, rev } = await uploadReady(areaId);
    probeOn = true;
    let c: Reply;
    try {
      c = await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` });
    } finally {
      probeOn = false;
    }
    // 고치기 전: api가 버전 행 · 묶음 행을 FOR UPDATE로 잡은 채 기다려 55P03(lock_not_available) — 실제 collab은 외래 키 확인에서 멈춰 두 프로세스 교착
    expect(probes.at(-1)).toEqual({ fk: 'ok', ver: 'ok', batch: 'ok' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
  });

  it('[RV-R02][D-038] 포트가 있으면 기존 영역 적용이 409가 아니다 — 계약 요청(requestKey · 감사 · 공유 비밀 · X-Request-Id) · collab 결과로 응답 · api는 더 쓰지 않음', async () => {
    const areaId = await existingArea('기존 영역 적용');
    const { id, rev, t } = await uploadReady(areaId);
    const n0 = calls.length;
    const c = await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const call = calls[n0]!;
    expect(call.valid).toBe(true);
    expect(call).toMatchObject({ areaId, ver: 1, secret: SECRET, rid: 'rid-api' });
    expect(call.body).toMatchObject({ kind: 'import_excel', requestKey: `import_excel:${id}:${rev}`, baseSeq: 0, expect: { importBatchId: id, importBatchRev: rev, planSeq: 0 }, actor: { id: 'tbiz' }, audit: { act: '모델 엑셀 가져오기', sysCode: 'ERP' } });
    const [b] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(c.body).toMatchObject({ areaId, ver: 1, changeBatchId: b!.changeBatchId, created: { area: false, tables: 1 } });
    expect(b).toMatchObject({ status: 'applied', rev: rev + 1 }); // 가짜 collab이 쓴 것 그대로(api가 한 번 더 올리지 않음)
    const live = liveItems((await loadDoc(pg.db, areaId, 1))!.doc);
    const emp = live.entities.find((e) => e.phys === t)!;
    expect(live.relations.filter((r) => r.to === emp.id)).toHaveLength(1); // 기존 부모(GRD_M) 연결
  });

  it('[F-422][RV-R02] plan_changed — 다시 계획한 서명이 같으면 새 기준 순번으로 1번만 자동 재시도', async () => {
    const areaId = await existingArea('재시도');
    const { id, rev } = await uploadReady(areaId);
    mode = 'plan_changed_once';
    try {
      const c = await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` });
      expect(c.status, JSON.stringify(c.body)).toBe(200);
    } finally {
      mode = 'apply';
    }
    const mine = calls.filter((x) => x.body.expect.importBatchId === id);
    expect(mine).toHaveLength(2);
    expect(mine[1]!.body.requestKey).toBe(mine[0]!.body.requestKey);
  });

  it('[F-422] 결과 불명 복구 — collab이 반영한 뒤 연결이 끊기면 묶음 행을 다시 읽어 성공 · 반영 안 된 503은 CONFLICT_STATE(collab_unavailable) · stale은 409', async () => {
    const a1 = await existingArea('끊김');
    const u1 = await uploadReady(a1);
    mode = 'apply_then_drop';
    const c1 = await req('POST', `/model-imports/${u1.id}/commit`, { body: { planSeq: 0 }, ifMatch: u1.rev, idem: `c-${u1.id}` });
    mode = 'apply';
    expect(c1.status, JSON.stringify(c1.body)).toBe(200);
    const [b1] = await pg.db.select().from(B).where(eq(B.id, u1.id));
    expect(c1.body).toMatchObject({ changeBatchId: b1!.changeBatchId, created: { area: false } });
    const a2 = await existingArea('불가');
    const u2 = await uploadReady(a2);
    mode = 'unavailable';
    const c2 = await req('POST', `/model-imports/${u2.id}/commit`, { body: { planSeq: 0 }, ifMatch: u2.rev, idem: `c-${u2.id}` });
    mode = 'stale';
    const c3 = await req('POST', `/model-imports/${u2.id}/commit`, { body: { planSeq: 0 }, ifMatch: u2.rev, idem: `c3-${u2.id}` });
    mode = 'apply';
    expect(c2).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
    expect(c3).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION' } });
    const [b2] = await pg.db.select().from(B).where(eq(B.id, u2.id));
    expect(b2).toMatchObject({ status: 'ready', rev: u2.rev });
  });

  it('[F-427][F-443][RV-R02] 취소 — 미리 보기 edited[] · alsoRemove로 고른 항목만 함께 지움 · collab에 removeIds를 그대로 넘김(미리 보기와 같은 집합) · 순번이 달라도 판정은 collab', async () => {
    const areaId = await existingArea('취소');
    const { id, rev, t } = await uploadReady(areaId);
    const pre = await liveIdsOf(areaId);
    expect((await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` })).status).toBe(200);
    // 가져오기가 만든 항목 전체(엔터티 · 속성 · 관계) — 취소가 지울 후보(F-658)
    const imported = [...(await liveIdsOf(areaId))].filter((x) => !pre.has(x));
    // 가져온 뒤 동료가 EMP_M의 속성 둘을 고친다(collab이 쓴 것처럼 갱신 · 항목 변경)
    const cur = (await loadDoc(pg.db, areaId, 1))!;
    const emp = liveItems(cur.doc).entities.find((e) => e.phys === t)!;
    const [a1, a2] = emp.attrs;
    const sv = Y.encodeStateVector(cur.doc);
    cur.doc.transact(() => {
      const am = entitiesMap(cur.doc).get(emp.id)!.get('attrs') as Y.Map<Y.Map<unknown>>;
      am.get(a1!.id)!.set('name', '고침1');
      am.get(a2!.id)!.set('name', '고침2');
    });
    await pg.db.insert(schema.ydocUpdates).values({ areaId, ver: 1, seq: cur.seq + 1, userId: 'tmod', update: Buffer.from(Y.encodeStateAsUpdate(cur.doc, sv)) });
    await pg.db.insert(schema.itemChanges).values([a1!.id, a2!.id].map((itemKey) => ({ areaId, ver: 1, itemKey, seq: cur.seq + 1, userId: 'tmod' })));
    const r2 = (await req('GET', `/model-imports/${id}`)).body.batch as { rev: number };
    const dry = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [] }, ifMatch: r2.rev, idem: `d1-${id}` });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    expect((dry.body.edited as Array<{ itemId: string; removed: boolean }>).map((e) => [e.itemId, e.removed]).sort()).toEqual([[a1!.id, false], [a2!.id, false]].sort());
    const dry2 = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [a2!.id] }, ifMatch: r2.rev, idem: `d2-${id}` });
    expect((dry2.body.edited as Array<{ itemId: string; removed: boolean }>).find((e) => e.itemId === a2!.id)!.removed).toBe(true);
    const n0 = calls.length;
    // 미리 보기 뒤 관련 없는 편집이 하나 더 있어도(순번이 달라도) api는 막지 않고 collab에 baseSeq로 넘긴다
    const run = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: false, alsoRemove: [a2!.id], seq: dry2.body.seq }, ifMatch: r2.rev, idem: `u-${id}` });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const call = calls[n0]!;
    expect(call.valid).toBe(true);
    const p = call.body.payload as RestorePayload;
    expect(call.body).toMatchObject({ kind: 'restore', requestKey: `restore:${id}:undo:${r2.rev}`, baseSeq: dry2.body.seq, audit: { act: '모델 엑셀 가져오기 취소' } });
    expect(p.alsoRemove).toEqual([a2!.id]);
    expect(p.removeIds).toContain(a2!.id);
    expect(p.removeIds).not.toContain(a1!.id); // 고친 항목(고르지 않음)은 남김 — collab은 이 집합만 지운다(F-427)
    expect(p.removeIds).not.toContain(emp.id); // 남는 속성의 엔터티도 남김
    // F-658 — 넘긴 집합 = 가져오기가 만든 항목 전체에서 남기는 것(고르지 않은 고친 속성 a1 · 그 엔터티)만 뺀 것(엔터티 수만이 아니라 id 전체)
    expect([...p.removeIds].sort()).toEqual(imported.filter((x) => x !== a1!.id && x !== emp.id).sort());
    // F-648: 요약의 지울 것 = 지우는 집합 중 엔터티 수
    const ents = new Set(entitiesMap((await loadDoc(pg.db, areaId, 1))!.doc).keys());
    expect(p.removeIds.filter((x) => ents.has(x)).length).toBe(dry2.body.remove);
    expect(run.body).toMatchObject({ dryRun: false, changeBatchId: expect.any(String) });
    const left = liveItems((await loadDoc(pg.db, areaId, 1))!.doc).entities.find((e) => e.id === emp.id)!;
    expect(left.attrs.map((a) => a.id)).toEqual([a1!.id]);
    const [b] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(b).toMatchObject({ status: 'undone' });
  });
  /** 동료 편집 — collab이 쓴 것처럼 갱신 · 항목 변경(가져온 엔터티의 첫 속성 이름 바꾸기) */
  async function peerEdit(areaId: string, entityId: string, attrId: string) {
    const cur = (await loadDoc(pg.db, areaId, 1))!;
    const sv = Y.encodeStateVector(cur.doc);
    cur.doc.transact(() => { ((entitiesMap(cur.doc).get(entityId)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(attrId)!).set('name', '동료가 고침'); });
    await pg.db.insert(schema.ydocUpdates).values({ areaId, ver: 1, seq: cur.seq + 1, userId: 'tmod', update: Buffer.from(Y.encodeStateAsUpdate(cur.doc, sv)) });
    await pg.db.insert(schema.itemChanges).values({ areaId, ver: 1, itemKey: attrId, seq: cur.seq + 1, userId: 'tmod' });
    return cur.seq + 1;
  }

  it('[TP2403b-04][F-427] 취소 미리 보기 뒤 동료가 지울 항목을 고쳤으면 — 실행 때 미리 보기 순번 기준 집합과 비교해 IMPORT_PLAN_CHANGED(새 목록) · collab을 부르지 않음 · 다시 확인하면 된다', async () => {
    const areaId = await existingArea('취소 범위 바뀜');
    const { id, rev, t } = await uploadReady(areaId);
    expect((await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` })).status).toBe(200);
    const r2 = (await req('GET', `/model-imports/${id}`)).body.batch as { rev: number };
    const dry = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [] }, ifMatch: r2.rev, idem: `d-${id}` });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    const emp = liveItems((await loadDoc(pg.db, areaId, 1))!.doc).entities.find((e) => e.phys === t)!;
    const seq2 = await peerEdit(areaId, emp.id, emp.attrs[0]!.id); // 미리 보기 뒤 — 지울 예정이던 속성을 동료가 고침
    const n0 = calls.length;
    const run = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: false, alsoRemove: [], seq: dry.body.seq }, ifMatch: r2.rev, idem: `u-${id}` });
    // 고치기 전: 실행 때 다시 계산한 removeIds에서 그 속성 · 엔터티가 빠진 채 나머지 취소가 성공했다(사용자가 확인한 범위와 다름)
    expect(run.status, JSON.stringify(run.body)).toBe(409);
    expect(run.body.code).toBe('IMPORT_PLAN_CHANGED');
    const detail = run.body.detail as { changes: Array<{ table: string; before: string; after: string }>; edited: Array<{ itemId: string; removed: boolean }>; remove: number };
    expect(detail.changes).toContainEqual(expect.objectContaining({ table: emp.name, before: '지움', after: '남김' }));
    expect(detail.edited.map((e) => [e.itemId, e.removed])).toEqual([[emp.attrs[0]!.id, false]]);
    expect(detail.remove).toBeLessThan(dry.body.remove as number);
    expect(calls.length).toBe(n0);
    // 새 목록으로 다시 확인(새 순번) → 적용
    const again = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: false, alsoRemove: [], seq: seq2 }, ifMatch: r2.rev, idem: `u2-${id}` });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect((calls[n0]!.body.payload as RestorePayload).removeIds).not.toContain(emp.id);
  });

  it('[TP2403b-07][F-422] 결과 불명으로 답한 뒤 collab이 늦게 커밋 — 같은 적용 요청(같은 If-Match · 멱등 키)을 다시 보내면 collab을 다시 부르지 않고 최초 성공 응답', async () => {
    const areaId = await existingArea('늦은 커밋');
    const u = await uploadReady(areaId);
    mode = 'unavailable';
    const c1 = await req('POST', `/model-imports/${u.id}/commit`, { body: { planSeq: 0 }, ifMatch: u.rev, idem: `c-${u.id}` });
    mode = 'apply';
    expect(c1).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
    const late = await emulate(areaId, 1, calls.at(-1)!.body); // 첫 묶음이 늦게 커밋됨
    const n0 = calls.length;
    const c2 = await req('POST', `/model-imports/${u.id}/commit`, { body: { planSeq: 0 }, ifMatch: u.rev, idem: `c-${u.id}` });
    // 고치기 전: 이전 If-Match가 collab 호출 전에 409 CONFLICT_STALE_REVISION으로 거절돼 성공 결과를 회수할 수 없었다
    expect(c2.status, JSON.stringify(c2.body)).toBe(200);
    expect(c2.body).toMatchObject({ areaId, ver: 1, changeBatchId: late.changeBatchId, created: { area: false, tables: 1 } });
    expect(calls.length).toBe(n0);
    // 계획 순번이 다르면 같은 요청이 아니다 — 평소대로 stale
    expect((await req('POST', `/model-imports/${u.id}/commit`, { body: { planSeq: 9 }, ifMatch: u.rev, idem: `c9-${u.id}` })).body.code).toBe('CONFLICT_STALE_REVISION');
  });

  it('[TP2403b-07][F-427] 취소도 — 결과 불명 뒤 늦게 커밋된 취소를 같은 요청으로 다시 받으면 커밋한 요청의 삭제 수 · 고친 항목 선택으로 답한다', async () => {
    const areaId = await existingArea('늦은 취소');
    const { id, rev, t } = await uploadReady(areaId);
    expect((await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` })).status).toBe(200);
    const emp = liveItems((await loadDoc(pg.db, areaId, 1))!.doc).entities.find((e) => e.phys === t)!;
    const seq = await peerEdit(areaId, emp.id, emp.attrs[0]!.id);
    const r2 = (await req('GET', `/model-imports/${id}`)).body.batch as { rev: number };
    const dry = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [emp.attrs[0]!.id] }, ifMatch: r2.rev, idem: `d-${id}` });
    const body = { dryRun: false, alsoRemove: [emp.attrs[0]!.id], seq };
    mode = 'unavailable';
    const u1 = await req('POST', `/model-imports/${id}/undo`, { body, ifMatch: r2.rev, idem: `u-${id}` });
    mode = 'apply';
    expect(u1).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } } });
    const late = await emulate(areaId, 1, calls.at(-1)!.body);
    const n0 = calls.length;
    const u2 = await req('POST', `/model-imports/${id}/undo`, { body, ifMatch: r2.rev, idem: `u-${id}` });
    expect(u2.status, JSON.stringify(u2.body)).toBe(200);
    expect(u2.body).toMatchObject({ dryRun: false, remove: dry.body.remove, relations: dry.body.relations, areaDeleted: false, changeBatchId: late.changeBatchId });
    expect((u2.body.edited as Array<{ itemId: string; removed: boolean }>).map((e) => [e.itemId, e.removed])).toEqual([[emp.attrs[0]!.id, true]]);
    expect(calls.length).toBe(n0);
  });

  /** 묶음 행을 처음 읽은 뒤 · 쓰기 트랜잭션(행 잠금) 전에 한 번 끼어든다 — 원래 RPC가 그 사이에 커밋한 경합(TP2403b-07) */
  function beforeWriteTxOnce(fn: () => Promise<unknown>): () => void {
    const proto = ModelImportsService.prototype as unknown as { writeTx: (...a: unknown[]) => Promise<unknown> };
    const orig = proto.writeTx;
    let pending: (() => Promise<unknown>) | null = fn;
    proto.writeTx = async function (this: unknown, ...a: unknown[]) {
      const f = pending; pending = null;
      if (f) await f();
      return orig.apply(this, a);
    };
    return () => { proto.writeTx = orig; };
  }

  it('[TP2403b-07][F-422] 다시 보낸 적용이 처음 상태(ready)를 읽은 직후 원래 RPC가 커밋 — 행 잠금 뒤 최신 상태로 최초 성공 응답(409 stale 아님) · collab을 다시 부르지 않음', async () => {
    const areaId = await existingArea('잠금 뒤 늦은 커밋');
    const u = await uploadReady(areaId);
    mode = 'unavailable';
    const c1 = await req('POST', `/model-imports/${u.id}/commit`, { body: { planSeq: 0 }, ifMatch: u.rev, idem: `c-${u.id}` });
    mode = 'apply';
    expect(c1.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } });
    let late: Awaited<ReturnType<typeof emulate>> | null = null;
    const first = calls.at(-1)!.body;
    const restore = beforeWriteTxOnce(async () => { late = await emulate(areaId, 1, first); });
    try {
      const n0 = calls.length;
      const c2 = await req('POST', `/model-imports/${u.id}/commit`, { body: { planSeq: 0 }, ifMatch: u.rev, idem: `c-${u.id}` });
      // 고치기 전: 잠근 행의 rev가 If-Match + 1이라 409 CONFLICT_STALE_REVISION — 커밋된 결과를 돌려주지 못했다
      expect(c2.status, JSON.stringify(c2.body)).toBe(200);
      expect(c2.body).toMatchObject({ areaId, ver: 1, changeBatchId: late!.changeBatchId, created: { area: false } });
      expect(calls.length).toBe(n0);
    } finally { restore(); }
  });

  it('[TP2403b-07][F-427] 취소도 — 다시 보낸 취소가 applied를 읽은 직후 원래 RPC가 커밋하면 잠금 뒤 그 취소의 결과로 답한다', async () => {
    const areaId = await existingArea('잠금 뒤 늦은 취소');
    const { id, rev } = await uploadReady(areaId);
    expect((await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` })).status).toBe(200);
    const r2 = (await req('GET', `/model-imports/${id}`)).body.batch as { rev: number };
    const dry = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [] }, ifMatch: r2.rev, idem: `d-${id}` });
    const body = { dryRun: false, alsoRemove: [], seq: dry.body.seq };
    mode = 'unavailable';
    const u1 = await req('POST', `/model-imports/${id}/undo`, { body, ifMatch: r2.rev, idem: `u-${id}` });
    mode = 'apply';
    expect(u1.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'collab_unavailable' } });
    let late: Awaited<ReturnType<typeof emulate>> | null = null;
    const first = calls.at(-1)!.body;
    const restore = beforeWriteTxOnce(async () => { late = await emulate(areaId, 1, first); });
    try {
      const n0 = calls.length;
      const u2 = await req('POST', `/model-imports/${id}/undo`, { body, ifMatch: r2.rev, idem: `u-${id}` });
      expect(u2.status, JSON.stringify(u2.body)).toBe(200);
      expect(u2.body).toMatchObject({ dryRun: false, remove: dry.body.remove, areaDeleted: false, changeBatchId: late!.changeBatchId });
      expect(calls.length).toBe(n0);
    } finally { restore(); }
  });

  it('[TP2403b-04][F-427] 작업본을 순번 N에서 읽은 뒤 동료의 N+1 편집 기록이 보여도 — 삭제 집합은 N까지의 문서 · 편집으로(미리 보기와 같은 집합을 collab에 넘김)', async () => {
    const areaId = await existingArea('같은 순번 집합');
    const { id, rev, t } = await uploadReady(areaId);
    const pre = await liveIdsOf(areaId);
    expect((await req('POST', `/model-imports/${id}/commit`, { body: { planSeq: 0 }, ifMatch: rev, idem: `c-${id}` })).status).toBe(200);
    const imported = [...(await liveIdsOf(areaId))].filter((x) => !pre.has(x));
    const r2 = (await req('GET', `/model-imports/${id}`)).body.batch as { rev: number };
    const dry = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: true, alsoRemove: [] }, ifMatch: r2.rev, idem: `d-${id}` });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    const cur = (await loadDoc(pg.db, areaId, 1))!;
    expect(cur.seq).toBe(dry.body.seq);
    const emp = liveItems(cur.doc).entities.find((e) => e.phys === t)!;
    // 동료의 뒤 순번 저장 — 문서를 읽은(순번 N) 뒤 편집 이력을 읽기 전에 커밋된 경합을, 이력 행만 보이는 상태로 만든다
    // (N+2 — 가짜 collab이 취소 묶음을 N+1에 쓰므로 같은 (항목, 순번) 행과 겹치지 않게. 상한 없는 조회는 N+1과 같이 집합을 줄인다)
    await pg.db.insert(schema.itemChanges).values({ areaId, ver: 1, itemKey: emp.attrs[0]!.id, seq: cur.seq + 2, userId: 'tmod' });
    const n0 = calls.length;
    const run = await req('POST', `/model-imports/${id}/undo`, { body: { dryRun: false, alsoRemove: [], seq: dry.body.seq }, ifMatch: r2.rev, idem: `u-${id}` });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const p = calls[n0]!.body.payload as RestorePayload;
    // 고치기 전: 상한 없는 이력 조회가 N+1 편집을 넣어 그 속성 · 엔터티를 남겼다(미리 보기보다 작은 집합) — 순번이 같아 비교도 건너뛰었다
    // F-648: 미리 보기 요약의 지울 것 = 엔터티 수 — 넘긴 집합의 엔터티 수와 같다
    const ents = new Set(liveItems(cur.doc).entities.map((e) => e.id));
    expect(p.removeIds.filter((x) => ents.has(x)).length).toBe(dry.body.remove);
    expect(p.removeIds).toEqual(expect.arrayContaining([emp.id, emp.attrs[0]!.id]));
    // F-658 — N까지 편집이 없으니 가져오기가 만든 항목 전체(엔터티 · 속성 · 관계 id)를 그대로 넘긴다
    expect([...p.removeIds].sort()).toEqual([...imported].sort());
    expect(run.body).toMatchObject({ remove: dry.body.remove, seq: dry.body.seq });
  });
});
