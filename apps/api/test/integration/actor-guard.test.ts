import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verify } from '@node-rs/argon2';
import { count, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { ACTOR_HEADER, apiError } from '@neodb/domain';
import { SESSION_COOKIE } from '../../src/auth/session.service.js';
import { PW, PW2, addUser, appUrl, startApi, userRow, type TestApi } from './api.js';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-002 통합 — 쓰기 요청 행위자 확인 전역 가드(F-721 · D-077 R4-01 · F-840).
// 이 파일은 도우미의 행위자 헤더 자동 첨부를 끄고(autoActor: false) 헤더를 직접 다룬다.
describe('[F-721] 통합: 쓰기 요청 행위자 확인 — 헤더 계정 ≠ 세션 계정이면 쓰기 전에 409', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const MISMATCH = apiError('SESSION_ACTOR_MISMATCH', undefined, { detail: { reason: 'mismatch' } });
  const MISSING = apiError('SESSION_ACTOR_MISMATCH', undefined, { detail: { reason: 'missing' } });
  const SYSTEMS = '/api/v1/systems';
  const sysBody = (code: string) => ({ code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '1', schema: code.toLowerCase() });

  /** 헤더를 그대로 보낸다 — 도우미가 붙이지 않는다 */
  const write = (who: string, url: string, body: unknown, headers: Record<string, string | string[]> = {}, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST') =>
    api.app.inject({ method, url, headers, payload: body as object, cookies: { [SESSION_COOKIE]: ck[who]! } });
  const systemRows = async (code: string) => (await pg.db.select({ n: count() }).from(schema.systems).where(eq(schema.systems.code, code)))[0]!.n;
  const auditRows = async (actorId: string) => (await pg.db.select({ n: count() }).from(schema.auditEvents).where(eq(schema.auditEvents.actorId, actorId)))[0]!.n;
  const idemRows = async (userId: string) => (await pg.db.select({ n: count() }).from(schema.idempotencyKeys).where(eq(schema.idempotencyKeys.userId, userId)))[0]!.n;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg), { autoActor: false });
    for (const id of ['adm-a', 'adm-b']) {
      await addUser(pg.db, { id, roles: ['admin'] });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await addUser(pg.db, { id: 'viewer-c' });
    ck['viewer-c'] = (await api.login('viewer-c', PW)).cookie!;
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[F-721] 쿠키 바꿔치기 — A 탭 헤더(adm-a) + B 쿠키(adm-b) 쓰기는 409 mismatch, 업무 쓰기 · 감사 · 멱등 키 저장이 없다', async () => {
    const auditA = await auditRows('adm-a');
    const auditB = await auditRows('adm-b');
    const idemB = await idemRows('adm-b');
    const r = await write('adm-b', SYSTEMS, sysBody('SWAP'), { [ACTOR_HEADER]: 'adm-a', 'idempotency-key': 'swap-1' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual(MISMATCH);
    expect(JSON.stringify(r.json())).not.toContain('adm-'); // 계정 id를 싣지 않는다
    expect(await systemRows('SWAP')).toBe(0);
    expect(await auditRows('adm-b')).toBe(auditB);
    expect(await auditRows('adm-a')).toBe(auditA); // 로그인 감사 말고는 없다 — 헤더 계정 이름으로도 남지 않는다
    expect(await idemRows('adm-b')).toBe(idemB);
    // 같은 키로 제 계정 헤더를 붙여 다시 보내면 처음 요청처럼 처리된다(거절이 멱등 키를 차지하지 않았다)
    const ok = await write('adm-b', SYSTEMS, sysBody('SWAP'), { [ACTOR_HEADER]: 'adm-b', 'idempotency-key': 'swap-1' });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(await systemRows('SWAP')).toBe(1);
    expect(await auditRows('adm-b')).toBe(auditB + 1);
  });

  it('[F-721] 헤더 없는 쿠키 쓰기는 409 missing — 쓰기 · 감사 없음', async () => {
    const before = await auditRows('adm-a');
    const r = await write('adm-a', SYSTEMS, sysBody('NOHDR'), { 'idempotency-key': 'nohdr-1' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual(MISSING);
    expect(await systemRows('NOHDR')).toBe(0);
    expect(await auditRows('adm-a')).toBe(before);
    expect(await idemRows('adm-a')).toBe(0);
  });

  it('[F-721] 꼴이 틀린 헤더(빈칸 · 129자)는 없음과 같다 — 409 missing', async () => {
    for (const v of ['adm a', 'x'.repeat(129)]) {
      const r = await write('adm-a', SYSTEMS, sysBody('BADHDR'), { [ACTOR_HEADER]: v, 'idempotency-key': 'bad-1' });
      expect(r.statusCode, v).toBe(409);
      expect(r.json()).toEqual(MISSING);
    }
    expect(await systemRows('BADHDR')).toBe(0);
  });

  it('[F-721] 같은 계정 헤더면 통과 — 헤더 이름은 대소문자를 가리지 않는다', async () => {
    const r = await write('adm-a', SYSTEMS, sysBody('SAME'), { 'x-neodb-actor': 'adm-a', 'idempotency-key': 'same-1' });
    expect(r.statusCode, r.body).toBe(201);
    expect(await systemRows('SAME')).toBe(1);
  });

  it('[F-840 · F-873] 복수 헤더(배열 · 쉼표로 합친 값)는 같은 계정 값이 들어 있어도 409 — reason missing(domain judgeActor · 계약 문구)', async () => {
    for (const v of [['adm-a', 'adm-a'], ['adm-a', 'adm-b'], 'adm-a, adm-a', 'adm-a,adm-b']) {
      const r = await write('adm-a', SYSTEMS, sysBody('MULTI'), { [ACTOR_HEADER]: v, 'idempotency-key': 'multi-1' });
      expect(r.statusCode, JSON.stringify(v)).toBe(409);
      expect(r.json()).toEqual(MISSING);
    }
    expect(await systemRows('MULTI')).toBe(0);
  });

  it('[F-721] 403보다 먼저 409 — 권한 없는 계정의 다른 계정 헤더 쓰기는 FORBIDDEN이 아니라 SESSION_ACTOR_MISMATCH', async () => {
    const wrong = await write('viewer-c', SYSTEMS, sysBody('VIEW'), { [ACTOR_HEADER]: 'adm-a', 'idempotency-key': 'view-1' });
    expect(wrong.statusCode).toBe(409);
    expect(wrong.json()).toEqual(MISMATCH);
    // 제 계정 헤더면 그때 권한 판정(403)
    const own = await write('viewer-c', SYSTEMS, sysBody('VIEW'), { [ACTOR_HEADER]: 'viewer-c', 'idempotency-key': 'view-1' });
    expect(own.statusCode).toBe(403);
    expect((own.json() as { code: string }).code).toBe('FORBIDDEN');
  });

  it('[F-721] GET은 영향 없음 — 헤더가 없거나 다른 계정이어도 그대로', async () => {
    for (const headers of [{}, { [ACTOR_HEADER]: 'adm-b' }]) {
      const r = await api.app.inject({ method: 'GET', url: '/api/v1/auth/me', headers, cookies: { [SESSION_COOKIE]: ck['adm-a']! } });
      expect(r.statusCode).toBe(200);
      expect((r.json() as { id: string }).id).toBe('adm-a');
    }
  });

  it('[F-721] 비밀번호 변경은 대상 — 다른 계정 헤더 · 헤더 없음이면 409, 비밀번호는 그대로', async () => {
    await addUser(pg.db, { id: 'pw-u' });
    const c = (await api.login('pw-u', PW)).cookie!;
    const hash0 = (await userRow(pg.db, 'pw-u')).pwHash;
    const send = (headers: Record<string, string>) => api.app.inject({ method: 'POST', url: '/api/v1/auth/password', headers, payload: { current: PW, next: PW2 }, cookies: { [SESSION_COOKIE]: c } });
    const other = await send({ [ACTOR_HEADER]: 'adm-a' });
    expect(other.statusCode).toBe(409);
    expect(other.json()).toEqual(MISMATCH);
    const none = await send({});
    expect(none.statusCode).toBe(409);
    expect(none.json()).toEqual(MISSING);
    expect((await userRow(pg.db, 'pw-u')).pwHash).toBe(hash0);
    const own = await send({ [ACTOR_HEADER]: 'pw-u' });
    expect(own.statusCode, own.body).toBe(200);
    expect(await verify((await userRow(pg.db, 'pw-u')).pwHash, PW2)).toBe(true);
  });

  it('[F-721] 로그인 · 로그아웃은 제외 — 헤더 없이(또는 다른 계정 헤더로) 통과', async () => {
    await addUser(pg.db, { id: 'out-u' });
    const login = await api.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { [ACTOR_HEADER]: 'adm-a' }, payload: { id: 'out-u', password: PW } });
    expect(login.statusCode).toBe(200);
    const token = login.cookies.find((x) => x.name === SESSION_COOKIE)!.value;
    const out = await api.app.inject({ method: 'POST', url: '/api/v1/auth/logout', cookies: { [SESSION_COOKIE]: token } });
    expect(out.statusCode).toBe(200);
    const me = await api.me(token);
    expect(me.status).toBe(401);
  });
});
