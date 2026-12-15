import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { SYSCOL_AUDIT, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-404 통합 — 시스템 컬럼 세트 W2(33 §3-1): [용어로 추가] 후보 · 추가 · 빼기 · 제외 유형(저장 바) · 응답 칸 termId · excl.
// 실제 DB(앱 계정). 권한(settings 가드 403 · 재검사) · If-Match 409 · 무변경 재시도(F-1658 — 무변경 판정이 먼저) · 감사(같은 트랜잭션).
// 사전 용어 · 도메인은 시험 준비로 DB에 넣는다(사전 신청 흐름은 이 작업 밖).

const AE = schema.auditEvents, US = schema.userSystems;
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['전체'] },
};
type Col = { termId: string | null; term: string; name: string; type: string; req: boolean };
type Set_ = { cols: Col[]; excl: string[]; rev: number; hideInLogical: boolean; codeTableRegOnly: boolean };

describe('통합: 시스템 컬럼 세트 W2(T-P5-404)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const audits = async () => pg.db.select({ act: AE.act, why: AE.why, actorId: AE.actorId, after: AE.after }).from(AE).where(like(AE.act, '설정 변경 — 시스템 컬럼%')).orderBy(AE.id);
  const cur = async () => (await req('GET', '/system-columns', { who: 'tadm' })).body as unknown as Set_;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    const owner = (q: string) => pg.owner.pool.query(q);
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type, length) values ('D-S001', 'org', '아이디V20', '', '', 'VARCHAR', 20), ('D-S002', 'org', '일시D', '', '', 'DATE', null)`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id) values
      ('T-S0001', 'org', '삭제일시', 'DEL_DT', '', 'D-S002'), ('T-S0002', 'org', '삭제자ID', 'DELR_ID', '', 'D-S001'),
      ('T-S0003', 'org', '등록일시', 'REG_DT', '', 'D-S002'), ('T-S0004', 'org', '옛날일시', 'OLD_DT', '', 'D-S002'), ('T-S0005', 'org', '소문자약어', 'low_dt', '', 'D-S002')`);
    await owner(`update dict.terms set status = 'retired' where id = 'T-S0004'`);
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

  it('[BH-settings-051] 후보 — 사용 중 표준 용어만 · 컬럼명 규칙 · 도메인 타입 · 이미 있음 표시 · 검색 · settings 아니면 403', async () => {
    const r = await req('GET', '/system-columns/candidates', { who: 'tadm' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const items = r.body.items as Array<{ termId: string; name: string; type: string; dup: boolean; domain: string }>;
    expect(items.map((x) => x.termId)).toEqual(['T-S0003', 'T-S0001', 'T-S0002']); // 등록일시 · 삭제일시 · 삭제자ID(이름 순) — 사용 중지 · 소문자 약어 빠짐
    expect(items.find((x) => x.termId === 'T-S0002')).toMatchObject({ name: 'DELR_ID', type: 'VARCHAR2(20)', domain: '아이디V20', dup: false });
    expect(items.find((x) => x.termId === 'T-S0003')).toMatchObject({ name: 'REG_DT', type: 'DATE', dup: true });
    const q = await req('GET', `/system-columns/candidates?q=${encodeURIComponent('삭제 자')}`, { who: 'tadm' });
    expect((q.body.items as Array<{ termId: string }>).map((x) => x.termId)).toEqual(['T-S0002']);
    expect(((await req('GET', '/system-columns/candidates?q=del', { who: 'tadm' })).body.items as unknown[]).length).toBe(2);
    // ‘_’는 LIKE 와일드카드가 아니라 글자 그대로 — DEL_DT만(DELR_ID 아님)
    expect(((await req('GET', '/system-columns/candidates?q=del_', { who: 'tadm' })).body.items as Array<{ name: string }>).map((x) => x.name)).toEqual(['DEL_DT']);
    expect((await req('GET', `/system-columns/candidates?q=${'가'.repeat(101)}`, { who: 'tadm' })).status).toBe(400);
    for (const who of ['tda', 'tmod']) expect((await req('GET', '/system-columns/candidates', { who })).status, who).toBe(403);
  });

  it('[BH-settings-160] 추가 — 용어에서 이름 · 컬럼명 · 타입을 읽어 끝에 · If-Match · 감사 · 같은 컬럼명 재시도는 지금 값(F-1658)', async () => {
    const s0 = await cur();
    expect(s0).toMatchObject({ excl: [], rev: 1 });
    expect(s0.cols[0]).toEqual({ termId: null, term: '등록일시', name: 'REG_DT', type: 'DATE', req: true });
    expect((await req('POST', '/system-columns/cols', { who: 'tda', ifMatch: 1, body: { termId: 'T-S0002', req: false } })).status).toBe(403);
    expect((await req('POST', '/system-columns/cols', { who: 'tadm', body: { termId: 'T-S0002', req: false } })).status).toBe(400); // If-Match 없음
    for (const termId of ['T-NONE', 'T-S0004', 'T-S0005']) {
      const b = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: 1, body: { termId, req: false } });
      expect([b.status, b.body.code, b.body.field], termId).toEqual([400, 'VALIDATION_FORMAT', 'termId']);
    }
    const a = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: 1, body: { termId: 'T-S0002', req: true } });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(a.headers.etag).toBe('2');
    const s1 = a.body as unknown as Set_;
    expect(s1.rev).toBe(2);
    expect(s1.cols.at(-1)).toEqual({ termId: 'T-S0002', term: '삭제자ID', name: 'DELR_ID', type: 'VARCHAR2(20)', req: true });
    // 첫 응답을 잃은 재시도(옛 If-Match 1) — 이미 있으므로 409가 아니라 지금 값 · 감사 한 번
    const again = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: 1, body: { termId: 'T-S0002', req: true } });
    expect([again.status, (again.body as unknown as Set_).rev]).toEqual([200, 2]);
    // 바꿀 것이 있는데 옛 If-Match — 409
    const st = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: 1, body: { termId: 'T-S0001', req: false } });
    expect([st.status, st.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
    const au = (await audits()).filter((x) => x.act === SYSCOL_AUDIT.add);
    expect(au).toHaveLength(1);
    expect(au[0]).toMatchObject({ actorId: 'tadm' });
    expect(au[0]!.why).toContain('삭제자ID(DELR_ID VARCHAR2(20) NOT NULL)');
    expect(au[0]!.why).toContain('T-S0002');
  });

  it('[BH-settings-161] 빼기 — 대소문자 무시 · 없는 이름 재시도는 지금 값 · 옛 If-Match로 바꿀 때만 409 · 감사', async () => {
    const s = await cur();
    expect((await req('DELETE', '/system-columns/cols/DELR_ID', { who: 'tmod', ifMatch: s.rev })).status).toBe(403);
    const r = await req('DELETE', '/system-columns/cols/delr_id', { who: 'tadm', ifMatch: s.rev });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const s2 = r.body as unknown as Set_;
    expect(s2.rev).toBe(s.rev + 1);
    expect(s2.cols.map((c) => c.name)).not.toContain('DELR_ID');
    const again = await req('DELETE', '/system-columns/cols/DELR_ID', { who: 'tadm', ifMatch: s.rev });
    expect([again.status, (again.body as unknown as Set_).rev]).toEqual([200, s2.rev]);
    const st = await req('DELETE', '/system-columns/cols/MDFR_ID', { who: 'tadm', ifMatch: s.rev });
    expect([st.status, st.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
    const au = (await audits()).filter((x) => x.act === SYSCOL_AUDIT.remove);
    expect(au).toHaveLength(1);
    expect(au[0]!.why).toContain('DELR_ID');
  });

  it('[BH-settings-162] 제외 유형 — 저장 바(PUT)에서 부분집합 저장 · 틀린 값 400 field excl · 응답에 늘 excl', async () => {
    const s = await cur();
    const bad = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: s.rev, body: { excl: ['normal'] } });
    expect([bad.status, bad.body.code, bad.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'excl']);
    const r = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: s.rev, body: { excl: ['virtual', 'external'] } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ excl: ['external', 'virtual'], rev: s.rev + 1 });
    const same = await req('PUT', '/system-columns', { who: 'tadm', ifMatch: s.rev + 1, body: { excl: ['external', 'virtual'] } });
    expect(same.body).toMatchObject({ rev: s.rev + 1 });
    const au = (await audits()).filter((x) => x.act === SYSCOL_AUDIT.update);
    expect(au.at(-1)!.why).toContain('제외 없음');
    expect(au.at(-1)!.why).toContain('외부 · 가상');
    expect((await req('GET', '/system-columns', { who: 'tmod' })).body).toMatchObject({ excl: ['external', 'virtual'] });
  });

  it('[F-1658][TP5404-02] 판정 순서 — 세트 30개에 옛 If-Match로 새 컬럼을 더하면 400이 아니라 409 · 맞는 If-Match면 400 field cols', async () => {
    const before = await cur();
    // 세트를 30개로(시험 준비 — 저장 바 PUT은 cols를 받지 않는다)
    const full = Array.from({ length: 30 }, (_, i) => ({ termId: null, term: `채움${i}`, name: `FILL_${i}`, type: 'VARCHAR(10)', req: false }));
    await pg.owner.pool.query('update catalog.system_columns set cols = $1::jsonb, rev = rev + 1 where id = 1', [JSON.stringify(full)]);
    const s = await cur();
    expect(s.cols).toHaveLength(30);
    const stale = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: s.rev - 1, body: { termId: 'T-S0001', req: false } });
    expect([stale.status, stale.body.code], JSON.stringify(stale.body)).toEqual([409, 'CONFLICT_STALE_REVISION']);
    const over = await req('POST', '/system-columns/cols', { who: 'tadm', ifMatch: s.rev, body: { termId: 'T-S0001', req: false } });
    expect([over.status, over.body.code, over.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'cols']);
    expect((await cur()).rev).toBe(s.rev);
    await pg.owner.pool.query('update catalog.system_columns set cols = $1::jsonb, rev = rev + 1 where id = 1', [JSON.stringify(before.cols)]);
  });
});
