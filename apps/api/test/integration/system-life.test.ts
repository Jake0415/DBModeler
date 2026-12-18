import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { kstDate, type Role } from '@neodb/domain';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { ADMIN_REQUEST_EXPIRED_AUDIT_ACT, expireAdminRequests } from '../../../worker/src/jobs/expiry.js';

// T-P4-105b 통합 — 시스템 정리(사용 중지 · 다시 사용 · 삭제(30일 보관) · 되살리기 · 영구 삭제 · 자동 영구 삭제) · 코드 예약 · 시스템 컬럼(F-1428).
// 실제 DB(Testcontainers · 앱 계정 neodb_app). 권한(가드 403 · 실행 직전 재검사) · 경합(같은 시스템 동시 삭제 · rev) · 감사(같은 트랜잭션 · actor 없음 = 시스템)를 본다.
// 시각 앞당기기(보관 기간 만료)와 영역 사용 중지(area.manage는 W1 밖 — API 없음)만 DB를 직접 고친다.

const SYS = schema.systems, AREA = schema.areas, AE = schema.auditEvents, US = schema.userSystems, RSV = schema.reservedSystemCodes, PJ = schema.projects, UR = schema.userRoles;
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tadm2: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['LIVE'] },
  tmod: { roles: ['modeler'], systems: ['LIVE'] },
  town: { roles: ['owner'], systems: ['전체'] },
};

describe('통합: 시스템 정리 · 삭제 보관 · 코드 예약 · 시스템 컬럼(T-P4-105b)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && (url === '/systems' || url.endsWith('/areas'))) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const createSystem = async (code: string, name = `${code} 시스템`) => {
    const r = await req('POST', '/systems', { who: 'tadm', body: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { rev: number };
  };
  type Admin = { system: { code: string; rev: number; name: string }; state: string; purgeAt: string | null; deletedByName: string | null; areas: { live: string[]; total: number } };
  const adminOf = async (code: string): Promise<Admin | undefined> => {
    const r = await req('GET', '/system-admin/systems', { who: 'tadm' });
    expect(r.status).toBe(200);
    return (r.body.items as Admin[]).find((x) => x.system.code === code);
  };
  const rev = async (code: string) => (await adminOf(code))!.system.rev;
  const act = (code: string, what: string, who = 'tadm', ifMatch?: number, body?: unknown) => req('POST', `/systems/${code}/${what}`, { who, ifMatch, body });
  const audits = async (target: string) => pg.db.select({ act: AE.act, why: AE.why, actorId: AE.actorId, actorName: AE.actorName, sysCode: AE.sysCode }).from(AE).where(like(AE.target, `%${target}%`)).orderBy(AE.id);
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(US).values({ userId: id, systemCode });
    }
    for (const id of Object.keys(ACCOUNTS)) {
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    await createSystem('LIVE', '살아있음');
  }, 180_000);
  afterAll(async () => {
    await pg?.owner.db.execute(sql`drop table if exists public.t146_held_refs`);
    await api?.close();
    await pg?.stop();
  });

  it('[BH-settings-045][BH-settings-066] 설정 목록 — 사용 중지 · 삭제됨 포함 · 상태 · 영역 요약, settings 없으면 403', async () => {
    const a = await adminOf('LIVE');
    expect(a).toMatchObject({ state: 'active', purgeAt: null, deletedByName: null, areas: { live: [], total: 0 } });
    for (const who of ['tda', 'tmod']) {
      const r = await req('GET', '/system-admin/systems', { who });
      expect(r.status, who).toBe(403);
      expect(r.body.code).toBe('FORBIDDEN');
    }
    expect((await req('GET', '/system-admin/systems')).status).toBe(401);
  });

  it('[BH-settings-067][BH-settings-072][BH-settings-074][BH-settings-045] 사용 중지 — 사용 중인 영역이면 409 · 전부 사용 중지면 중지 · 상단 목록에서 빠짐 · 새 영역 막음 · 다시 사용', async () => {
    await createSystem('STOP', '중지할시스템');
    const ar = await req('POST', '/systems/STOP/areas', { who: 'tadm', body: { name: '영역가' } });
    expect(ar.status, JSON.stringify(ar.body)).toBe(201);
    let r = await act('STOP', 'stop', 'tadm', await rev('STOP'));
    expect(r.status).toBe(409);
    expect(reason(r)).toBe('areas_live');
    expect(r.body.message).toContain('업무 영역 1개(영역가)');
    expect((await adminOf('STOP'))!.areas).toEqual({ live: ['영역가'], total: 1 });
    expect(await audits('중지할시스템')).not.toContainEqual(expect.objectContaining({ act: '시스템 사용 중지' }));

    await pg.db.update(AREA).set({ off: true, offAt: new Date() }).where(eq(AREA.systemCode, 'STOP'));
    // 권한 없는 계정 · 낡은 rev
    expect((await act('STOP', 'stop', 'tda', await rev('STOP'))).status).toBe(403);
    const stale = await act('STOP', 'stop', 'tadm', (await rev('STOP')) - 1 || 99);
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('CONFLICT_STALE_REVISION');
    r = await act('STOP', 'stop', 'tadm', await rev('STOP'));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'off', areas: { live: [], total: 1 } });
    expect(await audits('중지할시스템')).toContainEqual(expect.objectContaining({ act: '시스템 사용 중지', actorId: 'tadm', sysCode: 'STOP' }));
    // 상단 시스템 목록(catalogListSystems)에서 빠지고, 상세 · 설정 목록에는 남는다
    const top = await req('GET', '/systems', { who: 'tadm' });
    expect((top.body.items as Array<{ code: string }>).map((x) => x.code)).not.toContain('STOP');
    expect((await req('GET', '/systems/STOP', { who: 'tadm' })).status).toBe(200);
    // 사용 중지한 시스템에는 새 영역을 만들 수 없다
    const na = await req('POST', '/systems/STOP/areas', { who: 'tadm', body: { name: '새영역' } });
    expect(na.status).toBe(404);
    expect(na.body.message).toContain('사용 중지한 시스템에는 업무 영역을 만들 수 없습니다');
    // 두 번 중지 → 409 state
    expect(reason(await act('STOP', 'stop', 'tadm', await rev('STOP')))).toBe('state');

    r = await act('STOP', 'resume', 'tadm', await rev('STOP'));
    expect(r.status).toBe(200);
    expect(r.body.state).toBe('active');
    expect(await audits('중지할시스템')).toContainEqual(expect.objectContaining({ act: '시스템 다시 사용', actorId: 'tadm' }));
    expect(((await req('GET', '/systems', { who: 'tadm' })).body.items as Array<{ code: string }>).map((x) => x.code)).toContain('STOP');
    expect(reason(await act('STOP', 'resume', 'tadm', await rev('STOP')))).toBe('state');
  });

  it('[BH-settings-073][BH-settings-144] 삭제(30일 보관) — 영역이 있으면 409 has_areas · 빈 시스템은 보관 · 예정일 = 오늘(KST) + 30일 · 감사', async () => {
    expect(reason(await act('STOP', 'delete', 'tadm', await rev('STOP')))).toBe('has_areas');
    await createSystem('DEL', '지울시스템');
    expect((await act('DEL', 'delete', 'tmod', await rev('DEL'))).status).toBe(403);
    const r = await act('DEL', 'delete', 'tadm', await rev('DEL'));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const want = kstDate(new Date(Date.now() + 30 * 864e5));
    expect(r.body).toMatchObject({ state: 'deleted', purgeAt: want, deletedByName: '시험 tadm' });
    expect(await audits('지울시스템')).toContainEqual(expect.objectContaining({ act: '시스템 삭제(30일 보관)', why: `업무 영역 없음 · ${want} 자동 영구 삭제` }));
    expect(((await req('GET', '/systems', { who: 'tadm' })).body.items as Array<{ code: string }>).map((x) => x.code)).not.toContain('DEL');
    expect((await req('GET', '/systems/DEL', { who: 'tadm' })).status).toBe(404);
  });

  it('[BH-settings-145] 되살리기 — 실행 직전 계정 재확인 · 같은 이름 409 · 보관 기간이 지나면 409 expired · 성공하면 감사 ‘삭제(30일 보관)에서 되살림’', async () => {
    // 실행 순간 Admin을 잃음(가드 뒤 재검사 — 세션은 그대로) → 403 · 바뀐 것 없음
    await pg.db.delete(UR).where(and(eq(UR.userId, 'tadm2'), eq(UR.role, 'admin')));
    const lost = await act('DEL', 'restore', 'tadm2', await rev('DEL'));
    expect(lost.status).toBe(403);
    await pg.db.insert(UR).values({ userId: 'tadm2', role: 'admin' });
    expect((await adminOf('DEL'))!.state).toBe('deleted');

    // 삭제한 사이 같은 이름의 시스템이 생김 → 409 field name
    await createSystem('SAME', '지울시스템');
    const dup = await act('DEL', 'restore', 'tadm', await rev('DEL'));
    expect(dup.status).toBe(409);
    expect(dup.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
    await pg.db.update(SYS).set({ name: '다른이름' }).where(eq(SYS.code, 'SAME'));

    // 보관 기간 지남(예정일 = 어제) → 409 expired
    const back = (await pg.db.select({ p: SYS.purgeAt }).from(SYS).where(eq(SYS.code, 'DEL')))[0]!.p;
    await pg.owner.db.update(SYS).set({ purgeAt: sql`now() - interval '2 days'` }).where(eq(SYS.code, 'DEL'));
    const exp = await act('DEL', 'restore', 'tadm', await rev('DEL'));
    expect(exp.status).toBe(409);
    expect(reason(exp)).toBe('expired');
    expect(exp.body.message).toMatch(/^보관 기간\(30일\)이 \d{4}-\d{2}-\d{2}에 끝나 되살릴 수 없습니다/);
    await pg.owner.db.update(SYS).set({ purgeAt: back }).where(eq(SYS.code, 'DEL'));

    const r = await act('DEL', 'restore', 'tadm', await rev('DEL'));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'active', purgeAt: null });
    expect(await audits('지울시스템')).toContainEqual(expect.objectContaining({ act: '시스템 되살리기', why: '삭제(30일 보관)에서 되살림' }));
    expect(reason(await act('DEL', 'restore', 'tadm', await rev('DEL')))).toBe('state');
  });

  it('[BH-settings-146][BH-settings-148][BH-settings-153] 영구 삭제 — 확인 칸 · 삭제 상태만 · 담당 배정 · 사업 대상 정리 · 코드 예약 · 감사, 같은 코드 등록 막음', async () => {
    await createSystem('GONE', '영구삭제');
    await pg.db.insert(US).values({ userId: 'tda', systemCode: 'GONE' });
    await pg.owner.db.insert(PJ).values({ id: 'PJ-T105B', name: '시험 사업', kind: 'out', dateFrom: '2026-01-01', dateTo: '2027-12-31', systems: ['GONE', 'LIVE'] });
    expect(reason(await act('GONE', 'purge', 'tadm', await rev('GONE'), { confirm: true }))).toBe('state');
    expect((await act('GONE', 'delete', 'tadm', await rev('GONE'))).status).toBe(200);
    const noConfirm = await act('GONE', 'purge', 'tadm', await rev('GONE'), { confirm: false });
    expect(noConfirm.status).toBe(400);
    expect(noConfirm.body).toMatchObject({ field: 'confirm', message: '되돌릴 수 없다는 것을 확인해 주세요' });
    expect((await act('GONE', 'purge', 'tda', await rev('GONE'), { confirm: true })).status).toBe(403);
    const r = await act('GONE', 'purge', 'tadm', await rev('GONE'), { confirm: true });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ code: 'GONE', name: '영구삭제', refs: { users: 1, projects: 1 } });
    expect(await pg.db.select().from(SYS).where(eq(SYS.code, 'GONE'))).toEqual([]);
    expect(await pg.db.select().from(US).where(eq(US.systemCode, 'GONE'))).toEqual([]);
    expect((await pg.db.select({ s: PJ.systems }).from(PJ).where(eq(PJ.id, 'PJ-T105B')))[0]!.s).toEqual(['LIVE']);
    expect(await pg.db.select({ c: RSV.code, n: RSV.name, by: RSV.purgedBy }).from(RSV)).toContainEqual({ c: 'GONE', n: '영구삭제', by: 'tadm' });
    expect(await audits('영구삭제')).toContainEqual(expect.objectContaining({ act: '시스템 영구 삭제', actorId: 'tadm', why: expect.stringContaining('담당 배정 1명 · 사업 대상 1건 정리 · 코드 GONE 예약') }));
    // 같은 코드로 다시 등록 → 409(영구 삭제한 시스템의 코드)
    const again = await req('POST', '/systems', { who: 'tadm', body: { code: 'GONE', name: '새시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'GONE' } });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'code', message: '영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다', detail: { reason: 'code_reserved' } });
  });

  it('[BH-settings-146] 영구 삭제 중 막히면(외래 키 — 가져오기 기록) 409 in_use · 아무것도 바꾸지 않음', async () => {
    await createSystem('HELD', '기록남음');
    await pg.db.insert(US).values({ userId: 'tda', systemCode: 'HELD' });
    expect((await act('HELD', 'delete', 'tadm', await rev('HELD'))).status).toBe(200);
    // 이 시스템을 가리키는 기록이 외래 키로 삭제를 막는다. 0047(F-385)부터 가져오기 묶음(intake.batches)은 외래 키가 아니라 영구 삭제를 막지 않으므로
    // (묶음은 원래 코드를 이력으로 남긴다) 시험 전용 표의 NO ACTION 외래 키로 같은 23503을 만든다 — 147(자동 영구 삭제도 막힘) · 150(예약 목록)까지 남긴다
    await pg.owner.db.execute(sql`create table if not exists public.t146_held_refs (system_code text not null references catalog.systems(code))`);
    await pg.owner.db.execute(sql`insert into public.t146_held_refs (system_code) values ('HELD')`);
    const r = await act('HELD', 'purge', 'tadm', await rev('HELD'), { confirm: true });
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(reason(r)).toBe('in_use');
    expect(r.body.message).toContain('영구 삭제하지 못했습니다');
    expect((await adminOf('HELD'))!.state).toBe('deleted');
    expect(await pg.db.select().from(US).where(eq(US.systemCode, 'HELD'))).toHaveLength(1);
    expect(await pg.db.select().from(RSV).where(eq(RSV.code, 'HELD'))).toEqual([]);
    expect(await audits('기록남음')).not.toContainEqual(expect.objectContaining({ act: '시스템 영구 삭제' }));
  });

  it('[BH-settings-147] 자동 영구 삭제 — 예정일이 지난 삭제 시스템만 · 누가 불러도(model.view) · 감사 actor 없음(‘시스템’) · 코드 예약', async () => {
    await createSystem('AUTO', '자동삭제');
    await createSystem('KEEP', '기간안');
    for (const c of ['AUTO', 'KEEP']) expect((await act(c, 'delete', 'tadm', await rev(c))).status).toBe(200);
    await pg.owner.db.update(SYS).set({ purgeAt: sql`now() - interval '2 days'` }).where(eq(SYS.code, 'AUTO'));
    // 오늘이 예정일이면 아직 아님(목업 purgeAt < 오늘)
    await pg.owner.db.update(SYS).set({ purgeAt: sql`now()` }).where(eq(SYS.code, 'KEEP'));
    const [a, b] = await Promise.all([req('POST', '/systems/purge-expired', { who: 'tmod' }), req('POST', '/systems/purge-expired', { who: 'tda' })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    // [TP4105b-01] settings 권한이 없는 호출자에게는 지운 시스템의 이름 · 코드 · 정리 건수를 알리지 않는다(PERMS model.view · D-123 ⑤ 존재 숨김)
    expect(a.body).toEqual({ purged: [] });
    expect(b.body).toEqual({ purged: [] });
    expect(a.raw + b.raw).not.toContain('자동삭제');
    expect(a.raw + b.raw).not.toContain('AUTO');
    expect(await pg.db.select().from(SYS).where(eq(SYS.code, 'AUTO'))).toEqual([]);
    expect((await adminOf('KEEP'))!.state).toBe('deleted');
    const au = await audits('자동삭제');
    expect(au.filter((x) => x.act === '시스템 자동 영구 삭제')).toHaveLength(1); // 둘이 동시에 불러도 한 번만
    expect(au).toContainEqual(expect.objectContaining({ act: '시스템 자동 영구 삭제', actorId: null, why: expect.stringContaining('삭제(30일 보관) 기간 만료') }));
    expect(await pg.db.select({ by: RSV.purgedBy }).from(RSV).where(eq(RSV.code, 'AUTO'))).toEqual([{ by: null }]);
    // 기록이 남아 막힌 시스템(HELD)은 건드리지 않는다
    await pg.owner.db.update(SYS).set({ purgeAt: sql`now() - interval '2 days'` }).where(eq(SYS.code, 'HELD'));
    expect((await req('POST', '/systems/purge-expired', { who: 'tda' })).body).toEqual({ purged: [] });
    expect((await adminOf('HELD'))!.state).toBe('deleted');
  });

  it('[BH-settings-150][BH-settings-151][BH-settings-152] 코드 예약 목록 · 풀기 — 남은 담당 배정이면 풀지 않음(예약 · 감사 그대로) · 풀면 감사 · 같은 코드 등록 가능', async () => {
    let l = await req('GET', '/system-codes/reserved', { who: 'tadm' });
    expect(l.status).toBe(200);
    expect((l.body.items as Array<{ code: string; name: string }>).map((x) => x.code)).toEqual(['AUTO', 'GONE']);
    expect((await req('GET', '/system-codes/reserved', { who: 'tda' })).status).toBe(403);
    expect((await req('DELETE', '/system-codes/reserved/GONE', { who: 'tda' })).status).toBe(403);
    expect((await req('DELETE', '/system-codes/reserved/NOPE', { who: 'tadm' })).status).toBe(404);
    // 그 코드를 가리키는 담당 배정 · 사업 대상 시스템이 남아 있음 → 409 refs
    await pg.db.insert(US).values({ userId: 'tmod', systemCode: 'GONE' });
    await pg.owner.db.update(PJ).set({ systems: ['LIVE', 'GONE'] }).where(eq(PJ.id, 'PJ-T105B'));
    const held = await req('DELETE', '/system-codes/reserved/GONE', { who: 'tadm' });
    expect(held.status).toBe(409);
    expect(held.body.detail).toEqual({ reason: 'refs', users: 1, projects: 1 });
    expect(await pg.db.select().from(RSV).where(eq(RSV.code, 'GONE'))).toHaveLength(1);
    expect(await audits('GONE')).not.toContainEqual(expect.objectContaining({ act: '시스템 코드 예약 해제' }));
    await pg.db.delete(US).where(eq(US.systemCode, 'GONE'));
    await pg.owner.db.update(PJ).set({ systems: ['LIVE'] }).where(eq(PJ.id, 'PJ-T105B'));
    const ok = await req('DELETE', '/system-codes/reserved/GONE', { who: 'tadm' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toEqual({ code: 'GONE' });
    expect(await audits('GONE')).toContainEqual(expect.objectContaining({ act: '시스템 코드 예약 해제', actorId: 'tadm', sysCode: 'GONE' }));
    l = await req('GET', '/system-codes/reserved', { who: 'tadm' });
    expect((l.body.items as Array<{ code: string }>).map((x) => x.code)).toEqual(['AUTO']);
    await createSystem('GONE', '새시스템');
  });

  it('[BH-settings-147][TP4105b-01] 자동 영구 삭제 응답 — Admin(settings)에게만 지운 시스템 세부(이름 · 코드 · 정리 건수)를 싣는다', async () => {
    await createSystem('ADMV', '관리자확인');
    expect((await act('ADMV', 'delete', 'tadm', await rev('ADMV'))).status).toBe(200);
    await pg.owner.db.update(SYS).set({ purgeAt: sql`now() - interval '2 days'` }).where(eq(SYS.code, 'ADMV'));
    const r = await req('POST', '/systems/purge-expired', { who: 'tadm' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ purged: [{ code: 'ADMV', name: '관리자확인', refs: { users: 0, projects: 0 } }] });
    await pg.owner.db.delete(RSV).where(eq(RSV.code, 'ADMV'));
  });

  it('[TP4105b-02] 코드 재사용 — 옛 시스템의 최종 승인 끄기 요청을 새 시스템 등록 뒤 확인하면 stale로 무효화 · 새 시스템은 그대로', async () => {
    const c0 = await createSystem('FMX', '옛최종');
    const p = await req('PATCH', '/systems/FMX', { who: 'tadm', ifMatch: c0.rev, body: { finalModel: false, why: '소규모' } });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const arId = (p.body.adminRequest as { id: string }).id;
    expect((await act('FMX', 'delete', 'tadm', await rev('FMX'))).status).toBe(200);
    const AR = schema.adminRequests;
    expect((await act('FMX', 'purge', 'tadm', await rev('FMX'), { confirm: true })).status).toBe(200);
    // TP4105b-R01 — 영구 삭제 트랜잭션 안에서 그 시스템 대상 대기 요청을 무효화한다(생성 시각 비교 없음 — 시계 차이 · 밀리초 절사와 무관)
    const [gone] = await pg.db.select({ st: AR.status, by: AR.decidedBy, at: AR.decidedAt, rev: AR.rev, no: AR.no, requester: AR.requester }).from(AR).where(eq(AR.id, arId));
    expect(gone).toMatchObject({ st: 'stale', by: null, rev: 2 });
    expect(gone!.at).not.toBeNull();
    const au = await pg.db.select({ act: AE.act, actorId: AE.actorId, why: AE.why }).from(AE).where(like(AE.why, `${gone!.no}%`)).orderBy(AE.id);
    expect(au.filter((x) => x.act === '관리 변경 적용 안 함 — 값이 바뀜')).toEqual([expect.objectContaining({ actorId: null, why: `${gone!.no} · 시스템 FMX 영구 삭제` })]);
    const nt = await pg.db.select({ title: schema.notifications.title }).from(schema.notifications).where(and(eq(schema.notifications.userId, gone!.requester), like(schema.notifications.title, `${gone!.no}%`)));
    expect(nt.map((x) => x.title)).toContain(`${gone!.no} 적용 안 함 — 값이 바뀜`);
    expect((await req('DELETE', '/system-codes/reserved/FMX', { who: 'tadm' })).status).toBe(200);
    await createSystem('FMX', '새최종');
    const ok = await req('POST', `/admin-requests/${arId}/confirm`, { who: 'town', ifMatch: 2 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(409);
    expect(ok.body.detail).toMatchObject({ status: 'stale' });
    expect((await req('GET', '/systems/FMX', { who: 'tadm' })).body).toMatchObject({ name: '새최종', finalModel: true });
    expect((await pg.db.select({ st: AR.status }).from(AR).where(eq(AR.id, arId)))[0]!.st).toBe('stale');
  });

  it('[TP4105b-R01] 정상 요청(삭제 없음) — 최종 승인 끄기 요청을 확인하면 적용된다 · 다른 시스템 영구 삭제는 이 요청을 건드리지 않는다', async () => {
    const c0 = await createSystem('FMOK', '정상최종');
    const p = await req('PATCH', '/systems/FMOK', { who: 'tadm', ifMatch: c0.rev, body: { finalModel: false, why: '소규모' } });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const arId = (p.body.adminRequest as { id: string }).id;
    await createSystem('FMDEL', '옆시스템');
    expect((await act('FMDEL', 'delete', 'tadm', await rev('FMDEL'))).status).toBe(200);
    expect((await act('FMDEL', 'purge', 'tadm', await rev('FMDEL'), { confirm: true })).status).toBe(200);
    expect((await pg.db.select({ st: schema.adminRequests.status }).from(schema.adminRequests).where(eq(schema.adminRequests.id, arId)))[0]!.st).toBe('wait');
    const ok = await req('POST', `/admin-requests/${arId}/confirm`, { who: 'town', ifMatch: 1 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ applied: true });
    expect((await req('GET', '/systems/FMOK', { who: 'tadm' })).body).toMatchObject({ name: '정상최종', finalModel: false });
  });

  // TP4105b-R201 — 영구 삭제(수동 · 자동) 때 대상 시스템의 대기 결재 정책 요청 경우표(지시서 수정 3 ①):
  // 기한 안 대기 → stale(감사 · 알림 1) · 기한 지난 대기(정기 작업 전) → 기존 expired 자동 취소와 같은 감사 · 알림 · 다른 시스템 대상 대기 → 그대로 · 이미 끝난 요청 → 그대로.
  // 뒤이어 정기 작업(worker expireAdminRequests)이 돌아도 같은 요청에 감사 · 알림이 두 번 나가지 않는다.
  for (const mode of ['manual', 'auto'] as const) {
    it(`[TP4105b-R201] 영구 삭제(${mode === 'manual' ? '수동' : '자동'}) — 기한 안 대기 stale · 기한 지난 대기 expired(자동 취소) · 다른 시스템 · 끝난 요청 그대로 · 정기 작업 뒤 중복 없음`, async () => {
      const AR = schema.adminRequests, NT = schema.notifications;
      const P = mode === 'manual' ? 'RM' : 'RA';
      const loosen = async (code: string): Promise<string> => {
        const v = (await req('GET', `/systems/${code}`, { who: 'tadm' })).body.rev as number;
        const p = await req('PATCH', `/systems/${code}`, { who: 'tadm', ifMatch: v, body: { finalModel: false, why: '소규모' } });
        expect(p.status, JSON.stringify(p.body)).toBe(200);
        return (p.body.adminRequest as { id: string }).id;
      };
      const row = async (id: string) => (await pg.db.select().from(AR).where(eq(AR.id, id)))[0]!;
      const auditsOf = async (no: string) => (await pg.db.select({ act: AE.act, actorId: AE.actorId, target: AE.target, why: AE.why }).from(AE)
        .where(sql`${AE.target} like ${`${no}%`} or ${AE.why} like ${`${no}%`}`).orderBy(AE.id));
      // 요청이 끝날 때 남는 감사(stale · expired) — 둘 중 하나만 한 번
      const endAct = (x: { act: string }) => x.act === '관리 변경 적용 안 함 — 값이 바뀜' || x.act === ADMIN_REQUEST_EXPIRED_AUDIT_ACT;
      const noticesOf = async (no: string, to: string) => (await pg.db.select({ title: NT.title }).from(NT).where(and(eq(NT.userId, to), like(NT.title, `${no}%`)))).map((x) => x.title);

      // 기한 안 대기(IN) · 끝난 요청 뒤 기한 지난 대기(DUE) · 다른 시스템 대상 대기(OTH)
      await createSystem(`${P}IN`, `${P}기한안`);
      const inId = await loosen(`${P}IN`);
      await createSystem(`${P}DUE`, `${P}기한지남`);
      const doneId = await loosen(`${P}DUE`);
      const w = await req('POST', `/admin-requests/${doneId}/withdraw`, { who: 'tadm', ifMatch: 1 });
      expect(w.body, JSON.stringify(w.body)).toMatchObject({ status: 'withdrawn' });
      const dueId = await loosen(`${P}DUE`);
      await pg.owner.db.update(AR).set({ createdAt: new Date(Date.now() - 8 * 86_400_000), until: new Date(Date.now() - 60_000) }).where(eq(AR.id, dueId));
      await createSystem(`${P}OTH`, `${P}옆시스템`);
      const othId = await loosen(`${P}OTH`);
      const [in0, due0, done0, oth0] = await Promise.all([row(inId), row(dueId), row(doneId), row(othId)]);
      const doneAudits0 = await auditsOf(done0.no), othAudits0 = await auditsOf(oth0.no);
      const doneNotices0 = await noticesOf(done0.no, done0.requester), othNotices0 = await noticesOf(oth0.no, oth0.requester);

      for (const c of [`${P}IN`, `${P}DUE`]) expect((await act(c, 'delete', 'tadm', await rev(c))).status).toBe(200);
      if (mode === 'manual') {
        for (const c of [`${P}IN`, `${P}DUE`]) expect((await act(c, 'purge', 'tadm', await rev(c), { confirm: true })).status).toBe(200);
      } else {
        await pg.owner.db.update(SYS).set({ purgeAt: sql`now() - interval '2 days'` }).where(sql`${SYS.code} in (${`${P}IN`}, ${`${P}DUE`})`);
        const r = await req('POST', '/systems/purge-expired', { who: 'tadm' });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect((r.body.purged as Array<{ code: string }>).map((x) => x.code)).toEqual(expect.arrayContaining([`${P}IN`, `${P}DUE`]));
      }

      // ① 기한 안 대기 → stale · 감사 1 · 신청자 알림 1
      const in1 = await row(inId);
      expect(in1).toMatchObject({ status: 'stale', decidedBy: null, rev: in0.rev + 1 });
      expect((await auditsOf(in0.no)).filter(endAct)).toEqual([
        expect.objectContaining({ act: '관리 변경 적용 안 함 — 값이 바뀜', actorId: null, why: `${in0.no} · 시스템 ${P}IN 영구 삭제` }),
      ]);
      expect(await noticesOf(in0.no, in0.requester)).toEqual(expect.arrayContaining([`${in0.no} 적용 안 함 — 값이 바뀜`]));
      expect((await noticesOf(in0.no, in0.requester)).filter((t) => t.includes('적용 안 함') || t.includes('자동 취소'))).toHaveLength(1);

      // ② 기한 지난 대기 → 기존 expired(자동 취소)와 같은 상태 · 감사 · 알림(stale 아님)
      const due1 = await row(dueId);
      expect(due1).toMatchObject({ status: 'expired', decidedBy: null, rev: due0.rev + 1 });
      const dueAudits = (await auditsOf(due0.no)).filter(endAct);
      expect(dueAudits).toEqual([expect.objectContaining({
        act: ADMIN_REQUEST_EXPIRED_AUDIT_ACT, actorId: null, target: `${due0.no} ${due0.title}`, why: `확인 기한(${due1.until.toISOString()})까지 확인되지 않음`,
      })]);
      const dueNotices = (await noticesOf(due0.no, due0.requester)).filter((t) => t.includes('적용 안 함') || t.includes('자동 취소'));
      expect(dueNotices).toEqual([`${due0.no} 자동 취소 — 확인 기한 지남`]);

      // ③ 다른 시스템 대상 대기 · ④ 이미 끝난 요청 → 그대로 · 새 감사 · 알림 없음
      expect(await row(othId)).toMatchObject({ status: 'wait', rev: oth0.rev, decidedAt: null });
      expect(await row(doneId)).toMatchObject({ status: 'withdrawn', rev: done0.rev, decidedBy: done0.decidedBy });
      expect(await auditsOf(oth0.no)).toEqual(othAudits0);
      expect(await auditsOf(done0.no)).toEqual(doneAudits0);
      expect(await noticesOf(oth0.no, oth0.requester)).toEqual(othNotices0);
      expect(await noticesOf(done0.no, done0.requester)).toEqual(doneNotices0);

      // 뒤이어 정기 작업 — 이미 끝난 요청이라 다시 남기지 않는다(감사 · 알림 각 1 그대로)
      const inAudits1 = (await auditsOf(in0.no)).filter(endAct);
      const inNotices1 = await noticesOf(in0.no, in0.requester);
      await expireAdminRequests(pg.db, new Date());
      expect((await row(dueId)).rev).toBe(due1.rev);
      expect((await auditsOf(due0.no)).filter(endAct)).toEqual(dueAudits);
      expect((await noticesOf(due0.no, due0.requester)).filter((t) => t.includes('적용 안 함') || t.includes('자동 취소'))).toEqual(dueNotices);
      expect((await row(inId)).rev).toBe(in1.rev);
      expect((await auditsOf(in0.no)).filter(endAct)).toHaveLength(1);
      expect((await auditsOf(in0.no)).filter(endAct), '정기 작업 뒤 stale 요청 감사 그대로').toEqual(inAudits1);
      // F-1476: stale 요청 신청자 알림 — 정기 작업 전후 목록이 같고(새 알림 없음) ‘적용 안 함’ 알림은 한 건뿐
      const inNotices2 = await noticesOf(in0.no, in0.requester);
      expect(inNotices2, '정기 작업 뒤 stale 요청 알림 그대로(중복 없음)').toEqual(inNotices1);
      expect(inNotices2.filter((t) => t.includes('적용 안 함') || t.includes('자동 취소')), 'stale 알림 한 건').toEqual([`${in0.no} 적용 안 함 — 값이 바뀜`]);
      expect(await row(othId)).toMatchObject({ status: 'wait', rev: oth0.rev });
    });
  }

  it('[BH-settings-144] 경합 — 같은 시스템을 두 Admin이 동시에 삭제하면 하나만 · 감사 한 건', async () => {
    await createSystem('RACE', '경합시스템');
    const v = await rev('RACE');
    const rs = await Promise.all([act('RACE', 'delete', 'tadm', v), act('RACE', 'delete', 'tadm2', v)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await audits('경합시스템')).filter((x) => x.act === '시스템 삭제(30일 보관)')).toHaveLength(1);
  });

  it('[F-033][D-002] 경합 — 두 탭이 같은 삭제 시스템을 동시에 [영구 삭제] · [되살리기] → 한 트랜잭션 + 행 잠금으로 하나만(200 · 409) · 상태 · 감사가 이긴 쪽과 맞음', async () => {
    for (let i = 0; i < 3; i++) {
      const code = `RV${i}`, name = `경합되살림${i}`;
      await createSystem(code, name);
      expect((await act(code, 'delete', 'tadm', await rev(code))).status).toBe(200);
      const v = await rev(code);
      const [p, r] = await Promise.all([act(code, 'purge', 'tadm', v, { confirm: true }), act(code, 'restore', 'tadm2', v)]);
      // 이긴 쪽 하나만 200. 진 쪽 — 되살리기가 먼저면 영구 삭제는 낡은 rev 409, 영구 삭제가 먼저면 되살리기는 409(상태) 또는 행이 없어 404
      expect([p.status, r.status].filter((s) => s === 200), JSON.stringify([p.body, r.body])).toHaveLength(1);
      expect(p.status === 200 ? [404, 409] : [409]).toContain(p.status === 200 ? r.status : p.status);
      const rows = await pg.db.select({ deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, code));
      const acts = (await audits(name)).map((x) => x.act);
      if (p.status === 200) {
        expect(rows).toEqual([]);
        expect(acts).toContain('시스템 영구 삭제');
        expect(acts).not.toContain('시스템 되살리기');
      } else {
        expect(rows).toEqual([{ deletedAt: null }]);
        expect(acts).toContain('시스템 되살리기');
        expect(acts).not.toContain('시스템 영구 삭제');
      }
    }
  });

  it('[BH-settings-050] 시스템 컬럼 — 누구나 읽기 · Admin만 저장(If-Match) · 바뀐 것 없으면 그대로 · 감사', async () => {
    const g = await req('GET', '/system-columns', { who: 'tmod' });
    expect(g.status).toBe(200);
    expect(g.body).toMatchObject({ hideInLogical: true, codeTableRegOnly: true, rev: 1 });
    expect((g.body.cols as Array<{ name: string }>).map((c) => c.name)).toEqual(['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID']);
    expect((await req('PUT', '/system-columns', { who: 'tda', ifMatch: 1, body: { hideInLogical: false } })).status).toBe(403);
    expect((await req('PUT', '/system-columns', { who: 'tadm', ifMatch: 1, body: { hideInLogical: 'no' } })).status).toBe(400);
    expect((await req('PUT', '/system-columns', { who: 'tadm', ifMatch: 1, body: { other: true } })).status).toBe(400);
    const same = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: 1, body: { hideInLogical: true } });
    expect(same.body).toMatchObject({ rev: 1 });
    const r = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: 1, body: { hideInLogical: false } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ hideInLogical: false, codeTableRegOnly: true, rev: 2 });
    expect(r.headers.etag).toBe('2');
    const st = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: 1, body: { codeTableRegOnly: false } });
    expect(st.body.code).toBe('CONFLICT_STALE_REVISION');
    const au = await audits('시스템 컬럼');
    expect(au).toEqual([expect.objectContaining({ act: '설정 변경 — 시스템 컬럼', actorId: 'tadm', sysCode: null, why: '논리 모델에 숨김 · 코드성 테이블(_R) 등록 컬럼만 → 논리 모델에 표시 · 코드성 테이블(_R) 등록 컬럼만' })]);
  });
});
