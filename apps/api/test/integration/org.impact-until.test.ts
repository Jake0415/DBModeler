import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// D-137 · TP4104-02 통합 — 역할 영향 조회(role-impact)와 실제 저장(PATCH /users/:id)이 같은 ‘변경 후’ 기한으로 첫 기관 담당자를 판단한다.
// 기관 담당자가 0명이어야 하므로 org.test.ts(기관 담당자 있음)와 DB를 나눈다.

const AE = schema.auditEvents, U = schema.users, UR = schema.userRoles;

describe('통합: 영향 조회 · 저장 — 같은 변경 후 기한(D-137)', () => {
  let pg: TestPg;
  let api: TestApi;
  let ck = '';
  const req = (method: 'POST' | 'PATCH', url: string, body: unknown): Promise<Reply> =>
    api.call(method, `/api/v1${url}`, { cookie: ck, body });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await pg.db.update(U).set({ name: '관리자', company: '시험회사', org: '시험팀', phone: '010-1234-5678' }).where(eq(U.id, 'tadm'));
    const r = await api.login('tadm', PW);
    expect(r.status).toBe(200);
    ck = r.cookie!;
    const sys = await api.call('POST', '/api/v1/systems', { cookie: ck, headers: { 'idempotency-key': `k-${randomUUID()}` }, body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(sys.status, JSON.stringify(sys.body)).toBe(201);
    await pg.db.insert(schema.userSystems).values({ userId: 'tadm', systemCode: '전체' });
    // 기한이 지난 외주 계정(기관 담당자 0명)
    await addUser(pg.db, { id: 'texp', roles: ['modeler'] });
    await pg.db.update(U).set({ name: '시험 만료', company: '시험회사', org: '시험팀', phone: '010-1234-5678', kind: 'out', until: '2026-01-01' }).where(eq(U.id, 'texp'));
    await pg.db.insert(schema.userSystems).values({ userId: 'texp', systemCode: 'ERP' });
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-settings-112][N-01] 기관 담당자 0명 · 만료된 계정 — 기한을 늘리며 기관 담당자를 주면 영향 조회도 저장도 첫 지정(boot)', async () => {
    const body = { userId: 'texp', roles: ['modeler', 'owner'], systems: ['ERP'] };
    // 기한을 보내지 않으면 지금 기한(만료)으로 — 확인할 기관 담당자 없음
    const old = await req('POST', '/role-impact', body);
    expect(old.status, JSON.stringify(old.body)).toBe(200);
    expect(old.body).toMatchObject({ gate: 'confirm', activeOwners: 0, confirmers: 0 });
    // 수정할 기한을 함께 보내면 저장과 같은 판단 — 첫 지정
    const imp = await req('POST', '/role-impact', { ...body, until: '2099-12-31' });
    expect(imp.status, JSON.stringify(imp.body)).toBe(200);
    expect(imp.body).toMatchObject({ gate: 'boot', confirm: null, activeOwners: 0 });
    expect((await req('POST', '/role-impact', { ...body, until: '2099-02-30' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'until' });
    // 실제 저장도 첫 지정 — 확인 요청 없이 바로 적용 + 감사 ‘첫 기관 담당자 지정’
    const saved = await req('PATCH', '/users/texp', { roles: ['modeler', 'owner'], until: '2099-12-31' });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ changed: true, adminRequest: null, user: { until: '2099-12-31' } });
    expect((await pg.db.select({ r: UR.role }).from(UR).where(eq(UR.userId, 'texp'))).map((x) => x.r).sort()).toEqual(['modeler', 'owner']);
    expect((await pg.db.select({ act: AE.act, target: AE.target }).from(AE).where(eq(AE.act, '첫 기관 담당자 지정')).orderBy(desc(AE.id)))[0]).toMatchObject({ target: '시험 만료 (texp)' });
  });
});
