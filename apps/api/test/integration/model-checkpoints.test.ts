// T-P2-406kb 통합 — 작업본 시점 목록 · 조회 · 변경자 · 되돌리기 API를 실제 DB(Testcontainers 0000 ~ 0015) + HTTP 가짜 collab으로.
// 가짜 collab은 403b 묶음 끝점 계약(경로 · 비밀 헤더 · BatchReply · BatchFailure)대로 답하고, 성공이면 collab 트랜잭션이 쓰는 change_batches(request_key) ·
// item_changes · ydoc_updates 행을 같은 모양으로 쓴다(406kc 병합 전 — 실제 collab 통합은 model-checkpoints.collab.test.ts, 406kc 뒤).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { insertAudit, schema } from '@neodb/db';
import { COLLAB_RPC_PREFIX, COLLAB_RPC_SECRET_HEADER, type CheckpointRestorePayload, type Role } from '@neodb/domain';
import { SCHEMA_VER, addEntity, batchPath, createDoc, entitiesMap, toSnapshot, type BatchRequest } from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

const IDEM = schema.idempotencyKeys, AE = schema.auditEvents;
const CP = schema.ydocCheckpoints, YU = schema.ydocUpdates, IC = schema.itemChanges, CB = schema.changeBatches, MV = schema.modelVersions, SNAP = schema.snapshots;
/** 9계정 표(+ 외주 · 감리 범위 밖) — 406 · 406r과 같은 꼴 */
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; out?: boolean }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tbiz2: { roles: ['biz'], systems: ['RQMS'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tother: { roles: ['modeler'], systems: ['RQMS'], out: true },
  tout: { roles: [], systems: ['RQMS'], out: true },
};
const SECRET = 'api-406kb-secret';
type Mode = 'ok' | 'plan_changed' | 'locked' | 'unknown' | 'unknown_after_commit' | 'confirmed' | 'slow_body' | 'slow_body_after_commit';

describe('통합: 작업본 시점 · 되돌리기(T-P2-406kb)', () => {
  let pg: TestPg;
  let api: TestApi;
  let fake: Server;
  let mode: Mode = 'ok';
  const calls: { areaId: string; ver: number; body: BatchRequest<CheckpointRestorePayload> }[] = [];
  const hangs: Array<{ destroy(): void }> = [];
  const ck: Record<string, string> = {};
  let area = '', area2 = '';

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; idem?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who ?? 'tmod']! } });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const restore = (cp: string, body: unknown, o: { who?: string; idem?: string; a?: string; ver?: number } = {}) =>
    req('POST', `/areas/${o.a ?? area}/versions/${o.ver ?? 1}/checkpoints/${cp}/restore`, { who: o.who, body, idem: o.idem ?? `r-${randomUUID()}` });

  /** 그 버전 문서 — 갱신 재생 */
  async function replay(a: string, ver: number, upTo = Number.MAX_SAFE_INTEGER): Promise<Y.Doc> {
    const { rows } = await pg.owner.pool.query<{ update: Buffer }>('select update from model.ydoc_updates where area_id = $1 and ver = $2 and seq <= $3 order by seq', [a, ver, upTo]);
    const { rows: cps } = await pg.owner.pool.query<{ state: Buffer }>("select state from model.ydoc_checkpoints where area_id = $1 and ver = $2 and seq = 0 and kind = 'before_import'", [a, ver]);
    const doc = new Y.Doc();
    const parts = [...cps.map((c) => new Uint8Array(c.state)), ...rows.map((r) => new Uint8Array(r.update))];
    if (parts.length) Y.applyUpdate(doc, Y.mergeUpdates(parts));
    return doc;
  }
  async function maxSeq(a: string, ver: number): Promise<number> {
    const { rows } = await pg.owner.pool.query<{ n: number }>('select coalesce(max(seq), 0)::int as n from model.ydoc_updates where area_id = $1 and ver = $2', [a, ver]);
    return rows[0]!.n;
  }
  /** 작업본 편집 = 갱신 한 행 + 항목 변경(collab 저장 훅 흉내) — 새 순번 */
  async function edit(a: string, ver: number, user: string | null, keys: string[], fn: (doc: Y.Doc) => void, batchId: string | null = null): Promise<number> {
    const doc = await replay(a, ver);
    const sv = Y.encodeStateVector(doc);
    fn(doc);
    const seq = (await maxSeq(a, ver)) + 1;
    await pg.db.insert(YU).values({ areaId: a, ver, seq, userId: user, batchId, update: Buffer.from(Y.encodeStateAsUpdate(doc, sv)) });
    for (const k of keys) await pg.db.insert(IC).values({ areaId: a, ver, itemKey: k, seq, userId: user, batchId });
    return seq;
  }
  async function checkpoint(a: string, ver: number, seq: number, kind: 'before_import' | 'daily_first' | 'manual' | 'periodic' | 'submit' | 'before_restore', o: { by?: string | null; label?: string | null; stats?: object | null } = {}) {
    const doc = await replay(a, ver, seq);
    await pg.db.insert(CP).values({ areaId: a, ver, seq, kind, label: o.label ?? null, by: o.by ?? null, state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER, stats: (o.stats ?? null) as never });
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    // 가짜 collab 묶음 끝점 — 경로 · 비밀은 domain collab-rpc / model-doc batchPath 그대로
    fake = createServer((rq, rs) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const send = (st: number, b?: unknown) => { rs.writeHead(st, { 'content-type': 'application/json' }); rs.end(b === undefined ? '' : JSON.stringify(b)); };
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) return send(401);
        const m = /\/areas\/([^/]+)\/versions\/(\d+)\/batches$/.exec(rq.url ?? '');
        if (!m || rq.url !== batchPath(COLLAB_RPC_PREFIX, m[1]!, Number(m[2]))) return send(404, { code: 'not_found' });
        const body = JSON.parse(raw) as BatchRequest<CheckpointRestorePayload>;
        const a = m[1]!, ver = Number(m[2]);
        calls.push({ areaId: a, ver, body });
        if (mode === 'plan_changed') return send(409, { code: 'plan_changed', review: [{ id: 'e1', kind: 'entity', why: 'changed' }] });
        if (mode === 'locked') return send(423, { code: 'locked' });
        if (mode === 'confirmed') return send(409, { code: 'confirmed' });
        if (mode === 'unknown') return send(503, { code: 'unavailable' });
        // 헤더(200)는 바로 보내고 본문은 끝내지 않는다 — api 어댑터 기한이 본문 읽기까지 걸려 있어야 결과 불명으로 끊는다(TP2406kb-02)
        const hang = () => { rs.writeHead(200, { 'content-type': 'application/json' }); rs.write('{"seqFrom"'); hangs.push(rs); };
        if (mode === 'slow_body') return hang();
        // 성공 — collab 묶음 트랜잭션이 쓰는 행: change_batches(kind restore · request_key) · 갱신 · 항목 변경 · before_restore 체크포인트
        const id = randomUUID();
        const seq = (await maxSeq(a, ver)) + 1;
        await pg.db.insert(CB).values({ id, areaId: a, ver, kind: 'restore', by: body.actor.id, seqFrom: seq, seqTo: seq, requestKey: body.requestKey });
        await checkpoint(a, ver, seq - 1, 'before_restore', { by: body.actor.id, label: body.payload.label, stats: { entities: 0, attrs: 0, relations: 0 } });
        await edit(a, ver, body.actor.id, ['e1', 'a1'], (d) => { entitiesMap(d).get('e1')?.set('name', `되돌림${seq}`); }, id);
        // 감사 1행 — api 문구 + collab 결과 칸(changeBatchId · seqFrom · seqTo)을 after에 더한다(BatchAudit 계약)
        await insertAudit(pg.db as never, { actor: { id: body.actor.id, name: body.actor.name }, kind: 'work', act: body.audit.act, target: body.audit.target, why: body.audit.why, sysCode: body.audit.sysCode, after: { ...(body.audit.after ?? {}), changeBatchId: id, seqFrom: seq, seqTo: seq } as never });
        if (mode === 'slow_body_after_commit') return hang();
        if (mode === 'unknown_after_commit') return send(503, { code: 'unavailable' });
        return send(200, { seqFrom: seq, seqTo: seq, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false });
      });
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-406kb-'));
    fs.writeFileSync(path.join(dir, 'secret'), `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    process.env.COLLAB_RPC_SECRET_FILE = path.join(dir, 'secret');
    process.env.COLLAB_BATCH_CLIENT_TIMEOUT_MS = '1500';
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      if (o.out) await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
    }
    const r0 = await api.login('tadm', PW);
    ck.tadm = r0.cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() }, idem: `s-${code}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      for (const systemCode of o.systems) if (systemCode !== '전체') await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (id === 'tadm') continue;
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    const mk = async (name: string) => {
      const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };
    area = await mk('인사관리');
    area2 = await mk('급여');
    // 작업본: seq 0 before_import(빈 문서 — 0015 전 옛 행 stats null) → 1 tmod 엔터티 e1 · a1 → daily_first(1) → 2 tbiz e1 → 3 tmod e2 · periodic(2) · submit(3)
    const empty = createDoc({ systemCode: 'ERP', area, ver: 1 });
    await pg.db.insert(CP).values({ areaId: area, ver: 1, seq: 0, kind: 'before_import', label: '정의서.xlsx', by: 'tmod', state: Buffer.from(Y.encodeStateAsUpdate(empty)), schemaVer: SCHEMA_VER });
    await edit(area, 1, 'tmod', ['e1', 'a1'], (d) => { addEntity(d, { id: 'e1', name: '사원', attrs: [{ id: 'a1', name: '사번' }] }); });
    await checkpoint(area, 1, 1, 'daily_first', { by: 'tmod', stats: { entities: 1, attrs: 1, relations: 0 } });
    await edit(area, 1, 'tbiz', ['e1'], (d) => { entitiesMap(d).get('e1')!.set('name', '사원정보'); });
    await edit(area, 1, 'tmod', ['e2'], (d) => { addEntity(d, { id: 'e2', name: '부서', attrs: [] }); });
    await edit(area, 1, null, ['e2'], (d) => { entitiesMap(d).get('e2')!.set('desc', '보정'); }); // collab 보정(user null) — 변경자에서 뺀다
    await checkpoint(area, 1, 2, 'periodic');
    await checkpoint(area, 1, 3, 'submit', { by: 'tmod' });
  });

  afterAll(async () => {
    await api?.close();
    for (const h of hangs) h.destroy();
    await new Promise<void>((r) => (fake ? fake.close(() => r()) : r()));
    delete process.env.COLLAB_BATCH_CLIENT_TIMEOUT_MS;
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  describe('목록(modelCheckpointsList)', () => {
    it('[ARCH-13.1][W-4] 목록 종류만 · 새 것부터 · stats null 옛 행은 풀어서 셈 · 이름 join · confirmed 없음 · versionState', async () => {
      const r = await req('GET', `/areas/${area}/versions/1/checkpoints`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.versionState).toBe('edit');
      expect(r.body.confirmed).toBeNull();
      expect(r.body.nextCursor).toBeNull();
      const items = r.body.items as Array<Record<string, unknown>>;
      expect(items.map((i) => i.id)).toEqual(['1-daily_first', '0-before_import']);
      expect(items[0]).toMatchObject({ seq: 1, kind: 'daily_first', by: 'tmod', byName: expect.any(String), stats: { entities: 1, attrs: 1, relations: 0 } });
      expect(items[1]).toMatchObject({ seq: 0, kind: 'before_import', label: '정의서.xlsx', stats: { entities: 0, attrs: 0, relations: 0 } });
      // 옛 행은 쓰지 않는다(읽기만)
      const [row] = await pg.db.select({ stats: CP.stats }).from(CP).where(and(eq(CP.areaId, area), eq(CP.seq, 0), eq(CP.kind, 'before_import')));
      expect(row!.stats).toBeNull();
    });

    it('[ARCH-13.1] cursor · limit 쪽 나누기 · 틀린 cursor 400', async () => {
      const p1 = await req('GET', `/areas/${area}/versions/1/checkpoints?limit=1`);
      expect(p1.status).toBe(200);
      expect((p1.body.items as Array<{ id: string }>).map((i) => i.id)).toEqual(['1-daily_first']);
      expect(p1.body.nextCursor).toBe('1-daily_first');
      const p2 = await req('GET', `/areas/${area}/versions/1/checkpoints?limit=1&cursor=${p1.body.nextCursor as string}`);
      expect((p2.body.items as Array<{ id: string }>).map((i) => i.id)).toEqual(['0-before_import']);
      expect(p2.body.nextCursor).toBeNull();
      expect(p2.body.confirmed).toBeNull();
      expect((await req('GET', `/areas/${area}/versions/1/checkpoints?cursor=3-submit`)).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
      expect((await req('GET', `/areas/${area}/versions/1/checkpoints?limit=101`)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'limit' });
    });

    it('[W-4] 시점이 없는 버전 = 빈 목록', async () => {
      const r = await req('GET', `/areas/${area2}/versions/1/checkpoints`);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ versionState: 'edit', items: [], confirmed: null, nextCursor: null });
    });
  });

  describe('조회(modelCheckpointGet)', () => {
    it('[ARCH-13.1][W-4] 스냅샷 = 그 seq까지 다시 만든 문서의 toSnapshot · 머리 칸', async () => {
      const r = await req('GET', `/areas/${area}/versions/1/checkpoints/1-daily_first`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const want = toSnapshot(await replay(area, 1, 1));
      expect(r.body.snapshot).toEqual(JSON.parse(JSON.stringify(want)));
      expect(r.body).toMatchObject({ id: '1-daily_first', seq: 1, kind: 'daily_first', by: 'tmod', schemaVer: SCHEMA_VER, stats: { entities: 1, attrs: 1, relations: 0 } });
      const r0 = await req('GET', `/areas/${area}/versions/1/checkpoints/0-before_import`);
      expect(r0.body).toMatchObject({ id: '0-before_import', stats: { entities: 0, attrs: 0, relations: 0 } });
      expect((r0.body.snapshot as { entities: unknown[] }).entities).toEqual([]);
    });

    it('[ARCH-13.1] periodic · submit · 없는 시점 · confirmed 없음 = 404', async () => {
      for (const id of ['2-periodic', '3-submit', '9-manual', 'confirmed', 'x']) {
        const r = await req('GET', `/areas/${area}/versions/1/checkpoints/${id}`);
        expect(r.status, id).toBe(404);
        expect(r.body.code, id).toBe('NOT_FOUND');
      }
    });
  });

  describe('변경자(modelCheckpointChanges)', () => {
    it('[ARCH-13.1][W-4] 그 시점 뒤 두 사람 편집 → users 둘(처음 바꾼 순서) · 보정(user null) 뺌 · toSeq = 지금 순번', async () => {
      const r = await req('GET', `/areas/${area}/versions/1/checkpoints/0-before_import/changes`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.fromSeq).toBe(0);
      expect(r.body.toSeq).toBe(4);
      const items = r.body.items as Array<{ itemKey: string; users: Array<{ id: string; name: string | null }>; lastSeq: number; lastAt: string }>;
      const e1 = items.find((i) => i.itemKey === 'e1')!;
      expect(e1.users.map((u) => u.id)).toEqual(['tmod', 'tbiz']);
      expect(e1.users.every((u) => typeof u.name === 'string')).toBe(true);
      expect(e1.lastSeq).toBe(2);
      expect(Number.isNaN(Date.parse(e1.lastAt))).toBe(false);
      expect(items.find((i) => i.itemKey === 'e2')).toMatchObject({ users: [{ id: 'tmod' }], lastSeq: 3 });
      const r1 = await req('GET', `/areas/${area}/versions/1/checkpoints/1-daily_first/changes`);
      expect(r1.body.fromSeq).toBe(1);
      expect((r1.body.items as Array<{ itemKey: string; users: Array<{ id: string }> }>).map((i) => [i.itemKey, i.users.map((u) => u.id)])).toEqual([['e2', ['tmod']], ['e1', ['tbiz']]]);
    });

    it('[ARCH-13.1] periodic · 없는 시점 = 404', async () => {
      expect((await req('GET', `/areas/${area}/versions/1/checkpoints/2-periodic/changes`)).status).toBe(404);
      expect((await req('GET', `/areas/${area}/versions/1/checkpoints/8-manual/changes`)).status).toBe(404);
    });
  });

  describe('권한 — 9계정 × 네 operation', () => {
    const VIEW_OK = ['tadm', 'tmod', 'tbiz', 'tbiz2', 'tda', 'town', 'taud', 'tview'];
    it('[ARCH-13.1][W-4] 목록 · 조회 · 변경자 = model.view — 범위 안 모두 200, 외주(담당 밖) 403 FORBIDDEN_SCOPE', async () => {
      for (const who of [...VIEW_OK, 'tother', 'tout']) {
        for (const url of [`/areas/${area}/versions/1/checkpoints`, `/areas/${area}/versions/1/checkpoints/1-daily_first`, `/areas/${area}/versions/1/checkpoints/1-daily_first/changes`]) {
          const r = await req('GET', url, { who });
          if (VIEW_OK.includes(who)) expect(r.status, `${who} ${url}`).toBe(200);
          else expect([r.status, r.body.code], `${who} ${url}`).toEqual([403, 'FORBIDDEN_SCOPE']);
        }
      }
    });

    it('[W-5] 되돌리기 = model.edit — tmod · tbiz(담당) 200, 역할 없음 403 FORBIDDEN, 담당 밖 403 FORBIDDEN_SCOPE', async () => {
      mode = 'ok';
      const want: Record<string, [number, string | null]> = {
        tmod: [200, null], tbiz: [200, null], tbiz2: [403, 'FORBIDDEN_SCOPE'], tother: [403, 'FORBIDDEN_SCOPE'],
        tda: [403, 'FORBIDDEN'], town: [403, 'FORBIDDEN'], taud: [403, 'FORBIDDEN'], tview: [403, 'FORBIDDEN'], tadm: [403, 'FORBIDDEN'], tout: [403, 'FORBIDDEN'],
      };
      for (const [who, [st, code]] of Object.entries(want)) {
        const n = calls.length;
        const r = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: await maxSeq(area, 1) }, { who });
        expect(r.status, `${who} ${JSON.stringify(r.body)}`).toBe(st);
        if (code) { expect(r.body.code, who).toBe(code); expect(calls.length, who).toBe(n); } else expect(calls.length, who).toBe(n + 1);
      }
    });

    it('[ARCH-13.1] 없는 영역 · 틀린 ver · 없는 버전 = 404 · 400', async () => {
      expect((await req('GET', `/areas/${randomUUID()}/versions/1/checkpoints`)).status).toBe(404);
      expect((await req('GET', `/areas/${area}/versions/0/checkpoints`)).body.code).toBe('VALIDATION_FORMAT');
      expect((await req('GET', `/areas/${area}/versions/7/checkpoints`)).status).toBe(404);
      expect((await restore('1-daily_first', { mode: 'all', keys: [], baseSeq: 0 }, { ver: 7 })).status).toBe(404);
    });
  });

  describe('되돌리기(modelCheckpointRestore) — 가짜 collab', () => {
    it('[W-5][ARCH-13.1] 요청 형(종류 · 요청 키 · payload · 감사 문구) · 200 응답 · applied = 묶음 항목 수', async () => {
      mode = 'ok';
      const idem = `r-${randomUUID()}`;
      const base = await maxSeq(area, 1);
      const r = await restore('0-before_import', { mode: 'pick', keys: ['e1', 'a1'], baseSeq: base }, { idem });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const c = calls[calls.length - 1]!;
      expect(c.areaId).toBe(area);
      expect(c.ver).toBe(1);
      expect(c.body).toMatchObject({
        kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(area, 1, 'tmod', idem), baseSeq: base, expect: { importBatchId: null, importBatchRev: null },
        actor: { id: 'tmod' }, audit: { act: '작업본 되돌리기', kind: 'work', target: '인사관리 v1', sysCode: 'ERP' },
        payload: { source: { kind: 'checkpoint', seq: 0, cpKind: 'before_import' }, mode: 'pick', keys: ['e1', 'a1'], label: '작업본 되돌리기 전' },
      });
      expect(c.body.audit.why).toMatch(/^가져오기 직전 \d{4}-\d{2}-\d{2} \d{2}:\d{2} 시점으로$/);
      expect(r.body).toMatchObject({ seqFrom: base + 1, seqTo: base + 1, applied: 2, replayed: false });
      // before_restore가 목록 맨 위
      const l = await req('GET', `/areas/${area}/versions/1/checkpoints`);
      expect((l.body.items as Array<{ kind: string; label: string }>)[0]).toMatchObject({ kind: 'before_restore', label: '작업본 되돌리기 전' });
    });

    it('[W-5] 전체 되돌리기 — act ‘작업본 전체 되돌리기’ · keys 무시', async () => {
      mode = 'ok';
      const r = await restore('1-daily_first', { mode: 'all', keys: ['x'], baseSeq: 0 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(calls[calls.length - 1]!.body).toMatchObject({ audit: { act: '작업본 전체 되돌리기' }, payload: { mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' } });
    });

    it('[W-5] 같은 Idempotency-Key 두 번 = 한 번만 보냄(첫 응답 그대로) · 다른 본문 = 409 CONFLICT_DUPLICATE', async () => {
      mode = 'ok';
      const idem = `r-${randomUUID()}`;
      const n = calls.length;
      const a = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 }, { idem });
      const b = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 }, { idem });
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(b.body).toEqual(a.body);
      expect(calls.length).toBe(n + 1);
      const c = await restore('1-daily_first', { mode: 'pick', keys: ['a1'], baseSeq: 1 }, { idem });
      expect([c.status, c.body.code]).toEqual([409, 'CONFLICT_DUPLICATE']);
      expect(calls.length).toBe(n + 1);
    });

    it('[W-5] 결과 불명(503) 뒤 커밋돼 있으면 request_key로 성공 응답(replayed true) · 없으면 503 SERVER_UNAVAILABLE', async () => {
      mode = 'unknown_after_commit';
      const r = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ replayed: true, applied: 2 });
      const [cb] = await pg.db.select().from(CB).where(eq(CB.id, r.body.changeBatchId as string));
      expect(cb!.requestKey).toBe(calls[calls.length - 1]!.body.requestKey);
      mode = 'unknown';
      const u = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 });
      expect([u.status, u.body.code]).toEqual([503, 'SERVER_UNAVAILABLE']);
    });

    it('[TP2406kb-01][W-5] 공용 멱등 기록이 없을 때 — 같은 키 · 같은 요청은 묶음으로 200 replayed(collab 다시 안 부름), 시점 · 본문이 다르면 409 CONFLICT_DUPLICATE', async () => {
      mode = 'ok';
      const idem = `r-${randomUUID()}`;
      const body = { mode: 'pick', keys: ['e1', 'a1'], baseSeq: 1 };
      const first = await restore('1-daily_first', body, { idem });
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      const key = checkpointRestoreRequestKey(area, 1, 'tmod', idem);
      // 묶음 · 변경 행 · 감사가 한 번씩(F-586 일부)
      const cbs = await pg.db.select().from(CB).where(eq(CB.requestKey, key));
      expect(cbs.map((c) => c.id)).toEqual([first.body.changeBatchId]);
      expect((await pg.db.select().from(IC).where(eq(IC.batchId, cbs[0]!.id))).map((x) => x.itemKey).sort()).toEqual(['a1', 'e1']);
      expect((await pg.db.select().from(AE).where(sql`${AE.after}->>'changeBatchId' = ${cbs[0]!.id}`)).length).toBe(1);
      // 공용 멱등 기록이 사라짐(보관 기간 지남 · 기록 전 종료) — DB 근거(request_key)만 남는다
      await pg.owner.db.delete(IDEM).where(eq(IDEM.key, idem));
      const n = calls.length;
      const same = await restore('1-daily_first', body, { idem });
      expect(same.status, JSON.stringify(same.body)).toBe(200);
      expect(same.body).toEqual({ ...first.body, replayed: true });
      // 선택 키의 순서 · 중복만 다른 재시도도 같은 요청(TP2406kb-R1-01 — 지문은 중복 제거 + 정렬한 키로)
      await pg.owner.db.delete(IDEM).where(eq(IDEM.key, idem));
      const reordered = await restore('1-daily_first', { ...body, keys: ['a1', 'e1', 'e1'] }, { idem });
      expect(reordered.status, JSON.stringify(reordered.body)).toBe(200);
      expect(reordered.body).toEqual({ ...first.body, replayed: true });
      for (const [cp, b] of [['0-before_import', body], ['1-daily_first', { ...body, keys: ['a1'] }], ['1-daily_first', { ...body, mode: 'all', keys: [] }], ['1-daily_first', { ...body, baseSeq: 2 }]] as const) {
        await pg.owner.db.delete(IDEM).where(eq(IDEM.key, idem));
        const d = await restore(cp, b, { idem });
        expect([d.status, d.body.code, d.body.field, (d.body.detail as { reason?: string } | undefined)?.reason], `${cp} ${JSON.stringify(b)}`).toEqual([409, 'CONFLICT_DUPLICATE', 'Idempotency-Key', 'idempotency_key_reused']);
      }
      expect(calls.length).toBe(n);
      expect((await pg.db.select().from(CB).where(eq(CB.requestKey, key))).length).toBe(1);
    });

    it('[TP2406kb-02][W-5] 헤더 뒤 본문이 늦으면 기한(1.5초)에 끊고 request_key로 확인 — 커밋 있으면 200 replayed, 없으면 503 SERVER_UNAVAILABLE', async () => {
      mode = 'slow_body_after_commit';
      const t0 = Date.now();
      const r = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ replayed: true, applied: 2 });
      mode = 'slow_body';
      const u = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 });
      expect([u.status, u.body.code]).toEqual([503, 'SERVER_UNAVAILABLE']);
      expect(Date.now() - t0).toBeLessThan(10_000);
      mode = 'ok';
    }, 30_000);

    it('[W-5][ARCH-13.1] collab plan_changed → 409 RESTORE_PLAN_CHANGED(detail review · seq = 지금 순번) · locked → LOCK_HELD · confirmed → CONFLICT_STATE', async () => {
      mode = 'plan_changed';
      const r = await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'RESTORE_PLAN_CHANGED', detail: { review: [{ id: 'e1', kind: 'entity', why: 'changed' }], seq: await maxSeq(area, 1) } });
      mode = 'locked';
      expect((await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 })).body).toMatchObject({ code: 'LOCK_HELD' });
      mode = 'confirmed';
      expect((await restore('1-daily_first', { mode: 'pick', keys: ['e1'], baseSeq: 1 })).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'confirmed' } });
      mode = 'ok';
    });

    it('[W-5] 본문 검사 · 시점 없음 — collab을 부르지 않는다', async () => {
      const n = calls.length;
      expect((await restore('1-daily_first', { mode: 'pick', keys: [], baseSeq: 1 })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'keys', message: '되돌릴 항목을 고르세요' });
      expect((await restore('1-daily_first', { mode: 'x', keys: ['e1'], baseSeq: 1 })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'mode' });
      expect((await restore('9-manual', { mode: 'all', keys: [], baseSeq: 1 })).status).toBe(404);
      expect((await restore('2-periodic', { mode: 'all', keys: [], baseSeq: 1 })).status).toBe(404);
      expect((await restore('confirmed', { mode: 'all', keys: [], baseSeq: 1 })).status).toBe(404);
      const noKey = await api.app.inject({ method: 'POST', url: `/api/v1/areas/${area}/versions/1/checkpoints/1-daily_first/restore`, payload: { mode: 'all', keys: [], baseSeq: 1 }, cookies: { neodb_sid: ck.tmod! } });
      expect(noKey.statusCode).toBe(400);
      expect(calls.length).toBe(n);
    });
  });

  describe('버전 상태 · 확정본 시점', () => {
    it('[W-5][ARCH-13.1] 고정 중 409 CONFLICT_FROZEN · 결재 중 409 LOCK_HELD(reason review) · 확정본 409 CONFLICT_STATE(reason confirmed) — collab을 부르지 않는다', async () => {
      const n = calls.length;
      const at = new Date();
      await pg.owner.db.update(MV).set({ frozenSeq: 1, frozenHash: 'a'.repeat(64), frozenAt: at, frozenBy: 'tmod', freezeKey: 'k', freezeExpiresAt: new Date(at.getTime() + 600_000) }).where(and(eq(MV.areaId, area2), eq(MV.ver, 1)));
      await pg.db.insert(CP).values({ areaId: area2, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(createDoc({ systemCode: 'ERP', area: area2, ver: 1 }))), schemaVer: SCHEMA_VER });
      expect((await restore('0-manual', { mode: 'all', keys: [], baseSeq: 0 }, { a: area2 })).body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      const body = toSnapshot(createDoc({ systemCode: 'ERP', area: area2, ver: 1 }));
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: area2, ver: 1, hash: 'b'.repeat(64), body: body as unknown as Record<string, unknown>, seq: 0, by: 'tmod', checkVer: 1 }).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null, state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, area2), eq(MV.ver, 1)));
      const rv = await restore('0-manual', { mode: 'all', keys: [], baseSeq: 0 }, { a: area2 });
      expect([rv.status, rv.body.code, (rv.body.detail as { reason: string }).reason]).toEqual([409, 'LOCK_HELD', 'review']);
      expect((await req('GET', `/areas/${area2}/versions/1/checkpoints`)).body.versionState).toBe('review');
      await pg.owner.db.update(MV).set({ state: 'confirmed' }).where(and(eq(MV.areaId, area2), eq(MV.ver, 1)));
      const cf = await restore('0-manual', { mode: 'all', keys: [], baseSeq: 0 }, { a: area2 });
      expect([cf.status, cf.body.code, (cf.body.detail as { reason: string }).reason]).toEqual([409, 'CONFLICT_STATE', 'confirmed']);
      expect(calls.length).toBe(n);
    });

    it('[ARCH-13.1][W-4] 다음 작업 버전 — confirmed 칸 · 확정본 조회(body 그대로) · 변경자 fromSeq 0 · 확정본으로 되돌리기 source', async () => {
      // 앞 시험이 area2 v1을 확정본으로 만들었다 → v2(base_ver 1) 작업본
      await pg.db.insert(MV).values({ areaId: area2, ver: 2, state: 'edit', baseVer: 1 });
      await pg.db.insert(YU).values({ areaId: area2, ver: 2, seq: 1, userId: 'tbiz', update: Buffer.from(Y.encodeStateAsUpdate(createDoc({ systemCode: 'ERP', area: area2, ver: 2 }))) });
      await pg.db.insert(IC).values({ areaId: area2, ver: 2, itemKey: 'e9', seq: 1, userId: 'tbiz' });
      const l = await req('GET', `/areas/${area2}/versions/2/checkpoints`);
      expect(l.status, JSON.stringify(l.body)).toBe(200);
      expect(l.body.confirmed).toMatchObject({ id: 'confirmed', baseVer: 1, stats: { entities: 0, attrs: 0, relations: 0 } });
      const [snap] = await pg.db.select().from(SNAP).where(eq(SNAP.areaId, area2));
      const g = await req('GET', `/areas/${area2}/versions/2/checkpoints/confirmed`);
      expect(g.status).toBe(200);
      expect(g.body).toMatchObject({ id: 'confirmed', seq: null, kind: 'confirmed', label: 'v1 확정본', by: 'tmod', snapshot: snap!.body });
      const c = await req('GET', `/areas/${area2}/versions/2/checkpoints/confirmed/changes`);
      expect(c.body).toMatchObject({ fromSeq: 0, toSeq: 1, items: [{ itemKey: 'e9', users: [{ id: 'tbiz' }], lastSeq: 1 }] });
      mode = 'ok';
      const r = await restore('confirmed', { mode: 'all', keys: [], baseSeq: 1 }, { a: area2, ver: 2, who: 'tbiz' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(calls[calls.length - 1]!.body.payload.source).toEqual({ kind: 'confirmed', baseVer: 1, snapshotId: snap!.id });
      expect(calls[calls.length - 1]!.body.audit.why).toMatch(/^v1 확정본 /);
      const n = Number((await pg.db.select({ n: sql<number>`count(*)` }).from(CB).where(eq(CB.areaId, area2)))[0]!.n);
      expect(n).toBe(1);
    });
  });
});
