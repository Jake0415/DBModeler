import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Actor, Role } from '@neodb/domain';
import { ClientAuditService } from '../../src/audit/client-audit.service.js';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-401 — 화면 사건 감사의 가져오기 양식 내려받기(F-1135): 대상은 시스템, 권한은 model.view를 그 시스템으로(없거나 볼 수 없으면 404)
const AE = schema.auditEvents;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; out?: boolean }> = {
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tout: { roles: ['modeler'], systems: ['ERP'], out: true },
};

describe('통합: 양식 내려받기 감사', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const post = async (who: string | null, payload: object, url = '/audit/client-events') => {
    const res = await api.app.inject({ method: 'POST', url: `/api/v1${url}`, payload, headers: { 'idempotency-key': `k-${Math.random()}` }, ...(who ? { cookies: { neodb_sid: ck[who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { /* 204 */ }
    return { status: res.statusCode, ...body } as Record<string, unknown> & { status: number };
  };
  const ev = (who: string | null, system: string) => post(who, { event: 'import.template_download', system });
  const rows = () => pg.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, sysCode: AE.sysCode, actorId: AE.actorId, after: AE.after }).from(AE).where(eq(AE.act, '내려받기 — 가져오기 양식'));

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'RQMS', 'OLD']) expect((await post('tadm', { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() }, '/systems')).status).toBe(201);
    await pg.owner.db.update(schema.systems).set({ deletedAt: new Date() }).where(eq(schema.systems.code, 'OLD'));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.out) await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      ck[id] = (await api.login(id, PW)).cookie!;
    }
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('204 — 감사 글 · 파일 이름은 서버가, sysCode는 그 시스템. 조회만 하는 계정도 남긴다', async () => {
    expect(await ev('tmod', 'ERP')).toEqual({ status: 204 });
    expect(await ev('tview', 'RQMS')).toEqual({ status: 204 });
    expect((await rows()).sort((a, b) => a.target.localeCompare(b.target))).toEqual([
      { act: '내려받기 — 가져오기 양식', target: '테이블설계_양식_ERP.xlsx', why: 'ERP 시스템', kind: 'work', sysCode: 'ERP', actorId: 'tmod', after: { event: 'import.template_download', system: 'ERP' } },
      { act: '내려받기 — 가져오기 양식', target: '테이블설계_양식_RQMS.xlsx', why: 'RQMS 시스템', kind: 'work', sysCode: 'RQMS', actorId: 'tview', after: { event: 'import.template_download', system: 'RQMS' } },
    ]);
  });

  it('404 — 볼 수 없는 시스템 · 없는 시스템 · 삭제 보관 중인 시스템이 같은 응답이고 아무것도 남지 않는다', async () => {
    const n = (await rows()).length;
    const all = [await ev('tout', 'RQMS'), await ev('tmod', 'NONE'), await ev('tmod', 'OLD')];
    for (const r of all) expect(r).toMatchObject({ status: 404, code: 'NOT_FOUND', message: '시스템을 찾을 수 없습니다' });
    expect((await ev('tout', 'ERP')).status).toBe(204);
    expect((await rows()).length).toBe(n + 1);
  });

  it('401 · 400', async () => {
    expect(await ev(null, 'ERP')).toMatchObject({ status: 401 });
    expect(await ev('tmod', 'erp')).toMatchObject({ status: 400, code: 'VALIDATION_FORMAT', field: 'system' });
    expect(await post('tmod', { event: 'import.template_download' })).toMatchObject({ status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'system' });
    expect(await post('tmod', { event: 'import.template_download', system: 'ERP', ver: 1 })).toMatchObject({ status: 400, code: 'VALIDATION_MALFORMED', field: 'ver' });
  });

  it('403 — 가드가 넓어져도(model.view) 다른 사건의 권한은 서비스가 그대로 막고, 그사이 중지된 계정은 남길 수 없다', async () => {
    const id = '0e9b3c1a-1111-4222-8333-444455556666';
    expect(await post('tview', { event: 'model.discard_leave', areaId: id, ver: 1, unsaved: 1 })).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(await post('tview', { event: 'model.erd_export', areaId: id, ver: 1, scope: 'view', format: 'png', mode: 'logical' })).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await pg.owner.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, 'tmod2'));
    const me: Actor = { id: 'tmod2', name: 'tmod2', roles: ['modeler'], systems: ['ERP'], status: 'active' };
    const run = (who: Actor) => new ClientAuditService(pg.db).record(who, { event: 'import.template_download', system: 'ERP' }, { ip: null });
    await expect(run(me)).rejects.toMatchObject({ response: { code: 'FORBIDDEN_STALE_PERMISSION' } });
    await expect(run({ ...me, status: 'stopped' })).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });
  });

  it('409 — 같은 사람이 60초에 30건을 넘기면 기록하지 않는다', async () => {
    const mine = async () => (await rows()).filter((r) => r.actorId === 'tmod').length;
    for (let i = await mine(); i < 30; i++) expect((await ev('tmod', 'ERP')).status).toBe(204);
    expect(await ev('tmod', 'ERP')).toMatchObject({ status: 409, code: 'CONFLICT_STATE', detail: { reason: 'rate' } });
    expect(await mine()).toBe(30);
  });
});
