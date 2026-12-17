import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { insertAudit, schema } from '@neodb/db';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_SECRET_HEADER, LIBRARY_AUDIT, type Role } from '@neodb/domain';
import { SCHEMA_VER, addEntity, batchPath, createDoc, deleteEntity, entitiesMap, toSnapshot, type BatchRequest } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { dispatchOutbox } from '../../../worker/src/jobs/outbox.js';
import { createNotifyHandlers } from '../../../worker/src/notify/handlers.js';
import { ModelEffectsService } from '../../src/approvals/model-effects.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-404 통합 — 공통 엔터티 라이브러리(목록 · 등록 · 해제)와 변경 알림(model.lib_changed — 모델 확정과 같은 트랜잭션 발행 · worker 처리).
// 실제 DB(Testcontainers · 앱 계정). collab은 가짜 HTTP 끝점(묶음 종류 lib_flag — 받는 쪽은 T-P5-403이 더한다): 작업본 갱신 · 감사를 collab처럼 쓴다.
// 권한(가드 · 재검사 · 범위 거부 detail 없음) · 편집 가능(확정본 · 결재 중) · 400 ref · deleted · 409 LIBRARY_IN_USE · collab 400 · 연결 실패 503 · 감사 실패 500.

const CP = schema.ydocCheckpoints, YU = schema.ydocUpdates, AE = schema.auditEvents, OB = schema.outboxEvents, US = schema.userSystems, UA = schema.userAreas;
type Method = 'GET' | 'PUT' | 'DELETE';
const SECRET = 'api-404-secret';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  thr: { roles: ['modeler'], systems: ['HR'] },
};
type Lib = { items: Array<{ areaId: string; entityId: string; name: string; base: number; reg: boolean; pending?: true; unreg?: true; uses: Array<{ areaId: string; ver: number; stale: boolean }>; stale: number }> };
const hashOf = (s: string) => createHash('sha256').update(s).digest('hex');

describe('통합: 공통 엔터티 라이브러리 · 변경 알림(T-P5-404)', () => {
  let pg: TestPg;
  let api: TestApi;
  let fake: Server;
  const ck: Record<string, string> = {};
  const calls: Array<{ areaId: string; ver: number; body: BatchRequest<{ entityId: string; lib: boolean }> }> = [];
  let mode: 'ok' | 'bad_request' | 'audit_failed' = 'ok';
  let SRC = '', USE = '', LOCKED = '', REVIEW = '', ARCH = '';

  async function req(method: Method, url: string, who: string): Promise<Reply> {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, cookies: { neodb_sid: ck[who]! } });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const owner = (q: string, p: unknown[] = []) => pg.owner.pool.query(q, p);
  const maxSeq = async (a: string, ver: number) => Number((await pg.db.execute<{ m: string | null }>(sql`select greatest(coalesce((select max(seq) from model.ydoc_updates where area_id = ${a} and ver = ${ver}), 0), coalesce((select max(seq) from model.ydoc_checkpoints where area_id = ${a} and ver = ${ver}), 0)) as m`)).rows[0]!.m ?? 0);
  /** 작업본 문서 지금 상태(체크포인트 + 갱신) */
  async function docOf(a: string, ver: number): Promise<Y.Doc> {
    const doc = new Y.Doc();
    for (const r of await pg.db.select({ s: CP.state }).from(CP).where(and(eq(CP.areaId, a), eq(CP.ver, ver)))) Y.applyUpdate(doc, new Uint8Array(r.s));
    for (const r of await pg.db.select({ u: YU.update }).from(YU).where(and(eq(YU.areaId, a), eq(YU.ver, ver))).orderBy(YU.seq)) Y.applyUpdate(doc, new Uint8Array(r.u));
    return doc;
  }
  /** 확정본(또는 결재 중) 판 — 사본 본문(toSnapshot + 등록 엔터티 lib: true)과 버전 행 */
  async function sealedVer(a: string, ver: number, doc: Y.Doc, libIds: string[], state: 'confirmed' | 'review', baseVer: number | null = null): Promise<{ id: string; hash: string }> {
    const snap = toSnapshot(doc) as unknown as { entities: Array<Record<string, unknown>> };
    snap.entities = snap.entities.map((e) => (libIds.includes(String(e.id)) ? { ...e, lib: true } : e));
    const hash = hashOf(randomUUID());
    const r = await owner('insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, $2, $3, $4, 1, $5, 3) returning id', [a, ver, hash, JSON.stringify(snap), 'tmod']);
    const id = (r.rows[0] as { id: string }).id;
    const has = (await owner('select 1 from model.model_versions where area_id = $1 and ver = $2', [a, ver])).rows.length > 0;
    if (has) await owner('update model.model_versions set state = $3, snapshot_id = $4 where area_id = $1 and ver = $2', [a, ver, state, id]);
    else await owner('insert into model.model_versions (area_id, ver, state, snapshot_id, base_ver) values ($1, $2, $3, $4, $5)', [a, ver, state, id, baseVer]);
    return { id, hash };
  }
  async function workVer(a: string, ver: number, doc: Y.Doc, baseVer: number | null): Promise<void> {
    const has = (await owner('select 1 from model.model_versions where area_id = $1 and ver = $2', [a, ver])).rows.length > 0;
    if (!has) await owner(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, $2, 'edit', $3)`, [a, ver, baseVer]);
    await pg.db.insert(CP).values({ areaId: a, ver, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
  }
  const lib = async (who = 'tmod') => (await req('GET', '/systems/ERP/entity-library', who)).body as unknown as Lib;
  const row = (l: Lib, a: string, id: string) => l.items.find((x) => x.areaId === a && x.entityId === id);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    // 가짜 collab 묶음 끝점 — lib_flag면 작업본 엔터티 lib 칸 갱신 + 감사(collab 묶음 트랜잭션 흉내)
    fake = createServer((rq, rs) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const send = (st: number, b?: unknown) => { rs.writeHead(st, { 'content-type': 'application/json' }); rs.end(b === undefined ? '' : JSON.stringify(b)); };
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) return send(401);
        const m = /\/areas\/([^/]+)\/versions\/(\d+)\/batches$/.exec(rq.url ?? '');
        if (!m || rq.url !== batchPath(COLLAB_RPC_PREFIX, m[1]!, Number(m[2]))) return send(404, { code: 'not_found' });
        const body = JSON.parse(raw) as BatchRequest<{ entityId: string; lib: boolean }>;
        const a = m[1]!, ver = Number(m[2]);
        calls.push({ areaId: a, ver, body });
        if (mode === 'bad_request') return send(400, { code: 'bad_request', message: 'kind' });
        if (mode === 'audit_failed') return send(500, { code: 'audit_failed' });
        const doc = await docOf(a, ver);
        const sv = Y.encodeStateVector(doc);
        const e = entitiesMap(doc).get(body.payload.entityId)!;
        if (body.payload.lib) e.set('lib', true); else e.delete('lib');
        const seq = (await maxSeq(a, ver)) + 1;
        await pg.db.insert(YU).values({ areaId: a, ver, seq, userId: body.actor.id, update: Buffer.from(Y.encodeStateAsUpdate(doc, sv)) });
        await insertAudit(pg.db as never, { actor: { id: body.actor.id, name: body.actor.name }, ip: null, kind: 'work', act: body.audit.act, target: body.audit.target, why: body.audit.why, sysCode: body.audit.sysCode, before: body.audit.before ?? null, after: body.audit.after ?? null });
        return send(200, { seqFrom: seq, seqTo: seq, changeBatchId: randomUUID(), createdIds: [], linkedRelIds: [], replayed: false });
      });
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-404-'));
    fs.writeFileSync(path.join(dir, 'secret'), `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    process.env.COLLAB_RPC_SECRET_FILE = path.join(dir, 'secret');
    process.env.COLLAB_BATCH_CLIENT_TIMEOUT_MS = '1500';

    // 영역: 원본(SRC — v1 확정: 고객 lib, v2 작업: 고객 lib · 신규 lib(확정 대기) · 일반 · 참조 · 지움), 사용처(USE — v1 작업: 고객 참조 v1), 확정본만(LOCKED), 결재 중(REVIEW), 다른 시스템(HR)
    await ensureArea(pg.owner.pool, { system: 'HR', area: '인사' });
    SRC = await ensureArea(pg.owner.pool, { system: 'ERP', area: '공통원본' });
    USE = await ensureArea(pg.owner.pool, { system: 'ERP', area: '주문' });
    LOCKED = await ensureArea(pg.owner.pool, { system: 'ERP', area: '확정만' });
    REVIEW = await ensureArea(pg.owner.pool, { system: 'ERP', area: '결재중' });
    const d1 = createDoc({ systemCode: 'ERP', area: SRC, ver: 1 });
    addEntity(d1, { id: 'cust', name: '고객', phys: 'TB_CUST', attrs: [{ name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true }] });
    await sealedVer(SRC, 1, d1, ['cust'], 'confirmed');
    const d2 = createDoc({ systemCode: 'ERP', area: SRC, ver: 2 });
    for (const [id, name, phys] of [['cust', '고객', 'TB_CUST'], ['new1', '신규', 'TB_NEW'], ['plain', '일반', 'TB_PLAIN'], ['gone', '지움', 'TB_GONE']] as const) addEntity(d2, { id, name, phys, attrs: [{ name: '번호', phys: 'NO', type: 'V', len: 5, pk: true, nn: true }] });
    addEntity(d2, { id: 'refx', name: '남의참조', phys: 'TB_REFX', ref: { area: USE, id: 'x', ver: 1 } });
    entitiesMap(d2).get('cust')!.set('lib', true);
    entitiesMap(d2).get('new1')!.set('lib', true);
    deleteEntity(d2, 'gone', { by: 'tmod' });
    await workVer(SRC, 2, d2, 1);
    const du = createDoc({ systemCode: 'ERP', area: USE, ver: 1 });
    addEntity(du, { id: 'o1', name: '주문', phys: 'TB_ORD' });
    addEntity(du, { id: 'rc', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 1 } });
    await workVer(USE, 1, du, null);
    await sealedVer(LOCKED, 1, createDoc({ systemCode: 'ERP', area: LOCKED, ver: 1 }), [], 'confirmed');
    await sealedVer(REVIEW, 1, createDoc({ systemCode: 'ERP', area: REVIEW, ver: 1 }), [], 'review');
    // 보관 영역(ARCH — 작업본은 있지만 영역 사용 중지 off, TP5404-01): 작업 판 엔터티 a1(lib) · a2(일반)
    ARCH = await ensureArea(pg.owner.pool, { system: 'ERP', area: '보관' });
    const da = createDoc({ systemCode: 'ERP', area: ARCH, ver: 1 });
    addEntity(da, { id: 'a1', name: '보관공통', phys: 'TB_ARCH1' });
    addEntity(da, { id: 'a2', name: '보관일반', phys: 'TB_ARCH2' });
    entitiesMap(da).get('a1')!.set('lib', true);
    await workVer(ARCH, 1, da, null);
    await owner('update catalog.areas set off = true, off_at = now() where id = $1', [ARCH]);

    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      // thr = 외부 사용자(열람 범위 sys — 담당 시스템 HR만 본다). 내부 사용자는 기본 기관 전체 열람(rules viewScopeOf)
      if (id === 'thr') await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(US).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    // 사용처 영역 담당 — owner tmod, 할당 tmod2 · thr(HR만 담당 — 권한 없음으로 빠진다)
    await owner('update catalog.areas set owner = $1 where id = $2', ['tmod', USE]);
    await pg.db.insert(UA).values([{ userId: 'tmod2', areaId: USE, by: 'tmod' }, { userId: 'thr', areaId: USE, by: 'tmod' }]);
  }, 180_000);
  afterAll(async () => {
    await api?.close();
    await new Promise<void>((r) => (fake ? fake.close(() => r()) : r()));
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
    delete process.env.COLLAB_BATCH_CLIENT_TIMEOUT_MS;
    await pg?.stop();
  });

  it('[BH-model-550][BH-model-551] 목록 — 최신 확정본 lib = 등록 · 작업본 lib = 확정 대기 · 사용처(참조 판) · 이름 ‘공통’은 보지 않음', async () => {
    const r = await req('GET', '/systems/ERP/entity-library', 'tmod');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ systemCode: 'ERP', rule: 'source-latest-confirmed-lib-flag', refCopy: 'full' });
    const l = r.body as unknown as Lib;
    expect(row(l, SRC, 'cust')).toMatchObject({ name: '고객', base: 1, reg: true, uses: [{ areaId: USE, ver: 1, stale: false }], stale: 0 });
    expect(row(l, SRC, 'new1')).toMatchObject({ reg: false, pending: true, uses: [] });
    expect(row(l, SRC, 'plain')).toBeUndefined();
    expect(l.items[0]!.entityId).toBe('cust'); // 사용처 많은 순
  });

  it('[BH-model-550] 목록 권한 — 열람 범위 밖(외부 사용자 · 다른 시스템)은 403 FORBIDDEN_SCOPE(요청한 시스템 코드만) · 없는 시스템 404', async () => {
    const r = await req('GET', '/systems/ERP/entity-library', 'thr');
    expect([r.status, r.body.code, r.body.detail]).toEqual([403, 'FORBIDDEN_SCOPE', { systemCode: 'ERP' }]);
    expect((await req('GET', '/systems/NOPE/entity-library', 'tmod')).status).toBe(404);
    expect((await req('GET', '/systems/HR/entity-library', 'thr')).status).toBe(200);
  });

  it('[BH-model-548] 등록 — 범위 밖 · 없는 영역 403(영역 ↔ 시스템 detail 없음 — 존재를 알리지 않음) · 없는 엔터티 404 · 참조 · 지운 엔터티 400 · 확정본만 · 결재 중 409 LOCK_HELD', async () => {
    for (const [a, who] of [[SRC, 'thr'], [randomUUID(), 'tmod']] as const) {
      const scope = await req('PUT', `/areas/${a}/entity-library/plain`, who);
      expect([scope.status, scope.body.code, scope.body.detail], who).toEqual([403, 'FORBIDDEN_SCOPE', undefined]);
    }
    expect((await req('PUT', `/areas/${SRC}/entity-library/nope`, 'tmod')).status).toBe(404);
    for (const [id, reason] of [['refx', 'ref'], ['gone', 'deleted']] as const) {
      const b = await req('PUT', `/areas/${SRC}/entity-library/${id}`, 'tmod');
      expect([b.status, b.body.code, (b.body.detail as { reason: string }).reason], id).toEqual([400, 'VALIDATION_FORMAT', reason]);
    }
    for (const [a, reason] of [[LOCKED, 'confirmed'], [REVIEW, 'review']] as const) {
      const b = await req('PUT', `/areas/${a}/entity-library/x`, 'tmod');
      expect([b.status, b.body.code, (b.body.detail as { reason: string }).reason], reason).toEqual([409, 'LOCK_HELD', reason]);
    }
    // 보관 영역(off) — 작업본이 있어도 편집 제한(33 §3-5 · model-edit와 같은 409 CONFLICT_STATE archived) · 등록 · 해제 모두 collab까지 가지 않음(TP5404-01)
    for (const [m, id] of [['PUT', 'a2'], ['DELETE', 'a1']] as const) {
      const b = await req(m, `/areas/${ARCH}/entity-library/${id}`, 'tmod');
      expect([b.status, b.body.code, (b.body.detail as { reason: string } | undefined)?.reason], `${m} ${id}`).toEqual([409, 'CONFLICT_STATE', 'archived']);
    }
    expect(calls).toHaveLength(0);
  });

  it('[BH-model-548] 등록 — 이미 lib면 collab을 부르지 않고 지금 상태 · collab 400(아직 모르는 종류) 503 · 감사 실패 500 · 성공은 lib_flag 묶음 + 감사', async () => {
    const same = await req('PUT', `/areas/${SRC}/entity-library/cust`, 'tmod');
    expect([same.status, same.body]).toEqual([200, { areaId: SRC, entityId: 'cust', lib: true, state: 'registered' }]);
    expect(calls).toHaveLength(0);
    mode = 'bad_request';
    const u = await req('PUT', `/areas/${SRC}/entity-library/plain`, 'tmod');
    expect([u.status, u.body.code]).toEqual([503, 'SERVER_UNAVAILABLE']);
    mode = 'audit_failed';
    const au = await req('PUT', `/areas/${SRC}/entity-library/plain`, 'tmod');
    expect([au.status, au.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
    mode = 'ok';
    const ok = await req('PUT', `/areas/${SRC}/entity-library/plain`, 'tmod');
    expect([ok.status, ok.body]).toEqual([200, { areaId: SRC, entityId: 'plain', lib: true, state: 'pending' }]);
    expect(calls).toHaveLength(3);
    const last = calls.at(-1)!;
    expect(last).toMatchObject({ areaId: SRC, ver: 2, body: { kind: 'lib_flag', payload: { entityId: 'plain', lib: true }, actor: { id: 'tmod' }, audit: { act: LIBRARY_AUDIT.register, sysCode: 'ERP' } } });
    expect(last.body.audit.target).toBe('공통원본 › 일반(TB_PLAIN)');
    expect(last.body.audit.why).toContain('확정 대기');
    expect(row(await lib(), SRC, 'plain')).toMatchObject({ pending: true, reg: false });
    const rows = await pg.db.select({ act: AE.act, actorId: AE.actorId }).from(AE).where(like(AE.act, '공통 엔터티%'));
    expect(rows).toEqual([{ act: LIBRARY_AUDIT.register, actorId: 'tmod' }]);
  });

  it('[BH-model-549] 해제 — 사용처가 있으면 409 LIBRARY_IN_USE(detail count · areas, 쓰지 않음) · 확정 대기만이면 해제 · 이미 해제면 지금 상태', async () => {
    const n = calls.length;
    const inUse = await req('DELETE', `/areas/${SRC}/entity-library/cust`, 'tmod2');
    expect([inUse.status, inUse.body.code, inUse.body.detail]).toEqual([409, 'LIBRARY_IN_USE', { count: 1, areas: [USE] }]);
    expect(inUse.body.message).toContain('다른 업무 영역 1곳이 참조 중이라');
    expect(calls).toHaveLength(n);
    const r = await req('DELETE', `/areas/${SRC}/entity-library/new1`, 'tmod2');
    expect([r.status, r.body]).toEqual([200, { areaId: SRC, entityId: 'new1', lib: false, state: 'unregistered' }]);
    expect(calls.at(-1)!.body).toMatchObject({ kind: 'lib_flag', payload: { entityId: 'new1', lib: false }, audit: { act: LIBRARY_AUDIT.unregister } });
    const again = await req('DELETE', `/areas/${SRC}/entity-library/new1`, 'tmod2');
    expect([again.status, again.body]).toEqual([200, { areaId: SRC, entityId: 'new1', lib: false, state: 'unregistered' }]);
    expect(calls).toHaveLength(n + 1);
    expect(row(await lib(), SRC, 'new1')).toBeUndefined();
  });

  it('[RP-R03] 원본 새 확정 — 같은 트랜잭션에서 model.lib_changed 발행(옛 판 사용처만) · 확정이 롤백되면 남지 않음 · worker가 사용처 담당 모델러에게 rev 알림(확정한 본인 · 권한 없는 사람 빠짐)', async () => {
    // 원본 v2를 결재 중으로(제출 사본 — 고객 lib) → 마지막 승인 확정(ModelEffectsService.confirm, approvals.service가 같은 트랜잭션에서 부르는 그대로)
    // 최신 판을 이미 참조하는 사용처(CUR — 고객 참조 v2, 담당 tmod): 판 비교(참조 ver < 새 확정 ver)로 outbox 대상 · 알림에서 빠져야 한다(TP5404-04)
    const CUR = await ensureArea(pg.owner.pool, { system: 'ERP', area: '최신참조' });
    const dc = createDoc({ systemCode: 'ERP', area: CUR, ver: 1 });
    addEntity(dc, { id: 'rc2', name: '고객', phys: 'TB_CUST', ref: { area: SRC, id: 'cust', ver: 2 } });
    await workVer(CUR, 1, dc, null);
    await owner('update catalog.areas set owner = $1 where id = $2', ['tmod', CUR]);
    const d2 = await docOf(SRC, 2);
    const s = await sealedVer(SRC, 2, d2, ['cust', 'plain'], 'review');
    const effects = new ModelEffectsService();
    const mdoc = { id: 'REQ-T404', area: SRC, modelVer: 2, snapshotId: s.id, snapshotHash: s.hash };
    const boom = new Error('확정 뒤 다른 단계 실패');
    await expect(pg.db.transaction(async (tx) => { await effects.confirm(tx, mdoc, 'tmod2'); throw boom; })).rejects.toBe(boom);
    expect(await pg.db.select({ k: OB.bizKey }).from(OB).where(eq(OB.topic, 'model.lib_changed'))).toEqual([]);
    expect((await owner('select state from model.model_versions where area_id = $1 and ver = 2', [SRC])).rows[0]).toEqual({ state: 'review' });
    await pg.db.transaction((tx) => effects.confirm(tx, mdoc, 'tmod2'));
    const ev = await pg.db.select({ k: OB.bizKey, p: OB.payload }).from(OB).where(eq(OB.topic, 'model.lib_changed'));
    expect(ev).toEqual([{ k: `lib:${SRC}:2`, p: { srcAreaId: SRC, ver: 2, by: 'tmod2', targets: [{ areaId: USE, entityIds: ['cust'] }] } }]);
    // 목록 — 사용처 USE는 옛 판(v1)을 참조 → 갱신 필요, CUR은 최신 판(v2) → 갱신 필요 아님
    const cust = row(await lib(), SRC, 'cust')!;
    expect(cust).toMatchObject({ base: 2, reg: true, stale: 1 });
    expect([...cust.uses].sort((a, b) => a.ver - b.ver)).toEqual([{ areaId: USE, ver: 1, stale: true }, { areaId: CUR, ver: 2, stale: false }].map((u) => expect.objectContaining(u)));
    // worker 처리 — 받는 사람 = 사용처 담당(owner tmod · 할당 tmod2 · thr) − 확정한 본인(tmod2) − 권한 없음(thr — HR 담당)
    const h = createNotifyHandlers({ getDb: () => pg.db });
    await dispatchOutbox(pg.pool, { handlers: { 'model.lib_changed': h['model.lib_changed'] } });
    const notes = (await pg.pool.query<{ user_id: string; kind: string; title: string; body: string; event_key: string }>(`select user_id, kind, title, body, event_key from notify.notifications where event_key like 'lib:%'`)).rows;
    expect(notes.map((x) => [x.user_id, x.kind])).toEqual([['tmod', 'rev']]);
    expect(notes[0]!.title).toBe('주문 — 공통 엔터티 원본에 새 확정본(공통원본 v2)');
    expect(notes[0]!.body).toContain('고객 — 갱신하면 속성이 새 확정본으로 바뀝니다');
    expect(notes[0]!.event_key).toBe(`lib:${SRC}:2:${USE}#rev`);
    // 다시 전달해도 한 번만(멱등)
    await owner('update outbox.events set delivered_at = null where biz_key = $1', [`lib:${SRC}:2`]);
    await dispatchOutbox(pg.pool, { handlers: { 'model.lib_changed': h['model.lib_changed'] } });
    expect((await pg.pool.query(`select 1 from notify.notifications where event_key like 'lib:%'`)).rows).toHaveLength(1);
    // 최신 판 사용처(CUR)는 알림에도 없다 — 담당 tmod가 받을 수 있는 영역이지만 이미 v2를 참조
    expect((await pg.pool.query(`select 1 from notify.notifications where event_key like $1`, [`lib:%:${CUR}#%`])).rows).toHaveLength(0);
  });
});
