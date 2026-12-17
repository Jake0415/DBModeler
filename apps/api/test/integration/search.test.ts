import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { GlobalSearchDocHit, GlobalSearchModelHit, GlobalSearchResult, Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-014a 통합 — 전체 검색(GET /search, 계약 조각 search.openapi.json). 판정 투영(entity_idx · attr_idx)과 결재 문서를 직접 넣고,
 * 역할별 열람(모델러 담당 밖 · 열람자 · Admin · 로그인 안 함) · 열람 필터가 쪽 제한 · 커서보다 먼저인지(숨은 결과를 더해도 응답 · 커서 같음) · 검색어 이스케이프를 본다.
 */
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; out?: boolean }> = {
  tda: { roles: ['da'], systems: ['ERP', 'RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tout: { roles: ['modeler'], systems: ['ERP'], out: true }, // 외주 모델러 — 조회 범위 = 담당 시스템
  tview: { roles: [], systems: [] },
};

describe('통합: 전체 검색(T-P3-014a)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const area: Record<string, string> = {};
  const q = (text: string, vals: unknown[]) => pg.owner.pool.query(text, vals);
  const search = async (who: string | null, params: Record<string, string>) => {
    const r = await api.call('GET', `/api/v1/search?${new URLSearchParams(params)}`, who ? { cookie: ck[who]! } : {});
    return { status: r.status, raw: r.raw, err: r.body as { code?: string; field?: string }, body: r.body as unknown as GlobalSearchResult };
  };
  const models = async (who: string, text: string) => (await search(who, { q: text, group: 'model', limit: '50' })).body.models!.items;
  const docs = async (who: string, text: string) => (await search(who, { q: text, group: 'doc', limit: '50' })).body.docs!.items;
  const shape = (xs: GlobalSearchModelHit[]) => xs.map((x) => `${x.areaName} v${x.ver} ${x.entityName}${x.attrName ? `.${x.attrName}` : ''}`);

  async function mkArea(key: string, name: string, system: string): Promise<void> {
    const id = randomUUID();
    await q('insert into catalog.areas (id, system_code, name) values ($1, $2, $3)', [id, system, name]);
    area[key] = id;
  }
  async function head(key: string, ver: number): Promise<void> {
    await q("insert into model.judge_heads (area_id, ver, src_kind, src_seq, dict_gen, type_gen, policy_gen, rules_ver, state) values ($1, $2, 'work', 1, 1, 1, 1, 1, 'fresh') on conflict do nothing", [area[key], ver]);
  }
  async function ent(key: string, ver: number, id: string, name: string, phys: string, attrs: Array<[string, string, string]> = []): Promise<void> {
    await head(key, ver);
    const [s] = (await q('select system_code from catalog.areas where id = $1', [area[key]])).rows as Array<{ system_code: string }>;
    await q('insert into model.entity_idx (area_id, ver, item_id, system_code, name, phys, dict_gen, type_gen, policy_gen) values ($1, $2, $3, $4, $5, $6, 1, 1, 1)', [area[key], ver, id, s!.system_code, name, phys]);
    for (const [aid, an, ap] of attrs) {
      await q("insert into model.attr_idx (area_id, ver, item_id, ent_id, name, phys, st, code, s, dict_gen, type_gen, policy_gen) values ($1, $2, $3, $4, $5, $6, 'ok', 'OK', 'ok', 1, 1, 1)", [area[key], ver, aid, id, an, ap]);
    }
  }
  async function snapshot(key: string, ver: number): Promise<{ id: string; hash: string }> {
    const id = randomUUID(), hash = randomUUID().replaceAll('-', '').repeat(2);
    await q("insert into model.snapshots (id, area_id, ver, hash, body, seq, check_ver, by) values ($1, $2, $3, $4, '{\"entities\":[],\"relations\":[]}', 1, 3, 'tda')", [id, area[key], ver, hash]);
    return { id, hash };
  }
  async function dictDoc(id: string, title: string, req: string, at: string): Promise<void> {
    await q("insert into appr.documents (id, type, step, line, req, key, title, why, created_at) values ($1, 'dict', 'da', '{da}', $2, $3, $4, '사유', $5)", [id, req, `dict:${id}`, title, at]);
  }
  async function reviewDoc(id: string, key: string, ver: number, title: string, req: string, at: string): Promise<void> {
    const s = await snapshot(key, ver);
    await q("update model.model_versions set state = 'review', snapshot_id = $3 where area_id = $1 and ver = $2", [area[key], ver, s.id]);
    await q("insert into appr.documents (id, type, step, line, req, key, title, why, created_at, system_code, area, model_ver, snapshot_id, snapshot_hash) values ($1, 'model', 'da', '{da}', $2, $3, $4, '사유', $5, 'ERP', $6, $7, $8, $9)",
      [id, req, `model:${area[key]}`, title, at, area[key], ver, s.id, s.hash]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    for (const code of ['ERP', 'RQMS']) {
      const r = await api.call('POST', '/api/v1/systems', { cookie: ck.tadm, headers: { 'idempotency-key': `k-${code}` }, body: { code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
      expect(r.status, r.raw).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      if (o.out) await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await mkArea('erp', '나영역', 'ERP');
    await mkArea('rqms', '가영역', 'RQMS');
    await mkArea('rev', '다영역', 'ERP');
    await mkArea('onlyRev', '라영역', 'ERP');
    await mkArea('gone', '마영역', 'ERP');
    await ent('erp', 1, 'e1', '고객기본', 'CUST_M', [['a1', '고객번호', 'CUST_NO'], ['a2', '할인율_100%', 'DC_RT']]);
    await ent('erp', 1, 'e2', '주문기본', 'ORD_M', [['a3', '주문고객번호', 'ORD_CUST_NO']]);
    await ent('rqms', 1, 'e1', '고객요구', 'CUST_REQ', [['a1', '고객요구번호', 'CUST_REQ_NO']]);
    await ent('gone', 1, 'e1', '고객폐기', 'CUST_OLD');
    await q("update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days', off = true, off_at = now() where id = $1", [area.gone]);
    // 다영역 — v1 확정 + v2 결재 중(신청자 tda), 라영역 — v1만 결재 중
    const s = await snapshot('rev', 1);
    await q("update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1", [area.rev, s.id]);
    await q("insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)", [area.rev]);
    await ent('rev', 1, 'e1', '고객등급', 'CUST_GRD');
    await ent('rev', 2, 'e1', '고객등급신규', 'CUST_GRD');
    await reviewDoc('REQ-2026-0101', 'rev', 2, '다영역 고객 확정 신청', 'tda', '2026-12-01T00:00:00Z');
    await ent('onlyRev', 1, 'e1', '고객비밀', 'CUST_SCRT');
    await reviewDoc('REQ-2026-0102', 'onlyRev', 1, '라영역 고객 확정 신청', 'tda', '2026-12-02T00:00:00Z');
    await dictDoc('REQ-2026-0103', '고객 용어 신청', 'tmod', '2026-12-03T00:00:00Z');
    await dictDoc('REQ-2026-0104', '고객 단어 신청', 'tout', '2026-12-04T00:00:00Z');
    for (let i = 0; i < 6; i++) await dictDoc(`REQ-2026-02${String(i).padStart(2, '0')}`, `정산 용어 신청 ${i}`, 'tout', `2026-11-1${i}T00:00:00Z`);
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-_shell-022] 묶음을 고르지 않으면 결재 문서 5 · 모델 8까지 — 고르면 그 묶음만(다른 묶음 null)', async () => {
    const r = await search('tout', { q: '신청' });
    expect(r.status, r.raw).toBe(200);
    expect(r.body.docs!.items).toEqual([]); // 두 글자 — 앞부분 일치라 ‘… 신청’은 맞지 않는다
    const d = await search('tout', { q: '정산 용어' });
    expect(d.body.docs!.items.map((x) => x.id)).toEqual(['REQ-2026-0205', 'REQ-2026-0204', 'REQ-2026-0203', 'REQ-2026-0202', 'REQ-2026-0201']);
    expect(d.body.docs!.nextCursor).not.toBeNull();
    expect(d.body.models).toEqual({ items: [], nextCursor: null });
    for (let i = 0; i < 9; i++) await ent('erp', 1, `bulk${i}`, `재고항목${i}`, `STK_${i}`);
    const m = await search('tout', { q: '재고' });
    expect(m.body.models!.items).toHaveLength(8);
    expect(m.body.models!.nextCursor).not.toBeNull();
    const one = await search('tout', { q: '재고', group: 'model' });
    expect(one.body.docs).toBeNull();
    expect((await search('tout', { q: '정산', group: 'doc' })).body.models).toBeNull();
  });

  it('[BH-_shell-022] 모델 — 엔터티 · 속성의 이름 · 물리명, 영역 이름 · 엔터티 순 · 엔터티 줄 먼저, 지운 영역 제외', async () => {
    expect(shape(await models('tda', '고객'))).toEqual(['가영역 v1 고객요구', '가영역 v1 고객요구.고객요구번호', '나영역 v1 고객기본', '나영역 v1 고객기본.고객번호', '다영역 v2 고객등급신규', '라영역 v1 고객비밀']);
    const [e, a] = (await models('tda', 'cust_no')); // 세 글자 이상 — 포함, 대소문자 무시
    expect(e).toEqual({ areaId: area.erp, areaName: '나영역', systemCode: 'ERP', ver: 1, entityId: 'e1', entityName: '고객기본', entityPhys: 'CUST_M', attrId: 'a1', attrName: '고객번호', attrPhys: 'CUST_NO' });
    expect(a!.attrName).toBe('주문고객번호');
  });

  it('역할별 — 담당 밖 영역 · 볼 수 없는 결재 중 버전은 빠지거나 마지막 확정본, 결재 문서는 열람 범위만', async () => {
    const ERP_ONLY = ['나영역 v1 고객기본', '나영역 v1 고객기본.고객번호', '다영역 v1 고객등급'];
    expect(shape(await models('tout', '고객'))).toEqual(ERP_ONLY); // 외주 모델러 — RQMS · 남의 결재 중 안 보임
    const ALL = ['가영역 v1 고객요구', '가영역 v1 고객요구.고객요구번호', ...ERP_ONLY];
    expect(shape(await models('tmod', '고객'))).toEqual(ALL);
    expect(shape(await models('tview', '고객'))).toEqual(ALL);
    expect(shape(await models('tadm', '고객'))).toEqual(ALL);
    const ids = async (who: string) => (await docs(who, '고객')).map((x: GlobalSearchDocHit) => x.id);
    expect(await ids('tda')).toEqual(['REQ-2026-0104', 'REQ-2026-0103']);
    expect((await docs('tda', '영역 고객')).map((x) => x.id)).toEqual(['REQ-2026-0102', 'REQ-2026-0101']);
    expect(await ids('tmod')).toEqual(['REQ-2026-0103']);
    expect(await ids('tout')).toEqual(['REQ-2026-0104']);
    expect(await ids('tview')).toEqual([]);
    expect(await ids('tadm')).toEqual([]);
    expect(await docs('tmod', 'req-2026-0103')).toEqual([{ id: 'REQ-2026-0103', title: '고객 용어 신청', type: 'dict', step: 'da' }]);
  });

  it('로그인 안 함 401 · 입력 오류 400(코드 · 칸)', async () => {
    expect((await search(null, { q: '고객' })).status).toBe(401);
    const bad = async (p: Record<string, string>) => { const r = await search('tmod', p); return [r.status, r.err.code, r.err.field]; };
    expect(await bad({ q: '  ' })).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'q']);
    expect(await bad({ q: 'a'.repeat(101) })).toEqual([400, 'VALIDATION_FORMAT', 'q']);
    expect(await bad({ q: 'a\0b' })).toEqual([400, 'VALIDATION_FORMAT', 'q']);
    expect(await bad({ q: 'a', group: 'x' })).toEqual([400, 'VALIDATION_FORMAT', 'group']);
    expect(await bad({ q: 'a', limit: '51' })).toEqual([400, 'VALIDATION_FORMAT', 'limit']);
    expect(await bad({ q: 'a', cursor: 'abc' })).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
    expect(await bad({ q: 'a', group: 'doc', cursor: 'abc' })).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
    const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
    for (const cursor of [b64('d:0000-01-01T00:00:00.000000Z|REQ-2026-0104'), `${b64('d:2026-12-04T00:00:00.000000Z|REQ-2026-0104')}=`]) {
      expect(await bad({ q: '정산', group: 'doc', cursor }), cursor).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
    }
    for (const cursor of [b64('m:-1'), `${b64('m:12')}==`]) expect(await bad({ q: '고객', group: 'model', cursor }), cursor).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
    const c = (await search('tout', { q: '정산', group: 'doc', limit: '1' })).body.docs!.nextCursor!;
    expect(await bad({ q: 'a', group: 'model', cursor: c })).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
  });

  it('검색어의 % · _ · \\ · 따옴표는 글자 그대로 — LIKE 특수 문자로 쓰이지 않는다', async () => {
    expect(shape(await models('tda', '100%'))).toEqual(['나영역 v1 고객기본.할인율_100%']);
    expect(await models('tda', '고%번호')).toEqual([]);
    expect(await models('tda', '고객_호')).toEqual([]);
    expect(await models('tda', '%')).toEqual([]);
    expect(await models('tda', "' or 1=1 --")).toEqual([]);
    expect(await models('tda', '\\')).toEqual([]);
  });

  it('[ARCH-13.2] 숨은 결과를 더해도 응답 · 커서가 같다 — 열람 필터가 쪽 제한 · nextCursor보다 먼저', async () => {
    const walk = async (group: 'doc' | 'model', text: string): Promise<string[]> => {
      const out: string[] = [];
      let cursor: string | null = null;
      do {
        const r = await search('tout', { q: text, group, limit: '2', ...(cursor ? { cursor } : {}) });
        expect(r.status, r.raw).toBe(200);
        out.push(r.raw);
        cursor = (group === 'doc' ? r.body.docs : r.body.models)!.nextCursor;
      } while (cursor);
      return out;
    };
    const both = async () => (await search('tout', { q: '고객' })).raw;
    const before = { d: await walk('doc', '정산'), m: await walk('model', '고객'), both: await both() };
    expect(before.d).toHaveLength(3);
    expect(before.m).toHaveLength(2);
    // 숨은 결과: 다른 시스템 모델(정렬 맨 앞) · 볼 수 없는 결재 중 버전의 항목 · 남의 신청 문서(가장 최근)
    for (let i = 0; i < 12; i++) await ent('rqms', 1, `h${i}`, `고객가${i}`, `CUST_H${i}`);
    for (let i = 0; i < 5; i++) await ent('rev', 2, `h${i}`, `고객감춤${i}`, `CUST_S${i}`);
    for (let i = 0; i < 5; i++) await ent('onlyRev', 1, `h${i}`, `고객감춤${i}`, `CUST_S${i}`);
    for (let i = 0; i < 7; i++) await dictDoc(`REQ-2026-09${i}0`, `정산 고객 ${i}`, 'tmod', `2026-12-0${i + 1}T01:00:00Z`);
    expect({ d: await walk('doc', '정산'), m: await walk('model', '고객'), both: await both() }).toEqual(before);
  });

  it('쪽 이어 보기 — 빠짐 · 겹침 없이 전체와 같다', async () => {
    const all = await models('tda', '고객');
    const got: GlobalSearchModelHit[] = [];
    let cursor: string | null = null;
    do {
      const r: GlobalSearchResult = (await search('tda', { q: '고객', group: 'model', limit: '3', ...(cursor ? { cursor } : {}) })).body;
      got.push(...r.models!.items);
      cursor = r.models!.nextCursor;
    } while (cursor);
    expect(got).toEqual(all);
    expect(new Set(got.map((x) => `${x.areaId}|${x.entityId}|${x.attrId}`)).size).toBe(all.length);
  });
});
