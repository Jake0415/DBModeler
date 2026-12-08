// T-P2-602 · D-050 ③ — 확정 신청을 **실제 collab 서버**(apps/collab startCollab — 편집 포트 0 · 내부 RPC 포트 0)와 이어서 확인한다.
// 가짜 RPC(model-versions.test.ts)가 아니라 602c 고정 서비스가 DB 칸 · 문서 순번 · 해시로 판정한다. api ↔ collab 사이에 얇은 HTTP 프록시를 두어
// 실제 RPC 호출 · 응답을 기록하고, 시간 초과 경우에는 collab이 고정한 뒤 응답만 붙든다(api 시간 제한 10초 → unfreeze cancelled가 실제 고정을 푸는지).
import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { COLLAB_RPC_PATHS, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_HEADER, type Role } from '@neodb/domain';
import { addEntity, initDoc } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadConfig } from '../../../collab/src/config.js';
import { startCollab, type CollabServer } from '../../../collab/src/server.js';
import { freezeKeyOf, freezeOwnerOf } from '../../src/model-versions/model-versions.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

const MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, CP = schema.ydocCheckpoints;
const SECRET = 'rpc-secret-602-collab';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
};
type RpcReply = { ok: true; seq: number; at: string; hash: string } | { ok: false; reason: string };
interface Call { op: 'freeze' | 'unfreeze'; area: string; key: string; reason?: string; status: number; reply: RpcReply | null }

describe('통합: 확정 신청 ↔ 실제 collab 고정 서버(T-P2-602 · D-050 ③)', () => {
  let pg: TestPg;
  let api: TestApi;
  let srv: CollabServer;
  let proxy: Server;
  let hold = false;
  const calls: Call[] = [];
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; key?: string; ifMatch?: number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key) headers['idempotency-key'] = o.key;
    else if (method === 'POST' && url.startsWith('/systems')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  /** collab 내부 RPC 직접 호출(이전 시도 흉내 · 고정 상태 확인) */
  async function rpc(op: 'freeze' | 'unfreeze', body: Record<string, unknown>): Promise<RpcReply> {
    const res = await fetch(`${srv.rpcUrl}${COLLAB_RPC_PATHS[op]}`, { method: 'POST', headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: SECRET, [COLLAB_RPC_REQUEST_ID_HEADER]: 'rid-602-it' }, body: JSON.stringify(body) });
    return (await res.json()) as RpcReply;
  }
  /** 다른 키로 고정이 되는가 = collab에 고정이 남아 있지 않은가(되면 바로 푼다) */
  async function collabFree(area: string): Promise<boolean> {
    const k = `probe-${randomUUID()}`;
    const r = await rpc('freeze', { areaId: area, ver: 1, key: k, by: 'tda' });
    if (r.ok) await rpc('unfreeze', { areaId: area, ver: 1, key: k, reason: 'cancelled' });
    return r.ok;
  }
  const mkArea = async (name: string) => {
    const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  /** 작업본 = 갱신 한 행(collab이 적재할 때 재생한다 — 고정 전에만 넣는다) */
  async function seed(area: string, desc = '사원의 기본 정보를 담는 엔터티'): Promise<number> {
    const doc = new Y.Doc();
    initDoc(doc, { systemCode: 'ERP', area, ver: 1 });
    addEntity(doc, { id: 'e1', name: '사원정보', phys: 'TB_EMP', ...(desc ? { desc } : {}), attrs: [
      { id: 'a1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
      { id: 'a2', name: '수정일시', phys: 'MDFCN_DT', type: 'D', desc: '행을 수정한 일시' },
    ] });
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 1, 1, $2)', [area, Buffer.from(Y.encodeStateAsUpdate(doc))]);
    return 1;
  }
  const verRow = async (area: string) => (await pg.db.select().from(MV).where(and(eq(MV.areaId, area), eq(MV.ver, 1))))[0]!;
  const count = async (t: typeof SNAP | typeof D, area: string) => Number((await pg.db.select({ n: sql<number>`count(*)` }).from(t).where(t === SNAP ? eq(SNAP.areaId, area) : eq(D.area, area)))[0]!.n);
  const submit = (who: string, area: string, body: Record<string, unknown>, key = `k-${randomUUID()}`) => req('POST', `/areas/${area}/versions/1/submit`, { who, key, body });
  const body = async (area: string, seq: number) => ({ expectedRev: Number((await verRow(area)).rev), expectedSeq: seq, title: '모델 확정', why: '확정 신청' });
  const of = (area: string) => calls.filter((c) => c.area === area);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    const dir = mkdtempSync(join(tmpdir(), 'neodb-602-collab-'));
    const secretFile = join(dir, 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(loadConfig({
      DATABASE_URL: appUrl(pg), COLLAB_PORT: '0', COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_UNLOAD_IDLE_MS: '0',
      COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_FREEZE_SWEEP_MS: '3600000',
    }), () => undefined);
    expect(srv.rpcUrl).toBeTruthy();
    // api → 프록시 → collab RPC: 호출 · 응답 기록, hold면 freeze 응답을 collab에서 받은 뒤 api에 돌려주지 않는다
    proxy = createServer((rq, rs: ServerResponse) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const b = JSON.parse(raw) as { areaId: string; key: string; reason?: string };
        const op = rq.url === COLLAB_RPC_PATHS.freeze ? 'freeze' : 'unfreeze';
        const res = await fetch(`${srv.rpcUrl}${rq.url}`, {
          method: 'POST', body: raw,
          headers: { 'content-type': 'application/json', [COLLAB_RPC_SECRET_HEADER]: String(rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] ?? ''), [COLLAB_RPC_REQUEST_ID_HEADER]: String(rq.headers[COLLAB_RPC_REQUEST_ID_HEADER.toLowerCase()] ?? '') },
        });
        const text = await res.text();
        calls.push({ op, area: b.areaId, key: b.key, ...(b.reason ? { reason: b.reason } : {}), status: res.status, reply: text ? JSON.parse(text) as RpcReply : null });
        if (hold && op === 'freeze') return; // collab은 고정했지만 api는 응답을 못 받음 → 시간 초과
        rs.writeHead(res.status, { 'content-type': 'application/json' });
        rs.end(text);
      });
    });
    await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', () => r()));
    const addr = proxy.address();
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    process.env.COLLAB_RPC_SECRET_FILE = secretFile;
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const sys = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(sys.status, JSON.stringify(sys.body)).toBe(201);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
  }, 120_000);

  afterAll(async () => {
    await api?.close();
    proxy?.closeAllConnections();
    await new Promise((r) => proxy?.close(r));
    await srv?.shutdown();
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  it('[D-050] 정상 신청 — 실제 collab freeze → 검증 → 커밋 201 · 응답 순번 · 해시 = collab 고정 · submit 체크포인트(라벨 = 내부 키) · 고정 칸 비움', async () => {
    const a = await mkArea('연동-정상');
    const seq = await seed(a);
    const key = `k-${randomUUID()}`;
    const r = await submit('tmod', a, await body(a, seq), key);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const c = of(a);
    expect(c.map((x) => x.op)).toEqual(['freeze']);
    const f = c[0]!.reply as Extract<RpcReply, { ok: true }>;
    expect(f.ok).toBe(true);
    expect(c[0]!.key.startsWith(freezeOwnerOf('tmod', key))).toBe(true);
    expect(r.body).toMatchObject({ frozenSeq: f.seq, snapshotHash: `sha256:${f.hash}` });
    const [s] = await pg.db.select({ hash: SNAP.hash, seq: SNAP.seq }).from(SNAP).where(eq(SNAP.id, r.body.snapshotId as string));
    expect(s).toMatchObject({ hash: f.hash, seq: f.seq });
    const cps = await pg.db.select({ label: CP.label, seq: CP.seq }).from(CP).where(and(eq(CP.areaId, a), eq(CP.kind, 'submit')));
    expect(cps).toEqual([{ label: c[0]!.key, seq: f.seq }]);
    expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null, frozenSeq: null });
  });

  it('[D-050] 실패 — 모델 검증 막음 422 → unfreeze(check_failed)를 collab이 받아들임 · collab 고정 풀림 · 행 0', async () => {
    const a = await mkArea('연동-막음');
    const seq = await seed(a, '');
    const r = await submit('tmod', a, await body(a, seq));
    expect(r.status, JSON.stringify(r.body)).toBe(422);
    expect(r.body).toMatchObject({ code: 'VALIDATION_MODEL_CHECK' });
    const c = of(a);
    // 실제 collab: api가 DB 칸을 비우며 보낸 NOTIFY unfrozen을 먼저 반영하면(602c resync — DB가 근거) 뒤이은 unfreeze는 not_frozen(이미 풀림). 가짜 RPC와 다른 점
    expect(c.map((x) => [x.op, x.reason ?? null])).toEqual([['freeze', null], ['unfreeze', 'check_failed']]);
    expect(c[0]!.reply?.ok).toBe(true);
    expect([true, 'not_frozen']).toContain(c[1]!.reply?.ok === true ? true : (c[1]!.reply as { reason: string }).reason);
    expect(c[1]!.key).toBe(c[0]!.key);
    expect(await collabFree(a)).toBe(true);
    expect([await count(SNAP, a), await count(D, a)]).toEqual([0, 0]);
    expect(await verRow(a)).toMatchObject({ state: 'edit', freezeKey: null });
  });

  it('[D-050] 시간 초과 — collab이 고정한 뒤 응답이 오지 않음 → 503 · unfreeze(cancelled)가 실제 고정을 품', async () => {
    const a = await mkArea('연동-시간초과');
    const seq = await seed(a);
    hold = true;
    let r: Reply;
    try {
      r = await submit('tmod', a, await body(a, seq));
    } finally {
      hold = false;
    }
    expect(r.status, JSON.stringify(r.body)).toBe(503);
    expect(r.body).toMatchObject({ code: 'SERVER_UNAVAILABLE' });
    const c = of(a);
    expect(c.map((x) => [x.op, x.reason ?? null, x.reply?.ok])).toEqual([['freeze', null, true], ['unfreeze', 'cancelled', true]]);
    expect(await collabFree(a)).toBe(true);
    expect(await verRow(a)).toMatchObject({ state: 'edit', freezeKey: null });
  }, 60_000);

  it('[TP2602-R1-01][F-548] 중단된 이전 시도(실제 collab 고정 + DB 칸) → 다른 사용자 · 다른 키 409(RPC 없음) · 같은 사용자 · 같은 키 201(같은 순번 · 해시) · 이전 키의 늦은 unfreeze는 key_mismatch', async () => {
    const a = await mkArea('연동-이어받기');
    const seq = await seed(a);
    const key = `k-${randomUUID()}`;
    const old = freezeKeyOf('tmod', key, 'dead-attempt');
    // 이전 시도: collab 고정(RPC) + API 고정 칸 기록(recordFreeze와 같은 칸) — 그 뒤 중단
    const f = await rpc('freeze', { areaId: a, ver: 1, key: old, by: 'tmod' });
    expect(f.ok).toBe(true);
    const fz = f as Extract<RpcReply, { ok: true }>;
    const at = new Date(fz.at);
    await pg.owner.db.update(MV).set({ frozenSeq: fz.seq, frozenHash: fz.hash, frozenAt: at, frozenBy: 'tmod', freezeKey: old, freezeExpiresAt: new Date(at.getTime() + 600_000) })
      .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
    const b = await body(a, seq);
    expect((await submit('tmod2', a, b, key)).body).toMatchObject({ code: 'CONFLICT_FROZEN' });
    expect((await submit('tmod', a, b)).body).toMatchObject({ code: 'CONFLICT_FROZEN' });
    expect(of(a)).toEqual([]);
    // 이어받은 뒤 새 고정 기록 직전 — 이전 시도의 늦은 unfreeze(이전 키)는 collab이 거절해야 한다(이어받은 고정을 풀지 않음)
    let late: RpcReply | undefined;
    const upd = /update "model"[.]"model_versions" set/i;
    let inner: { fired: boolean; off(): void } | undefined;
    const hook = api.interleave('after', upd, async () => {
      inner = api.interleave('before', upd, async () => { late = await rpc('unfreeze', { areaId: a, ver: 1, key: old, reason: 'commit_failed' }); });
    });
    const r = await submit('tmod', a, b, key);
    hook.off();
    inner?.off();
    expect(inner?.fired).toBe(true);
    expect(late).toEqual({ ok: false, reason: 'key_mismatch' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ frozenSeq: fz.seq, snapshotHash: `sha256:${fz.hash}` });
    const c = of(a);
    expect(c.map((x) => [x.op, x.key === old, x.reply?.ok])).toEqual([['freeze', false, true]]);
    expect(c[0]!.key.startsWith(freezeOwnerOf('tmod', key))).toBe(true);
    expect(c[0]!.reply).toMatchObject({ seq: fz.seq, hash: fz.hash });
    expect([await count(SNAP, a), await count(D, a)]).toEqual([1, 1]);
    expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
  });

  it('[TP2602-R3-01] 이어받기 → freeze 성공 → 고정 기록 트랜잭션 실패 → 이 시도가 가진 DB 칸(새 키)을 비움 · collab 편집 잠금 풀림 · 다른 키 신청 201', async () => {
    const a = await mkArea('연동-이어받기-기록실패');
    const seq = await seed(a);
    const key = `k-${randomUUID()}`;
    const old = freezeKeyOf('tmod', key, 'dead-attempt');
    // 이전 시도: collab 고정(RPC) + API 고정 칸 기록 — 그 뒤 중단
    const f = await rpc('freeze', { areaId: a, ver: 1, key: old, by: 'tmod' });
    expect(f.ok).toBe(true);
    const fz = f as Extract<RpcReply, { ok: true }>;
    const at = new Date(fz.at);
    await pg.owner.db.update(MV).set({ frozenSeq: fz.seq, frozenHash: fz.hash, frozenAt: at, frozenBy: 'tmod', freezeKey: old, freezeExpiresAt: new Date(at.getTime() + 600_000) })
      .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
    const b = await body(a, seq);
    // 이어받기(set "freeze_key")는 지나가고, 고정 기록(set "frozen_seq" …)만 실패시킨다
    const hook = api.interleave('before', /update "model"[.]"model_versions" set "frozen_seq"/i, async () => { throw new Error('기록 트랜잭션 실패(시험)'); });
    const r = await submit('tmod', a, b, key);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.status, JSON.stringify(r.body)).toBe(500);
    const c = of(a);
    // freeze(새 키) 성공 → DB 칸 비움(NOTIFY unfrozen) → unfreeze(cancelled, 새 키). collab이 NOTIFY를 먼저 반영하면 not_frozen(이미 풀림)
    expect(c.map((x) => [x.op, x.reason ?? null])).toEqual([['freeze', null], ['unfreeze', 'cancelled']]);
    expect(c[0]!.reply?.ok).toBe(true);
    expect(c[0]!.key.startsWith(freezeOwnerOf('tmod', key)) && c[0]!.key !== old).toBe(true);
    expect(c[1]!.key).toBe(c[0]!.key);
    expect([true, 'not_frozen']).toContain(c[1]!.reply?.ok === true ? true : (c[1]!.reply as { reason: string }).reason);
    expect(await verRow(a)).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
    expect(await collabFree(a)).toBe(true);
    const r2 = await submit('tmod', a, await body(a, seq));
    expect(r2.status, JSON.stringify(r2.body)).toBe(201);
    expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
  });
});
