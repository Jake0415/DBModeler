import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002 통합 — 공통 행정표준코드 목록(kind=code · src=common): 소관기관 · 원문 조건 · match=list 칸별 일치(총건수 · 쪽 전에) · 목록 칸 ·
// 머리 집계(열람 범위 적용 — TP4001-02 · F-1305). 계약 = dict.openapi.json dictionarySearchItems(T-P4-001).

type J = Record<string, unknown>;
type Item = { id: string; kind: string; codeValueCount?: number; partial?: boolean; orgName?: string | null; linkedTermCount?: number; supplemented?: boolean };
type Page = { items: Item[]; total: number; totalCapped: boolean; nextCursor: string | null; mode: string; commonCodeSummary?: { codes: number; partial: number; full: number; linkedTerms: number; orgs: Array<{ org: string | null; count: number }> } };
const ACCOUNTS: Record<string, Role[]> = { terp: ['modeler'], thr: ['modeler'] };

describe('통합: 공통 행정표준코드 목록 검색(T-P4-002)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const owner = (text: string, params: unknown[] = []) => pg.owner.pool.query(text, params);
  async function get(qs: Record<string, string>, who = 'terp') {
    const res = await api.app.inject({ method: 'GET', url: `/api/v1/dictionary/search?${new URLSearchParams(qs).toString()}`, cookies: { neodb_sid: ck[who]! } });
    return { status: res.statusCode, body: res.json() as J & Page };
  }
  async function search(qs: Record<string, string>, who = 'terp'): Promise<Page> {
    const r = await get({ kind: 'code', src: 'common', ...qs }, who);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  }
  const ids = (p: Page) => p.items.map((x) => x.id).sort();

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
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: id === 'terp' ? 'ERP' : 'HR' });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    // 시스템 범위만 보는 사람 — 다른 시스템의 시스템 전용 코드는 숨는다(R-28)
    await owner(`update iam.users set view_scope = 'sys' where id in ('terp', 'thr')`);
    await owner(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T.1', 1, '2025-01-01', 0, 0, 0, 0, 4, 'h')`);
    await owner(`insert into dict.codes (id, src, edition_ver, name, abbr, chosung, org_name, partial, scope, target_system) values
      ('CC-1', 'common', 'T.1', '성별코드', 'SEX_CD', 'ㅅㅂㅋㄷ', '행정안전부', false, 'common', null),
      ('CC-2', 'common', 'T.1', '국가코드', 'NATN_CD', 'ㄱㄱㅋㄷ', ' 외교부 ', true, 'common', null),
      ('CC-3', 'common', 'T.1', '지역코드', 'AREA_CD', 'ㅈㅇㅋㄷ', '', true, 'common', null),
      ('CC-H', 'common', 'T.1', '인사등급코드', 'HR_GRD_CD', 'ㅇㅅㄷㄱㅋㄷ', '행정안전부', true, 'system', 'HR')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('CC-1', 'M', '남', 1, 'active'), ('CC-1', 'F', '여', 2, 'active'), ('CC-1', 'X', '옛값', 3, 'retired'), ('CC-H', '1', '일', 1, 'active')`);
    await owner(`insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-1', 'org', '코드C10', '', 'CHAR', 10)`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, code_id) values ('T-1', 'org', '고객성별', 'CUST_SEX', '', 'D-1', 'CC-1'), ('T-2', 'org', '거래국가', 'TRD_NATN', '', 'D-1', 'CC-2'), ('T-3', 'org', '옛국가', 'OLD_NATN', '', 'D-1', 'CC-2'), ('T-H', 'org', '인사등급', 'HR_GRD', '', 'D-1', 'CC-H')`);
    await owner(`update dict.terms set status = 'retired' where id = 'T-3'`);
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-std-common-004] 공통 코드 행 칸 — 코드값 수(사용 중지 포함) · 원문 일부 · 소관기관(없으면 null) · 연결 용어 수(사용 중지 용어 제외) · 보완 담음', async () => {
    const p = await search({});
    expect(ids(p)).toEqual(['CC-1', 'CC-2', 'CC-3']);
    const by = new Map(p.items.map((x) => [x.id, x]));
    expect(by.get('CC-1')).toMatchObject({ codeValueCount: 3, partial: false, orgName: '행정안전부', linkedTermCount: 1, supplemented: false });
    expect(by.get('CC-2')).toMatchObject({ codeValueCount: 0, partial: true, orgName: '외교부', linkedTermCount: 1 });
    expect(by.get('CC-3')).toMatchObject({ orgName: null, linkedTermCount: 0 });
    // 다른 검색(공통 코드 목록이 아님)에는 칸 · 집계가 없다
    const other = await get({ kind: 'code', src: 'all' });
    expect(other.status).toBe(200);
    expect(other.body.commonCodeSummary).toBeUndefined();
    expect(other.body.items.find((x) => x.id === 'CC-1')).not.toHaveProperty('codeValueCount');
  });

  it('[BH-std-common-006][BH-std-common-008] 머리 집계는 열람 범위를 적용한 전체 기준 — 숨긴 시스템 전용 코드는 어디에도 세지 않고, 검색 조건과 무관', async () => {
    const want = { codes: 3, partial: 2, full: 1, linkedTerms: 2, orgs: [{ org: '외교부', count: 1 }, { org: '행정안전부', count: 1 }, { org: null, count: 1 }] };
    expect((await search({})).commonCodeSummary).toEqual(want);
    expect((await search({ q: '성별', match: 'list', org: '행정안전부', part: 'f' })).commonCodeSummary).toEqual(want);
    // HR 담당은 CC-H(HR 전용)를 본다 — 같은 기관 건수 · 원문 일부 · 연결 용어에 들어간다
    const hr = await search({}, 'thr');
    expect(ids(hr)).toEqual(['CC-1', 'CC-2', 'CC-3', 'CC-H']);
    expect(hr.commonCodeSummary).toEqual({ codes: 4, partial: 3, full: 1, linkedTerms: 3, orgs: [{ org: '외교부', count: 1 }, { org: '행정안전부', count: 2 }, { org: null, count: 1 }] });
  });

  it('[BH-std-common-006] 소관기관 — 그 기관 코드만 · ‘-’ = 표기 없는 코드만(앞뒤 공백 무시)', async () => {
    expect(ids(await search({ org: '외교부' }))).toEqual(['CC-2']);
    expect(ids(await search({ org: '-' }))).toEqual(['CC-3']);
    const r = await get({ kind: 'code', src: 'all', org: '외교부' });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'org' });
  });

  it('[BH-std-common-007] 원문 칩 — p 원문 일부 · f 원문 전체, 모르는 값은 400', async () => {
    expect(ids(await search({ part: 'p' }))).toEqual(['CC-2', 'CC-3']);
    expect(ids(await search({ part: 'f' }))).toEqual(['CC-1']);
    const r = await get({ kind: 'code', src: 'common', part: 'x' });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'part' });
  });

  it('[BH-std-common-005] match=list — 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어 칸별 일치를 총건수 · 쪽 전에 건다(초성 · 여러 단어)', async () => {
    // 연결 용어 이름으로
    const a = await search({ q: '거래국가', match: 'list' });
    expect(ids(a)).toEqual(['CC-2']);
    expect(a).toMatchObject({ total: 1, totalCapped: false, nextCursor: null, mode: 'all' });
    // 소관기관 칸 + 여러 단어 AND
    expect(ids(await search({ q: '행정 성별', match: 'list' }))).toEqual(['CC-1']);
    // 초성
    expect(ids(await search({ q: 'ㅈㅇㅋ', match: 'list' }))).toEqual(['CC-3']);
    // 숨긴 코드는 칸이 맞아도 나오지 않는다
    expect(ids(await search({ q: '인사등급', match: 'list' }))).toEqual([]);
    // 쪽 나누기 — 걸러진 건수 기준(total 2, limit 1이면 쪽마다 1건, cursor 없음)
    const p1 = await search({ q: '_cd', match: 'list', part: 'p', limit: '1' });
    expect(p1.total).toBe(2);
    expect(p1.items).toHaveLength(1);
    expect(p1.nextCursor).toBeNull();
    const p2 = await search({ q: '_cd', match: 'list', part: 'p', limit: '1', page: '2' });
    expect(p2.items).toHaveLength(1);
    expect(p2.items[0]!.id).not.toBe(p1.items[0]!.id);
    // 공통 코드 목록이 아니면 400
    const bad = await get({ kind: 'code', src: 'org', q: 'x', match: 'list' });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'match' });
  });

  it('[BH-std-common-004] 보완 담음 — 내가 고르는 중인 공통표준 묶음에 코드값 보완을 담은 코드만(다른 사람 묶음 · 버린 묶음은 아님)', async () => {
    const batch = async (by: string, status: string) => {
      const { rows } = await owner(
        `insert into intake.common_batches (id, no, by, ver, file_name, file_key, file_bytes, file_sha256, rows_total, status, expires_at)
         values (gen_random_uuid(), 'CE-2026-' || lpad((floor(random() * 90000) + 10000)::text, 5, '0'), $1, '2026.01', 'f.xlsx', 'k', 1, repeat('a', 64), 1, $2, now() + interval '1 day') returning id`,
        [by, status]);
      return rows[0].id as string;
    };
    const mine = await batch('terp', 'ready');
    const others = await batch('thr', 'ready');
    const done = await batch('terp', 'discarded');
    const row = (b: string, code: string) => owner(`insert into intake.common_batch_rows (batch_id, n, key, change, kind, name, item_id, item_ver, supplement, picked) values ($1, 1, $2, 'change', 'code', 'x', $3, 1, true, true)`, [b, `change:${code}`, code]);
    await row(mine, 'CC-1');
    await row(others, 'CC-2');
    await row(done, 'CC-3');
    const by = new Map((await search({})).items.map((x) => [x.id, x.supplemented]));
    expect(Object.fromEntries(by)).toEqual({ 'CC-1': true, 'CC-2': false, 'CC-3': false });
  });

  it('[BH-std-common-004][BH-std-common-006] 원문 표기 ‘-’도 소관기관 표기 없음 — 행 · 상세 orgName null · 집계 org null(맨 끝) · ‘-’ 고르기에 들어감(T-P4-G6S9, 목업 std-common.html 235 ~ 243)', async () => {
    await owner(`update dict.codes set org_name = ' - ' where id = 'CC-3'`);
    try {
      const p = await search({});
      expect(p.items.find((x) => x.id === 'CC-3')).toMatchObject({ orgName: null });
      expect(p.commonCodeSummary?.orgs).toEqual([{ org: '외교부', count: 1 }, { org: '행정안전부', count: 1 }, { org: null, count: 1 }]);
      expect(ids(await search({ org: '-' }))).toEqual(['CC-3']);
      const d = await api.app.inject({ method: 'GET', url: '/api/v1/dictionary/code/CC-3', cookies: { neodb_sid: ck.terp! } });
      expect(d.statusCode).toBe(200);
      expect((d.json() as { code?: { orgName: string | null } }).code?.orgName).toBeNull();
    } finally {
      await owner(`update dict.codes set org_name = '' where id = 'CC-3'`);
    }
  });
});
