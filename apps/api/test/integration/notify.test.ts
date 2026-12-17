import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { schema, writeNotifications, type NotificationInsert } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/* T-P3-702 통합 — 알림 목록 · 안 읽음 수 · 읽음 · 설정 · 결재 집계. 세션 본인 것만, 줄마다 지금 권한으로 다시 판정(설계 §13.2). */
const N = schema.notifications;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tmod: { roles: ['modeler'], systems: ['ERP'] }, tmod2: { roles: ['modeler'], systems: ['HR'] }, tda: { roles: ['da'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] }, tadm: { roles: ['admin'], systems: [] }, taud: { roles: ['auditor'], systems: [] },
};

describe('통합: 알림 · 결재 집계(T-P3-702)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let AREA = '';
  let k = 0;
  const call = (who: string | null, method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown, headers?: Record<string, string>): Promise<Reply> =>
    api.call(method, `/api/v1${url}`, { ...(who ? { cookie: ck[who]! } : {}), ...(body !== undefined ? { body } : {}), ...(headers ? { headers } : {}) });
  const add = async (userId: string, o: Partial<NotificationInsert> = {}): Promise<string> =>
    (await pg.db.transaction((tx) => writeNotifications(tx, [{ userId, kind: 'sys', eventKey: `t:${++k}`, title: `알림 ${k}`, body: '', href: '/', targetKind: 'org', docId: null, areaId: null, systemCode: null, ...o }])))[0]!.id;
  const age = (id: string, days: number) => pg.owner.pool.query('update notify.notifications set created_at = now() - make_interval(days => $2) where id = $1', [id, days]);
  const ids = (r: Reply) => (r.body.items as Array<{ id: string }>).map((x) => x.id);
  async function doc(id: string, o: { req?: string; cc?: string[]; step?: string; hoursAgo?: number; reject?: string } = {}): Promise<void> {
    const step = o.step ?? 'da';
    await pg.owner.pool.query(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, created_at, done_at) values ($1, 'dict', $2, '{da,final}', $3, $4, $5, $1, '신청', now() - make_interval(hours => $6),
      case when $2 in ('da','final') then null else now() end)`, [id, step, o.req ?? 'tmod', o.cc ?? [], `dict:${id}`, o.hoursAgo ?? 0]);
    await pg.owner.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ($1, 'da', 'submit', $2, '신청')`, [id, o.req ?? 'tmod']);
    if (o.reject) await pg.owner.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ($1, 'da', 'reject', 'tda', $2)`, [id, o.reject]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await ensureArea(pg.owner.pool, { system: 'HR' });
    AREA = await ensureArea(pg.owner.pool, { system: 'ERP' });
    for (const [id, a] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: a.roles });
      for (const s of a.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: s });
    }
    api = await startApi(appUrl(pg));
    for (const id of Object.keys(ACCOUNTS)) ck[id] = (await api.login(id, PW)).cookie!;
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });
  beforeEach(async () => {
    await pg.owner.pool.query('delete from notify.notifications');
    await pg.owner.pool.query('delete from notify.notify_prefs');
    await pg.owner.pool.query('delete from appr.doc_items');
    await pg.owner.pool.query('truncate appr.doc_history, appr.documents cascade');
  });

  describe('목록 · 안 읽음 수', () => {
    it('[MD-27] 내 것만 최신순 · 안 읽음 수 — 다른 사람 것은 없다, 세션 없으면 401', async () => {
      const a = await add('tmod'), b = await add('tmod');
      await add('tda');
      const r = await call('tmod', 'GET', '/notifications');
      expect(r.status).toBe(200);
      expect(ids(r)).toEqual([b, a]);
      expect(r.body).toMatchObject({ unread: 2, nextCursor: null });
      expect((r.body.items as object[])[0]).toEqual({ id: b, kind: 'sys', title: expect.any(String), body: '', href: '/', at: expect.stringMatching(/T.*Z$/), readAt: null });
      expect((await call(null, 'GET', '/notifications')).status).toBe(401);
    });

    it('[MD-27] 30일이 지난 것은 정리 전에도 목록 · 개수에서 빠진다', async () => {
      await age(await add('tmod'), 31);
      const b = await add('tmod'); await age(b, 29);
      const r = await call('tmod', 'GET', '/notifications');
      expect([ids(r), r.body.unread]).toEqual([[b], 1]);
    });

    it('[MD-27] 볼 수 없게 된 문서 · 시스템의 알림은 목록 · 개수에서 빠지고, 다시 볼 수 있으면 나타난다(지우지 않음)', async () => {
      await doc('REQ-1', { req: 'tmod' });
      const mine = await add('tmod', { targetKind: 'doc', docId: 'REQ-1' });
      const other = await add('tmod2', { targetKind: 'doc', docId: 'REQ-1' });
      await add('tmod', { targetKind: 'doc', docId: 'REQ-없음' });
      const area = await add('tmod', { targetKind: 'area', areaId: AREA, systemCode: 'ERP' });
      expect(ids(await call('tmod', 'GET', '/notifications'))).toEqual([area, mine]);
      const r2 = await call('tmod2', 'GET', '/notifications');
      expect([ids(r2), r2.body.unread]).toEqual([[], 0]);
      await pg.owner.pool.query("update appr.documents set req = 'tmod2' where id = 'REQ-1'");
      expect(ids(await call('tmod2', 'GET', '/notifications'))).toEqual([other]);
      const r1 = await call('tmod', 'GET', '/notifications');
      expect([ids(r1), r1.body.unread]).toEqual([[area], 1]);
    });

    it('[MD-27][ARCH-13.2] 영역 알림 — 지운 영역 · 없는 영역은 아무도 못 보고, 저장된 시스템이 아니라 지금 소속 시스템으로 판정한다', async () => {
      const id = await add('tmod', { targetKind: 'area', areaId: AREA, systemCode: 'ERP' });
      await add('tmod', { targetKind: 'area', areaId: randomUUID(), systemCode: 'ERP' });
      await add('tmod', { targetKind: 'area', areaId: 'uuid가 아님', systemCode: 'ERP' });
      await pg.owner.pool.query("update iam.users set view_scope = 'sys'");
      const seen = async () => { const r = await call('tmod', 'GET', '/notifications'); return [r.status, ids(r), r.body.unread]; };
      try {
        expect(await seen()).toEqual([200, [id], 1]);
        await pg.owner.pool.query("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [AREA]);
        expect(await seen()).toEqual([200, [], 0]);
        await pg.owner.pool.query("update catalog.areas set deleted_at = null, purge_at = null, off = false, off_at = null, off_by = null, system_code = 'HR' where id = $1", [AREA]);
        expect(await seen()).toEqual([200, [], 0]);
      } finally {
        await pg.owner.pool.query("update catalog.areas set deleted_at = null, purge_at = null, off = false, off_at = null, off_by = null, system_code = 'ERP' where id = $1", [AREA]);
        await pg.owner.pool.query('update iam.users set view_scope = null');
      }
    });

    it('[MD-27] 칩 —결재는 차례 + 결과, unread는 칩과 상관없이 전체', async () => {
      const a = await add('tmod', { kind: 'appr' }), b = await add('tmod', { kind: 'res' });
      await add('tmod', { kind: 'job', targetKind: 'own' });
      const r = await call('tmod', 'GET', '/notifications?chip=appr');
      expect([ids(r), r.body.unread]).toEqual([[b, a], 3]);
    });

    it('[MD-27] 쪽 나눔 — 볼 수 없는 줄이 사이에 끼어도 한 쪽을 채우고 빠짐 · 겹침이 없다', async () => {
      const all: string[] = [];
      for (let i = 0; i < 7; i++) { all.unshift(await add('tmod')); await add('tmod', { targetKind: 'doc', docId: 'NONE' }); }
      const got: string[] = [];
      let cursor: string | null = null, pages = 0;
      do {
        const r: Reply = await call('tmod', 'GET', `/notifications?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
        got.push(...ids(r));
        cursor = r.body.nextCursor as string | null;
        pages++;
      } while (cursor && pages < 10);
      expect([got, pages]).toEqual([all, 3]);
    });

    it('틀린 칩 · 커서 · 건수 400 VALIDATION_FORMAT(field)', async () => {
      for (const [q, field] of [['chip=x', 'chip'], ['cursor=abc', 'cursor'], ['cursor=0', 'cursor'], ['limit=0', 'limit'], ['limit=201', 'limit']]) {
        const r = await call('tmod', 'GET', `/notifications?${q}`);
        expect([r.status, r.body.code, r.body.field], q).toEqual([400, 'VALIDATION_FORMAT', field]);
      }
    });
  });

  describe('읽음', () => {
    it('[MD-27] 고른 것만 · 다시 해도 읽은 시각 그대로 · 남의 id · 없는 id는 조용히 무시(드러나지 않음)', async () => {
      const a = await add('tmod'); await add('tmod');
      const other = await add('tda');
      const r = await call('tmod', 'POST', '/notifications/read', { ids: [a, other, '999999999'] });
      expect([r.status, r.body]).toEqual([200, { unread: 1 }]);
      const at = (await pg.db.select().from(N).where(eq(N.id, Number(a))))[0]!.readAt;
      expect(at).toBeInstanceOf(Date);
      expect((await pg.db.select().from(N).where(eq(N.id, Number(other))))[0]!.readAt).toBeNull();
      await call('tmod', 'POST', '/notifications/read', { ids: [a] });
      expect((await pg.db.select().from(N).where(eq(N.id, Number(a))))[0]!.readAt).toEqual(at);
    });

    it('[MD-27] 모두 읽음 — upTo까지만, 그 뒤에 온 것 · 볼 수 없는 것은 안 읽음으로 남는다', async () => {
      await add('tmod'); const hidden = await add('tmod', { targetKind: 'doc', docId: 'NONE' }); const b = await add('tmod'); await add('tmod');
      expect((await call('tmod', 'POST', '/notifications/read', { all: true, upTo: b })).body).toEqual({ unread: 1 });
      expect((await pg.db.select().from(N).where(eq(N.id, Number(hidden))))[0]!.readAt).toBeNull();
    });

    it('틀린 본문 400 · 세션 없음 401 · 행위자 다름 409', async () => {
      expect((await call('tmod', 'POST', '/notifications/read', { ids: [] })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ids' });
      expect((await call('tmod', 'POST', '/notifications/read', { ids: ['1'], all: true })).status).toBe(400);
      expect((await call(null, 'POST', '/notifications/read', { ids: ['1'] })).status).toBe(401);
      expect((await call('tmod', 'POST', '/notifications/read', { ids: ['1'] }, { 'x-neodb-actor': 'tda' })).status).toBe(409);
    });
  });

  describe('알림 설정', () => {
    it('[MD-27] 저장한 적 없으면 rev 0 · 모두 받음 → 저장 rev 1 → 다시 저장 rev 2, ETag, 사람마다 따로', async () => {
      const g = await call('tmod', 'GET', '/notify-prefs');
      expect([g.status, g.body, g.headers.etag]).toEqual([200, { rev: 0, appOff: [], mailOff: [] }, '0']);
      const p = await call('tmod', 'PUT', '/notify-prefs', { appOff: ['cc'], mailOff: [] }, { 'if-match': '"0"' });
      expect([p.status, p.body, p.headers.etag]).toEqual([200, { rev: 1, appOff: ['cc'], mailOff: [] }, '1']);
      expect((await call('tmod', 'PUT', '/notify-prefs', { appOff: [], mailOff: ['res'] }, { 'if-match': '1' })).body).toEqual({ rev: 2, appOff: [], mailOff: ['res'] });
      expect((await call('tmod', 'GET', '/notify-prefs')).body).toEqual({ rev: 2, appOff: [], mailOff: ['res'] });
      expect((await call('tda', 'GET', '/notify-prefs')).body).toEqual({ rev: 0, appOff: [], mailOff: [] });
    });

    it('[MD-27] 옛 rev · 동시 첫 저장은 하나만 되고 나머지 409 · If-Match 없으면 400 · 결재 요청은 끌 수 없다(400)', async () => {
      const put = (m?: string, b: unknown = { appOff: ['job'], mailOff: [] }) => call('tmod', 'PUT', '/notify-prefs', b, m === undefined ? {} : { 'if-match': m });
      const two = await Promise.all([put('0'), put('0')]);
      expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await put('0')).body.code).toBe('CONFLICT_STALE_REVISION');
      expect((await put('7')).body.code).toBe('CONFLICT_STALE_REVISION');
      expect((await put()).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      expect((await put('1', { appOff: ['appr'], mailOff: [] })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'appOff' });
    });
  });

  describe('결재 집계', () => {
    const stats = (who: string, q = '') => call(who, 'GET', `/approval-stats${q}`);
    it('[MD-37] DA — 볼 수 있는 문서의 상태 · 반려 사유 · 신청자별, 기본은 이번 달', async () => {
      await doc('REQ-1'); await doc('REQ-2', { step: 'rejected', reject: '약어 중복' }); await doc('REQ-3', { hoursAgo: 24 * 70 });
      const r = await stats('tda', '?period=all');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ period: 'all', type: '', from: null, total: 3, live: 2, late: 1, rejected: 1, approvePct: 0, slaDays: 3, reasons: [{ text: '약어 중복', kinds: ['doc'], n: 1 }], requesters: [{ id: 'tmod', name: '시험 tmod', n: 3 }] });
      expect((await stats('tda')).body).toMatchObject({ period: 'month', totalAll: 3 });
      expect((await stats('tda', '?period=all&type=model')).body).toMatchObject({ type: 'model', total: 0, approvePct: null, avgMs: null });
    });

    it('[MD-37] 처리 항목 수 — 사전 = 신청 항목, 모델 = 제출 사본의 살아 있는 엔터티', async () => {
      await doc('REQ-1');
      for (const key of ['a', 'b', 'c']) await pg.owner.pool.query("insert into appr.doc_items (doc_id, key, seq, kind, op, name) values ('REQ-1', $1, 1, 'word', 'add', $1)", [key]);
      const snap = (await pg.owner.pool.query<{ id: string; hash: string }>("insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'tmod', 1) returning id, hash",
        [AREA, 'b'.repeat(64), JSON.stringify({ schemaVer: 1, entities: [{ id: 'e1' }, { id: 'e2' }, { id: 'e3', del: { at: 'x' } }], relations: [], views: [], memos: [] })])).rows[0]!;
      await pg.owner.pool.query(`insert into appr.documents (id, type, line, system_code, req, key, area, model_ver, title, why, snapshot_id, snapshot_hash) values ('REQ-M', 'model', '{da,final}', 'ERP', 'tmod', $1, $2, 1, '인사 v1', '신청', $3, $4)`, [`model:${AREA}`, AREA, snap.id, snap.hash]);
      expect((await stats('tda', '?period=all')).body).toMatchObject({ total: 2, items: 5 });
      expect((await stats('tda', '?period=all&type=model')).body).toMatchObject({ total: 1, items: 2 });
    });

    it('[MD-37] Admin도볼 수 있는 문서만 센다(D-106) — 남의 결재 중 문서 수가 새지 않는다', async () => {
      await doc('REQ-1'); await doc('REQ-2', { req: 'tadm' });
      expect((await stats('tadm', '?period=all')).body).toMatchObject({ total: 1, requesters: [{ id: 'tadm' }] });
    });

    it('[MD-37] 모델러 · 감리 403, 세션 없음 401, 틀린 값 400, 화면을 연 뒤 역할이 빠지면 403', async () => {
      for (const w of ['tmod', 'taud']) expect((await stats(w)).status, w).toBe(403);
      expect((await call(null, 'GET', '/approval-stats')).status).toBe(401);
      expect((await stats('tda', '?period=year')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'period' });
      expect((await stats('tda', '?type=x')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'type' });
      const il = api.interleave('after', /"iam"\."sessions"/, () => pg.owner.pool.query("delete from iam.user_roles where user_id = 'town'"));
      const r = await stats('town');
      expect([il.fired, r.status, r.body.code]).toEqual([true, 403, 'FORBIDDEN_STALE_PERMISSION']);
    });
  });
});
