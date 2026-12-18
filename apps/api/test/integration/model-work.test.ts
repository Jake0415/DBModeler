import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import { Client } from 'pg';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { COLLAB_RPC_PATHS, COLLAB_RPC_SECRET_HEADER, type Role } from '@neodb/domain';
import { addEntity, deleteEntity, initDoc, toSnapshot } from '@neodb/model-doc';
import { snapshotHash } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, until, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-G6F12b 통합 — 작성 상태(FB-3): PUT …/versions/{ver}/work(권한 · 409 세 갈래 · 404 · 동시 · 감사 같은 트랜잭션) + 읽기 칸(work · tables · ownerName · reviewStep · submittedAt).
 * collab은 가짜 내부 RPC(고정 = DB 마지막 갱신 순번 · 그 문서의 해시 — model-versions.test.ts와 같은 계약)가 대신하고, 모델 내용은 model.ydoc_updates에 Y 갱신을 직접 넣는다.
 * ‘저장 때 자동 기록(workTouch)’은 저장 주체가 collab이라 apps/api에서 닿는 경로가 없다 — 이 파일에 시험이 없다(보고).
 */
const AE = schema.auditEvents, MV = schema.modelVersions, AREA = schema.areas;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tother: { roles: ['modeler'], systems: ['RQMS'] },
};
const SECRET = 'rpc-secret-g6f12b';
const DEL = { by: 'tmod' };
const fragment = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../packages/api-client/contract/fragments/${name}.openapi.json`, import.meta.url)), 'utf8')) as { components: { schemas: Record<string, { properties: Record<string, unknown> }> } };

describe('통합: 작성 상태(T-P2-G6F12b)', () => {
  let pg: TestPg;
  let api: TestApi;
  let rpc: Server;
  const ck: Record<string, string> = {};
  let aWork = '', aRev = '', aConf = '', aOff = '', aDel = '', aRace = '', aAudit = '';

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; key?: string; ifMatch?: number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key) headers['idempotency-key'] = o.key;
    else if (method === 'POST' && url.startsWith('/systems')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const put = (who: string | undefined, area: string, ver: number, body: unknown) => req('PUT', `/areas/${area}/versions/${ver}/work`, { ...(who ? { who } : {}), body });

  async function replay(area: string, ver: number, upTo = Number.MAX_SAFE_INTEGER): Promise<Y.Doc> {
    const { rows } = await pg.owner.pool.query<{ update: Buffer }>('select update from model.ydoc_updates where area_id = $1 and ver = $2 and seq <= $3 order by seq', [area, ver, upTo]);
    const doc = new Y.Doc();
    if (rows.length) Y.applyUpdate(doc, Y.mergeUpdates(rows.map((r) => new Uint8Array(r.update))));
    return doc;
  }
  async function maxSeq(area: string, ver: number): Promise<number> {
    const { rows } = await pg.owner.pool.query<{ n: number }>('select coalesce(max(seq), 0)::int as n from model.ydoc_updates where area_id = $1 and ver = $2', [area, ver]);
    return rows[0]!.n;
  }
  /** 작업본 편집 = 갱신 한 행(collab 내구 저장 흉내) */
  async function edit(area: string, ver: number, fn: (doc: Y.Doc) => void): Promise<void> {
    const doc = await replay(area, ver);
    const sv = Y.encodeStateVector(doc);
    fn(doc);
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, $2, $3, $4)', [area, ver, (await maxSeq(area, ver)) + 1, Buffer.from(Y.encodeStateAsUpdate(doc, sv))]);
  }
  /** 검증을 통과하는 엔터티(NA 규칙 이름 속성 · PK · 정의) */
  const entity = (id: string, name: string, phys: string) => ({ id, name, phys, desc: `${name}의 기본 정보를 담는 엔터티`, attrs: [
    { id: `${id}a1`, name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
    { id: `${id}a2`, name: '수정일시', phys: 'MDFCN_DT', type: 'D', desc: '행을 수정한 일시' },
  ] });
  const verRow = async (area: string, ver = 1) => (await pg.db.select().from(MV).where(and(eq(MV.areaId, area), eq(MV.ver, ver))))[0]!;
  const audits = async (target: string) => (await pg.db.select({ act: AE.act, why: AE.why, kind: AE.kind }).from(AE).where(eq(AE.target, target))).map((a) => a.act);
  const mkArea = async (name: string, code = 'ERP') => {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  const submit = async (who: string, area: string, ver: number) => {
    const r = await req('POST', `/areas/${area}/versions/${ver}/submit`, { who, key: `k-${randomUUID()}`, body: { expectedRev: Number((await verRow(area, ver)).rev), expectedSeq: await maxSeq(area, ver), title: '모델 확정', why: '확정 신청' } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.docId as string;
  };
  const areaOf = async (who: string, id: string) => (await req('GET', `/areas/${id}`, { who })).body;
  const listed = async (who: string, id: string) => ((await req('GET', '/systems/ERP/areas?limit=100', { who })).body.items as Record<string, unknown>[]).find((a) => a.id === id)!;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    rpc = createServer((rq, rs: ServerResponse) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const send = (st: number, b?: unknown) => { rs.writeHead(st, { 'content-type': 'application/json' }); rs.end(b === undefined ? '' : JSON.stringify(b)); };
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) return send(401);
        const b = JSON.parse(raw) as { areaId: string; ver: number; key: string };
        if (rq.url !== COLLAB_RPC_PATHS.freeze) return send(200, { ok: true, seq: 0, at: new Date().toISOString() });
        const seq = await maxSeq(b.areaId, b.ver);
        return send(200, { ok: true, seq, at: new Date().toISOString(), hash: snapshotHash(toSnapshot(await replay(b.areaId, b.ver, seq))) });
      });
    });
    await new Promise<void>((r) => rpc.listen(0, '127.0.0.1', () => r()));
    const addr = rpc.address();
    const dir = mkdtempSync(join(tmpdir(), 'neodb-g6f12b-'));
    writeFileSync(join(dir, 'secret'), `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    process.env.COLLAB_RPC_SECRET_FILE = join(dir, 'secret');
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    // 외주 모델러 — 조회 범위 = 담당 시스템만(범위 밖 403)
    await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tother'));
    aWork = await mkArea('작업영역');
    aRev = await mkArea('결재영역');
    aConf = await mkArea('확정영역');
    aOff = await mkArea('보관영역');
    aDel = await mkArea('지운영역');
    aRace = await mkArea('동시영역');
    aAudit = await mkArea('감사영역');
    await pg.owner.db.update(AREA).set({ off: true, offAt: new Date() }).where(eq(AREA.id, aOff));
    await pg.owner.db.update(AREA).set({ deletedAt: new Date(), purgeAt: new Date(Date.now() + 30 * 86_400_000), off: true, offAt: new Date() }).where(eq(AREA.id, aDel));
  });

  afterAll(async () => {
    await api?.close();
    rpc?.closeAllConnections();
    await new Promise((r) => rpc?.close(r));
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  describe('PUT …/versions/{ver}/work(modelVersionsSetWork)', () => {
    it('[BH-model-530][BH-model-534] 모델러(담당 시스템) 200 — 첫 기록: rev 1 · 시작 = 완료 시각 · by, 감사 ‘작업 완료 표시’ 한 줄(모델 종류 work)', async () => {
      const r = await put('tmod', aWork, 1, { st: 'done', expectRev: 0 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ ver: 1, st: 'done', rev: 1, by: 'tmod' });
      expect(r.body.startAt).toBe(r.body.doneAt);
      expect(await verRow(aWork)).toMatchObject({ workSt: 'done', workRev: 1, workDoneBy: 'tmod', rev: 1 }); // 버전 행 rev는 그대로
      expect(await audits('작업영역 v1')).toEqual(['작업 완료 표시']);
    });

    it('[BH-model-531] 같은 상태 다시(두 번 누름) → 200 지금 기록 그대로 · rev · 감사 그대로 / 업무 담당자(담당 시스템)도 model.edit', async () => {
      const r = await put('tbiz', aWork, 1, { st: 'done', expectRev: 1 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ st: 'done', rev: 1, by: 'tmod' });
      expect(await audits('작업영역 v1')).toEqual(['작업 완료 표시']);
    });

    it('[BH-model-530] 권한 — 범위 밖 모델러 403 FORBIDDEN_SCOPE · 조회만 403 · DA 403(model.edit 아님) · 로그인 없음 401, 기록은 그대로', async () => {
      expect((await put('tother', aWork, 1, { st: 'doing', expectRev: 1 })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      for (const who of ['tview', 'tda', 'town']) {
        const r = await put(who, aWork, 1, { st: 'doing', expectRev: 1 });
        expect([r.status, r.body.code], who).toEqual([403, 'FORBIDDEN']);
      }
      expect((await put(undefined, aWork, 1, { st: 'doing', expectRev: 1 })).status).toBe(401);
      expect(await verRow(aWork)).toMatchObject({ workSt: 'done', workRev: 1 });
    });

    it('[BH-model-533] 본문이 틀리면 400 VALIDATION_FORMAT + 틀린 칸 이름 · 버전 형식이 틀리면 400', async () => {
      for (const [body, field] of [[{ st: 'todo', expectRev: 1 }, 'st'], [{ st: 'doing', expectRev: -1 }, 'expectRev'], [{ st: 'doing', expectRev: 1, x: 1 }, 'x'], [{ st: 'doing' }, 'expectRev']] as const) {
        const r = await put('tmod', aWork, 1, body);
        expect([r.status, r.body.code, r.body.field], field).toEqual([400, 'VALIDATION_FORMAT', field]);
      }
      expect((await put('tmod', aWork, 0, { st: 'doing', expectRev: 1 })).status).toBe(400);
    });

    it('[BH-model-532] expectRev가 지금과 다르면 409 CONFLICT_STALE_REVISION detail.work = 지금 기록 / 기록 없는 버전은 detail.work null', async () => {
      const r = await put('tmod', aWork, 1, { st: 'doing', expectRev: 0 });
      expect([r.status, r.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
      expect((r.body.detail as { work: unknown }).work).toMatchObject({ ver: 1, st: 'done', rev: 1 });
      const r2 = await put('tmod', aRace, 1, { st: 'done', expectRev: 3 });
      expect([r2.status, r2.body.detail]).toEqual([409, { work: null }]);
    });

    it('[BH-model-531] 작업 완료 풀기 → 200 doing · rev 2 · doneAt · by 지움 · 시작일 그대로, 감사 ‘작업 완료 풀기’', async () => {
      const before = await verRow(aWork);
      const r = await put('tmod', aWork, 1, { st: 'doing', expectRev: 1 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ ver: 1, st: 'doing', rev: 2, startAt: before.workStartAt!.toISOString() });
      expect(await verRow(aWork)).toMatchObject({ workSt: 'doing', workRev: 2, workDoneAt: null, workDoneBy: null });
      expect(await audits('작업영역 v1')).toEqual(['작업 완료 표시', '작업 완료 풀기']);
    });

    it('[BH-model-532] 같은 expectRev로 동시에 두 번 — 하나만 기록(200 rev 1), 다른 하나는 409 STALE · 감사 한 줄', async () => {
      const rs = await Promise.all([put('tmod', aRace, 1, { st: 'done', expectRev: 0 }), put('tmod2', aRace, 1, { st: 'doing', expectRev: 0 })]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      const lost = rs.find((r) => r.status === 409)!;
      expect(lost.body.code).toBe('CONFLICT_STALE_REVISION');
      expect((await verRow(aRace)).workRev).toBe(1);
      expect((lost.body.detail as { work: { rev: number } }).work.rev).toBe(1);
      expect(await audits('동시영역 v1')).toHaveLength(1);
    });

    it('[MD-27][ARCH-13.5] 바뀔 때마다 같은 트랜잭션에 outbox model.work 한 줄(같은 상태 · 거절은 없음) + worker 깨우기', async () => {
      const ob = async (area: string) => (await pg.db.execute<{ biz_key: string; payload: Record<string, unknown> }>(sql`select biz_key, payload from outbox.events where topic = 'model.work' and payload->>'areaId' = ${area} order by id`)).rows;
      expect(await ob(aWork)).toEqual([
        { biz_key: `work:${aWork}:1:1`, payload: { areaId: aWork, ver: 1, rev: 1, st: 'done', by: 'tmod', cause: 'set' } },
        { biz_key: `work:${aWork}:1:2`, payload: { areaId: aWork, ver: 1, rev: 2, st: 'doing', by: 'tmod', cause: 'set' } },
      ]);
      expect(await ob(aRace)).toHaveLength(1);
      const ear = new Client({ connectionString: appUrl(pg) });
      await ear.connect();
      let woke = 0;
      ear.on('notification', () => { woke++; });
      await ear.query('listen neodb_outbox_wake');
      try {
        expect((await put('tmod', await mkArea('깨우기영역'), 1, { st: 'done', expectRev: 0 })).status).toBe(200);
        await until(() => woke > 0, 'outbox 깨우기');
      } finally { await ear.end(); }
    });

    it('[BH-model-533] 보관된 영역 409 CONFLICT_STATE(archived) · 없는 버전 404 · 지운 영역 · 없는 영역은 기존 버전 경로 규칙 그대로(담당 범위 계정에게 403 FORBIDDEN_SCOPE — 있는지 드러내지 않음) — 기록 없음', async () => {
      const off = await put('tmod', aOff, 1, { st: 'done', expectRev: 0 });
      expect([off.status, off.body.code, off.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'archived', state: 'edit' }]);
      expect((await put('tmod', aWork, 9, { st: 'done', expectRev: 0 })).body.code).toBe('NOT_FOUND');
      // 지운 영역과 없는 영역의 응답이 같다(lookupDenyCode — 소속 시스템을 알 수 없어 범위 밖) · 다음 작업 버전(next)과 같은 응답
      const gone = await put('tmod', aDel, 1, { st: 'done', expectRev: 0 });
      const none = await put('tmod', randomUUID(), 1, { st: 'done', expectRev: 0 });
      expect([gone.status, gone.body.code]).toEqual([403, 'FORBIDDEN_SCOPE']);
      expect([none.status, none.body]).toEqual([gone.status, gone.body]);
      expect((await req('POST', `/areas/${aDel}/versions/1/next`, { who: 'tmod', key: `k-${randomUUID()}` })).status).toBe(gone.status);
      expect(await verRow(aDel)).toMatchObject({ workSt: null, workRev: 0 });
      expect(await verRow(aOff)).toMatchObject({ workSt: null, workRev: 0 });
    });

    it('[BH-model-534] 감사 쓰기 실패 → 500 SERVER_AUDIT_FAILED · 기록도 되돌림(같은 트랜잭션)', async () => {
      await pg.owner.pool.query(`
        create function audit.it_work_fail() returns trigger language plpgsql as $$
        begin if new.target = '감사영역 v1' then raise exception '감사 쓰기 실패(시험)'; end if; return new; end $$;
        create trigger it_work_fail before insert on audit.events for each row execute function audit.it_work_fail();`);
      try {
        const r = await put('tmod', aAudit, 1, { st: 'done', expectRev: 0 });
        expect([r.status, r.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
        expect(await verRow(aAudit)).toMatchObject({ workSt: null, workRev: 0 });
        expect((await pg.db.execute(sql`select 1 from outbox.events where topic = 'model.work' and payload->>'areaId' = ${aAudit}`)).rows).toEqual([]);
      } finally {
        await pg.owner.pool.query('drop trigger it_work_fail on audit.events; drop function audit.it_work_fail();');
      }
    });
  });

  describe('읽기 칸 — work · tables · ownerName · reviewStep · submittedAt', () => {
    it('[BH-model-528][BH-system-077] 버전 목록 · 영역 한 건 · 영역 목록의 버전 칸에 work(기록 없으면 null), 빈 영역 tables 0', async () => {
      const vs = (await req('GET', `/areas/${aWork}/versions`, { who: 'tview' })).body.items as Record<string, unknown>[];
      expect(vs[0]!.work).toMatchObject({ ver: 1, st: 'doing', rev: 2 });
      expect((await areaOf('tview', aWork)).version).toMatchObject({ ver: 1, state: 'edit', work: { st: 'doing', rev: 2 } });
      expect(await listed('tview', aAudit)).toMatchObject({ tables: 0, ownerName: null, reviewStep: null, submittedAt: null, version: { work: null } });
    });

    it('[BH-system-076] 작업 버전 tables = 작업본의 살아 있는 엔터티 수 — 참조 · 지운 것 제외', async () => {
      await edit(aWork, 1, (doc) => {
        initDoc(doc, { systemCode: 'ERP', area: aWork, ver: 1 });
        addEntity(doc, entity('e1', '사원정보', 'TB_EMP'));
        addEntity(doc, entity('e2', '부서정보', 'TB_DEPT'));
        addEntity(doc, entity('e3', '지울정보', 'TB_GONE'));
        addEntity(doc, { ...entity('e4', '참조정보', 'TB_REF'), ref: { area: aConf, id: 'x1' } });
      });
      await edit(aWork, 1, (doc) => { deleteEntity(doc, 'e3', DEL); });
      expect((await areaOf('tview', aWork)).tables).toBe(2);
      expect((await listed('tmod', aWork)).tables).toBe(2);
    });

    it('[BH-system-019] 담당 이름 — 정보 고치기 응답 · 조회에 ownerName, 영역 만들기 응답에도 읽기 칸', async () => {
      const cur = await areaOf('tadm', aWork);
      const r = await req('PATCH', `/areas/${aWork}`, { who: 'tadm', ifMatch: Number(cur.rev), body: { owner: 'tmod2' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ owner: 'tmod2', ownerName: '시험 tmod2', tables: 2 });
      expect((await listed('tview', aWork)).ownerName).toBe('시험 tmod2');
      const made = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '새영역' } });
      expect(made.body).toMatchObject({ tables: 0, ownerName: null, reviewStep: null, submittedAt: null, version: { ver: 1, state: 'edit', work: null } });
    });

    it('[TP2G6F12-01][ARCH-13.2] 결재 중(확정본 없음) — 신청자 · DA는 제출 사본 수, 결재선 밖 조회자는 0. 단계 · 신청 시각은 모두에게', async () => {
      await edit(aRev, 1, (doc) => { initDoc(doc, { systemCode: 'ERP', area: aRev, ver: 1 }); addEntity(doc, entity('e1', '사원정보', 'TB_EMP2')); });
      await submit('tmod', aRev, 1);
      for (const who of ['tmod', 'tda']) expect((await listed(who, aRev)).tables, who).toBe(1);
      for (const who of ['tview', 'tmod2']) {
        expect((await listed(who, aRev)).tables, who).toBe(0);
        expect((await areaOf(who, aRev)).tables, who).toBe(0);
      }
      const seen = await listed('tview', aRev);
      expect(seen).toMatchObject({ reviewStep: 'da', version: { state: 'review' } });
      expect(typeof seen.submittedAt).toBe('string');
    });

    it('[BH-model-533] 결재 중 버전 409 LOCK_HELD detail { reason: review, state: review }', async () => {
      const r = await put('tmod', aRev, 1, { st: 'done', expectRev: 0 });
      expect([r.status, r.body.code, r.body.detail]).toEqual([409, 'LOCK_HELD', { reason: 'review', state: 'review' }]);
    });

    it('[TP2G6F12-01][BH-system-076] 확정본이 있는 영역의 다음 버전이 결재 중 — 신청자는 제출 사본(2), 밖 조회자는 마지막 확정본(1) / 확정본 버전은 409 CONFLICT_STATE', async () => {
      await edit(aConf, 1, (doc) => { initDoc(doc, { systemCode: 'ERP', area: aConf, ver: 1 }); addEntity(doc, entity('e1', '고객정보', 'TB_CUST')); });
      const d1 = await submit('tmod', aConf, 1);
      for (const [who, rev] of [['tda', 1], ['town', 2]] as const) {
        const r = await req('POST', `/approvals/${d1}/approve`, { who, ifMatch: rev, body: {} });
        expect(r.status, `${who} ${JSON.stringify(r.body)}`).toBe(200);
      }
      expect((await verRow(aConf)).state).toBe('confirmed');
      const conf = await put('tmod', aConf, 1, { st: 'done', expectRev: 0 });
      expect([conf.status, conf.body.code, conf.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'confirmed', state: 'confirmed' }]);
      // 다음 작업 버전(v2 — [v2 작업 시작]으로 엶, D-070 1)에 엔터티를 하나 더 넣고 신청
      expect((await req('POST', `/areas/${aConf}/versions/1/next`, { who: 'tmod', key: `k-${randomUUID()}` })).status).toBe(201);
      const base = await replay(aConf, 1);
      await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 2, 1, $2)', [aConf, Buffer.from(Y.encodeStateAsUpdate(base))]);
      await edit(aConf, 2, (doc) => { addEntity(doc, entity('e2', '주문정보', 'TB_ORDR')); });
      expect((await listed('tview', aConf)).tables).toBe(2); // 작업 버전은 모두 작업본 기준
      await submit('tmod', aConf, 2);
      expect((await listed('tmod', aConf)).tables).toBe(2);
      expect((await listed('tview', aConf)).tables).toBe(1);
      expect((await areaOf('tmod2', aConf)).tables).toBe(1);
    });

    it('[BH-system-019] 영역 목록 응답의 칸이 조각 스키마(catalog Area · ModelVersion)의 칸과 같다', async () => {
      const S = fragment('catalog').components.schemas;
      const items = (await req('GET', '/systems/ERP/areas?limit=100', { who: 'tview' })).body.items as Record<string, unknown>[];
      expect(items.length).toBeGreaterThan(5);
      // 조건부 선택 칸(T-P2-G6F18) — 목록 응답에 늘 나가지 않으므로 ‘모든 칸’ 비교에서 뺀다.
      //  · noEditor: 영역 만들기(areasCreate) 201 응답에만 실린다.
      //  · reviewDocId: 진행 중 신청 문서를 볼 수 있을 때만 실린다 — 이 시험의 조회자(tview)는 앞 시험들이 올린 신청의 문서를 볼 수 없으므로 나가지 않는다.
      // bad — areasList를 bad=true로 물었을 때만(T-P3-052)
      // lifeState · purgeDate — 보관 중 영역 수명 상태, areasGet 응답에만 싣는다(T-P6-405 · D-190 — 계약 catalog Area 선택 칸, 목록은 보관 중 영역을 빼므로 싣지 않음)
      const CONDITIONAL = ['noEditor', 'reviewDocId', 'bad', 'lifeState', 'purgeDate'];
      const areaKeys = Object.keys(S.Area!.properties);
      for (const k of CONDITIONAL) expect(areaKeys, `조각 Area에 ${k}가 있어야 한다`).toContain(k);
      const expected = areaKeys.filter((k) => !CONDITIONAL.includes(k)).sort();
      for (const a of items) {
        expect(Object.keys(a).sort(), String(a.name)).toEqual(expected);
        expect(a, String(a.name)).not.toHaveProperty('noEditor');
        expect(a, String(a.name)).not.toHaveProperty('reviewDocId');
        expect(Object.keys(a.version as object).sort(), String(a.name)).toEqual(Object.keys(S.ModelVersion!.properties).sort());
        expect(Number.isInteger(a.tables) && (a.tables as number) >= 0).toBe(true);
      }
    });
  });
  describe('수정 1 — 모델 칸은 model.view 범위 안에서만 · 저장 전 작업 버전 = 기준 확정본 · 지운 영역 응답(TPG6F12B-01 ~ 03)', () => {
    /** 모델을 볼 수 없을 때의 값 — 수 0 · 나머지 비어 있음(작업본 · 확정본 · 제출 사본 수가 숫자로 나가지 않는다) */
    const HIDDEN = { tables: 0, ownerName: null, reviewStep: null, submittedAt: null };
    let aRq = '';

    it('[TPG6F12B-01][ARCH-13.2] 조회 범위가 담당 시스템으로 좁혀진 Admin — 범위 밖 영역 PATCH(바꿈 · 안 바꿈) · POST 응답의 모델 칸은 ‘볼 수 없을 때’ 값, 목록 · 상세는 403', async () => {
      await addUser(pg.db, { id: 'tadm2', roles: ['admin'] });
      await pg.db.insert(schema.userSystems).values({ userId: 'tadm2', systemCode: 'RQMS' });
      await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tadm2'));
      ck.tadm2 = (await api.login('tadm2', PW)).cookie!;
      // 범위 밖(ERP) — 작업본에 엔터티 2 · 담당 · 작성 상태 기록이 있는 영역, 확정본이 있는 영역
      const full = await areaOf('tadm', aWork);
      expect(full).toMatchObject({ tables: 2, ownerName: '시험 tmod2', version: { work: { st: 'doing' } } });
      const same = await req('PATCH', `/areas/${aWork}`, { who: 'tadm2', ifMatch: Number(full.rev), body: { name: full.name } });
      expect(same.status, JSON.stringify(same.body)).toBe(200);
      expect(same.body).toMatchObject({ ...HIDDEN, owner: 'tmod2' });
      expect((same.body.version as { work: unknown }).work).toBeNull();
      const changed = await req('PATCH', `/areas/${aWork}`, { who: 'tadm2', ifMatch: Number(full.rev), body: { description: '범위 밖 Admin이 고침' } });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      expect(changed.body).toMatchObject({ ...HIDDEN, description: '범위 밖 Admin이 고침' });
      expect((changed.body.version as { work: unknown }).work).toBeNull();
      const conf = await areaOf('tadm', aConf);
      const onConf = await req('PATCH', `/areas/${aConf}`, { who: 'tadm2', ifMatch: Number(conf.rev), body: { name: conf.name } });
      expect(onConf.body).toMatchObject(HIDDEN);
      const made = await req('POST', '/systems/ERP/areas', { who: 'tadm2', body: { name: '범위밖새영역' } });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      expect(made.body).toMatchObject({ ...HIDDEN, version: { work: null } });
      // 읽기 경로는 범위 밖을 아예 거절한다(같은 계산 함수에 닿기 전에)
      expect((await req('GET', `/areas/${aWork}`, { who: 'tadm2' })).status).toBe(403);
      expect((await req('GET', '/systems/ERP/areas', { who: 'tadm2' })).status).toBe(403);
      // 볼 수 있는 사람에게는 그대로
      expect(await areaOf('tadm', aWork)).toMatchObject({ tables: 2, ownerName: '시험 tmod2', version: { work: { st: 'doing' } } });
    });

    it('[TPG6F12B-01] 같은 Admin의 담당 시스템 영역 — POST · PATCH · 상세 · 목록 네 응답의 모델 칸이 실제 값으로 같다', async () => {
      const made = await req('POST', '/systems/RQMS/areas', { who: 'tadm2', body: { name: '요구사항', owner: 'tother' } });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      aRq = made.body.id as string;
      expect(made.body).toMatchObject({ tables: 0, ownerName: '시험 tother', reviewStep: null, submittedAt: null });
      await edit(aRq, 1, (doc) => { initDoc(doc, { systemCode: 'RQMS', area: aRq, ver: 1 }); addEntity(doc, entity('e1', '요구정보', 'TB_REQ')); });
      const pick = (a: Record<string, unknown>) => ({ tables: a.tables, ownerName: a.ownerName, reviewStep: a.reviewStep, submittedAt: a.submittedAt, work: (a.version as { work: unknown }).work });
      const want = { tables: 1, ownerName: '시험 tother', reviewStep: null, submittedAt: null, work: null };
      const patched = await req('PATCH', `/areas/${aRq}`, { who: 'tadm2', ifMatch: Number(made.body.rev), body: { name: '요구사항' } });
      expect(pick(patched.body)).toEqual(want);
      expect(pick(await areaOf('tadm2', aRq))).toEqual(want);
      const list = (await req('GET', '/systems/RQMS/areas', { who: 'tadm2' })).body.items as Record<string, unknown>[];
      expect(pick(list.find((a) => a.id === aRq)!)).toEqual(want);
    });

    it('[TPG6F12B-02][BH-system-076] 확정본(엔터티 1)이 있는 영역의 다음 작업 버전 — 본문을 넣기 전에도 tables = 기준 확정본 수, 모델을 연 뒤(같은 본문 저장)도 같고, 고치면 저장된 작업본 기준', async () => {
      const a = await mkArea('기준영역');
      await edit(a, 1, (doc) => { initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 }); addEntity(doc, entity('e1', '계약정보', 'TB_CNTR')); });
      const d = await submit('tmod', a, 1);
      for (const [who, rev] of [['tda', 1], ['town', 2]] as const) expect((await req('POST', `/approvals/${d}/approve`, { who, ifMatch: rev, body: {} })).status, who).toBe(200);
      // D-070 1 — 확정은 다음 버전을 만들지 않는다. [v2 작업 시작]으로 연다
      expect((await req('POST', `/areas/${a}/versions/1/next`, { who: 'tmod', key: `k-${randomUUID()}` })).status).toBe(201);
      expect(await verRow(a, 2)).toMatchObject({ state: 'edit', baseVer: 1 });
      expect(await maxSeq(a, 2)).toBe(0); // v2에는 체크포인트 · 갱신이 없다
      const before = [(await listed('tview', a)).tables, (await areaOf('tmod', a)).tables, (await areaOf('tview', a)).version];
      expect(before).toEqual([1, 1, expect.objectContaining({ ver: 2, state: 'edit', work: null })]);
      // 모델을 처음 열면 collab이 기준 확정본 본문으로 시작해 저장한다(doc-ctl load) — 그 뒤에도 같은 수
      await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 2, 1, $2)', [a, Buffer.from(Y.encodeStateAsUpdate(await replay(a, 1)))]);
      expect([(await listed('tview', a)).tables, (await areaOf('tmod', a)).tables]).toEqual([1, 1]);
      await edit(a, 2, (doc) => { addEntity(doc, entity('e2', '청구정보', 'TB_BILL')); });
      expect((await listed('tview', a)).tables).toBe(2);
    });

    it('[TPG6F12B-03][BH-model-533] 지운 영역 · 없는 영역 PUT …/work → 403 FORBIDDEN_SCOPE — 계약 조각 modelVersionsSetWork의 설명 · 응답 정의와 같다', async () => {
      const gone = await put('tmod', aDel, 1, { st: 'done', expectRev: 0 });
      const none = await put('tmod', randomUUID(), 1, { st: 'done', expectRev: 0 });
      expect([gone.status, gone.body.code, none.status, none.body.code]).toEqual([403, 'FORBIDDEN_SCOPE', 403, 'FORBIDDEN_SCOPE']);
      const op = (JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/model-work.openapi.json', import.meta.url)), 'utf8')) as
        { paths: Record<string, { put: { description: string; responses: Record<string, { description: string }> } }> }).paths['/api/v1/areas/{areaId}/versions/{ver}/work']!.put;
      expect(op.description).toContain('지운 영역 · 없는 영역은 403 FORBIDDEN_SCOPE');
      expect(op.description).not.toContain('지운 영역 · 없는 버전은 404');
      expect(op.responses['403']!.description).toContain('지운 · 없는 영역');
      expect(op.responses['404']!.description).not.toContain('지운 영역');
      // 없는 버전은 그대로 404
      expect((await put('tmod', aWork, 9, { st: 'done', expectRev: 0 })).body.code).toBe('NOT_FOUND');
    });
  });

  describe('T-P3-005 — 감사 sysCode · 멱등 재생 열람 재확인 · 모델 반려 실행 취소 · 클라이언트 사건 감사', () => {
    it('[F-718][ARCH-13.6] 작성 상태 감사 행 — kind work · 시스템 코드 = 영역 시스템 · 전후 값', async () => {
      const a = await mkArea('감사코드영역');
      expect((await put('tmod', a, 1, { st: 'done', expectRev: 0 })).status).toBe(200);
      const rows = await pg.db.select({ act: AE.act, kind: AE.kind, sysCode: AE.sysCode, before: AE.before, after: AE.after }).from(AE).where(eq(AE.target, '감사코드영역 v1'));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ act: '작업 완료 표시', kind: 'work', sysCode: 'ERP' });
      expect([rows[0]!.before, rows[0]!.after]).toEqual([{ st: null, rev: 0 }, { st: 'done', rev: 1 }]);
    });

    it('[F-724] 영역 만들기 멱등 재생 — 그사이 model.view 범위를 잃은 Admin에게는 저장된 모델 칸(ownerName 등)을 지금 판정대로 가린다 · 범위가 있으면 그대로', async () => {
      const key = `k-${randomUUID()}`;
      const body = { name: `재생영역-${randomUUID().slice(0, 6)}`, owner: 'tother' };
      const first = await req('POST', '/systems/RQMS/areas', { who: 'tadm2', key, body });
      expect(first.status, JSON.stringify(first.body)).toBe(201);
      expect(first.body).toMatchObject({ ownerName: '시험 tother' });
      const again = await req('POST', '/systems/RQMS/areas', { who: 'tadm2', key, body });
      expect([again.status, again.body.id, again.body.ownerName]).toEqual([201, first.body.id, '시험 tother']);
      await pg.db.delete(schema.userSystems).where(and(eq(schema.userSystems.userId, 'tadm2'), eq(schema.userSystems.systemCode, 'RQMS')));
      try {
        const hidden = await req('POST', '/systems/RQMS/areas', { who: 'tadm2', key, body });
        expect(hidden.status, JSON.stringify(hidden.body)).toBe(201);
        expect(hidden.body).toMatchObject({ id: first.body.id, owner: 'tother', tables: 0, ownerName: null, reviewStep: null, submittedAt: null, version: { work: null } });
      } finally {
        await pg.db.insert(schema.userSystems).values({ userId: 'tadm2', systemCode: 'RQMS' });
      }
    });

    it('[F-690][BH-approvals-132] 모델 반려 실행 취소 — 버전 edit → review · 사본 복원 · 이력 undo / 반려 뒤 편집이 있으면 409 UNDO_CHANGED(전부 롤백)', async () => {
      const a = await mkArea('취소영역');
      await edit(a, 1, (doc) => { initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 }); addEntity(doc, entity('e1', '주문정보', 'TB_ORD')); });
      const d = await submit('tmod', a, 1);
      const snap = (await verRow(a)).snapshotId;
      expect(snap).toBeTruthy();
      const rej = await req('POST', `/approvals/${d}/reject`, { who: 'tda', ifMatch: 1, body: { why: '엔터티 정의 보완' } });
      expect(rej.status, JSON.stringify(rej.body)).toBe(200);
      expect(await verRow(a)).toMatchObject({ state: 'edit', snapshotId: null });
      const un = await req('POST', `/approvals/${d}/undo`, { who: 'tda', ifMatch: 2 });
      expect(un.status, JSON.stringify(un.body)).toBe(200);
      expect(un.body).toMatchObject({ step: 'da', rev: 3, doneAt: null });
      expect(un.headers.etag).toBe('3');
      expect((un.body.history as Array<{ act: string; label: string; why: string }>).at(-1)).toMatchObject({ act: 'undo', label: '실행 취소', why: '반려' });
      expect(await verRow(a)).toMatchObject({ state: 'review', snapshotId: snap });
      // [F-741] 버전 목록 docVisible — 신청자는 문서 링크 true, 결재선 밖 모델러는 docId · docVisible 없음(false)
      const v1 = async (who: string) => ((await req('GET', `/areas/${a}/versions`, { who })).body.items as Array<{ ver: number; docId: string | null; docVisible: boolean }>).find((x) => x.ver === 1)!;
      expect(await v1('tmod')).toMatchObject({ docId: d, docVisible: true });
      expect(await v1('tmod2')).toMatchObject({ docId: null, docVisible: false });
      // 다시 반려 → 반려 뒤 편집 → 실행 취소는 409(문서 · 버전 그대로)
      expect((await req('POST', `/approvals/${d}/reject`, { who: 'tda', ifMatch: 3, body: { why: '다시 보완' } })).status).toBe(200);
      await edit(a, 1, (doc) => { addEntity(doc, entity('e2', '배송정보', 'TB_DLV')); });
      const no = await req('POST', `/approvals/${d}/undo`, { who: 'tda', ifMatch: 4 });
      expect([no.status, no.body.code, no.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', { undo: 'UNDO_CHANGED' }]);
      expect(await verRow(a)).toMatchObject({ state: 'edit', snapshotId: null });
      expect((await req('GET', `/approvals/${d}`, { who: 'tda' })).body).toMatchObject({ step: 'rejected', rev: 4 });
    });

    it('[F-642][BH-model-504] 클라이언트 사건 감사 — 204 · 감사 글은 서버가(시스템 · 모델 이름 = DB) · sysCode · 권한 403 · 범위 밖 404 · 횟수 제한 409 reason rate', async () => {
      const a = await mkArea('사건영역');
      const ev = (who: string, body: Record<string, unknown>) => req('POST', '/audit/client-events', { who, body });
      const ok = await ev('tmod', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 0, keepWhy: '  브라우저 저장소 가득  ' });
      expect(ok.status, ok.raw).toBe(204);
      const rows = await pg.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, sysCode: AE.sysCode, actorId: AE.actorId }).from(AE).where(eq(AE.target, 'ERP 시스템 · 사건영역 v1'));
      expect(rows).toEqual([{ act: '저장 안 된 편집 버리고 이동', target: 'ERP 시스템 · 사건영역 v1', why: '편집 1건 · 브라우저 저장소 가득', kind: 'work', sysCode: 'ERP', actorId: 'tmod' }]);
      // 입력 이름 칸은 받지 않는다(감사 위조 방지) · 모르는 사건 400
      expect((await ev('tmod', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 2, sys: '가짜' })).body.code).toBe('VALIDATION_MALFORMED');
      expect((await ev('tmod', { event: 'model.delete_all', areaId: a, ver: 1, unsaved: 2 })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'event' });
      // 권한 — 조회자(역할 없음) 가드 403 · 다른 시스템 모델러(외주 — 조회 범위 밖) 404 · 없는 버전 404
      expect((await ev('tview', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 1 })).body.code).toBe('FORBIDDEN');
      expect((await ev('tother', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 1 })).body.code).toBe('NOT_FOUND');
      expect((await ev('tmod', { event: 'model.discard_leave', areaId: a, ver: 9, unsaved: 1 })).body.code).toBe('NOT_FOUND');
      expect((await ev('tmod', { event: 'model.discard_leave', areaId: randomUUID(), ver: 1, unsaved: 1 })).body.code).toBe('NOT_FOUND');
      // 횟수 제한 — 같은 사람 · 같은 사건 60초에 30건(앞의 1건 포함), 31번째는 409 · 기록하지 않음
      for (let i = 0; i < 29; i++) expect((await ev('tmod', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: i })).status).toBe(204);
      const over = await ev('tmod', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 1 });
      expect([over.status, over.body.code, over.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'rate' }]);
      expect((await pg.db.select({ id: AE.id }).from(AE).where(eq(AE.target, 'ERP 시스템 · 사건영역 v1'))).length).toBe(30);
      // 다른 사람은 따로 센다
      expect((await ev('tmod2', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 1 })).status).toBe(204);
    });

    it('[BH-model-050][R-14] ERD 그림 내보내기 사건(model.erd_export) — 모델러 · 기관 담당자 204 · 감사 글은 서버가 · 역할 없음 · 담당 밖 403 · 볼 수 없는 영역 404 · 잘못된 본문 400 · 산출물 API 감사는 횟수에 세지 않음', async () => {
      const name = '그림 · 영역';
      const a = await mkArea(name);
      const good = { event: 'model.erd_export', areaId: a, ver: 1, scope: 'view', format: 'png', mode: 'logical' };
      const ev = (who: string, body: Record<string, unknown>) => req('POST', '/audit/client-events', { who, body });
      const target = 'ERP 시스템_그림_영역_논리_ERD.png';
      const rowsOf = () => pg.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, sysCode: AE.sysCode, actorId: AE.actorId, after: AE.after }).from(AE).where(eq(AE.target, target));
      // 산출물 API가 남긴 같은 act 행이 많아도(event 칸 없음) 이 사건의 횟수 제한에 걸리지 않는다
      await pg.owner.db.insert(schema.auditEvents).values(Array.from({ length: 30 }, () => ({ actorId: 'tmod', actorName: '시험 tmod', act: '내려받기 — ERD', target: '공식.pdf', kind: 'work' as const })));
      const ok = await ev('tmod', good);
      expect(ok.status, ok.raw).toBe(204);
      expect(await rowsOf()).toEqual([
        { act: '내려받기 — ERD', target, why: 'ERP 시스템 · 보이는 영역', kind: 'work', sysCode: 'ERP', actorId: 'tmod', after: { event: 'model.erd_export', area: a, ver: 1, scope: 'view', format: 'png', mode: 'logical' } },
      ]);
      // 편집 권한이 없어도 내보내기 역할(기관 담당자)이면 된다 — 그 사람은 편집 사건은 남길 수 없다
      expect((await ev('town', good)).status).toBe(204);
      expect((await ev('town', { event: 'model.discard_leave', areaId: a, ver: 1, unsaved: 1 })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect(await rowsOf()).toHaveLength(2);
      // 403 — 역할 없음(가드) · 업무 검토자(가드) · 담당 시스템 밖 모델러(볼 수는 있음)
      for (const who of ['tview', 'tbiz']) expect((await ev(who, good)).body.code, who).toBe('FORBIDDEN');
      await pg.owner.db.update(schema.users).set({ kind: 'in', until: null }).where(eq(schema.users.id, 'tother'));
      try {
        const out = await ev('tother', good);
        expect([out.status, out.body.code, out.body.message]).toEqual([403, 'FORBIDDEN_SCOPE', '담당 시스템의 ERD만 내보낼 수 있습니다']);
      } finally {
        await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tother'));
      }
      // 404 — 조회 범위 밖(외주) · 없는 버전
      expect((await ev('tother', good)).status).toBe(404);
      expect((await ev('tmod', { ...good, ver: 9 })).status).toBe(404);
      // 400 — 값 밖 · 빠진 칸 · 모르는 칸(파일 이름은 받지 않는다)
      expect((await ev('tmod', { ...good, format: 'exe' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'format' });
      expect((await ev('tmod', { ...good, mode: undefined })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'mode' });
      expect((await ev('tmod', { ...good, fileName: '가짜.png' })).body.code).toBe('VALIDATION_MALFORMED');
      // 막힌 요청은 기록되지 않았다
      expect(await rowsOf()).toHaveLength(2);
    });
  });
});
