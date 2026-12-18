import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { COLLAB_EDIT_RPC_PATHS, COLLAB_PURGE_BODY_MAX_BYTES, COLLAB_RPC_SECRET_HEADER, type CollabPurgeRequest, type CollabReflectRequest, type Role } from '@neodb/domain';
import { addEntity, deleteEntity, initDoc, physSnapshotOf, reflectToPhys, setEntityStd, toSnapshot } from '@neodb/model-doc';
import { snapshotHash, trashPurgeRequestKey } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-014a 통합 — 계약 조각 model-p3: 완전히 지우기 · 물리에 반영(collab 내부 RPC는 가짜 — 실제는 013) · 물리 기준 · 사전 연결 · 사람 이름 + System.editorCount.
 */
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; out?: boolean }> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tother: { roles: ['modeler'], systems: ['RQMS'], out: true }, // 외주 — ERP는 조회 범위 밖
};
const SECRET = 'rpc-secret-014a';
const GROUP = { grp: 'g1', label: '엔터티 삭제 · 사원', at: '2026-12-11T00:00:00.000Z', by: 'tmod', n: { E: 1, A: 1, R: 0, M: 0, V: 0 } };
const KEYS = ['E:e9', 'A:e9:a1'];

describe('통합: 모델 계약 보강(T-P3-014a)', () => {
  let pg: TestPg;
  let api: TestApi;
  let rpc: Server;
  let answer: (path: string, body: unknown) => { status?: number; body?: unknown } = () => ({ status: 500 });
  const calls: Array<{ path: string; body: unknown }> = [];
  const ck: Record<string, string> = {};
  const sql = (text: string, vals: unknown[] = []) => pg.owner.pool.query(text, vals);

  const req = (who: string | null, method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> =>
    api.call(method, `/api/v1${url}`, { ...(who ? { cookie: ck[who]! } : {}), headers, ...(body !== undefined ? { body } : {}) });
  const purge = (who: string | null, area: string, o: { body?: unknown; key?: string; ver?: string | number } = {}) =>
    req(who, 'POST', `/areas/${area}/versions/${o.ver ?? 1}/trash/purge`, o.body ?? { grp: 'g1', itemKeys: KEYS }, { 'idempotency-key': o.key ?? `k-${randomUUID()}` });
  const reflect = (who: string | null, area: string, body: unknown, ver: string | number = 1) => req(who, 'POST', `/areas/${area}/versions/${ver}/phys-basis`, body);
  const get = (who: string | null, area: string, what: 'phys-basis' | 'dict-links' | 'people', ver: string | number = 1) => req(who, 'GET', `/areas/${area}/versions/${ver}/${what}`);
  const err = (r: Reply) => [r.status, r.body.code, r.body.detail ?? null];
  /** 요청마다 다른 requestId를 뺀 본문 */
  const plain = (r: Reply) => ({ status: r.status, body: { ...r.body, requestId: undefined } });

  async function mkArea(name: string, system = 'ERP'): Promise<string> {
    const id = randomUUID();
    await sql('insert into catalog.areas (id, system_code, name) values ($1, $2, $3)', [id, system, name]);
    return id;
  }
  async function putDoc(area: string, ver: number, fn: (d: Y.Doc) => void): Promise<Y.Doc> {
    const doc = new Y.Doc();
    initDoc(doc, { systemCode: 'ERP', area, ver });
    fn(doc);
    await sql('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, $2, 1, $3)', [area, ver, Buffer.from(Y.encodeStateAsUpdate(doc))]);
    return doc;
  }
  async function snapshot(area: string, ver: number, body: unknown): Promise<{ id: string; hash: string }> {
    const id = randomUUID(), hash = randomUUID().replaceAll('-', '').repeat(2);
    await sql("insert into model.snapshots (id, area_id, ver, hash, body, seq, check_ver, by) values ($1, $2, $3, $4, $5, 1, 3, 'tmod')", [id, area, ver, hash, JSON.stringify(body)]);
    return { id, hash };
  }
  async function toReview(area: string, ver: number, body: unknown, docId: string): Promise<void> {
    const s = await snapshot(area, ver, body);
    await sql("update model.model_versions set state = 'review', snapshot_id = $3 where area_id = $1 and ver = $2", [area, ver, s.id]);
    await sql("insert into appr.documents (id, type, step, line, req, key, title, why, system_code, area, model_ver, snapshot_id, snapshot_hash) values ($1, 'model', 'da', '{da}', 'tmod', $2, '확정', '사유', 'ERP', $3, $4, $5, $6)",
      [docId, `model:${area}`, area, ver, s.id, s.hash]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    rpc = createServer((rq, rs: ServerResponse) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', () => {
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) { rs.writeHead(401); rs.end(); return; }
        const body = JSON.parse(raw) as unknown;
        calls.push({ path: rq.url ?? '', body });
        const a = answer(rq.url ?? '', body);
        rs.writeHead(a.status ?? 200, { 'content-type': 'application/json' });
        rs.end(JSON.stringify(a.body ?? {}));
      });
    });
    await new Promise<void>((r) => rpc.listen(0, '127.0.0.1', () => r()));
    const addr = rpc.address();
    const secretFile = join(mkdtempSync(join(tmpdir(), 'neodb-014a-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    process.env.COLLAB_RPC_SECRET_FILE = secretFile;
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'RQMS']) {
      const r = await req('tadm', 'POST', '/systems', { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '19c', schema: code }, { 'idempotency-key': `k-${code}` });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.out) await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      ck[id] = (await api.login(id, PW)).cookie!;
    }
  });
  beforeEach(() => { calls.length = 0; answer = () => ({ status: 500 }); });
  afterAll(async () => {
    await api?.close();
    rpc?.closeAllConnections();
    await new Promise((r) => rpc?.close(r));
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  describe('지운 항목 완전히 지우기(modelVersionsPurgeTrash)', () => {
    const okReply = () => ({ body: { ok: true, seq: 412, at: '2026-12-11T01:00:00.000Z', changeBatchId: randomUUID(), group: GROUP, replayed: false } });
    let a = '';
    beforeAll(async () => { a = await mkArea('지우기영역'); });

    it('[BH-model-516] 200 — collab에 묶음 · 항목 키 · 요청 키 · 실행자 · 감사 이름을 넘기고, 응답 group에는 항목 키가 없다', async () => {
      answer = () => ({ body: { ...okReply().body, group: { ...GROUP, itemKeys: KEYS } } });
      const r = await purge('tmod', a, { key: 'key-1' });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toEqual({ seq: 412, at: '2026-12-11T01:00:00.000Z', group: GROUP });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.path).toBe(COLLAB_EDIT_RPC_PATHS.purgeTrash);
      const b = calls[0]!.body as CollabPurgeRequest;
      expect(b).toMatchObject({
        areaId: a, ver: 1, grp: 'g1', itemKeys: KEYS, requestKey: trashPurgeRequestKey(a, 1, 'tmod', 'key-1'),
        actor: { id: 'tmod', name: '시험 tmod' }, audit: { sysName: 'ERP 시스템', areaName: '지우기영역' },
      });
      expect(b.actor.sessRev).toBe((await pg.db.select({ r: schema.users.sessRev }).from(schema.users).where(eq(schema.users.id, 'tmod')))[0]!.r);
      expect(b.origin.requestId).toBe(r.headers['x-request-id']);
    });

    it('[BH-model-516] 같은 키 — 본문이 같으면(항목 순서 무관) 첫 결과를 다시 주고 collab을 부르지 않는다, 다르면 409 idempotency_key_reused', async () => {
      answer = okReply;
      const first = await purge('tmod', a, { key: 'key-2' });
      const again = await purge('tmod', a, { key: 'key-2', body: { grp: 'g1', itemKeys: [...KEYS].reverse() } });
      expect(again.status, again.raw).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(err(await purge('tmod', a, { key: 'key-2', body: { grp: 'g1', itemKeys: ['E:e9'] } }))).toEqual([409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_key_reused' }]);
      expect(calls).toHaveLength(1);
    });

    it('collab 거부 → 계약의 오류 · detail', async () => {
      const refused = async (reason: string, group: unknown = null) => { answer = () => ({ body: { ok: false, reason, group } }); return err(await purge('tmod', a)); };
      const now = { ...GROUP, itemKeys: ['E:e9'] };
      expect(await refused('group_changed', now)).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: now }]);
      expect(await refused('group_gone')).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'gone', group: null }]);
      // [F-1160] collab이 판정한 저장 순번(seq)을 409 detail에 함께 — 화면이 그 순번을 확인 기준으로 잡는다
      answer = () => ({ body: { ok: false, reason: 'group_changed', group: now, seq: 12 } });
      expect(err(await purge('tmod', a))).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: now, seq: 12 }]);
      expect(await refused('review')).toEqual([409, 'LOCK_HELD', { reason: 'review' }]);
      expect(await refused('not_edit')).toEqual([409, 'CONFLICT_STATE', { reason: 'not_edit', state: 'edit' }]);
      expect(await refused('frozen')).toEqual([409, 'CONFLICT_FROZEN', null]);
      expect(await refused('key_reused')).toEqual([409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_key_reused' }]);
      expect(await refused('revoked')).toEqual([401, 'SESSION_REVOKED', { reason: 'stale' }]);
      expect(await refused('forbidden')).toEqual([403, 'FORBIDDEN_STALE_PERMISSION', null]);
      expect(await refused('not_found')).toEqual([404, 'NOT_FOUND', null]);
    });

    it('collab이 안 닿으면 503 — 같은 키로 다시 보내면 다시 부른다(결과를 저장하지 않음)', async () => {
      for (const bad of [{ status: 500 }, { status: 401 }, { body: { ok: true } }]) {
        answer = () => bad;
        expect(err(await purge('tmod', a, { key: 'key-3' }))).toEqual([503, 'SERVER_UNAVAILABLE', null]);
      }
      answer = okReply;
      expect((await purge('tmod', a, { key: 'key-3' })).status).toBe(200);
      const keys = calls.map((c) => (c.body as CollabPurgeRequest).requestKey);
      expect(keys).toHaveLength(4);
      expect(new Set(keys).size).toBe(1);
    });

    it('collab이 감사를 남기지 못해 되돌리면(500 audit_failed) 500 SERVER_AUDIT_FAILED · 부르는 사이 보관된 영역(not_edit)은 409 CONFLICT_STATE', async () => {
      answer = () => ({ status: 500, body: { code: 'audit_failed', message: '감사를 남기지 못해 되돌렸습니다' } });
      const r = await purge('tmod', a, { key: 'key-audit' });
      expect(err(r)).toEqual([500, 'SERVER_AUDIT_FAILED', null]);
      expect(r.body.message).toBe('감사 로그를 남기지 못했습니다 — 바꾸지 않았습니다(원래대로 되돌렸습니다)');
      answer = () => ({ status: 503, body: { code: 'audit_failed' } });
      expect(err(await purge('tmod', a, { key: 'key-audit' }))).toEqual([503, 'SERVER_UNAVAILABLE', null]);
      answer = () => ({ body: { ok: false, reason: 'not_edit' } });
      expect(err(await purge('tmod', a, { key: 'key-audit' }))).toEqual([409, 'CONFLICT_STATE', { reason: 'not_edit', state: 'edit' }]);
      answer = okReply;
      expect((await purge('tmod', a, { key: 'key-audit' })).status).toBe(200);
    });

    it('권한 — 로그인 안 함 401 · 열람자 403 FORBIDDEN · 담당 밖 403 FORBIDDEN_SCOPE(없는 · 지운 영역과 같은 응답)', async () => {
      answer = okReply;
      expect((await purge(null, a)).status).toBe(401);
      for (const who of ['tview', 'tda', 'tadm']) expect(err(await purge(who, a)).slice(0, 2), who).toEqual([403, 'FORBIDDEN']);
      const gone = await mkArea('지워진영역');
      await sql("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [gone]);
      const out = plain(await purge('tother', a));
      expect([out.status, out.body.code]).toEqual([403, 'FORBIDDEN_SCOPE']);
      for (const x of [gone, randomUUID()]) expect(plain(await purge('tother', x))).toEqual(out);
      expect(calls).toHaveLength(0);
    });

    it('저장된 응답 재생도 지금 범위로 막는다 — 성공한 뒤 같은 사용자의 담당 시스템을 회수하면 같은 키도 403(collab을 부르지 않음)', async () => {
      answer = okReply;
      const first = await purge('tmod2', a, { key: 'key-replay' });
      expect(first.status, first.raw).toBe(200);
      expect((await purge('tmod2', a, { key: 'key-replay' })).body).toEqual(first.body); // 회수 전에는 재생된다
      expect(calls).toHaveLength(1);
      calls.length = 0;
      await sql("delete from iam.user_systems where user_id = 'tmod2' and system_code = 'ERP'");
      const r = await purge('tmod2', a, { key: 'key-replay' });
      await sql("insert into iam.user_systems (user_id, system_code) values ('tmod2', 'ERP')");
      expect(err(r).slice(0, 2)).toEqual([403, 'FORBIDDEN_SCOPE']);
      expect(r.body).not.toHaveProperty('group');
      expect(calls).toHaveLength(0);
    });

    it('쓰기 직전 재검사 — 범위 확인 뒤 권한 회수면 403, 세션 회수면 401(collab을 부르지 않음)', async () => {
      answer = okReply;
      const on = api.interleave('before', /for share/, () => sql("delete from iam.user_roles where user_id = 'tmod2'"));
      const r = await purge('tmod2', a);
      expect(on.fired).toBe(true);
      expect(err(r)).toEqual([403, 'FORBIDDEN_STALE_PERMISSION', null]);
      await sql("insert into iam.user_roles (user_id, role) values ('tmod2', 'modeler')");
      ck.tmod2 = (await api.login('tmod2', PW)).cookie!;
      const on2 = api.interleave('before', /for share/, () => sql("update iam.users set sess_rev = sess_rev + 1 where id = 'tmod2'"));
      expect(err(await purge('tmod2', a))).toEqual([401, 'SESSION_REVOKED', { reason: 'stale' }]);
      expect(on2.fired).toBe(true);
      expect(calls).toHaveLength(0);
      ck.tmod2 = (await api.login('tmod2', PW)).cookie!;
    });

    it('입력 오류 400 · 없는 버전 404 · 보관된 영역 409 — 이미 실행한 키면 보관 뒤에도 collab에 묻는다', async () => {
      const bad = async (body: unknown) => { const r = await purge('tmod', a, { body }); return [r.status, r.body.code, r.body.field]; };
      expect(await bad({ grp: '', itemKeys: KEYS })).toEqual([400, 'VALIDATION_FORMAT', 'grp']);
      expect(await bad({ grp: 'g1', itemKeys: [] })).toEqual([400, 'VALIDATION_FORMAT', 'itemKeys']);
      expect(await bad({ grp: 'g1', itemKeys: ['A:a1'] })).toEqual([400, 'VALIDATION_FORMAT', 'itemKeys']);
      expect(await bad({ grp: 'g1', itemKeys: KEYS, x: 1 })).toEqual([400, 'VALIDATION_MALFORMED', 'x']);
      expect(await bad([])).toEqual([400, 'VALIDATION_MALFORMED', undefined]);
      expect((await purge('tmod', a, { ver: 'x' })).body.field).toBe('ver');
      expect((await req('tmod', 'POST', `/areas/${a}/versions/1/trash/purge`, { grp: 'g1', itemKeys: KEYS })).status).toBe(400); // 멱등 키 없음
      expect((await purge('tmod', a, { ver: 9 })).status).toBe(404);
      const off = await mkArea('보관할영역');
      await sql("insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, 'purge', 'tmod', 1, 1, $3)", [randomUUID(), off, trashPurgeRequestKey(off, 1, 'tmod', 'key-off')]);
      await sql('update catalog.areas set off = true, off_at = now() where id = $1', [off]);
      answer = okReply;
      expect(err(await purge('tmod', off))).toEqual([409, 'CONFLICT_STATE', { reason: 'archived', state: 'edit' }]);
      expect(calls).toHaveLength(0);
      expect((await purge('tmod', off, { key: 'key-off' })).status).toBe(200);
    });

    it('[F-1899][T-P6-408] 수정 1 TP6408-02 — 시스템이 사용 중지 · 삭제면 켜진 영역이어도 409 archived(collab 부르지 않음) — 이미 실행한 키면 collab에 묻는다', async () => {
      const on = await mkArea('켜진영역시스템꺼짐');
      await sql("insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, 'purge', 'tmod', 1, 1, $3)", [randomUUID(), on, trashPurgeRequestKey(on, 1, 'tmod', 'key-sys')]);
      answer = okReply;
      try {
        for (const closeSql of [
          `update catalog.systems set off = true where code = 'ERP'`,
          `update catalog.systems set off = true, deleted_at = now(), purge_at = now() + interval '30 days' where code = 'ERP'`,
        ]) {
          await sql(closeSql);
          calls.length = 0;
          expect(err(await purge('tmod', on)), closeSql).toEqual([409, 'CONFLICT_STATE', { reason: 'archived', state: 'edit' }]); // 수정 전은 collab에 묻는다
          expect(calls, closeSql).toHaveLength(0);
          expect((await purge('tmod', on, { key: 'key-sys' })).status, closeSql).toBe(200);
        }
      } finally {
        await sql(`update catalog.systems set off = false, deleted_at = null, purge_at = null where code = 'ERP'`);
      }
    });

    // 앱 전체 본문 상한이 이미 2MiB(adapterOptions)라 이 경로만 따로 올릴 것이 없다
    it('본문 상한 2MiB(COLLAB_PURGE_BODY_MAX_BYTES) — 항목 2만 개 · 100자는 받고, 넘으면 413', async () => {
      answer = okReply;
      const itemKeys = Array.from({ length: 20_000 }, (_, i) => `E:${String(i).padStart(98, '0')}`);
      const big = await purge('tmod', a, { body: { grp: 'g1', itemKeys } });
      expect(big.status, big.raw.slice(0, 200)).toBe(200);
      expect((calls[0]!.body as CollabPurgeRequest).itemKeys).toHaveLength(20_000);
      expect((await purge('tmod', a, { body: { grp: 'x'.repeat(COLLAB_PURGE_BODY_MAX_BYTES + 1), itemKeys: KEYS } })).status).toBe(413);
    });
  });

  describe('물리 기준(modelVersionsGetPhysBasis · ReflectPhys)', () => {
    const HASH = 'a'.repeat(64);

    it('[BH-model-501] 반영 · 실행 취소 — collab에 기준 해시를 넘기고 결과를 돌려준다, 그 영역에 없는 undoTo는 400', async () => {
      const a = await mkArea('반영영역');
      const basis = { n: 1, hash: HASH, at: '2026-12-11T00:00:00.000Z', by: 'tmod' };
      answer = () => ({ body: { ok: true, seq: 7, basis, same: false } });
      const r = await reflect('tmod', a, { expectHash: null });
      expect([r.status, r.body]).toEqual([200, { seq: 7, basis, same: false }]);
      expect(calls[0]!.path).toBe(COLLAB_EDIT_RPC_PATHS.reflectPhys);
      const b = calls[0]!.body as CollabReflectRequest;
      expect(b).toMatchObject({ areaId: a, ver: 1, expectHash: null, actor: { id: 'tmod' } });
      expect(Object.hasOwn(b, 'undoTo')).toBe(false);
      answer = () => ({ body: { ok: true, seq: 8, basis: null, same: false } });
      expect((await reflect('tmod', a, { expectHash: HASH, undoTo: null })).body).toEqual({ seq: 8, basis: null, same: false });
      expect((calls[1]!.body as CollabReflectRequest).undoTo).toBeNull();
      const other = await reflect('tmod', a, { expectHash: HASH, undoTo: 'b'.repeat(64) });
      expect([other.status, other.body.code, other.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'undoTo']);
      expect(calls).toHaveLength(2);
      await sql("insert into model.phys_bases (area_id, hash, ver, body, by) values ($1, $2, 1, '{}', 'tmod')", [a, 'b'.repeat(64)]);
      expect((await reflect('tmod', a, { expectHash: HASH, undoTo: 'b'.repeat(64) })).status).toBe(200);
    });

    it('반영 — 실행 취소 기준을 조회하는 사이 권한 · 세션이 회수되면 403 · 401(collab을 부르지 않음)', async () => {
      const a = await mkArea('반영회수영역');
      await sql("insert into model.phys_bases (area_id, hash, ver, body, by) values ($1, $2, 1, '{}', 'tmod')", [a, 'c'.repeat(64)]);
      answer = () => ({ body: { ok: true, seq: 9, basis: null, same: false } });
      const undo = () => reflect('tmod2', a, { expectHash: HASH, undoTo: 'c'.repeat(64) });
      const on = api.interleave('after', /phys_bases/, () => sql("delete from iam.user_roles where user_id = 'tmod2'"));
      const r = await undo();
      await sql("insert into iam.user_roles (user_id, role) values ('tmod2', 'modeler') on conflict do nothing");
      expect(on.fired).toBe(true);
      expect(err(r)).toEqual([403, 'FORBIDDEN_STALE_PERMISSION', null]);
      const on2 = api.interleave('after', /phys_bases/, () => sql("update iam.users set sess_rev = sess_rev + 1 where id = 'tmod2'"));
      ck.tmod2 = (await api.login('tmod2', PW)).cookie!;
      const r2 = await undo();
      ck.tmod2 = (await api.login('tmod2', PW)).cookie!;
      expect(on2.fired).toBe(true);
      expect(err(r2)).toEqual([401, 'SESSION_REVOKED', { reason: 'stale' }]);
      expect(calls).toHaveLength(0);
      expect((await undo()).status).toBe(200);
    });

    it('반영 — 거부 · 503 · 입력 오류 · 권한', async () => {
      const a = await mkArea('반영거부영역');
      answer = () => ({ body: { ok: false, reason: 'basis_changed' } });
      expect(err(await reflect('tmod', a, { expectHash: null }))).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'basis_changed' }]);
      answer = () => ({ status: 503 });
      expect(err(await reflect('tmod', a, { expectHash: null }))).toEqual([503, 'SERVER_UNAVAILABLE', null]);
      calls.length = 0;
      expect((await reflect('tmod', a, {})).body.field).toBe('expectHash');
      expect((await reflect('tmod', a, { expectHash: 'zz' })).body.field).toBe('expectHash');
      expect(err(await reflect('tmod', a, { expectHash: null, x: 1 }))[1]).toBe('VALIDATION_MALFORMED');
      expect(err(await reflect('tview', a, { expectHash: null }))[1]).toBe('FORBIDDEN');
      expect(err(await reflect('tother', a, { expectHash: null }))[1]).toBe('FORBIDDEN_SCOPE');
      expect((await reflect(null, a, { expectHash: null })).status).toBe(401);
      expect(calls).toHaveLength(0);
    });

    it('[BH-model-502] 조회 — 반영 전 null · 작업본 기준과 모델 · 스냅샷이 없으면 model만 null · 확정본은 사본의 기준', async () => {
      const a = await mkArea('기준영역');
      expect((await get('tview', a, 'phys-basis')).body).toEqual({ basis: null, model: null });
      let hash = '';
      const doc = await putDoc(a, 1, (d) => {
        addEntity(d, { id: 'e1', name: '사원', phys: 'EMP_M', attrs: [{ id: 'a1', name: '사원번호', phys: 'EMP_NO', type: 'C', len: 10 }] });
        hash = snapshotHash(physSnapshotOf(d));
        reflectToPhys(d, { hash, by: 'tmod', at: '2026-12-11T00:00:00.000Z' });
      });
      const basis = { n: 1, hash, at: '2026-12-11T00:00:00.000Z', by: 'tmod' };
      expect((await get('tview', a, 'phys-basis')).body).toEqual({ basis, model: null });
      const snap = physSnapshotOf(doc);
      await sql("insert into model.phys_bases (area_id, hash, ver, body, by) values ($1, $2, 1, $3, 'tmod')", [a, hash, JSON.stringify(snap)]);
      const json = JSON.parse(JSON.stringify(snap)) as { entities: unknown[]; relations: unknown[] };
      const want = { basis, model: { entities: json.entities, relations: json.relations } };
      expect((await get('tview', a, 'phys-basis')).body).toEqual(want);
      // 확정 — 사본의 pm, 저장된 것이 없는 다음 작업 버전 — 기준 확정본의 pm
      const s = await snapshot(a, 1, toSnapshot(doc));
      await sql("update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1", [a, s.id]);
      await sql("insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)", [a]);
      expect((await get('tview', a, 'phys-basis', 1)).body).toEqual(want);
      expect((await get('tview', a, 'phys-basis', 2)).body).toEqual(want);
    });
  });

  describe('읽기 셋의 열람(phys-basis · dict-links · people)', () => {
    it('못 보는 영역 = 없는 영역 = 지운 영역(같은 403), 결재 중인데 문서를 못 보면 = 없는 버전(같은 404)', async () => {
      const a = await mkArea('열람영역');
      await toReview(a, 1, { entities: [], relations: [] }, 'REQ-2026-0501');
      const gone = await mkArea('열람지움');
      await sql("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [gone]);
      for (const what of ['phys-basis', 'dict-links', 'people'] as const) {
        const out = plain(await get('tother', a, what));
        expect([out.status, out.body.code], what).toEqual([403, 'FORBIDDEN_SCOPE']);
        for (const x of [gone, randomUUID(), 'zz']) expect(plain(await get('tother', x, what)), what).toEqual(out);
        const hidden = plain(await get('tmod2', a, what));
        expect(hidden.status, what).toBe(404);
        for (const who of ['tview', 'tadm']) expect(plain(await get(who, a, what)), what).toEqual(hidden);
        expect(plain(await get('tmod2', a, what, 7)), what).toEqual(hidden);
        for (const who of ['tmod', 'tda']) expect((await get(who, a, what)).status, `${what} ${who}`).toBe(200);
        expect((await get(null, a, what)).status).toBe(401);
        expect((await get('tmod', a, what, '0')).body.field).toBe('ver');
      }
    });
  });

  describe('사전 연결 · 사람 이름', () => {
    it('[BH-model-536] 사전 연결 — 삭제된 용어 이름(이 모델 것만) · 연결한 엔터티 용어의 지금 물리명(삭제된 것은 빠짐)', async () => {
      const a = await mkArea('연결영역');
      await sql("insert into dict.domains (id, src, name, chosung, data_type) values ('D-014', 'org', '번호V20', '', 'VARCHAR')");
      const term = (id: string, name: string, status: string) => sql("insert into dict.terms (id, src, name, abbr, chosung, domain_id, status) values ($1, 'org', $2, $1, '', 'D-014', $3)", [id, name, status]);
      const ent = (id: string, name: string, abbr: string, status: string) => sql("insert into dict.entity_terms (id, src, name, abbr, chosung, status) values ($1, 'org', $2, $3, '', $4)", [id, name, abbr, status]);
      await term('T14_OK', '사원번호', 'active');
      await term('T14_STOP', '중지용어', 'retired'); // 사용 중지만 — 사라진 것이 아니다
      await term('T14_DEL', '삭제용어', 'retired');
      await term('T14_OTHER', '다른모델용어', 'retired');
      await ent('E14_OK', '사원', 'EMP_M', 'active');
      await ent('E14_STOP', '부서', 'DEPT_M', 'retired');
      await ent('E14_DEL', '직위', 'POS_M', 'retired');
      await sql("insert into appr.documents (id, type, step, line, req, key, title, why, done_at) values ('REQ-2026-0601', 'dict', 'done', '{da}', 'tmod', 'dict:014', '삭제', '사유', now())");
      const del = (key: string, seq: number, kind: string, id: string, name: string) =>
        sql("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, status) values ('REQ-2026-0601', $1, $2, $3, 'delete', $4, 1, $5, 'applied')", [key, seq, kind, id, name]);
      await del('k1', 1, 'term', 'T14_DEL', '삭제용어');
      await del('k2', 2, 'term', 'T14_GONE', '영구삭제용어');
      await del('k3', 3, 'term', 'T14_OTHER', '다른모델용어');
      await del('k4', 4, 'entity-term', 'E14_DEL', '직위');
      await putDoc(a, 1, (d) => {
        const attr = (id: string, name: string) => ({ id, name, phys: id, type: 'C' as const, len: 10 });
        addEntity(d, { id: 'e1', name: '사원', phys: 'EMP', attrs: [attr('a1', '사원번호'), attr('a2', '중지용어'), attr('a3', '삭제용어'), attr('a4', '영구삭제용어')] });
        addEntity(d, { id: 'e2', name: '부서', phys: 'DEPT', attrs: [] });
        addEntity(d, { id: 'e3', name: '직위', phys: 'POS', attrs: [] });
        addEntity(d, { id: 'e4', name: '지운것', phys: 'DELD', attrs: [attr('a9', '다른모델용어')] });
        setEntityStd(d, 'e1', { term: 'E14_OK' });
        setEntityStd(d, 'e2', { term: 'E14_STOP' });
        setEntityStd(d, 'e3', { term: 'E14_DEL' });
        deleteEntity(d, 'e4', { by: 'tmod' });
      });
      const r = await get('tview', a, 'dict-links');
      expect(r.status, r.raw).toBe(200);
      const gen = Number((await sql("select gen from model.judge_gens where kind = 'dict'")).rows[0]!.gen);
      // T-P5-407 F-1685 — active = 서버 준수율(rules stdJudge entityTerms)이 쓰는 용어인가(ver > 0 && 사용 중). 사용 중지(retired)는 목록에 남고 active false
      expect(r.body).toEqual({ dictGen: gen, goneTerms: ['삭제용어', '영구삭제용어'], entityTerms: [{ id: 'E14_OK', phys: 'EMP_M', active: true }, { id: 'E14_STOP', phys: 'DEPT_M', active: false }] });
      const empty = await mkArea('빈연결영역');
      expect((await get('tview', empty, 'dict-links')).body).toEqual({ dictGen: gen, goneTerms: [], entityTerms: [] });
    });

    it('[BH-model-514] 사람 이름 — 지운 사람 · 변경 묶음 · 작성 상태의 사람만, id · 이름만, 모르는 id는 빠짐', async () => {
      const a = await mkArea('사람영역');
      await putDoc(a, 1, (d) => {
        for (const id of ['e1', 'e2', 'e3']) addEntity(d, { id, name: id, phys: id, attrs: [] });
        deleteEntity(d, 'e1', { by: 'tview' });
        deleteEntity(d, 'e2', { by: 'ghost' });
      });
      await sql("insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to) values ($1, $2, 1, 'bulk', 'tmod2', 1, 1)", [randomUUID(), a]);
      await sql("update model.model_versions set work_st = 'done', work_rev = 1, work_start_at = now(), work_done_at = now(), work_done_by = 'tda' where area_id = $1", [a]);
      const r = await get('tmod', a, 'people');
      expect([r.status, r.body]).toEqual([200, { items: [{ id: 'tda', name: '시험 tda' }, { id: 'tmod2', name: '시험 tmod2' }, { id: 'tview', name: '시험 tview' }] }]);
      expect((await get('tmod', await mkArea('사람없음'), 'people')).body).toEqual({ items: [] });
    });
  });

  it('[BH-system-014] 시스템 editorCount — 지금 편집할 수 있는 계정 수(중지 · 담당 밖 제외), 목록 · 한 건이 같다', async () => {
    const one = async (code: string) => (await req('tview', 'GET', `/systems/${code}`)).body.editorCount;
    expect([await one('ERP'), await one('RQMS')]).toEqual([2, 1]);
    await sql("update iam.users set status = 'stopped' where id = 'tother'");
    const list = (await req('tview', 'GET', '/systems')).body.items as Array<{ code: string; editorCount: number }>;
    expect(Object.fromEntries(list.map((s) => [s.code, s.editorCount]))).toEqual({ ERP: 2, RQMS: 0 });
    await sql("update iam.users set status = 'active' where id = 'tother'");
    // System을 주는 나머지 둘(등록 201 · 수정 200)도 싣는다
    const made = await req('tadm', 'POST', '/systems', { code: 'NEW1', name: '새 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'NEW1' }, { 'idempotency-key': 'k-new1' });
    expect([made.status, made.body.editorCount], made.raw).toEqual([201, 0]);
    const patched = await api.call('PATCH', '/api/v1/systems/ERP', { cookie: ck.tadm!, headers: { 'if-match': '1' }, body: { description: '바꿈' } });
    expect([patched.status, patched.body.editorCount], patched.raw).toEqual([200, 2]);
  });
});
