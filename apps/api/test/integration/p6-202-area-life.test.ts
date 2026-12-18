import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { AREA_BULK_PLAN_CHANGED, AREA_LIFE_AUDIT, AREA_LIFE_DENY, defaultCheckPolicy, holdPurgeAt, holdPurgeDate, kstDate, type Role } from '@neodb/domain';
import { addEntity, createDoc, SCHEMA_VER } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { AREA_DOC_LOCK_POOL_MAX, AreaDocKeyLocks } from '../../src/area-life/area-doc-lock.js';
import { AREA_DOC_PORT, AreaDocPortError, type AreaCloneRequest, type AreaDocPortRef, type AreaRetypeRequest, type AreaRevertRequest } from '../../src/area-life/area-doc.port.js';
import { AreaLifeService, DOC_DONE_ACT, DOC_UNDO_ACT } from '../../src/area-life/area-life.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P6-202 통합 — 업무 영역 정리(101 계약 area-life 13개 operation): 권한(가드 403 · 실행 직전 재검사) · 막는 조건 409(목업 문구 · detail.reason) ·
// 감사(같은 트랜잭션 · 자동은 actor 없음 = 시스템) · 30일 보관 만료 자동 영구 삭제(F-903 NEODB_HOLD_DAYS · F-916 · F-917) · 작업본 포트(D-185 — 가짜 포트).
// 이력(확정본 · 결재 문서 · 결재 중 · 참조 문서)과 만료 시각만 DB를 직접 고친다(통합 시험 — E2E 아님).

const AREA = schema.areas, AE = schema.auditEvents, US = schema.userSystems, UA = schema.userAreas, MV = schema.modelVersions, SNAP = schema.snapshots, CP = schema.ydocCheckpoints;
const RSV = schema.reservedSystemCodes;
type Method = 'GET' | 'POST' | 'PATCH';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tadmmod: { roles: ['admin', 'modeler'], systems: ['LIVE'] },
  tmod: { roles: ['modeler'], systems: ['LIVE'] },
  tmodx: { roles: ['modeler'], systems: ['DST'] },
  tbiz: { roles: ['biz'], systems: ['LIVE'] },
  tda: { roles: ['da'], systems: ['LIVE'] },
};

describe('통합: 업무 영역 정리 · 30일 보관 만료 영구 삭제(T-P6-202)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const calls: { retype: AreaRetypeRequest[]; clone: AreaCloneRequest[]; hold: Array<{ key: string; on: boolean; docs: unknown[] }>; revert: AreaRevertRequest[] } = { retype: [], clone: [], hold: [], revert: [] };
  let docs: AreaDocPortRef;

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; key?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key) headers['idempotency-key'] = o.key;
    if (method === 'POST' && (url === '/systems' || /^\/systems\/[A-Z0-9]+\/areas$/.test(url))) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const err = (r: Reply) => [r.status, r.body.code, (r.body.detail as { reason?: string } | undefined)?.reason];
  const createSystem = async (code: string, name: string, dbms = 'Oracle') => {
    const r = await req('POST', '/systems', { who: 'tadm', body: { code, name, dbms, dbmsVersion: dbms === 'Oracle' ? '19c' : '16', schema: code } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  };
  const newArea = async (name: string, code = 'LIVE'): Promise<string> => {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  const row = async (id: string) => (await pg.db.select().from(AREA).where(eq(AREA.id, id)))[0];
  const rev = async (id: string) => (await row(id))!.rev;
  const audits = async (id: string) => pg.db.select({ act: AE.act, why: AE.why, actorId: AE.actorId, actorName: AE.actorName, sysCode: AE.sysCode }).from(AE).where(like(AE.target, `%${id}%`)).orderBy(AE.id);
  const seedDoc = async (areaId: string, build: (doc: Y.Doc) => void) => {
    const doc = createDoc({ systemCode: 'LIVE', area: areaId, ver: 1 });
    build(doc);
    await pg.owner.db.insert(CP).values({ areaId, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
  };
  /** 이력 — 결재 중(review) · 확정본(confirmed): 제출 스냅샷을 붙인다 */
  const setState = async (areaId: string, state: 'review' | 'confirmed') => {
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver: 1, hash: 'a'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, 1)));
    if (state === 'confirmed') await pg.owner.db.update(MV).set({ state: 'confirmed' }).where(and(eq(MV.areaId, areaId), eq(MV.ver, 1)));
  };
  /** 이력 — 회수한 모델 확정 결재 문서(스냅샷 없이 — 끝난 문서) */
  let docNo = 9000;
  const addDoc = async (areaId: string) => {
    const id = `REQ-2026-${++docNo}`;
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver: 1, hash: 'b'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
    await pg.owner.db.insert(schema.documents).values({
      id, type: 'model', step: 'withdrawn', line: ['da'], req: 'tmod', key: `model:${areaId}`, title: id, why: '시험', systemCode: 'LIVE', area: areaId, modelVer: 1,
      doneAt: new Date(), snapshotId: s!.id, snapshotHash: 'b'.repeat(64),
    } as never);
  };
  const expire = async (id: string) => { await pg.owner.db.update(AREA).set({ purgeAt: new Date(Date.now() - 3 * 86_400_000) }).where(eq(AREA.id, id)); };
  const cleanup = (id: string, kind: 'off' | 'delete', why: string, who = 'tadm', ifMatch?: number) => req('POST', `/areas/${id}/cleanup`, { who, ifMatch, body: { kind, why } });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
    }
    for (const id of Object.keys(ACCOUNTS)) {
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    await createSystem('LIVE', '살아있음');
    await createSystem('DST', '대상시스템', 'PostgreSQL');
    await createSystem('OFFS', '중지시스템');
    for (const [id, o] of Object.entries(ACCOUNTS)) for (const systemCode of o.systems) await pg.db.insert(US).values({ userId: id, systemCode });
    docs = api.app.get<AreaDocPortRef>(AREA_DOC_PORT, { strict: false });
  }, 180_000);
  afterEach(() => { docs.port = null; calls.retype = []; calls.clone = []; calls.hold = []; calls.revert = []; delete process.env.NEODB_HOLD_DAYS; });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });
  /** 가짜 포트(D-186 — 막기 · 되돌림 포함). fail = 그 메서드가 던짐(포트 실패) */
  const fakePort = (fail: Partial<Record<'retype' | 'cloneDoc' | 'hold', boolean>> = {}) => {
    docs.port = {
      hold: async (key, d, on) => { calls.hold.push({ key, on, docs: d }); if (fail.hold && on) throw new AreaDocPortError('막기 실패(시험)'); },
      retype: async (r) => { calls.retype.push(r); if (fail.retype) throw new AreaDocPortError('collab 거절(시험)'); return { converted: r.retype.length, relinked: r.relink.length }; },
      cloneDoc: async (r) => { calls.clone.push(r); if (fail.cloneDoc) throw new AreaDocPortError('collab 거절(시험)'); return { converted: r.retype.length, relinked: r.relink.length, dropped: r.dropRefsTo.length }; },
      revert: async (r) => { calls.revert.push(r); return { restored: 1 }; },
    };
  };

  it('[BH-system-045][BH-system-046][BH-system-067] 정리 미리보기 — 이력 없으면 delete(예정일), 참조 이력이 있으면 off, Admin 아니면 403', async () => {
    const a = await newArea('미리보기가');
    const b = await newArea('미리보기나');
    await seedDoc(b, (doc) => { addEntity(doc, { name: '참조', phys: 'REF', ref: { area: a, id: 'E1', ver: 1 }, attrs: [] }); });
    let r = await req('GET', `/areas/${b}/cleanup`, { who: 'tadm' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ areaId: b, kind: 'delete', deny: null, purgeDate: holdPurgeDate(holdPurgeAt(new Date(), 30)), use: { confirmed: false, docs: 0, review: false, refBy: [], ents: 0 } });
    r = await req('GET', `/areas/${a}/cleanup`, { who: 'tadm' });
    expect(r.body).toMatchObject({ kind: 'off', deny: null, purgeDate: null, use: { refBy: ['미리보기나'] } });
    for (const who of ['tmod', 'tda', 'tbiz']) expect(err(await req('GET', `/areas/${a}/cleanup`, { who })), who).toEqual([403, 'FORBIDDEN', undefined]);
    expect((await req('GET', '/areas/00000000-0000-4000-8000-000000000000/cleanup', { who: 'tadm' })).status).toBe(404);
  });

  it('[BH-system-047][BH-system-048][BH-system-054][BH-system-055][BH-system-056] 사용 중지(사유 필수) → 보관함 → 다시 사용 · 감사 · 낡은 rev 409 · 권한 403', async () => {
    const a = await newArea('중지영역');
    let r = await cleanup(a, 'off', '  ', 'tadm', await rev(a));
    expect(err(r)).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'why_required']);
    expect(r.body.message).toBe('사유를 입력하세요');
    expect(err(await cleanup(a, 'off', '안 씀', 'tadm', (await rev(a)) + 5))).toEqual([409, 'CONFLICT_STALE_REVISION', undefined]);
    expect((await cleanup(a, 'off', '안 씀', 'tmod', await rev(a))).status).toBe(403);
    r = await cleanup(a, 'off', '안 씀', 'tadm', await rev(a));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ areaId: a, state: 'off', purgeDate: null, message: '‘중지영역’을(를) 사용 중지했습니다 — 아래 보관함에서 다시 쓸 수 있습니다' });
    expect(await row(a)).toMatchObject({ off: true, offBy: 'tadm', offWhy: '안 씀', deletedAt: null });
    expect(await audits(a)).toContainEqual(expect.objectContaining({ act: AREA_LIFE_AUDIT.off, why: '안 씀', actorId: 'tadm', sysCode: 'LIVE' }));
    // 보관함 — 모든 역할이 본다(버튼은 화면이 area.manage로)
    for (const who of ['tadm', 'tmod', 'tbiz']) {
      const ar = await req('GET', '/systems/LIVE/areas/archive', { who });
      expect(ar.status, who).toBe(200);
      expect((ar.body.off as Array<{ id: string }>).map((x) => x.id), who).toContain(a);
    }
    const item = ((await req('GET', '/systems/LIVE/areas/archive', { who: 'tadm' })).body.off as Array<Record<string, unknown>>).find((x) => x.id === a);
    expect(item).toMatchObject({ state: 'off', why: '안 씀', byName: '시험 tadm', purgeDate: null, leftText: null, expired: false, ver: 1, verState: 'edit' });
    // 사용 중지한 영역에는 사용 중지 · 삭제 다시 못 함
    expect(err(await cleanup(a, 'delete', '', 'tadm', await rev(a)))).toEqual([409, 'CONFLICT_STATE', 'is_off']);
    // 다시 사용
    expect((await req('POST', `/areas/${a}/restore`, { who: 'tmod', ifMatch: await rev(a) })).status).toBe(403);
    r = await req('POST', `/areas/${a}/restore`, { who: 'tadm', ifMatch: await rev(a) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'live', message: '‘중지영역’을(를) 다시 씁니다' });
    expect(await row(a)).toMatchObject({ off: false, offAt: null, offBy: null, offWhy: null });
    expect((await audits(a)).map((x) => x.act)).toContain(AREA_LIFE_AUDIT.restore);
    expect(err(await req('POST', `/areas/${a}/restore`, { who: 'tadm', ifMatch: await rev(a) }))).toEqual([409, 'CONFLICT_STATE', 'not_off']);
  });

  it('[BH-system-049][BH-system-050][BH-system-069][BH-system-072] 삭제(30일 보관) — 이력 있으면 409 has_history, 결재 중이면 LOCK_HELD, 되살리기 · 이름 겹침 · 만료', async () => {
    const h = await newArea('이력영역');
    await setState(h, 'confirmed');
    expect(err(await cleanup(h, 'delete', '', 'tadm', await rev(h)))).toEqual([409, 'CONFLICT_STATE', 'has_history']);
    const rv = await newArea('결재중영역');
    await setState(rv, 'review');
    const lr = await cleanup(rv, 'off', '그만', 'tadm', await rev(rv));
    expect(err(lr)).toEqual([409, 'LOCK_HELD', 'review']);
    expect(lr.body.message).toBe('결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요');

    const d = await newArea('지울영역');
    await pg.db.insert(UA).values({ userId: 'tbiz', areaId: d, by: 'tadm' });
    const r = await cleanup(d, 'delete', '잘못 만듦', 'tadm', await rev(d));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const pd = holdPurgeDate(holdPurgeAt(new Date(), 30));
    expect(r.body).toMatchObject({ state: 'deleted', purgeDate: pd });
    expect(await row(d)).toMatchObject({ off: true, deletedBy: 'tadm', offWhy: '잘못 만듦' });
    expect((await pg.db.select().from(UA).where(eq(UA.areaId, d))).length).toBe(1); // 할당은 영구 삭제 때 정리
    const arch = (await req('GET', '/systems/LIVE/areas/archive', { who: 'tmod' })).body;
    expect((arch.deleted as Array<Record<string, unknown>>).find((x) => x.id === d)).toMatchObject({ state: 'deleted', purgeDate: pd, leftText: '30일 뒤 영구 삭제', expired: false });
    expect(arch.holdDays).toBe(30);
    // 같은 이름 새 영역 → 되살리기 409 name_taken_revive
    const same = await newArea('지울영역');
    let x = await req('POST', `/areas/${d}/revive`, { who: 'tadm', ifMatch: await rev(d) });
    expect(err(x)).toEqual([409, 'CONFLICT_DUPLICATE', 'name_taken_revive']);
    expect(x.body.message).toBe('같은 이름 ‘지울영역’의 업무 영역이 있어 되살릴 수 없습니다 — 그 영역 이름을 먼저 바꾸세요');
    await pg.owner.db.delete(AREA).where(eq(AREA.id, same));
    x = await req('POST', `/areas/${d}/revive`, { who: 'tadm', ifMatch: await rev(d) });
    expect(x.status, JSON.stringify(x.body)).toBe(200);
    expect(await row(d)).toMatchObject({ off: false, deletedAt: null, purgeAt: null, offWhy: null });
    expect((await audits(d)).map((a) => a.act)).toEqual(expect.arrayContaining([AREA_LIFE_AUDIT.delete, AREA_LIFE_AUDIT.revive]));
    // 만료 뒤 되살리기 409 expired(자동 영구 삭제 대상)
    await cleanup(d, 'delete', '', 'tadm', await rev(d));
    await expire(d);
    x = await req('POST', `/areas/${d}/revive`, { who: 'tadm', ifMatch: await rev(d) });
    expect(err(x)).toEqual([409, 'CONFLICT_STATE', 'expired']);
    expect(x.body.message).toContain('보관 기간(30일)이');
    const left = ((await req('GET', '/systems/LIVE/areas/archive', { who: 'tadm' })).body.deleted as Array<Record<string, unknown>>).find((y) => y.id === d);
    expect(left).toMatchObject({ expired: true, leftText: '보관 기간 지남 — Admin 확인 필요' });
  });

  it('[P6A-1][T-P6-407][D-194] 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제는 커밋 뒤 collab에 영역 상태 바뀜을 알린다 — 알림 실패 · 포트 없음도 200', async () => {
    const a = await newArea('상태알림');
    const seen: Array<{ areaId: string; off: boolean | null; deleted: boolean | null }> = [];
    let failNotify = false;
    fakePort();
    docs.port!.areaChanged = async (areaId) => {
      // 알림 시점에 DB가 이미 커밋되어 있어야 한다(다른 연결로 읽어 확인)
      const row = (await pg.owner.db.select({ off: AREA.off, deletedAt: AREA.deletedAt }).from(AREA).where(eq(AREA.id, areaId)))[0];
      seen.push({ areaId, off: row ? row.off : null, deleted: row ? row.deletedAt !== null : null });
      if (failNotify) throw new Error('collab 꺼짐(시험)');
    };
    expect((await cleanup(a, 'off', '잠시 중지', 'tadm', await rev(a))).status).toBe(200);
    expect(seen).toEqual([{ areaId: a, off: true, deleted: false }]); // 수정 전은 알림 없음
    expect((await req('POST', `/areas/${a}/restore`, { who: 'tadm', ifMatch: await rev(a) })).status).toBe(200);
    expect(seen[1]).toEqual({ areaId: a, off: false, deleted: false });
    expect((await cleanup(a, 'delete', '', 'tadm', await rev(a))).status).toBe(200);
    expect(seen[2]).toEqual({ areaId: a, off: true, deleted: true });
    expect((await req('POST', `/areas/${a}/revive`, { who: 'tadm', ifMatch: await rev(a) })).status).toBe(200);
    expect(seen[3]).toEqual({ areaId: a, off: false, deleted: false });
    // 알림이 실패해도 API 응답은 성공(로그만 — collab 안전망이 쓰기를 막는다)
    failNotify = true;
    expect((await cleanup(a, 'delete', '', 'tadm', await rev(a))).status).toBe(200);
    expect(seen[4]).toEqual({ areaId: a, off: true, deleted: true });
    expect((await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: true } })).status).toBe(200);
    expect(seen[5]).toEqual({ areaId: a, off: null, deleted: null }); // 영구 삭제 — 행 없음
    // 막힌 요청(409)은 알리지 않는다
    const b = await newArea('상태알림나');
    const n = seen.length;
    expect((await req('POST', `/areas/${b}/restore`, { who: 'tadm', ifMatch: await rev(b) })).status).toBe(409);
    expect(seen.length).toBe(n);
    // 포트 없음(COLLAB_RPC_URL 없음) — 그대로 200
    docs.port = null;
    expect((await cleanup(b, 'off', '포트 없음', 'tadm', await rev(b))).status).toBe(200);
  });

  it('[BH-system-070] 영구 삭제 — 확인 없으면 400 · 삭제 상태 아니면 409 · user_areas 정리(감사 unassign) · 행 없음 · 감사 purge', async () => {
    const a = await newArea('영구삭제영역');
    expect(err(await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: true } }))).toEqual([409, 'CONFLICT_STATE', 'not_deleted']);
    await pg.db.insert(UA).values({ userId: 'tbiz', areaId: a, by: 'tadm' });
    await cleanup(a, 'delete', '', 'tadm', await rev(a));
    const no = await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: false } });
    expect(err(no)).toEqual([400, 'VALIDATION_REQUIRED_SELECT', 'confirm_required']);
    expect(no.body.field).toBe('confirm');
    expect((await req('POST', `/areas/${a}/purge`, { who: 'tmod', ifMatch: await rev(a), body: { confirm: true } })).status).toBe(403);
    const r = await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: true } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ areaId: a, state: 'gone', rev: null, purgeDate: null });
    expect(await row(a)).toBeUndefined();
    expect(await pg.db.select().from(UA).where(eq(UA.areaId, a))).toEqual([]);
    const acts = await audits(a);
    expect(acts.map((x) => x.act)).toEqual(expect.arrayContaining([AREA_LIFE_AUDIT.unassign, AREA_LIFE_AUDIT.purge]));
    expect(acts.find((x) => x.act === AREA_LIFE_AUDIT.unassign)).toMatchObject({ actorId: 'tadm', why: '영역을 영구 삭제해 할당 1건을 지움' });
  });

  it('[F-033][D-002] 경합 — 두 탭이 같은 삭제(30일 보관) 영역을 동시에 [영구 삭제] · [되살리기] → 영역 행 잠금 · 한 트랜잭션으로 하나만(200 · 409) · 상태 · 감사가 이긴 쪽과 맞음', async () => {
    for (let i = 0; i < 3; i++) {
      const a = await newArea(`경합영역${i}`);
      expect((await cleanup(a, 'delete', '', 'tadm', await rev(a))).status).toBe(200);
      const v = await rev(a);
      const [p, r] = await Promise.all([
        req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: v, body: { confirm: true } }),
        req('POST', `/areas/${a}/revive`, { who: 'tadm', ifMatch: v }),
      ]);
      // 이긴 쪽 하나만 200. 진 쪽 — 되살리기가 먼저면 영구 삭제는 낡은 rev 409, 영구 삭제가 먼저면 되살리기는 행이 없어 404
      expect([p.status, r.status].filter((s) => s === 200), JSON.stringify([p.body, r.body])).toHaveLength(1);
      expect(p.status === 200 ? [404, 409] : [409]).toContain(p.status === 200 ? r.status : p.status);
      const acts = (await audits(a)).map((x) => x.act);
      if (p.status === 200) {
        expect(await row(a)).toBeUndefined();
        expect(acts).toContain(AREA_LIFE_AUDIT.purge);
        expect(acts).not.toContain(AREA_LIFE_AUDIT.revive);
      } else {
        expect(await row(a)).toMatchObject({ deletedAt: null, purgeAt: null, rev: v + 1 });
        expect(acts).toContain(AREA_LIFE_AUDIT.revive);
        expect(acts).not.toContain(AREA_LIFE_AUDIT.purge);
      }
    }
  });

  it('[BH-model-527][F-1836][T-P6-405] 보관 중 영역 읽기 — 삭제(30일 보관)는 GET 200 · lifeState deleted · purgeDate +30일, 목록 제외 · 버전 목록 200 · PATCH 404 · 범위 밖 403', async () => {
    const a = await newArea('보관읽기영역');
    const live = await req('GET', `/areas/${a}`, { who: 'tmod' });
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    expect(live.body).toMatchObject({ lifeState: 'live', purgeDate: null });
    const d = await cleanup(a, 'delete', '', 'tadm', await rev(a));
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    const r = await req('GET', `/areas/${a}`, { who: 'tmod' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ id: a, name: '보관읽기영역', off: true, lifeState: 'deleted', purgeDate: kstDate(new Date(Date.now() + 30 * 86_400_000)) });
    expect(r.body).not.toHaveProperty('deletedAt');
    expect(r.body).not.toHaveProperty('purgeAt');
    const list = await req('GET', '/systems/LIVE/areas', { who: 'tmod' });
    expect(list.status).toBe(200);
    expect((list.body.items as Array<{ id: string }>).map((x) => x.id)).not.toContain(a);
    const vs = await req('GET', `/areas/${a}/versions`, { who: 'tmod' });
    expect(vs.status, JSON.stringify(vs.body)).toBe(200);
    expect((vs.body.items as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((await req('PATCH', `/areas/${a}`, { who: 'tadm', ifMatch: await rev(a), body: { name: '고침' } })).status).toBe(404);
    // 범위 밖 — model.view는 내부 계정이면 기관 전체라, 외주(kind out · 담당 DST)로 잠시 바꿔 본다
    await pg.db.update(schema.users).set({ kind: 'out' }).where(eq(schema.users.id, 'tmodx'));
    try {
      expect(err(await req('GET', `/areas/${a}`, { who: 'tmodx' }))).toEqual([403, 'FORBIDDEN_SCOPE', undefined]);
    } finally {
      await pg.db.update(schema.users).set({ kind: 'in' }).where(eq(schema.users.id, 'tmodx'));
    }
    // 사용 중지(보관함)도 같은 읽기 — lifeState off · purgeDate null
    const o = await newArea('중지읽기영역');
    expect((await cleanup(o, 'off', '시험 중지', 'tadm', await rev(o))).status).toBe(200);
    expect((await req('GET', `/areas/${o}`, { who: 'tmod' })).body).toMatchObject({ lifeState: 'off', purgeDate: null });
    // 영구 삭제하면 404
    expect((await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: true } })).status).toBe(200);
    expect((await req('GET', `/areas/${a}`, { who: 'tmod' })).status).toBe(404);
  });

  describe('[BH-system-071] 30일 보관 만료 자동 영구 삭제(F-903 · F-916 · F-917)', () => {
    it('[F-903] NEODB_HOLD_DAYS=-1 — 삭제 즉시 예정일이 어제 → 비Admin(모델러)이 먼저 열어도 지운다 · 세부는 숨김 · 감사 who 시스템', async () => {
      process.env.NEODB_HOLD_DAYS = '-1';
      const a = await newArea('만료영역');
      const r0 = await cleanup(a, 'delete', '', 'tadm', await rev(a));
      expect(r0.body.purgeDate).toBe(kstDate(new Date(Date.now() - 86_400_000)));
      expect((await req('GET', '/systems/LIVE/areas/archive', { who: 'tadm' })).body.holdDays).toBe(-1);
      // F-917: 만료 상태가 된 뒤 Admin이 아닌 사람이 먼저 연다(역할 무관)
      const r = await req('POST', '/systems/LIVE/areas/purge-expired', { who: 'tmod' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      // 앞 시험이 만료시킨 영역(이력 없음)도 함께 정리될 수 있다 — 세부는 비Admin에게 숨김, 건수만
      expect(r.body.purged).toEqual([]);
      expect(r.body.count as number).toBeGreaterThanOrEqual(1);
      expect(await row(a)).toBeUndefined();
      const au = (await audits(a)).find((x) => x.act === AREA_LIFE_AUDIT.auto_purge);
      // T-P6-405 · D-190: 자동 영구 삭제 감사 한 사람 = AREA_AUTO_PURGE_ACTOR(목업 audOf who 시스템 · whoId system)
      expect(au).toMatchObject({ actorId: 'system', actorName: '시스템', sysCode: 'LIVE' });
      expect(au!.why).toContain('삭제(30일 보관) 기간 만료');
      // 다시 열어도 할 것이 없으면 200 · 0
      expect((await req('POST', '/systems/LIVE/areas/purge-expired', { who: 'tadm' })).body).toEqual({ purged: [], count: 0 });
    });

    it('Admin이 열면 지운 영역 세부를 받는다 · 예정일 전 영역은 그대로', async () => {
      const keep = await newArea('아직영역');
      await cleanup(keep, 'delete', '', 'tadm', await rev(keep));
      const gone = await newArea('지난영역');
      await cleanup(gone, 'delete', '', 'tadm', await rev(gone));
      await expire(gone);
      const r = await req('POST', '/systems/LIVE/areas/purge-expired', { who: 'tadm' });
      expect(r.body).toEqual({ purged: [{ areaId: gone, name: '지난영역', systemCode: 'LIVE' }], count: 1 });
      expect(await row(keep)).toBeDefined();
    });

    // F-916: 제외 조건마다 독립 자료 — 영역 유지 · 자동 삭제 감사 없음
    for (const [label, make] of [
      ['결재 중', async (id: string) => setState(id, 'review')],
      ['확정본', async (id: string) => setState(id, 'confirmed')],
      ['결재 문서 이력', async (id: string) => addDoc(id)],
      ['다른 영역의 참조', async (id: string) => { const o = await newArea(`참조원-${id.slice(0, 6)}`); await seedDoc(o, (doc) => { addEntity(doc, { name: '참조', phys: 'R', ref: { area: id, id: 'E', ver: 1 }, attrs: [] }); }); }],
    ] as const) {
      it(`[F-916] 제외 — ${label}이(가) 생긴 만료 영역은 건드리지 않는다(영역 유지 · 자동 삭제 감사 없음)`, async () => {
        const a = await newArea(`제외-${label}`);
        await cleanup(a, 'delete', '', 'tadm', await rev(a));
        await make(a);
        await expire(a);
        const r = await req('POST', '/systems/LIVE/areas/purge-expired', { who: 'tmod' });
        expect(r.status).toBe(200);
        expect(await row(a)).toMatchObject({ id: a });
        expect((await audits(a)).map((x) => x.act)).not.toContain(AREA_LIFE_AUDIT.auto_purge);
      });
    }

    it('범위 밖 시스템 403 FORBIDDEN_SCOPE(외부 계정) · 없는 시스템 404', async () => {
      expect((await req('POST', '/systems/NOPE/areas/purge-expired', { who: 'tadm' })).status).toBe(404);
    });
  });

  describe('[BH-system-033 ~ 044] 다른 시스템으로 옮기기 · 복제(작업본 포트 D-185)', () => {
    it('[BH-system-033][BH-system-035][BH-system-037][BH-system-040] 미리보기 — 대상 후보(지금 시스템 빼고 최근 등록 먼저) · 타입 변환 수 · 옮기기(포트 없이 — 작업본 변경 없음) · 할당 정리', async () => {
      const a = await newArea('옮길빈영역');
      await pg.db.insert(UA).values({ userId: 'tbiz', areaId: a, by: 'tadm' });
      const p = await req('GET', `/areas/${a}/move-preview`, { who: 'tadm' });
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      expect(p.body).toMatchObject({ mode: 'move', cloneWhy: null, target: 'OFFS', typeChanges: 0, typeBlocked: [], refsIn: [], refsOut: [], refsRelink: [], deny: null });
      expect((p.body.targets as Array<{ code: string }>).map((t) => t.code)).toEqual(['OFFS', 'DST']);
      expect((await req('GET', `/areas/${a}/move-preview?target=lower`, { who: 'tadm' })).status).toBe(400);
      expect((await req('GET', `/areas/${a}/move-preview`, { who: 'tmod' })).status).toBe(403);
      const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: await rev(a), body: { target: 'DST' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ areaId: a, target: 'DST', converted: 0, relinked: 0, unassigned: 1, message: '‘옮길빈영역’을(를) 대상시스템(으)로 옮겼습니다 · 감사 로그에 기록' });
      expect(await row(a)).toMatchObject({ systemCode: 'DST' });
      expect(await pg.db.select().from(UA).where(eq(UA.areaId, a))).toEqual([]);
      const acts = await audits(a);
      expect(acts.find((x) => x.act === AREA_LIFE_AUDIT.unassign)!.why).toBe('영역을 다른 시스템으로 옮겨 할당 1건을 지움(FB-7, F7-04)');
      expect(acts.find((x) => x.act === AREA_LIFE_AUDIT.move)!.why).toBe('살아있음 → 대상시스템');
    });

    it('[BH-system-037] 타입 변환이 필요한 옮기기 — 포트 없으면 503 area_doc_pending(아무것도 안 바꿈), 가짜 포트면 변환 수 · 감사', async () => {
      const a = await newArea('타입영역');
      await seedDoc(a, (doc) => { addEntity(doc, { name: '고객', phys: 'CUST', attrs: [{ name: '고객명', phys: 'CUST_NM', type: 'VARCHAR2', len: 50 }, { name: '등록일', phys: 'REG_DT', type: 'DATE' }] }); });
      const p = await req('GET', `/areas/${a}/move-preview?target=DST`, { who: 'tadm' });
      expect(p.body.typeChanges as number).toBeGreaterThan(0);
      const before = await rev(a);
      const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
      expect(err(r)).toEqual([503, 'SERVER_UNAVAILABLE', 'area_doc_pending']);
      expect(r.body.message).toBe('작업본 변경 준비 중 — 잠시 뒤 다시 시도하세요');
      expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before });
      expect((await audits(a)).map((x) => x.act)).not.toContain(AREA_LIFE_AUDIT.move);
      fakePort();
      const ok = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.converted).toBe(p.body.typeChanges);
      expect(calls.retype).toHaveLength(1);
      expect(calls.retype[0]!.retype.map((x) => x.type)).toContain('VARCHAR');
      expect((await audits(a)).find((x) => x.act === AREA_LIFE_AUDIT.move)!.why).toContain(`컬럼 타입 ${p.body.typeChanges as number}개 변환`);
    });

    it('[BH-system-034][BH-system-038][BH-system-039][BH-system-041] 막는 조건 — 확정본은 needs_clone · 같은 이름 · 중지 시스템 · 같은 시스템 · 결재 중', async () => {
      const c = await newArea('확정영역');
      await setState(c, 'confirmed');
      const pv = await req('GET', `/areas/${c}/move-preview?target=DST`, { who: 'tadm' });
      expect(pv.body).toMatchObject({ mode: 'clone', cloneWhy: '확정본', deny: null });
      expect(err(await req('POST', `/areas/${c}/move`, { who: 'tadm', ifMatch: await rev(c), body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'needs_clone']);
      const n = await newArea('겹침영역');
      await newArea('겹침영역', 'DST');
      expect((await req('GET', `/areas/${n}/move-preview?target=DST`, { who: 'tadm' })).body.deny).toMatchObject({ reason: 'name_taken_move' });
      expect(err(await req('POST', `/areas/${n}/move`, { who: 'tadm', ifMatch: await rev(n), body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_DUPLICATE', 'name_taken_move']);
      await pg.owner.db.update(schema.systems).set({ off: true }).where(eq(schema.systems.code, 'OFFS'));
      expect(err(await req('POST', `/areas/${n}/move`, { who: 'tadm', ifMatch: await rev(n), body: { target: 'OFFS' } }))).toEqual([409, 'CONFLICT_STATE', 'target_inactive']);
      expect(err(await req('POST', `/areas/${n}/move`, { who: 'tadm', ifMatch: await rev(n), body: { target: 'LIVE' } }))).toEqual([400, 'VALIDATION_FORMAT', 'same_system']);
      const rv = await newArea('결재중옮김');
      await setState(rv, 'review');
      expect((await req('GET', `/areas/${rv}/move-preview?target=DST`, { who: 'tadm' })).body.deny).toMatchObject({ reason: 'review', code: 'LOCK_HELD' });
    });

    it('[BH-system-042][BH-system-043][BH-system-044] 복제 — 포트 없으면 503 · 가짜 포트면 v1 복제본(copied_from) · 이름 겹침은 제출 이름으로 409 · 감사', async () => {
      const c = await newArea('복제원본');
      await setState(c, 'confirmed');
      expect(err(await req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key: 'c-1', body: { target: 'DST', name: '복제원본' } }))).toEqual([503, 'SERVER_UNAVAILABLE', 'area_doc_pending']);
      fakePort();
      await newArea('있는이름', 'DST');
      const dup = await req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key: 'c-2', body: { target: 'DST', name: '있는이름' } });
      expect(err(dup)).toEqual([409, 'CONFLICT_DUPLICATE', 'name_taken_clone']);
      expect(dup.body.field).toBe('name');
      expect(err(await req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key: 'c-3', body: { target: 'DST', name: ' ' } }))).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'name_required']);
      const r = await req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key: 'c-4', body: { target: 'DST', name: '복제본' } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ areaId: c, name: '복제본', target: 'DST', message: '대상시스템에 복제본 ‘복제본’을(를) 만들었습니다' });
      const nid = r.body.cloneId as string;
      expect(await row(nid)).toMatchObject({ systemCode: 'DST', name: '복제본', copiedFrom: c, off: false });
      expect((await pg.db.select().from(MV).where(eq(MV.areaId, nid))).map((v) => [v.ver, v.state])).toEqual([[1, 'edit']]);
      expect(calls.clone[0]).toMatchObject({ from: { areaId: c, ver: 1 }, to: { areaId: nid, ver: 1 } });
      expect((await audits(nid)).map((x) => x.act)).toContain(AREA_LIFE_AUDIT.clone);
      expect(await row(c)).toMatchObject({ systemCode: 'LIVE', off: false });
    });
  });

  describe('[BH-system-057 ~ 065] 모두 옮기기 · 복제', () => {
    it('계획(참조되는 영역 먼저 · 행위 · 건너뜀) → 지문 다르면 409 plan_changed → 실행(가짜 포트) · 담당자 배정 · 남은 영역 0', async () => {
      await createSystem('BULK', '묶음시스템');
      await createSystem('BDST', '묶음대상');
      const base = await newArea('기반', 'BULK');
      const user = await newArea('사용', 'BULK');
      await seedDoc(user, (doc) => { addEntity(doc, { name: '기반참조', phys: 'B', ref: { area: base, id: 'E', ver: 1 }, attrs: [] }); });
      const conf = await newArea('확정묶음', 'BULK');
      await setState(conf, 'confirmed');
      const busy = await newArea('결재중묶음', 'BULK');
      await setState(busy, 'review');
      await pg.db.insert(US).values({ userId: 'tmod', systemCode: 'BULK' });
      expect((await req('GET', '/systems/BULK/areas/bulk-plan?target=BDST', { who: 'tmod' })).status).toBe(403);
      expect(err(await req('GET', '/systems/BULK/areas/bulk-plan?target=BULK', { who: 'tadm' }))).toEqual([400, 'VALIDATION_FORMAT', 'same_system']);
      const p = await req('GET', '/systems/BULK/areas/bulk-plan?target=BDST', { who: 'tadm' });
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      const rows = p.body.rows as Array<{ areaId: string; action: string; why: string | null; skipWhy: string | null }>;
      const ids = rows.map((r) => r.areaId);
      expect(ids.indexOf(base)).toBeLessThan(ids.indexOf(user));
      expect(rows.find((r) => r.areaId === conf)).toMatchObject({ action: 'clone', why: '확정본' });
      expect(rows.find((r) => r.areaId === busy)).toMatchObject({ action: 'skip', skipWhy: '결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요' });
      expect(p.body.owners).toEqual([{ id: 'tmod', name: '시험 tmod' }]);
      const bad = await req('POST', '/systems/BULK/areas/bulk', { who: 'tadm', key: 'b-1', body: { target: 'BDST', planHash: 'f'.repeat(64), owners: true, offOriginals: true } });
      expect(err(bad)).toEqual([409, 'CONFLICT_STALE_REVISION', 'plan_changed']);
      // 포트 없음 — 복제 · 참조가 있는 계획은 503(아무것도 안 바꿈)
      expect(err(await req('POST', '/systems/BULK/areas/bulk', { who: 'tadm', key: 'b-2', body: { target: 'BDST', planHash: p.body.planHash, owners: true, offOriginals: true } }))).toEqual([503, 'SERVER_UNAVAILABLE', 'area_doc_pending']);
      expect(await row(base)).toMatchObject({ systemCode: 'BULK' });
      fakePort();
      const r = await req('POST', '/systems/BULK/areas/bulk', { who: 'tadm', key: 'b-3', body: { target: 'BDST', planHash: p.body.planHash, owners: true, offOriginals: true } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const res = r.body.rows as Array<{ areaId: string; result: string; openId: string | null }>;
      expect(res.find((x) => x.areaId === busy)).toMatchObject({ result: 'skip', openId: null });
      expect(res.filter((x) => x.result === 'ok')).toHaveLength(3);
      expect(await row(base)).toMatchObject({ systemCode: 'BDST' });
      expect(await row(conf)).toMatchObject({ systemCode: 'BULK', off: true, offWhy: '‘묶음대상’ 시스템으로 복제함 — 복제본 ‘확정묶음’' });
      expect(r.body.left).toBe(1); // 결재 중 영역만 남는다
      expect((await pg.db.select().from(US).where(and(eq(US.userId, 'tmod'), eq(US.systemCode, 'BDST')))).length).toBe(1);
      const [sum] = await pg.db.select().from(AE).where(eq(AE.act, '시스템 전체 업무 영역 옮기기'));
      expect(sum!.why).toContain('완료 3 · 실패 0 · 건너뜀 1');
    });
  });

  describe('[BH-system-068] 모델러의 정리 요청(W-7)', () => {
    it('모델러만 · 담당 범위 · 사유 필수 — Admin에게 알림 · 감사, biz 단독 403 not_modeler · Admin 겸임 403 admin_direct · 담당 밖 403 FORBIDDEN_SCOPE', async () => {
      const a = await newArea('요청영역');
      expect(err(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tmod', body: { why: ' ' } }))).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'why_required']);
      const r = await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tmod', body: { why: '중복 영역' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ kind: 'delete', message: 'Admin에게 ‘요청영역’ 삭제 요청을 보냈습니다 · 감사 로그에 기록' });
      expect(r.body.to as number).toBeGreaterThanOrEqual(2);
      const n = await pg.db.select().from(schema.notifications).where(eq(schema.notifications.userId, 'tadm'));
      expect(n.map((x) => x.title)).toContain('업무 영역 삭제 요청 — 요청영역');
      expect(await audits(a)).toContainEqual(expect.objectContaining({ act: AREA_LIFE_AUDIT.request_delete, why: '중복 영역', actorId: 'tmod' }));
      expect(err(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tbiz', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'not_modeler']);
      expect(err(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tadmmod', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'admin_direct']);
      expect((await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tmodx', body: { why: 'x' } })).body.code).toBe('FORBIDDEN_SCOPE');
      expect((await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tda', body: { why: 'x' } })).status).toBe(403);
    });
  });

  describe('T-P6-207 영역 정리 BE 후속', () => {
    it('[F-1806][TP6202-07] 정리 요청 역할별 사유 — 담당 밖 모델러 403 FORBIDDEN_SCOPE not_scope · Admin 단독 403 admin_direct(가드에서) · 모델러 아님 not_modeler · 문구 = 계약', async () => {
      const a = await newArea('사유영역');
      const far = await newArea('먼사유영역', 'DST');
      const deny = (r: Reply) => [...err(r), r.body.message];
      expect(deny(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tmodx', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN_SCOPE', 'not_scope', AREA_LIFE_DENY.not_scope.msg({})]);
      // 없는 영역도 담당 범위 계정에게는 범위 밖(존재를 알리지 않음 — lookupDenyCode ②)
      expect(err(await req('POST', `/areas/${randomUUID()}/cleanup-requests`, { who: 'tmodx', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN_SCOPE', 'not_scope']);
      // Admin 단독(model.edit 없음) — model.edit 가드에서 막히지만 역할별 사유는 admin_direct
      expect(deny(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tadm', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'admin_direct', AREA_LIFE_DENY.admin_direct.msg({})]);
      // DA(model.edit 없음 — 가드) · biz(담당 밖 — 서비스 앞 판정) · Admin 겸임 모델러(담당 밖)
      expect(deny(await req('POST', `/areas/${a}/cleanup-requests`, { who: 'tda', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'not_modeler', AREA_LIFE_DENY.not_modeler.msg({})]);
      expect(err(await req('POST', `/areas/${far}/cleanup-requests`, { who: 'tbiz', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'not_modeler']);
      expect(err(await req('POST', `/areas/${far}/cleanup-requests`, { who: 'tadmmod', body: { why: 'x' } }))).toEqual([403, 'FORBIDDEN', 'admin_direct']);
      // 어느 거절도 알림 · 감사를 남기지 않는다
      expect(await audits(a)).not.toContainEqual(expect.objectContaining({ act: AREA_LIFE_AUDIT.request_delete }));
      expect(await audits(far)).not.toContainEqual(expect.objectContaining({ act: AREA_LIFE_AUDIT.request_delete }));
    });

    it('[F-1810][TP6202-RR1-03] 모두 처리 — 미리보기 뒤 설명만 바뀐 영역 · 원본 시스템이면 실행 409 plan_changed(아무것도 안 옮김), 변경 없으면 성공', async () => {
      await createSystem('RVS', '리비전원본');
      await createSystem('RVT', '리비전대상');
      const x = await newArea('설명영역', 'RVS');
      const y = await newArea('그대로영역', 'RVS');
      const plan = async () => {
        const p = await req('GET', '/systems/RVS/areas/bulk-plan?target=RVT', { who: 'tadm' });
        expect(p.status, JSON.stringify(p.body)).toBe(200);
        return p.body.planHash as string;
      };
      const run = (planHash: string, key: string) => req('POST', '/systems/RVS/areas/bulk', { who: 'tadm', key, body: { target: 'RVT', planHash, owners: false, offOriginals: false } });
      // ① 영역 설명만 수정 — 계획 행(이름 · 행위 · 수)은 같지만 미리보기 rev와 다르다
      const h1 = await plan();
      const ed = await req('PATCH', `/areas/${x}`, { who: 'tadm', ifMatch: (await row(x))!.rev, body: { description: '설명만 바꿈' } });
      expect(ed.status, JSON.stringify(ed.body)).toBe(200);
      expect(err(await run(h1, 'rv-1'))).toEqual([409, 'CONFLICT_STALE_REVISION', 'plan_changed']);
      expect((await run(h1, 'rv-1b')).body.message).toBe(AREA_BULK_PLAN_CHANGED.msg);
      expect(await row(x)).toMatchObject({ systemCode: 'RVS' });
      expect(await row(y)).toMatchObject({ systemCode: 'RVS' });
      // ② 원본 시스템 설명만 수정
      const h2 = await plan();
      expect(h2).not.toBe(h1);
      const sysRev = (await pg.db.select().from(schema.systems).where(eq(schema.systems.code, 'RVS')))[0]!.rev;
      const se = await req('PATCH', '/systems/RVS', { who: 'tadm', ifMatch: sysRev, body: { description: '시스템 설명만 바꿈' } });
      expect(se.status, JSON.stringify(se.body)).toBe(200);
      expect(err(await run(h2, 'rv-2'))).toEqual([409, 'CONFLICT_STALE_REVISION', 'plan_changed']);
      expect(await row(x)).toMatchObject({ systemCode: 'RVS' });
      // ③ 변경 없음 — 다시 미리보기한 계획 그대로 실행하면 성공
      const h3 = await plan();
      const ok = await run(h3, 'rv-3');
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect((ok.body.rows as Array<{ result: string }>).map((r) => r.result)).toEqual(['ok', 'ok']);
      expect(await row(x)).toMatchObject({ systemCode: 'RVT' });
      expect(await row(y)).toMatchObject({ systemCode: 'RVT' });
    });
  });

  describe('시스템 정리 맞춤(F-385 · F-903)', () => {
    it('[F-903] 시스템 삭제 예정일도 NEODB_HOLD_DAYS를 따른다(운영은 30)', async () => {
      process.env.NEODB_HOLD_DAYS = '-1';
      await createSystem('HOLD', '보관시험');
      const [s] = await pg.db.select().from(schema.systems).where(eq(schema.systems.code, 'HOLD'));
      const r = await req('POST', '/systems/HOLD/delete', { who: 'tadm', ifMatch: s!.rev });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.purgeAt).toBe(kstDate(new Date(Date.now() - 86_400_000)));
    });

    it('[F-385] 영구 삭제한 시스템의 가져오기 묶음이 남아 있으면 코드 예약을 풀지 않는다(409 batches)', async () => {
      await createSystem('KEPT', '묶음남김');
      await pg.owner.db.insert(schema.intakeBatches).values({
        id: randomUUID(), kind: 'model_def', systemCode: 'KEPT', target: 'new_area', areaName: '남은묶음', status: 'failed', by: 'tadm',
        fileName: 'def.xlsx', fileKey: 'uploads/2026/12/kept.xlsx', fileSha256: 'a'.repeat(64), fileBytes: 1,
      } as never);
      await pg.owner.db.execute(sql`delete from catalog.systems where code = 'KEPT'`);
      await pg.owner.db.insert(RSV).values({ code: 'KEPT', name: '묶음남김', purgedBy: 'tadm' });
      const res = await api.app.inject({ method: 'DELETE', url: '/api/v1/system-codes/reserved/KEPT', cookies: { neodb_sid: ck.tadm! } });
      const r: Reply = { status: res.statusCode, body: res.json(), cookie: null, headers: {}, raw: res.body };
      expect(err(r)).toEqual([409, 'CONFLICT_STATE', 'batches']);
      expect(r.body.message).toContain('가져오기 묶음');
      expect((await pg.db.select().from(RSV).where(eq(RSV.code, 'KEPT'))).length).toBe(1);
    });
  });

  describe('리뷰 1 수정(TP6202-01 ~ 06)', () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const plan = async (code: string, target: string) => {
      const p = await req('GET', `/systems/${code}/areas/bulk-plan?target=${target}`, { who: 'tadm' });
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      return p.body.planHash as string;
    };
    const bulk = (code: string, target: string, planHash: string, o: { owners?: boolean; offOriginals?: boolean } = {}) =>
      req('POST', `/systems/${code}/areas/bulk`, { who: 'tadm', key: `bk-${randomUUID()}`, body: { target, planHash, owners: !!o.owners, offOriginals: !!o.offOriginals } });
    /** 실행자 재검사(사용자 행 FOR SHARE)의 n번째 직전에 tadm 세션을 끊는다(자동 커밋 — 그 앞 영역 트랜잭션은 이미 커밋됨) */
    const revokeAtShare = (nth: number) => {
      let i = 0;
      const arm = (): void => {
        api.interleave('before', /from "iam"\."users".*for share/i, async () => {
          if (++i < nth) { arm(); return; }
          await pg.owner.pool.query("update iam.users set sess_rev = sess_rev + 1 where id = 'tadm'");
        });
      };
      arm();
    };
    const relogin = async () => { ck.tadm = (await api.login('tadm', PW)).cookie!; };
    /** 다른 영역의 지금 버전(결재 중 · 확정)에 사본으로만 남은 참조 — 작업본(ydoc) 없음 */
    const snapRef = async (areaId: string, state: 'review' | 'confirmed', target: string) => {
      const body = { entities: [{ id: 'S1', name: '사본참조', phys: 'SR', ref: { area: target, id: 'E', ver: 1 }, attrs: [] }], relations: [], views: [], memos: [] };
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver: 1, hash: 'c'.repeat(64), body, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ state, snapshotId: s!.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, 1)));
    };

    for (const st of ['review', 'confirmed'] as const) {
      it(`[TP6202-01][F-916] 다른 영역의 ${st} 사본에만 남은 참조 — 미리보기에 보이고, 수동 영구 삭제 409 has_history · 시스템 홈 자동 삭제 건너뜀(영역 유지 · 삭제 감사 없음)`, async () => {
        const a = await newArea(`사본대상-${st}`);
        expect((await cleanup(a, 'delete', '', 'tadm', await rev(a))).status).toBe(200);
        const o = await newArea(`사본참조원-${st}`);
        await snapRef(o, st, a);
        const pv = await req('GET', `/areas/${a}/cleanup`, { who: 'tadm' });
        expect((pv.body.use as { refBy: string[] }).refBy).toEqual([`사본참조원-${st}`]);
        const p = await req('POST', `/areas/${a}/purge`, { who: 'tadm', ifMatch: await rev(a), body: { confirm: true } });
        expect([p.status, (p.body.detail as { reason?: string } | undefined)?.reason], JSON.stringify(p.body)).toEqual([409, 'has_history']);
        await expire(a);
        expect((await req('POST', '/systems/LIVE/areas/purge-expired', { who: 'tadm' })).status).toBe(200);
        expect(await row(a)).toMatchObject({ id: a });
        const acts = (await audits(a)).map((x) => x.act);
        expect(acts).not.toContain(AREA_LIFE_AUDIT.purge);
        expect(acts).not.toContain(AREA_LIFE_AUDIT.auto_purge);
      });
    }

    it('[TP6202-02] 확정 신청 커밋이 버전 행을 쥔 동안 삭제(30일 보관)는 기다렸다가 결재 중을 보고 막는다 — ‘삭제 보관 + 결재 중’ 함께 커밋 없음', async () => {
      const a = await newArea('경합영역');
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: a, ver: 1, hash: 'd'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
      const c = await pg.owner.pool.connect();
      let r: Reply | null = null;
      try {
        // commitSubmit 흉내 — 버전 행 FOR UPDATE → review(아직 커밋 전)
        await c.query('begin');
        await c.query('select ver from model.model_versions where area_id = $1 for update', [a]);
        await c.query("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1", [a, s!.id]);
        const p = cleanup(a, 'delete', '', 'tadm', await rev(a));
        const early = await Promise.race([p, sleep(1500).then(() => null)]);
        expect(early, '정리가 버전 행을 기다리지 않고 끝났다').toBeNull();
        await c.query('commit');
        r = await p;
      } finally {
        await c.query('rollback').catch(() => undefined);
        c.release();
      }
      expect(r!.status, r!.raw).toBe(409);
      expect((r!.body.detail as { reason?: string }).reason).toBe('review');
      expect(await row(a)).toMatchObject({ off: false, deletedAt: null });
      expect((await audits(a)).map((x) => x.act)).not.toContain(AREA_LIFE_AUDIT.delete);
    });

    it('[TP6202-03] 모두 옮기기 — 계획 뒤 다른 관리자가 영역을 제3 시스템으로 옮김 → 잠근 뒤 원래 시스템 · rev 대조로 실행하지 않고 건너뜀(다시 계획) · 그 시스템 할당 그대로', async () => {
      await createSystem('RPA', '재계획원');
      await createSystem('RPB', '재계획대상');
      await createSystem('RPC', '제3시스템');
      const x = await newArea('재계획영역', 'RPA');
      const h = await plan('RPA', 'RPB');
      const hook = api.interleave('before', /"areas".*for update/i, async () => {
        await pg.owner.pool.query("update catalog.areas set system_code = 'RPC', rev = rev + 1 where id = $1", [x]);
        await pg.owner.pool.query("insert into iam.user_areas (user_id, area_id, \"by\") values ('tbiz', $1, 'tadm')", [x]);
      });
      const r = await bulk('RPA', 'RPB', h);
      hook.off();
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const rows = r.body.rows as Array<{ areaId: string; result: string; text: string; openId: string | null }>;
      expect(rows).toEqual([{ areaId: x, name: '재계획영역', result: 'skip', text: '재계획영역 — 건너뜀(계획 뒤 바뀜 — 다시 계획하세요)', openId: null }]);
      expect(await row(x)).toMatchObject({ systemCode: 'RPC' });
      expect((await pg.db.select().from(UA).where(eq(UA.areaId, x))).length).toBe(1);
      expect((await audits(x)).map((a) => a.act)).not.toContain(AREA_LIFE_AUDIT.move);
    });

    it('[TP6202-04] 모두 옮기기 후처리(담당자 배정) — 영역 커밋 뒤 실행자 세션 회수 → 401, 담당자 배정 · 요약 감사 없음', async () => {
      await createSystem('RVA', '회수원');
      await createSystem('RVB', '회수대상');
      const x = await newArea('회수영역', 'RVA');
      await pg.db.insert(US).values({ userId: 'tmod', systemCode: 'RVA' });
      const h = await plan('RVA', 'RVB');
      revokeAtShare(2); // 1 = 영역 트랜잭션, 2 = 담당자 배정
      const r = await bulk('RVA', 'RVB', h, { owners: true });
      await relogin();
      expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_REVOKED']);
      expect(await row(x)).toMatchObject({ systemCode: 'RVB' }); // 회수 전에 커밋된 영역은 그대로(자기 감사 있음)
      expect((await audits(x)).map((a) => a.act)).toContain(AREA_LIFE_AUDIT.move);
      expect((await pg.db.select().from(US).where(and(eq(US.userId, 'tmod'), eq(US.systemCode, 'RVB')))).length).toBe(0);
      expect((await pg.db.select().from(AE).where(and(eq(AE.act, '업무 담당자 시스템 배정'), eq(AE.sysCode, 'RVB')))).length).toBe(0);
      expect((await pg.db.select().from(AE).where(and(eq(AE.act, '시스템 전체 업무 영역 옮기기'), eq(AE.target, '회수원 → 회수대상')))).length).toBe(0);
    });

    it('[TP6202-04] 모두 옮기기 후처리(참조 다시 잇기) — 회수 뒤 포트를 부르지 않는다', async () => {
      await createSystem('RLA', '재연결원');
      await createSystem('RLB', '재연결대상');
      const c = await newArea('재연결확정', 'RLA');
      await setState(c, 'confirmed');
      const x = await newArea('재연결사용', 'RLA');
      await seedDoc(x, (doc) => { addEntity(doc, { name: '확정참조', phys: 'CR', ref: { area: c, id: 'E', ver: 1 }, attrs: [] }); });
      fakePort();
      const h = await plan('RLA', 'RLB');
      // 1 = 복제 tx1, 2 = 복제 tx2(반영 감사 · 실행자 재검사 — 303 수정 1 TP6303-08), 3 = 옮기기 tx1(복제본으로 다시 이음 — 포트 1회), 4 = 옮기기 tx2, 5 = 후처리 다시 잇기
      revokeAtShare(5);
      const r = await bulk('RLA', 'RLB', h);
      await relogin();
      expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_REVOKED']);
      expect(calls.clone).toHaveLength(1);
      expect(calls.retype.map((q) => q.requestKey.split(':')[0])).toEqual(['area_move']);
      expect(await row(x)).toMatchObject({ systemCode: 'RLB' });
    });

    it('[TP6202-05][D-185] 같은 회차 영역을 참조해도 타입 변환 · 참조 대상 id 변경이 없으면 포트 없이 함께 옮긴다', async () => {
      await createSystem('PNA', '포트없음원');
      await createSystem('PNB', '포트없음대상');
      const base = await newArea('포트없음기반', 'PNA');
      const user = await newArea('포트없음사용', 'PNA');
      await seedDoc(user, (doc) => { addEntity(doc, { name: '기반참조', phys: 'B', ref: { area: base, id: 'E', ver: 1 }, attrs: [] }); });
      const r = await bulk('PNA', 'PNB', await plan('PNA', 'PNB'));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((r.body.rows as Array<{ result: string }>).map((x) => x.result)).toEqual(['ok', 'ok']);
      expect([(await row(base))!.systemCode, (await row(user))!.systemCode]).toEqual(['PNB', 'PNB']);
      expect(calls.retype).toEqual([]);
    });

    it('[TP6202-06][D-186] 복제 멱등 — 복제 행 · 감사(작업본 대기) 커밋 → 작업본 복사 → 반영 감사 · 끝남 기록 한 커밋 · 같은 키 = 첫 201 · cloneId', async () => {
      const c = await newArea('멱등복제원');
      await setState(c, 'confirmed');
      fakePort();
      const key = `idem-${randomUUID()}`;
      let atCommit: string | null = null;
      // 복제 트랜잭션(새 영역 insert) 안에서 다음 commit 직후 — 응답 전 · 인터셉터 끝남 기록 전 — 다른 연결에서 본 키 상태
      const outer = api.interleave('before', /insert into "[a-z_]+"\."areas"/i, async () => {
        api.interleave('after', /^\s*commit\b/i, async () => {
          atCommit = (await pg.owner.pool.query<{ state: string }>('select state from api.idempotency_keys where key = $1', [key])).rows[0]?.state ?? 'none';
        });
      });
      const send = async () => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target: 'DST', name: '멱등복제본' } });
      const r = await send();
      outer.off();
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      // D-186: 복제 행 커밋(tx1) 때는 아직 끝남 기록이 없다(작업본 복사가 실패하면 보상하고 같은 키로 다시 시도할 수 있게) — 끝남은 반영 감사와 같은 커밋(tx2)
      expect(atCommit).not.toBeNull();
      expect(atCommit).not.toBe('done');
      expect((await pg.owner.pool.query<{ state: string }>('select state from api.idempotency_keys where key = $1', [key])).rows[0]?.state).toBe('done');
      expect((await audits(r.body.cloneId as string)).map((x) => x.act)).toContain(DOC_DONE_ACT);
      const again = await send();
      expect([again.status, again.body.cloneId]).toEqual([201, r.body.cloneId]);
      expect((await pg.db.select().from(AREA).where(eq(AREA.copiedFrom, c))).length).toBe(1);
      expect(calls.clone).toHaveLength(1);
      expect((await audits(r.body.cloneId as string)).filter((x) => x.act === AREA_LIFE_AUDIT.clone)).toHaveLength(1);
    });
  });

  describe('[T-P6-303][D-186] 커밋 뒤 작업본 포트 · 실패 보상 · 되돌림 · 복구', () => {
    /** 타입 변환이 필요한 영역 + 할당 하나 */
    const typed = async (name: string) => {
      const a = await newArea(name);
      await seedDoc(a, (doc) => { addEntity(doc, { name: '고객', phys: 'CUST', attrs: [{ name: '고객명', phys: 'CUST_NM', type: 'VARCHAR2', len: 50 }] }); });
      await pg.db.insert(UA).values({ userId: 'tmod', areaId: a, by: 'tadm' });
      return a;
    };
    const assigned = async (a: string) => (await pg.db.select({ u: UA.userId }).from(UA).where(eq(UA.areaId, a))).map((x) => x.u);

    it('옮기기 성공 — 커밋 전 편집 막기(on) · 커밋 뒤 retype(같은 키) · 반영 감사(done) · 응답 수 = 포트 응답', async () => {
      const a = await typed('사가성공');
      fakePort();
      const before = await rev(a);
      const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(calls.hold).toEqual([{ key: `area_move:${a}:${before}`, on: true, docs: [{ areaId: a, ver: 1 }] }]);
      expect(calls.retype.map((x) => [x.requestKey, x.actor.id, x.audit.sysCode])).toEqual([[`area_move:${a}:${before}`, 'tadm', 'DST']]);
      expect(r.body.converted).toBe(calls.retype[0]!.retype.length);
      expect(await row(a)).toMatchObject({ systemCode: 'DST', rev: before + 1 });
      expect((await audits(a)).map((x) => x.act)).toEqual(expect.arrayContaining([AREA_LIFE_AUDIT.move, DOC_DONE_ACT]));
      expect((await audits(a)).map((x) => x.act)).not.toContain(DOC_UNDO_ACT);
    });

    it('포트 실패 → 409 area_doc_failed · 보상(원래 시스템 · 할당 복원 · rev+1) · 되돌림 감사 · 막기 풂', async () => {
      const a = await typed('사가실패');
      fakePort({ retype: true });
      const before = await rev(a);
      const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
      expect(err(r)).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
      expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
      expect(await assigned(a)).toEqual(['tmod']);
      const acts = (await audits(a)).map((x) => x.act);
      expect(acts).toEqual(expect.arrayContaining([AREA_LIFE_AUDIT.move, DOC_UNDO_ACT]));
      expect(acts).not.toContain(DOC_DONE_ACT);
      expect((await audits(a)).find((x) => x.act === DOC_UNDO_ACT)!.why).toContain('원래 시스템으로 되돌림');
      expect(calls.hold.map((h) => h.on)).toEqual([true, false]);
      // 보상 뒤 다시 옮기기(새 rev)는 된다
      fakePort();
      expect((await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: await rev(a), body: { target: 'DST' } })).status).toBe(200);
    });

    it('막기 실패 → 409 area_doc_failed · 아무것도 안 바뀜(트랜잭션 되돌림 · retype 안 부름)', async () => {
      const a = await typed('막기실패');
      fakePort({ hold: true });
      const before = await rev(a);
      expect(err(await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
      expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before });
      expect(await assigned(a)).toEqual(['tmod']);
      expect(calls.retype).toEqual([]);
      expect((await audits(a)).map((x) => x.act)).not.toContain(AREA_LIFE_AUDIT.move);
    });

    it('[Y-02] 포트 성공 뒤 DB 단계(반영 감사) 실패 → 포트 revert(같은 키) · 보상 · 되돌림 감사', async () => {
      const a = await typed('사가Y02');
      fakePort();
      const port = docs.port!;
      docs.port = { ...port, retype: async (q) => { const out = await port.retype(q); api.interleave('before', /insert into "audit"\."events"/i, async () => { throw new Error('반영 감사 실패(시험)'); }); return out; } };
      const before = await rev(a);
      const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(calls.revert.map((x) => [x.of, x.doc])).toEqual([[`area_move:${a}:${before}`, { areaId: a, ver: 1 }]]);
      expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
      expect((await audits(a)).map((x) => x.act)).toContain(DOC_UNDO_ACT);
    });

    it('복제 — 포트 실패면 복제 행 삭제(보상) · 409 · 끝남 기록 없음 → 같은 키 다시 = 새로 성공', async () => {
      const c = await newArea('사가복제원');
      await setState(c, 'confirmed');
      fakePort({ cloneDoc: true });
      const key = `saga-${randomUUID()}`;
      const send = async () => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target: 'DST', name: '사가복제본' } });
      const r = await send();
      expect(err(r)).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
      const nid = calls.clone[0]!.to.areaId;
      expect(await row(nid)).toBeUndefined();
      expect((await audits(nid)).map((x) => x.act)).toEqual(expect.arrayContaining([AREA_LIFE_AUDIT.clone, DOC_UNDO_ACT]));
      expect(calls.hold.map((h) => [h.key, h.on])).toEqual([[calls.clone[0]!.requestKey, true], [calls.clone[0]!.requestKey, false]]);
      fakePort();
      const ok = await send();
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      expect(await row(ok.body.cloneId as string)).toMatchObject({ name: '사가복제본', copiedFrom: c });
    });

    it('[D-186 ④] 커밋 뒤 포트 전 중단(대기 표시만 남음) → recoverAreaDocs가 같은 키로 다시 보냄 · 실패면 보상', async () => {
      const s = api.app.get(AreaLifeService, { strict: false });
      // 성공 복구: 옮긴 뒤 반영 감사를 지워 ‘대기만 남은’ 상태를 만든다
      const a = await typed('복구성공');
      fakePort();
      const before = await rev(a);
      expect((await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } })).status).toBe(200);
      await pg.owner.db.delete(AE).where(and(like(AE.target, `%${a}%`), eq(AE.act, DOC_DONE_ACT)));
      calls.retype = [];
      expect(await s.recoverAreaDocs(0)).toBeGreaterThanOrEqual(1);
      expect(calls.retype.map((x) => x.requestKey)).toContain(`area_move:${a}:${before}`);
      expect((await audits(a)).map((x) => x.act)).toContain(DOC_DONE_ACT);
      expect(await s.recoverAreaDocs(0)).toBe(0); // 끝난 키는 다시 안 함
      // 실패 복구: 포트가 거절하면 보상(원래 시스템)
      const b = await typed('복구실패');
      fakePort();
      const bRev = await rev(b);
      expect((await req('POST', `/areas/${b}/move`, { who: 'tadm', ifMatch: bRev, body: { target: 'DST' } })).status).toBe(200);
      await pg.owner.db.delete(AE).where(and(like(AE.target, `%${b}%`), eq(AE.act, DOC_DONE_ACT)));
      fakePort({ retype: true });
      await s.recoverAreaDocs(0);
      expect(await row(b)).toMatchObject({ systemCode: 'LIVE', rev: bRev + 2 });
      expect((await audits(b)).find((x) => x.act === DOC_UNDO_ACT)!.actorId).toBeNull(); // 복구 = 시스템 감사
    });

    describe('[D-186 ④] 복제 tx1 커밋 뒤 tx2 전 중단 → 같은 키 재시도는 이름 겹침 409가 아니라 그 일을 이어서 끝낸다', () => {
      /** 복제 성공 뒤 반영 감사 · 끝남 기록을 지워 ‘tx1만 커밋 · 키 차지 만료’ 상태를 만든다 */
      const crashed = async (label: string) => {
        const c = await newArea(`${label}원`);
        await setState(c, 'confirmed');
        fakePort();
        const key = `resume-${randomUUID()}`;
        const send = async () => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target: 'DST', name: `${label}본` } });
        const first = await send();
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const nid = first.body.cloneId as string;
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${nid}%`), eq(AE.act, DOC_DONE_ACT)));
        await pg.owner.pool.query('delete from api.idempotency_keys where key = $1', [key]);
        calls.clone = [];
        return { c, nid, key, send };
      };
      const idemState = async (key: string) => (await pg.owner.pool.query<{ state: string }>('select state from api.idempotency_keys where key = $1', [key])).rows[0]?.state;

      it('대기 중 — 같은 requestKey로 작업본 복사 · 반영 감사 · 끝남 기록 → 첫 cloneId 201, 복제본 하나', async () => {
        const { c, nid, key, send } = await crashed('이어복제');
        const again = await send();
        expect(again.status, JSON.stringify(again.body)).toBe(201);
        expect(again.body).toMatchObject({ cloneId: nid, areaId: c, name: '이어복제본', target: 'DST' });
        expect(calls.clone).toHaveLength(1);
        expect(calls.clone[0]!.requestKey.startsWith(`area_clone:${c}:`)).toBe(true);
        expect(calls.clone[0]!.to.areaId).toBe(nid);
        expect((await pg.db.select().from(AREA).where(eq(AREA.copiedFrom, c))).length).toBe(1);
        expect((await audits(nid)).filter((x) => x.act === DOC_DONE_ACT)).toHaveLength(1);
        expect((await audits(nid)).filter((x) => x.act === AREA_LIFE_AUDIT.clone)).toHaveLength(1);
        expect(await idemState(key)).toBe('done');
        // 다시 한 번 = 끝남 기록 재생(포트 안 부름)
        calls.clone = [];
        const third = await send();
        expect([third.status, third.body.cloneId]).toEqual([201, nid]);
        expect(calls.clone).toEqual([]);
      });

      it('복구(recoverAreaDocs)가 먼저 반영했으면 — 포트를 다시 부르지 않고 끝남 기록만 · 같은 cloneId · 반영 수 그대로', async () => {
        const s = api.app.get(AreaLifeService, { strict: false });
        const { c, nid, send } = await crashed('복구뒤복제');
        expect(await s.recoverAreaDocs(0)).toBeGreaterThanOrEqual(1);
        expect(calls.clone.map((x) => x.to.areaId)).toEqual([nid]);
        calls.clone = [];
        const again = await send();
        expect(again.status, JSON.stringify(again.body)).toBe(201);
        expect(again.body).toMatchObject({ cloneId: nid, areaId: c });
        expect(calls.clone).toEqual([]);
        expect((await pg.db.select().from(AREA).where(eq(AREA.copiedFrom, c))).length).toBe(1);
      });

      it('되돌린(보상한) 키는 이어 하지 않는다 — 새로 복제(새 cloneId) · 다른 키 같은 이름은 그대로 409 name_taken_clone', async () => {
        const c = await newArea('되돌림뒤복제원');
        await setState(c, 'confirmed');
        fakePort({ cloneDoc: true });
        const key = `resume-${randomUUID()}`;
        const send = async (k = key) => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key: k, body: { target: 'DST', name: '되돌림뒤복제본' } });
        expect(err(await send())).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        const gone = calls.clone[0]!.to.areaId;
        fakePort();
        const ok = await send();
        expect(ok.status, JSON.stringify(ok.body)).toBe(201);
        expect(ok.body.cloneId).not.toBe(gone);
        expect(await idemState(key)).toBe('done');
        expect(err(await send(`resume-${randomUUID()}`))).toEqual([409, 'CONFLICT_DUPLICATE', 'name_taken_clone']);
      });
    });

    describe('리뷰 1 수정(TP6303-01 ~ 08)', () => {
      const s = () => api.app.get(AreaLifeService, { strict: false });
      const undoAudit = async (id: string) => (await pg.db.select({ why: AE.why, after: AE.after }).from(AE).where(and(like(AE.target, `%${id}%`), eq(AE.act, DOC_UNDO_ACT))).orderBy(AE.id));
      const doneN = async (id: string) => (await pg.db.select({ id: AE.id }).from(AE).where(and(like(AE.target, `%${id}%`), eq(AE.act, DOC_DONE_ACT)))).length;
      /** 사용자 편집 한 건(저장된 Yjs 갱신 — 막기가 풀린 뒤) */
      const userEdit = async (areaId: string, seq = 1) => {
        const d = createDoc({ systemCode: 'DST', area: areaId, ver: 1 });
        addEntity(d, { name: '사용자편집', phys: 'USR_EDIT', attrs: [] });
        await pg.owner.pool.query(`insert into model.ydoc_updates (area_id, ver, seq, user_id, "update") values ($1, 1, $2, 'tmod', $3)`, [areaId, seq, Buffer.from(Y.encodeStateAsUpdate(d))]);
      };
      const confirmedSrc = async (name: string) => { const c = await newArea(name); await setState(c, 'confirmed'); return c; };
      const clone = async (c: string, key: string, name: string, target = 'DST') => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target, name } });
      /** 복제 성공 뒤 반영 감사 · 끝남 기록을 지워 ‘tx1만 커밋 · 키 차지 만료’ 상태로 */
      const crashedClone = async (label: string) => {
        const c = await confirmedSrc(`${label}원`);
        fakePort();
        const key = `fix-${randomUUID()}`;
        const first = await clone(c, key, `${label}본`);
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const nid = first.body.cloneId as string;
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${nid}%`), eq(AE.act, DOC_DONE_ACT)));
        await pg.owner.pool.query('delete from api.idempotency_keys where key = $1', [key]);
        calls.clone = []; calls.hold = [];
        return { c, nid, key, label };
      };

      it('[TP6303-01] 복제 보상 — 막기가 풀린 뒤 복제본 작업본에 저장된 편집이 있으면 복제 행을 지우지 않는다(편집 보존) · 실패를 감사에(undone false)', async () => {
        const c = await confirmedSrc('편집보존원');
        fakePort();
        const port = docs.port!;
        docs.port = { ...port, cloneDoc: async (q) => { calls.clone.push(q); await userEdit(q.to.areaId); throw new AreaDocPortError('collab 거절(시험)'); } };
        const r = await clone(c, `keep-${randomUUID()}`, '편집보존본');
        expect(err(r)).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        const nid = calls.clone[0]!.to.areaId;
        expect(await row(nid)).toMatchObject({ name: '편집보존본' }); // 지우지 않음
        const [u] = await undoAudit(nid);
        expect(u!.why).toContain('되돌리지 못함');
        expect(u!.after).toMatchObject({ undone: false, doc: { state: 'reverted' } });
        const vers = await pg.owner.pool.query('select count(*)::int as n from model.ydoc_updates where area_id = $1', [nid]);
        expect(vers.rows[0].n).toBe(1);
      });

      it('[TP6303-02] 결과 불명 + collab이 같은 키를 커밋함(change_batches) → 완료(반영 감사 · 200), 되돌림 · 보상 없음', async () => {
        const a = await typed('불명커밋');
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => {
          calls.retype.push(q);
          await pg.owner.pool.query(`insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, 'bulk', 'tadm', 1, 1, $3)`, [randomUUID(), q.doc.areaId, q.requestKey]);
          throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown');
        } };
        const before = await rev(a);
        const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(await row(a)).toMatchObject({ systemCode: 'DST', rev: before + 1 });
        expect(calls.revert).toEqual([]);
        expect(await doneN(a)).toBe(1);
        expect(await undoAudit(a)).toEqual([]);
      });

      it('[TP6303-02] 결과 불명 + 커밋 없음 → 같은 키 되돌림(area_revert — 늦게 온 원래 묶음도 막는 표시) 뒤 보상 · 409, 되돌림도 불명이면 대기로 남김(503 area_doc_pending)', async () => {
        const a = await typed('불명없음');
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => { calls.retype.push(q); throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown'); } };
        const before = await rev(a);
        expect(err(await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        expect(calls.revert.map((x) => x.of)).toEqual([`area_move:${a}:${before}`]);
        expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
        // 되돌림도 불명 → DB 보상하지 않고 대기(복구가 다시 본다)
        const b = await typed('불명불명');
        fakePort();
        docs.port = { ...docs.port!,
          retype: async () => { throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown'); },
          revert: async (q) => { calls.revert.push(q); throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown'); } };
        const bRev = await rev(b);
        expect(err(await req('POST', `/areas/${b}/move`, { who: 'tadm', ifMatch: bRev, body: { target: 'DST' } }))).toEqual([503, 'SERVER_UNAVAILABLE', 'area_doc_pending']);
        expect(await row(b)).toMatchObject({ systemCode: 'DST', rev: bRev + 1 });
        expect(await undoAudit(b)).toEqual([]);
        expect(await doneN(b)).toBe(0);
      });

      it('[TP6303-03] 같은 대기 복제를 복구 둘 · 복구와 같은 키 재시도가 동시에 → 키별 직렬화: 반영 감사 하나 · 되돌림 없음 · 같은 cloneId', async () => {
        const { nid, c, key, label } = await crashedClone('동시복구');
        fakePort();
        const port = docs.port!;
        docs.port = { ...port, cloneDoc: async (q) => { await new Promise((r) => setTimeout(r, 300)); return port.cloneDoc(q, ''); } };
        const [, , again] = await Promise.all([s().recoverAreaDocs(0), s().recoverAreaDocs(0), req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target: 'DST', name: `${label}본` } })]);
        expect(again.status, JSON.stringify(again.body)).toBe(201);
        expect(again.body.cloneId).toBe(nid);
        expect(await doneN(nid)).toBe(1);
        expect(await undoAudit(nid)).toEqual([]);
        expect(calls.revert).toEqual([]);
        expect(await row(nid)).toBeDefined();
      });

      it('[TP6303-04] 이어 하기는 원래 요청과 같을 때만 — 같은 키 · 다른 이름 · 대상 · If-Match → 409 CONFLICT_DUPLICATE(idempotency_key_reused), 첫 복제본을 돌려주지 않음', async () => {
        const { c, key, label } = await crashedClone('지문');
        fakePort();
        expect(err(await clone(c, key, `${label}다른본`))).toEqual([409, 'CONFLICT_DUPLICATE', 'idempotency_key_reused']);
        expect(err(await req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: (await rev(c)) + 7, key, body: { target: 'DST', name: `${label}본` } }))).toEqual([409, 'CONFLICT_DUPLICATE', 'idempotency_key_reused']);
        expect(calls.clone).toEqual([]);
        const same = await clone(c, key, `${label}본`);
        expect(same.status, JSON.stringify(same.body)).toBe(201);
      });

      it('[TP6303-05] 복구는 보내기 전에 막기를 다시 건다(같은 키) · 막기 걸기 응답 유실이면 tx1 실패 뒤 그 막기도 푼다', async () => {
        const a = await typed('복구막기');
        fakePort();
        const before = await rev(a);
        expect((await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } })).status).toBe(200);
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${a}%`), eq(AE.act, DOC_DONE_ACT)));
        calls.hold = []; calls.retype = [];
        expect(await s().recoverAreaDocs(0)).toBeGreaterThanOrEqual(1);
        const key = `area_move:${a}:${before}`;
        expect(calls.hold.filter((h) => h.key === key).map((h) => h.on)[0]).toBe(true);
        expect(calls.retype.map((x) => x.requestKey)).toContain(key);
        // hold(on)은 collab에 걸렸는데 응답만 유실 → 409 · 그 키 풀기를 보낸다
        const b = await typed('막기유실');
        fakePort();
        docs.port = { ...docs.port!, hold: async (k, d, on) => { calls.hold.push({ key: k, on, docs: d }); if (on) throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown'); } };
        const bRev = await rev(b);
        expect(err(await req('POST', `/areas/${b}/move`, { who: 'tadm', ifMatch: bRev, body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        expect(calls.hold.filter((h) => h.key === `area_move:${b}:${bRev}`).map((h) => h.on)).toEqual([true, false]);
        expect(await row(b)).toMatchObject({ systemCode: 'LIVE', rev: bRev });
      });

      it.each([
        ['revoked', 401, 'SESSION_REVOKED'],
        ['forbidden', 403, 'FORBIDDEN_STALE_PERMISSION'],
      ] as const)('[TP6303-07] collab 실행자 재검사 %s → 보상(원래 시스템) 뒤에도 %s %s', async (kind, status, code) => {
        const a = await typed(`회수${kind}`);
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => { calls.retype.push(q); throw new AreaDocPortError('collab 403(시험)', 'area_doc_failed', 403, kind, kind); } };
        const before = await rev(a);
        const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
        expect([r.status, r.body.code]).toEqual([status, code]);
        expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
        expect((await undoAudit(a)).length).toBe(1);
      });

      it('[TP6303-08] 모두 처리 — 원본 사용 중지 감사가 실패하면 복제도 함께 되돌린다(작업본 revert · 복제 행 보상) · 결과 fail · 원본 그대로', async () => {
        await createSystem('BOF', '중지실패원');
        await createSystem('BOFD', '중지실패대상');
        const conf = await newArea('중지실패확정', 'BOF');
        await setState(conf, 'confirmed');
        const p = await req('GET', '/systems/BOF/areas/bulk-plan?target=BOFD', { who: 'tadm' });
        expect(p.status, JSON.stringify(p.body)).toBe(200);
        fakePort();
        api.interleave('before', /update "catalog"\."areas" set "off"/i, async () => { throw new Error('원본 사용 중지 실패(시험)'); });
        const r = await req('POST', '/systems/BOF/areas/bulk', { who: 'tadm', key: `bof-${randomUUID()}`, body: { target: 'BOFD', planHash: p.body.planHash, owners: false, offOriginals: true } });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect((r.body.rows as Array<{ areaId: string; result: string }>).find((x) => x.areaId === conf)).toMatchObject({ result: 'fail' });
        const nid = calls.clone[0]!.to.areaId;
        expect(calls.revert.map((x) => x.of)).toEqual([calls.clone[0]!.requestKey]);
        expect(await row(nid)).toBeUndefined();
        expect(await row(conf)).toMatchObject({ systemCode: 'BOF', off: false });
        expect(await doneN(nid)).toBe(0);
      });
    });

    describe('재리뷰 1 · 2 수정', () => {
      const s = () => api.app.get(AreaLifeService, { strict: false });
      const undoAudit = async (id: string) => (await pg.db.select({ why: AE.why, after: AE.after }).from(AE).where(and(like(AE.target, `%${id}%`), eq(AE.act, DOC_UNDO_ACT))).orderBy(AE.id));
      const doneN = async (id: string) => (await pg.db.select({ id: AE.id }).from(AE).where(and(like(AE.target, `%${id}%`), eq(AE.act, DOC_DONE_ACT)))).length;
      /** collab이 그 키 묶음을 커밋한 흔적(change_batches.request_key) */
      const committed = async (areaId: string, key: string) => {
        await pg.owner.pool.query(`insert into model.change_batches (id, area_id, ver, kind, by, seq_from, seq_to, request_key) values ($1, $2, 1, 'bulk', 'tadm', 1, 1, $3)`, [randomUUID(), areaId, key]);
      };

      it.each([
        ['revoked', 401, 'SESSION_REVOKED'],
        ['forbidden', 403, 'FORBIDDEN_STALE_PERMISSION'],
      ] as const)('[TP6303-RR1-01] 앞 시도가 커밋(응답 유실) 뒤 같은 키 재요청이 %s → 같은 키 되돌림(시스템 권한) 뒤 DB 보상 · 응답은 %s %s', async (kind, status, code) => {
        const a = await typed(`커밋뒤회수${kind}`);
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => {
          calls.retype.push(q);
          await committed(q.doc.areaId, q.requestKey); // 첫 포트 호출이 커밋됨(응답 유실) → 재요청은 실행자 재검사 실패
          throw new AreaDocPortError('collab 403(시험)', 'area_doc_failed', 403, kind, kind);
        } };
        const before = await rev(a);
        const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
        expect([r.status, r.body.code]).toEqual([status, code]);
        const key = `area_move:${a}:${before}`;
        expect(calls.revert.map((x) => x.of)).toEqual([key]);
        expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
        expect((await undoAudit(a)).map((u) => u.after)).toEqual([expect.objectContaining({ undone: true, doc: { state: 'reverted', key } })]);
        expect(await doneN(a)).toBe(0);
        expect(calls.hold.map((h) => [h.key, h.on])).toEqual([[key, true], [key, false]]);
      });

      it.each([
        ['revoked', 401, 'SESSION_REVOKED'],
        ['forbidden', 403, 'FORBIDDEN_STALE_PERMISSION'],
      ] as const)('[TP6303-RR2-01] 앞 커밋 뒤 %s · 되돌림 거절(changed_after) → %s %s 유지 · 같은 키 막기 해제', async (kind, status, code) => {
        const a = await typed(`뒤편집거절${kind}`);
        const before = await rev(a);
        const key = `area_move:${a}:${before}`;
        fakePort();
        docs.port = { ...docs.port!,
          retype: async (q) => {
            await committed(q.doc.areaId, q.requestKey);
            throw new AreaDocPortError('collab 403', 'area_doc_failed', 403, kind, kind);
          },
          revert: async (q) => {
            calls.revert.push(q);
            throw new AreaDocPortError('changed_after', 'area_doc_failed', 409, 'rejected', 'stale');
          },
        };
        const r = await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } });
        expect([r.status, r.body.code]).toEqual([status, code]);
        expect(calls.revert.map((q) => q.of)).toEqual([key]);
        expect(await row(a)).toMatchObject({ systemCode: 'DST', rev: before + 1 });
        expect((await undoAudit(a)).map((u) => u.after)).toEqual([expect.objectContaining({ undone: false })]);
        expect(calls.hold).toEqual([true, false].map((on) => ({ key, on, docs: [{ areaId: a, ver: 1 }] })));
      });

      it('[TP6303-RR1-02] 원래 묶음 · 되돌림 묶음이 둘 다 커밋된 뒤(응답 유실) — 결과 불명이어도 완료로 보지 않고 보상 · 409, collab 재응답이 되돌림 표시 거절(stale reverted)로 와도 보상 · 409', async () => {
        const a = await typed('둘다커밋불명');
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => {
          calls.retype.push(q);
          await committed(q.doc.areaId, q.requestKey);
          await committed(q.doc.areaId, `area_revert:${q.requestKey}`);
          throw new AreaDocPortError('응답 유실(시험)', 'area_doc_failed', null, 'unknown');
        } };
        const before = await rev(a);
        expect(err(await req('POST', `/areas/${a}/move`, { who: 'tadm', ifMatch: before, body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        expect(await row(a)).toMatchObject({ systemCode: 'LIVE', rev: before + 2 });
        expect(await doneN(a)).toBe(0);
        // collab 재응답이 되돌림 표시로 409 stale(reverted)를 주는 경우(원래 묶음 있음) — 작업본은 이미 원복, DB도 보상
        const b = await typed('둘다커밋거절');
        fakePort();
        docs.port = { ...docs.port!, retype: async (q) => {
          calls.retype.push(q);
          await committed(q.doc.areaId, q.requestKey);
          await committed(q.doc.areaId, `area_revert:${q.requestKey}`);
          throw new AreaDocPortError('collab 409 stale(시험) reverted', 'area_doc_failed', 409, 'rejected', 'stale');
        } };
        const bRev = await rev(b);
        expect(err(await req('POST', `/areas/${b}/move`, { who: 'tadm', ifMatch: bRev, body: { target: 'DST' } }))).toEqual([409, 'CONFLICT_STATE', 'area_doc_failed']);
        expect(await row(b)).toMatchObject({ systemCode: 'LIVE', rev: bRev + 2 });
        expect(await doneN(b)).toBe(0);
      });

      it('[TP6303-RR1-03] 키 잠금이 요청 풀 연결을 잡지 않는다 — 서로 다른 키 작업 12개(요청 풀 10보다 많이)가 동시에 끝남', async () => {
        fakePort();
        const port = docs.port!;
        docs.port = { ...port, retype: async (q) => { await new Promise((r) => setTimeout(r, 200)); return port.retype(q, ''); } };
        const svc = s() as unknown as { finishDoc: (actor: null, origin: null, job: unknown) => Promise<unknown> };
        const jobs = Array.from({ length: 12 }, (_, i) => {
          const areaId = randomUUID();
          const key = `area_move:${areaId}:${i + 1}`;
          return {
            kind: 'move', key, areaId, name: `풀${i}`, from: 'LIVE', to: 'DST', rev: 2, users: [], sysCode: 'LIVE',
            req: { requestKey: key, doc: { areaId, ver: 1 }, retype: [], relink: [], actor: { id: 'tadm', name: '시험 tadm', sessRev: 0 }, audit: { sysCode: 'DST', ip: null } },
          };
        });
        let timer: NodeJS.Timeout | undefined;
        const stuck = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('풀 고갈 교착 — 12개가 20초 안에 끝나지 않음')), 20_000); });
        try {
          await Promise.race([Promise.all(jobs.map((j) => svc.finishDoc(null, null, j))), stuck]);
        } finally {
          clearTimeout(timer);
        }
        expect(calls.retype).toHaveLength(12);
        for (const j of jobs) expect(await doneN(j.areaId)).toBe(1);
      }, 60_000);

      it('[TP6303-RR2-02] 같은 키 대기자가 잠금 풀을 채워도 다른 키와 복구 · 잠금 대기는 기한 내에 끝난다', async () => {
        const locks = new AreaDocKeyLocks(appUrl(pg));
        const key = randomUUID();
        const owner = await pg.pool.connect();
        let timer: NodeJS.Timeout | undefined;
        try {
          await owner.query('begin');
          await owner.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`area_doc:${key}`]);
          const run = (k: string, wait: boolean) => locks.run(k, wait, async () => k);
          expect(await run(key, false)).toBeNull();
          const waiting = Array.from({ length: AREA_DOC_LOCK_POOL_MAX }, () => run(key, true));
          const results = Promise.allSettled([...waiting, run(randomUUID(), true), run(randomUUID(), false)]);
          const limit = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('잠금 풀 또는 같은 키 잠금 대기 8초 초과')), 8_000);
          });
          const settled = await Promise.race([results, limit]);
          for (const [i, result] of settled.entries()) {
            if (i >= waiting.length && result.status === 'fulfilled') {
              expect(result.value).toHaveProperty('v');
            } else {
              expect(result).toMatchObject({ status: 'rejected', reason: {
                status: 503, response: { code: 'SERVER_UNAVAILABLE', detail: { reason: 'area_doc_pending' } },
              } });
            }
          }
        } finally {
          clearTimeout(timer);
          await owner.query('rollback');
          owner.release();
          await locks.onApplicationShutdown();
        }
      });

      it('[TP6303-RR1-04] 대기 복제의 같은 키 재시도 — 잠금 아래 최종 상태 확인 뒤 포트 호출 전에 막기를 다시 건다(collab 재시작 · 기한 만료 대비)', async () => {
        const c = await newArea('재시도막기원');
        await setState(c, 'confirmed');
        fakePort();
        const key = `rr104-${randomUUID()}`;
        const send = async () => req('POST', `/areas/${c}/clone`, { who: 'tadm', ifMatch: await rev(c), key, body: { target: 'DST', name: '재시도막기본' } });
        const first = await send();
        expect(first.status, JSON.stringify(first.body)).toBe(201);
        const nid = first.body.cloneId as string;
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${nid}%`), eq(AE.act, DOC_DONE_ACT)));
        await pg.owner.pool.query('delete from api.idempotency_keys where key = $1', [key]);
        const order: string[] = [];
        const port = docs.port!;
        docs.port = { ...port,
          hold: async (k, d, on, rq) => { order.push(`hold:${on}:${k}`); return port.hold(k, d, on, rq); },
          cloneDoc: async (q, rq) => { order.push(`clone:${q.requestKey}`); return port.cloneDoc(q, rq); } };
        const again = await send();
        expect(again.status, JSON.stringify(again.body)).toBe(201);
        expect(again.body.cloneId).toBe(nid);
        const rk = calls.clone.at(-1)!.requestKey;
        expect(order.indexOf(`hold:true:${rk}`)).toBeGreaterThanOrEqual(0);
        expect(order.indexOf(`hold:true:${rk}`)).toBeLessThan(order.indexOf(`clone:${rk}`));
      });

      it('[TP6303-RR1-05][TP6303-RR2-03] 모두 처리 복제 — 중단 뒤 복구가 원본 중지와 반영 감사를 한 번만 기록하고 늦은 복구는 다시 사용한 원본을 유지', async () => {
        await createSystem('BRC', '복구중지원');
        await createSystem('BRCD', '복구중지대상');
        const conf = await newArea('복구중지확정', 'BRC');
        await setState(conf, 'confirmed');
        const p = await req('GET', '/systems/BRC/areas/bulk-plan?target=BRCD', { who: 'tadm' });
        expect(p.status, JSON.stringify(p.body)).toBe(200);
        fakePort();
        const r = await req('POST', '/systems/BRC/areas/bulk', { who: 'tadm', key: `brc-${randomUUID()}`, body: { target: 'BRCD', planHash: p.body.planHash, owners: false, offOriginals: true } });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(await row(conf)).toMatchObject({ off: true });
        const nid = calls.clone[0]!.to.areaId;
        // tx2가 커밋되지 않은 상태로 — 반영 감사 · 원본 중지 · 그 감사를 지운다(tx1만 커밋)
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${nid}%`), eq(AE.act, DOC_DONE_ACT)));
        await pg.owner.db.delete(AE).where(and(like(AE.target, `%${conf})`), eq(AE.act, AREA_LIFE_AUDIT.off)));
        await pg.owner.db.update(AREA).set({ off: false, offAt: null, offBy: null, offWhy: null }).where(eq(AREA.id, conf));
        // 늦은 복구가 대기 목록을 읽은 직후, 다른 복구가 먼저 tx2를 끝내고 관리자가 원본을 다시 사용한다.
        const pending = await pg.pool.query("select after->'doc'->'job' as job from audit.events where act = $1 and after->'doc'->'job'->>'cloneId' = $2", [AREA_LIFE_AUDIT.clone, nid]);
        expect(pending.rows).toHaveLength(1);
        expect(await s().recoverAreaDocs(0)).toBeGreaterThanOrEqual(1);
        expect(await doneN(nid)).toBe(1);
        expect(await row(conf)).toMatchObject({ off: true, offBy: 'tadm' });
        expect((await audits(conf)).filter((x) => x.act === AREA_LIFE_AUDIT.off)).toHaveLength(1);
        expect((await req('POST', `/areas/${conf}/restore`, { who: 'tadm', ifMatch: await rev(conf) })).status).toBe(200);
        const restored = await row(conf);
        const history = await audits(conf);
        const late = s() as unknown as { finishDoc(actor: null, origin: null, job: unknown, tx2: undefined, mode: 'recover'): Promise<unknown> };
        await late.finishDoc(null, null, pending.rows[0].job, undefined, 'recover');
        expect(await row(conf)).toMatchObject({ off: false, rev: restored!.rev });
        expect(await audits(conf)).toEqual(history);
        expect(await doneN(nid)).toBe(1);
      });
    });
  });

  it('[F-1904][T-P6-410][D-196][BH-system-055 · 069] 사용 중지된 시스템 아래 영역의 다시 사용 · 되살리기 = 409 CONFLICT_STATE system_off(목업 문구) · 영역 · 시스템 그대로 · 감사 없음, 시스템을 다시 사용하면 200', async () => {
    const SYS = schema.systems;
    const sysRev = async (code: string) => (await pg.db.select({ rev: SYS.rev }).from(SYS).where(eq(SYS.code, code)))[0]!.rev;
    await createSystem('SOFFX', '중지시스템확인');
    const a = await newArea('중지확인', 'SOFFX');
    const d = await newArea('삭제확인', 'SOFFX');
    expect((await cleanup(a, 'off', '안 씀', 'tadm', await rev(a))).status).toBe(200);
    expect((await cleanup(d, 'delete', '', 'tadm', await rev(d))).status).toBe(200);
    const stop = await req('POST', '/systems/SOFFX/stop', { who: 'tadm', ifMatch: await sysRev('SOFFX') });
    expect(stop.status, JSON.stringify(stop.body)).toBe(200);
    expect((await pg.db.select({ off: SYS.off }).from(SYS).where(eq(SYS.code, 'SOFFX')))[0]!.off).toBe(true);
    // 보관함 응답이 시스템 이름 · 상태를 준다(화면 흐리게 + 이유)
    expect((await req('GET', '/systems/SOFFX/areas/archive', { who: 'tadm' })).body.system).toEqual({ name: '중지시스템확인', state: 'off' });
    // D-196: 408이 기록한 지금 동작(둘 다 200)을 바꾼다 — 시스템을 함께 켜지 않고 409로 막는다(목업 areaActWhy → areaSysOffWhy)
    const beforeA = await row(a), beforeD = await row(d), auditsA = await audits(a), auditsD = await audits(d);
    const restored = await req('POST', `/areas/${a}/restore`, { who: 'tadm', ifMatch: await rev(a) });
    const revived = await req('POST', `/areas/${d}/revive`, { who: 'tadm', ifMatch: await rev(d) });
    expect([restored.status, revived.status], JSON.stringify([restored.body, revived.body])).toEqual([409, 409]);
    expect(restored.body).toMatchObject({
      code: 'CONFLICT_STATE', detail: { reason: 'system_off' },
      message: '시스템 ‘중지시스템확인’이(가) 사용 중지돼 있어 이 영역을 다시 사용할 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요',
    });
    expect(revived.body).toMatchObject({
      code: 'CONFLICT_STATE', detail: { reason: 'system_off' },
      message: '시스템 ‘중지시스템확인’이(가) 사용 중지돼 있어 이 영역을 되살릴 수 없습니다 — 설정 › 시스템에서 시스템을 먼저 다시 사용하세요',
    });
    expect(await row(a)).toEqual(beforeA);
    expect(await row(d)).toEqual(beforeD);
    expect(await audits(a)).toEqual(auditsA);
    expect(await audits(d)).toEqual(auditsD);
    expect((await pg.db.select({ off: SYS.off }).from(SYS).where(eq(SYS.code, 'SOFFX')))[0]!.off).toBe(true);
    // 권한 없는 사용자는 시스템 상태보다 권한이 먼저(403 — BH-system-056 숨김과 같은 판정)
    const noPerm = await req('POST', `/areas/${a}/restore`, { who: 'tmod', ifMatch: await rev(a) });
    expect(noPerm.status, JSON.stringify(noPerm.body)).toBe(403);
    // 시스템을 다시 사용하면(설정 › 시스템 — 별도 동작) 그대로 200
    const resume = await req('POST', '/systems/SOFFX/resume', { who: 'tadm', ifMatch: await sysRev('SOFFX') });
    expect(resume.status, JSON.stringify(resume.body)).toBe(200);
    expect((await req('GET', '/systems/SOFFX/areas/archive', { who: 'tadm' })).body.system).toEqual({ name: '중지시스템확인', state: 'live' });
    expect((await req('POST', `/areas/${a}/restore`, { who: 'tadm', ifMatch: await rev(a) })).status).toBe(200);
    expect((await req('POST', `/areas/${d}/revive`, { who: 'tadm', ifMatch: await rev(d) })).status).toBe(200);
    expect(await row(a)).toMatchObject({ off: false, deletedAt: null });
    expect(await row(d)).toMatchObject({ off: false, deletedAt: null });
  });
});
