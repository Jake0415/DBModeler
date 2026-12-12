import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002 통합 — 범위 거부 403 FORBIDDEN_SCOPE의 detail.systemCode(D-123 ⑤ · F-1260 · F-1297 서버 연결 검증):
// 상태 · 코드 · 칸이 계약(ScopeDeniedDetail)과 같고, 값은 요청에 넣은 시스템 코드 그대로, 있는 시스템 · 없는 시스템이 같은 모양, 영역 거부에는 칸 없음.

type J = Record<string, unknown>;

describe('통합: 범위 거부 detail.systemCode(T-P4-002 · D-123 ⑤)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let hrArea = '';
  async function get(url: string, who = 'terp') {
    const res = await api.app.inject({ method: 'GET', url: `/api/v1${url}`, cookies: { neodb_sid: ck[who]! } });
    return { status: res.statusCode, body: res.json() as J };
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'HR']) {
      const s = await api.app.inject({ method: 'POST', url: '/api/v1/systems', headers: { 'idempotency-key': `sys-${code}` }, cookies: { neodb_sid: ck.tadm }, payload: { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(s.statusCode, s.body).toBe(201);
    }
    const a = await api.app.inject({ method: 'POST', url: '/api/v1/systems/HR/areas', headers: { 'idempotency-key': 'area-hr' }, cookies: { neodb_sid: ck.tadm }, payload: { name: '인사' } });
    expect(a.statusCode, a.body).toBe(201);
    hrArea = String((a.json() as J).id);
    await addUser(pg.db, { id: 'terp', roles: ['modeler'] });
    await pg.db.insert(schema.userSystems).values({ userId: 'terp', systemCode: 'ERP' });
    await pg.owner.pool.query(`update iam.users set view_scope = 'sys' where id = 'terp'`);
    ck.terp = (await api.login('terp', PW)).cookie!;
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[F-1297][D-123] 시스템 직접 조회 — 범위 밖(HR) · 없는 시스템(NOPE1) 모두 403 FORBIDDEN_SCOPE, detail = { systemCode: 요청 값 } 하나뿐 · 같은 문구', async () => {
    const out = await get('/systems/HR');
    const none = await get('/systems/NOPE1');
    expect(out.status).toBe(403);
    expect(none.status).toBe(403);
    expect(out.body).toEqual({ code: 'FORBIDDEN_SCOPE', message: out.body.message, detail: { systemCode: 'HR' } });
    expect(none.body).toEqual({ code: 'FORBIDDEN_SCOPE', message: out.body.message, detail: { systemCode: 'NOPE1' } });
    expect(JSON.stringify(out.body)).not.toContain('HR 시스템');
    // 다른 경로(영역 목록 · 타입 매핑)도 같은 모양
    for (const url of ['/systems/HR/areas', '/systems/NOPE1/areas', '/systems/HR/type-map']) {
      const r = await get(url);
      expect(r.status, url).toBe(403);
      expect(r.body.detail, url).toEqual({ systemCode: url.split('/')[2] });
    }
  });

  it('[F-1297] 시스템 코드 꼴이 아니면 되돌리지 않는다 · 영역 거부에는 칸이 없다', async () => {
    const bad = await get('/systems/hr-x');
    expect(bad.body).not.toHaveProperty('detail');
    const area = await get(`/areas/${hrArea}`);
    expect(area.status).toBe(403);
    expect(area.body.code).toBe('FORBIDDEN_SCOPE');
    expect(area.body).not.toHaveProperty('detail');
  });

  it('[F-1297][D-123] 사전 검사 문맥 system 질의 — 범위 밖 · 없는 시스템 같은 403, detail.systemCode = 질의 값', async () => {
    const out = await get('/dictionary/check-context?system=HR');
    const none = await get('/dictionary/check-context?system=NOPE1');
    expect(out.status).toBe(403);
    expect(out.body).toMatchObject({ code: 'FORBIDDEN_SCOPE', detail: { systemCode: 'HR' } });
    expect(none.body).toMatchObject({ code: 'FORBIDDEN_SCOPE', message: out.body.message, detail: { systemCode: 'NOPE1' } });
    expect(Object.keys(out.body.detail as J)).toEqual(['systemCode']);
  });
});
