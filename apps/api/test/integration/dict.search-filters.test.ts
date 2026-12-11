import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { SEARCH_SPACE_CLASS } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-008 통합 — 사전 검색 필터 팝오버 조건(st · dg · fscope · fcha · since · flen · fdom · disc) · 최근 변경 순 · 목록 칸(eng · enactRound · scope)
// · contains 순위(F-767)를 실제 DB(앱 계정 neodb_app)로. 계약 = 007 조각 dict.openapi.json dictionarySearchItems.

type J = Record<string, unknown>;
type Item = { id: string; kind: string; name: string; eng?: string; enactRound?: string; scope?: string; targetSystem?: string | null; updatedAt: string; pending: boolean; pendingMine: boolean };
type Page = { items: Item[]; total: number; nextCursor: string | null };
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tmod2: ['modeler'], tda: ['da'], town: ['owner'] };

describe('통합: 사전 검색 필터 · 최근 변경 순(T-P3-008)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const owner = (text: string, params: unknown[] = []) => pg.owner.pool.query(text, params);

  async function req(method: 'GET' | 'POST', url: string, who: string, body?: unknown): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (method === 'POST') headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(body !== undefined ? { payload: body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let b: J = {};
    try { b = res.json(); } catch { b = { raw: res.body }; }
    return { status: res.statusCode, body: b, cookie: null, headers: res.headers as J, raw: res.body };
  }
  async function search(qs: Record<string, string>, who = 'tmod'): Promise<Page> {
    const r = await req('GET', `/dictionary/search?${new URLSearchParams(qs).toString()}`, who);
    expect(r.status, r.raw).toBe(200);
    return r.body as unknown as Page;
  }
  const ids = (p: Page) => p.items.map((x) => x.id).sort();

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await api.app.inject({ method: 'POST', url: '/api/v1/systems', headers: { 'idempotency-key': 'sys-erp' }, cookies: { neodb_sid: ck.tadm }, payload: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(s.statusCode, s.body).toBe(201);
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: 'ERP' });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    // 공통 판 하나(공통 항목은 판이 있어야 한다) + 공통 폐기 단어(원본 폐기 — disc)
    await owner(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T.1', 1, '2025-01-01', 1, 0, 0, 0, 0, 'h')`);
    await owner(`insert into dict.words (id, src, edition_ver, status, name, abbr, chosung, enact_round) values ('W-CD', 'common', 'T.1', 'retired', '폐기단어', 'FGDN', '', '3차')`);
    await owner(`insert into dict.domain_groups (id, src, name) values ('G-A', 'org', '그룹가'), ('G-B', 'org', '그룹나')`);
    await owner(`insert into dict.domains (id, src, name, chosung, group_id, data_type, length, scope, target_system) values
      ('D-1', 'org', '번호V10', '', 'G-A', 'VARCHAR', 10, 'common', null), ('D-2', 'org', '금액N50', '', 'G-B', 'NUMERIC', 50, 'system', 'ERP')`);
    await owner(`insert into dict.words (id, src, name, abbr, chosung, eng, enact_round, scope, target_system, updated_at) values
      ('W-1', 'org', '고객', 'CUST', '', 'Customer', '8차(2025.11)', 'common', null, now() - interval '60 days'),
      ('W-2', 'org', '계좌', 'ACNT', '', 'Account', '12', 'system', 'ERP', now() - interval '2 days'),
      ('W-3', 'org', '사용중지', 'STOP', '', '', '8차', 'common', null, now() - interval '90 days')`);
    await owner(`update dict.words set status = 'retired' where id = 'W-3'`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids, updated_at) values
      ('T-1', 'org', '고객번호', 'CUST_NO', '', 'D-1', '{W-1}', now() - interval '1 days'), ('T-2', 'org', '계좌금액', 'ACNT_AMT', '', 'D-2', '{W-2}', now() - interval '40 days')`);
    // F-767 — 대소문자만 다른 정확 · 앞부분 일치
    await owner(`insert into dict.words (id, src, name, abbr, chosung, updated_at) values ('W-C1', 'org', 'xCust', 'XC', '', now() - interval '100 days'), ('W-C2', 'org', 'Cust', 'CS', '', now() - interval '100 days'), ('W-C3', 'org', 'Custom', 'CM', '', now() - interval '100 days')`);
  });
  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[F-814 · F-819 · F-693] 목록 칸 — 영문명 eng · 제정차수 원문 enactRound · 적용 범위 scope · targetSystem(다섯 종류 모두)', async () => {
    const p = await search({ q: '계좌', kind: 'word' });
    expect(p.items[0]).toMatchObject({ id: 'W-2', eng: 'Account', enactRound: '12', scope: 'system', targetSystem: 'ERP' });
    const t = await search({ q: '고객번호', kind: 'term' });
    expect(t.items[0]).toMatchObject({ id: 'T-1', eng: '', enactRound: '', scope: 'common', targetSystem: null });
  });

  it('[F-305] 원본 폐기 — 기본은 공통 폐기 항목을 뺀다 · disc=1이면 포함 · 기관 사용 중지는 그대로', async () => {
    expect(ids(await search({ kind: 'word', src: 'common' }))).toEqual([]);
    expect(ids(await search({ kind: 'word', src: 'common', disc: '1' }))).toEqual(['W-CD']);
    expect(ids(await search({ st: 'retired', kind: 'word' }))).toEqual(['W-3']);
    expect(ids(await search({ st: 'retired', kind: 'word', disc: '1' }))).toEqual(['W-3', 'W-CD']);
  });

  it('[F-305] 도메인 그룹 · 길이 · 도메인 연결 · 적용 범위', async () => {
    expect(ids(await search({ dg: 'G-A' }))).toEqual(['D-1', 'T-1']);
    expect(ids(await search({ flen: '11-100' }))).toEqual(['D-2', 'T-2']);
    expect(ids(await search({ fdom: 'y' }))).toEqual(['T-1', 'T-2']);
    expect(ids(await search({ fdom: 'n' }))).toEqual([]);
    expect(ids(await search({ fscope: 'only-sys' }))).toEqual(['D-2', 'W-2']);
    const erp = ids(await search({ fscope: 'ERP', kind: 'domain' }));
    expect(erp).toEqual(['D-1', 'D-2']);
    expect(ids(await search({ fscope: 'HR', kind: 'domain' }))).toEqual(['D-1']);
  });

  it('[F-819 · BH-dictionary-219] 제정 차수 — 원문 앞 숫자(8차(2025.11) · 8차 → 8, 12 → 12)', async () => {
    expect(ids(await search({ fcha: '8' }))).toEqual(['W-1', 'W-3']);
    expect(ids(await search({ fcha: '12' }))).toEqual(['W-2']);
    const bad = await req('GET', '/dictionary/search?fcha=0', 'tmod');
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'fcha' });
  });

  it('[F-305] 변경일 — 최근 7 · 30일 안에 바뀐 항목', async () => {
    expect(ids(await search({ since: '7', kind: 'word' }))).toEqual(['W-2']);
    expect(ids(await search({ since: '30', kind: 'term' }))).toEqual(['T-1']);
  });

  it('[BH-dictionary-031 · 032] 최근 변경 순 — sort=recent&src=org&limit=8 · 변경일 내림차순 · nextCursor 없음', async () => {
    const p = await search({ sort: 'recent', src: 'org', limit: '8' });
    expect(p.items).toHaveLength(8);
    const at = p.items.map((x) => x.updatedAt);
    expect([...at].sort().reverse()).toEqual(at);
    // 같은 변경일(D-1 · D-2 — 한 문장으로 넣음, W-C* — 100일 전)은 id 순
    expect(p.items.map((x) => x.id)).toEqual(['D-1', 'D-2', 'T-1', 'W-2', 'T-2', 'W-1', 'W-3', 'W-C1']);
    expect(p.nextCursor).toBeNull();
    expect(p.total).toBe(10); // 기관 항목 전부(단어 6 · 도메인 2 · 용어 2 — 기관 사용 중지 포함)
    expect((await search({ sort: 'recent', src: 'org', limit: '8', page: '2' })).items.map((x) => x.id)).toEqual(['W-C2', 'W-C3']);
  });

  it('[F-305] 상태 칩 — 신청 중 · 내 신청 중(신청자) · 보완 필요(내 신청의 반려 항목) · 안 씀', async () => {
    const r = await req('POST', '/approvals', 'tmod', {
      type: 'dict', basket: 'b-f1', title: '필터 시험', why: '상태 칩',
      items: [{ key: 'c', kind: 'word', op: 'change', itemId: 'W-1', itemVer: 1, name: '고객', abbr: 'CUST', after: { description: '새 설명' } }],
    });
    expect(r.status, r.raw).toBe(201);
    const docId = (r.body as { id: string }).id;
    expect(ids(await search({ st: 'pending' }, 'tmod2'))).toEqual(['W-1']);
    expect(ids(await search({ st: 'mine' }, 'tmod'))).toEqual(['W-1']);
    expect(ids(await search({ st: 'mine' }, 'tmod2'))).toEqual([]);
    expect(ids(await search({ st: 'needFix' }, 'tmod'))).toEqual([]);
    await owner(`update appr.doc_items set status = 'rejected', reject_why = '설명 보완' where doc_id = $1`, [docId]);
    expect(ids(await search({ st: 'needFix' }, 'tmod'))).toEqual(['W-1']);
    expect(ids(await search({ st: 'needFix' }, 'tmod2'))).toEqual([]);
    // 안 씀 — 모델이 없어 유효 항목 전부(사용 중지 · 공통 폐기 제외)
    const un = ids(await search({ st: 'unused', kind: 'word' }));
    expect(un).toEqual(['W-1', 'W-2', 'W-C1', 'W-C2', 'W-C3']);
  });

  it('[F-1043 · BH-dictionary-039] 내 신청 중 — 진행 중 추가 신청의 새 이름도(나만 · 검색어 · 종류 · 출처 · 적용 범위 · 쪽 · 최근 순), 신청 중 · 전체에는 안 나온다', async () => {
    const r = await req('POST', '/approvals', 'tmod', {
      type: 'dict', basket: 'b-f2', title: '새 이름', why: '추가',
      items: [
        { key: 'a', kind: 'word', op: 'add', name: '새싹', abbr: 'SPRT', after: { name: '새싹', abbr: 'SPRT', eng: 'Sprout', description: '새로 돋는 싹', scope: 'common' } },
        { key: 'b', kind: 'word', op: 'add', name: '새벽', abbr: 'DAWN', after: { name: '새벽', abbr: 'DAWN', eng: 'Dawn', description: '이른 아침', scope: 'system', targetSystem: 'ERP' } },
      ],
    });
    expect(r.status, r.raw).toBe(201);
    const docId = (r.body as { id: string }).id;
    const names = async (qs: Record<string, string>, who = 'tmod') => (await search({ st: 'mine', kind: 'word', ...qs }, who)).items.map((x) => x.name);
    const p = await search({ st: 'mine', q: '새싹' });
    expect(p.total).toBe(1);
    expect(p.items[0]).toMatchObject({ kind: 'word', src: 'org', name: '새싹', abbr: 'SPRT', eng: 'Sprout', ver: 0, pending: true, pendingMine: true, pendingDoc: docId, use: 0, scope: 'common' });
    expect(await names({ q: '새싹' }, 'tmod2')).toEqual([]);
    expect(await names({})).toEqual(expect.arrayContaining(['새싹', '새벽', '고객']));
    expect(await names({ q: 'dawn' })).toEqual(['새벽']);
    expect(await names({ q: 'ㅅㅆ' })).toEqual(['새싹']);
    expect(await names({ src: 'common' })).toEqual([]);
    expect(await names({ kind: 'term' })).toEqual([]);
    expect(await names({ fscope: 'only-sys' })).toEqual(['새벽']);
    expect(await names({ since: '7', sort: 'recent', src: 'org' })).toEqual(expect.arrayContaining(['새싹', '새벽']));
    expect(await names({ dg: 'G-A' })).toEqual([]);
    // 쪽 넘김 — 한 건씩 넘겨도 빠짐 · 겹침 없음
    const all = (await search({ st: 'mine' })).items.map((x) => x.id).sort();
    const seen: string[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const pg1: Page = await search({ st: 'mine', limit: '1', ...(cursor ? { cursor } : {}) });
      seen.push(...pg1.items.map((x) => x.id));
      cursor = pg1.nextCursor;
    }
    expect(seen.sort()).toEqual(all);
    // 새 이름은 다른 조건에는 나오지 않는다(남에게 이름이 새지 않게)
    expect((await search({ st: 'pending', q: '새싹' }, 'tmod2')).items).toEqual([]);
    expect((await search({ q: '새싹' })).items).toEqual([]);
    // 도메인 연결 있음 · 없음(TP3048-04) — 신청 값의 도메인이 사용 중인 사전 도메인이면 있음
    await owner(`insert into appr.doc_items (doc_id, key, seq, kind, op, name, abbr, after) values
      ($1, 't1', 11, 'term', 'add', '새싹번호', 'SPRT_NO', '{"dom":"번호V10"}'), ($1, 't2', 12, 'term', 'add', '새벽번호', 'DAWN_NO', '{"dom":"없는도메인"}')`, [docId]);
    expect(await names({ kind: 'term', fdom: 'y' })).toEqual(['새싹번호']);
    expect(await names({ kind: 'term', fdom: 'n' })).toEqual(['새벽번호']);
    // 항목 하나만 반려되고 결재가 이어지면 그 이름은 빠진다 — 목록 · 전체 수(TP3048-01)
    const before = await search({ st: 'mine', kind: 'word' });
    expect(before.items.map((x) => x.name)).toEqual(expect.arrayContaining(['새싹', '새벽']));
    await owner(`update appr.doc_items set status = 'rejected', reject_why = '설명 보완' where doc_id = $1 and key = 'a'`, [docId]);
    const rest = await search({ st: 'mine', kind: 'word' });
    expect(rest.items.map((x) => x.name)).not.toContain('새싹');
    expect(rest.items.map((x) => x.name)).toContain('새벽');
    expect(rest.total).toBe(before.total - 1);
    await owner(`update appr.doc_items set status = 'pending', reject_why = null where doc_id = $1 and key = 'a'`, [docId]);
    expect(await names({ q: '새싹' })).toEqual(['새싹']);
    await owner(`update appr.documents set step = 'withdrawn', done_at = now() where id = $1`, [docId]);
    expect(await names({ q: '새싹' })).toEqual([]);
  });

  it('[BH-dictionary-043] 도메인 행의 형식(domainFormat) — ‘{그룹} · 타입(길이)’, 도메인이 아닌 행에는 없다', async () => {
    const p = await search({ kind: 'domain', flen: '11-100' });
    expect(p.items.map((x) => (x as Item & { domainFormat?: string }).domainFormat)).toEqual(['그룹나 · NUMERIC(50)']);
    expect((await search({ kind: 'word', q: '계좌' })).items.every((x) => !('domainFormat' in x))).toBe(true);
  });

  it('[F-767] match=contains 순위 — 정확(약어 CUST · 대소문자만 다른 이름 Cust) → 앞부분(Custom) → 포함(xCust)', async () => {
    const p = await search({ q: 'cust', match: 'contains', kind: 'word' });
    // 고치기 전: Custom(앞부분 · 6자)이 포함 순위로 내려가 xCust(5자) 뒤였다
    expect(p.items.map((x) => x.id)).toEqual(['W-1', 'W-C2', 'W-C3', 'W-C1']);
  });

  it('[F-693 · BH-dictionary-069] 상세 적용 범위 — 다섯 종류 모두 scope · targetSystem · [F-306] 형식단어는 같은 분류 도메인 전부(relations.domains)', async () => {
    const w = await req('GET', '/dictionary/word/W-2', 'tmod');
    expect(w.status, w.raw).toBe(200);
    expect(w.body).toMatchObject({ scope: 'system', targetSystem: 'ERP' });
    expect((await req('GET', '/dictionary/term/T-1', 'tmod')).body).toMatchObject({ scope: 'common', targetSystem: null });
    await owner(`insert into dict.domain_classes (id, src, group_id, name) values ('C-1', 'org', 'G-A', '번호')`);
    await owner(`update dict.domains set class_id = 'C-1' where id in ('D-1', 'D-2')`);
    await owner(`insert into dict.words (id, src, name, abbr, chosung, is_format, domain_class_id) values ('W-F', 'org', '번호', 'NO', '', true, 'C-1')`);
    const f = await req('GET', '/dictionary/word/W-F', 'tmod');
    expect((f.body.relations as { domains: { items: Array<{ id: string }>; total: number } }).domains).toMatchObject({ total: 2, items: [{ id: 'D-2' }, { id: 'D-1' }] });
    expect(((await req('GET', '/dictionary/word/W-1', 'tmod')).body.relations as J).domains).toBeUndefined();
  });

  it('[F-371 · F-400] 금칙어 순위 SQL의 공백 지우기 = 목업 JS \\s 집합(SEARCH_SPACE_CLASS) — PostgreSQL 18(en_US)에서도 NBSP · U+3000 · U+FEFF를 지운다', async () => {
    const r = await pg.pool.query<{ v: string }>(`select regexp_replace('초기' || chr(160) || '값' || chr(12288) || '수' || chr(65279) || '치 끝', $1, '', 'g') as v`, [SEARCH_SPACE_CLASS]);
    expect(r.rows[0]!.v).toBe('초기값수치끝');
  });

  it('[TP3008-01] 검색어 + 숫자 필터가 같은 값 — 자리표시를 공유하지 않는다(fcha · flen 경계값)', async () => {
    // 고치기 전: q=8&fcha=8이 같은 $n을 글자(like) · 숫자(::numeric)로 함께 써 PostgreSQL 연산자 오류(500)
    expect(ids(await search({ q: '8', fcha: '8' }))).toEqual([]);
    expect(ids(await search({ q: '12', fcha: '12' }))).toEqual([]);
    expect(ids(await search({ q: '8', fcha: '8', match: 'contains' }))).toEqual([]);
    // 경계값 — 하한 · 상한이 검색어와 같은 글자(포함 검색: 번호V10 · 금액N50)
    expect(ids(await search({ q: '10', flen: '10-10', match: 'contains' }))).toEqual(['D-1']);
    expect(ids(await search({ q: '50', flen: '50-50', match: 'contains' }))).toEqual(['D-2']);
    expect(ids(await search({ q: '50', flen: '10-50', match: 'contains' }))).toEqual(['D-2']);
    expect(ids(await search({ q: '10', flen: '11-50', match: 'contains' }))).toEqual([]);
    expect(ids(await search({ q: '10', flen: '1-10', fcha: '10' }))).toEqual([]);
  });

  it('[TP3008-03] 도메인 연결 — 반영된 사용 중 도메인만 연결로 본다(목업 dictionary.html 284 · app.js 1648 knownDomains)', async () => {
    await owner(`insert into dict.domains (id, src, name, chosung, group_id, data_type, length) values ('D-9', 'org', '중지V9', '', 'G-A', 'VARCHAR', 9)`);
    await owner(`update dict.domains set status = 'retired' where id = 'D-9'`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-9', 'org', '중지용어', 'STOP_TRM', '', 'D-9', '{W-3}')`);
    try {
      expect(ids(await search({ fdom: 'y' }))).toEqual(['T-1', 'T-2']);
      expect(ids(await search({ fdom: 'n' }))).toEqual(['T-9']);
    } finally {
      await owner(`delete from dict.terms where id = 'T-9'`);
      await owner(`delete from dict.domains where id = 'D-9'`);
    }
  });

  it('[F-305] 필터 400 — 모르는 상태 · 하한 > 상한 · disc 빈 값 · recent + cursor', async () => {
    for (const qs of ['st=x', 'flen=10-1', 'disc=', 'since=3', 'fdom=z']) {
      const b = await req('GET', `/dictionary/search?${qs}`, 'tmod');
      expect(b.status, qs).toBe(400);
      expect(b.body.code, qs).toBe('VALIDATION_FORMAT');
    }
  });
});
