import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { SYSCOL_AUDIT, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-407 F-1690 통합 — 시스템 컬럼 빼기 [되돌리기](systemLifeRestoreColumn, BH-settings-161): 빼기 감사 기록에서 원래 값 · 원래 위치를 읽어 되살림.
// 옛 기본 줄(termId null)도 그대로 · 무변경 재시도는 지금 값(F-1658) · 빼기 기록 없음 404 · 옛 If-Match 409 · settings 아니면 403 · 감사(같은 트랜잭션).

const AE = schema.auditEvents, US = schema.userSystems;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['전체'] },
};
type Col = { termId: string | null; term: string; name: string; type: string; req: boolean };
type Set_ = { cols: Col[]; excl: string[]; rev: number };

describe('통합: 시스템 컬럼 빼기 되돌리기(T-P5-407)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'DELETE', url: string, o: { who?: string; ifMatch?: string | number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const cur = async () => (await req('GET', '/system-columns', { who: 'tadm' })).body as unknown as Set_;
  const restores = async () => pg.db.select({ why: AE.why, actorId: AE.actorId, after: AE.after }).from(AE).where(eq(AE.act, SYSCOL_AUDIT.restore)).orderBy(AE.id);
  const restore = (name: string, ifMatch: number | string | undefined, who = 'tadm') => req('POST', `/system-columns/cols/${name}/restore`, { who, ...(ifMatch !== undefined ? { ifMatch } : {}) });
  const remove = (name: string, ifMatch: number) => req('DELETE', `/system-columns/cols/${name}`, { who: 'tadm', ifMatch });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(US).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 180_000);
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-settings-161] 옛 기본 줄(termId null)을 빼고 [되돌리기] — 원래 자리 · 원래 값 · ETag · 감사 ‘빼기 되돌림’, 같은 요청 재시도는 지금 값', async () => {
    const s0 = await cur();
    expect(s0.cols.length).toBeGreaterThanOrEqual(3);
    const mid = s0.cols[1]!;
    expect(mid.termId).toBeNull(); // 옛 기본 줄
    const del = await remove(mid.name.toLowerCase(), s0.rev);
    expect(del.status, del.raw).toBe(200);
    const s1 = del.body as unknown as Set_;
    expect(s1.cols.map((c) => c.name)).not.toContain(mid.name);

    // 화면은 본문 없이 컬럼명 · 지금 rev만 보낸다 — 대소문자 무시
    const r = await restore(mid.name.toLowerCase(), s1.rev);
    expect(r.status, r.raw).toBe(200);
    const s2 = r.body as unknown as Set_;
    expect(s2.cols).toEqual(s0.cols);
    expect(s2.rev).toBe(s1.rev + 1);
    expect(r.headers.etag).toBe(String(s2.rev));
    expect(await restores()).toEqual([{
      why: `${mid.term}(${mid.name} ${mid.type}${mid.req ? ' NOT NULL' : ''}) 빼기 되돌림 — 2번째 자리 · 모든 시스템의 물리 보기에 바로, DDL은 다음 만들기부터`,
      actorId: 'tadm', after: { cols: s0.cols.map((c) => c.name), restored: { ...mid }, at: 1 },
    }]);
    // 첫 응답을 잃고 옛 rev로 다시 보낸 재시도 — 무변경이 먼저(쓰지 않고 지금 값 · 감사 없음)
    const again = await restore(mid.name, s1.rev);
    expect([again.status, (again.body as unknown as Set_).rev]).toEqual([200, s2.rev]);
    expect(await restores()).toHaveLength(1);
  });

  it('[BH-settings-161] 그 사이 다른 행이 빠져 세트가 짧아지면 끝 · 옛 If-Match로 되살릴 것이 있으면 409 · 빼기 기록 없음 404 · settings 아니면 403 · If-Match 누락 400', async () => {
    const s0 = await cur();
    const last = s0.cols[s0.cols.length - 1]!;
    const first = s0.cols[0]!;
    const s1 = (await remove(last.name, s0.rev)).body as unknown as Set_;
    const s2 = (await remove(first.name, s1.rev)).body as unknown as Set_;
    expect((await restore(last.name, s1.rev)).body.code).toBe('CONFLICT_STALE_REVISION');
    const r = await restore(last.name, s2.rev);
    expect(r.status, r.raw).toBe(200);
    const s3 = r.body as unknown as Set_;
    expect(s3.cols[s3.cols.length - 1]).toEqual(last);
    const back = await restore(first.name, s3.rev);
    expect((back.body as unknown as Set_).cols).toEqual(s0.cols);

    expect((await restore('NEVER_COL', s0.rev)).status).toBe(404);
    const denied = await restore(first.name, s0.rev, 'tmod');
    expect([denied.status, denied.body.code]).toEqual([403, 'FORBIDDEN']);
    const noRev = await restore('NEVER_COL', undefined);
    expect([noRev.status, noRev.body.code, noRev.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'If-Match']);
  });
});
