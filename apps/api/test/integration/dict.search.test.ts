import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS } from '@neodb/domain';
import { chosungOf, encodeSearchCursor } from '@neodb/rules';
import { loadCommonEdition, unpackEdition, type PackedEdition } from '../../../../packages/db/src/dict-seed.js';
import { encodeDictCursor, parseSearchQuery } from '../../src/dict/dict.query.js';
import { buildSearchSql } from '../../src/dict/dict.sql.js';
import { buildSearchSql as legacySearchSql } from '../fixtures/dict-search-legacy.sql.js';
import { AUTH_REQUIRED, PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-102 사전 검색 · 상세 · 공통표준 판 목록 통합 시험 — Testcontainers DB에 공통표준 2025.11(16,648건)을 적재하고 앱 계정으로 부른다.
 * 추적 ID: ST-R03(API 쪽 — 빈 검색 = 전체 · 건수 · 1,000건 캡). 화면 쪽은 T-P2-103.
 */
const seedFile = fileURLToPath(new URL('../../../../packages/db/seed-data/common-2025.11.json', import.meta.url));
const COMMON_TOTAL = 16_648;
/** 9개 시험 계정 + 겸임 · 업무 담당자 — 모두 dict.view(역할 *) */
const ALLOWED = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'town2', 'taud', 'tview', 'tmulti', 'tbiz'];

let pg: TestPg;
let api: TestApi;
const cookies: Record<string, string> = {};

type Item = { id: string; kind: string; src: string; name: string; abbr: string; domainName: string | null };
type Page = { items: Item[]; total: number; totalCapped: boolean; nextCursor: string | null; mode: string };
type Rel = { items: Item[]; total: number };
/** 상세 응답(계약 DictItemDetail) 중 시험이 보는 칸 */
type Detail = Record<string, unknown> & {
  updatedAt: string;
  word: Record<string, unknown> | null;
  domain: Record<string, unknown> | null;
  term: Record<string, unknown> | null;
  code: { values: Record<string, unknown>[] } | null;
  relations: { words: Rel; terms: Rel; domain: Item | null; codes: Rel };
};
const get = (url: string, who = 'tda'): Promise<Reply> => api.call('GET', `/api/v1/dictionary${url}`, { cookie: cookies[who] });
const search = async (qs: Record<string, string>, who = 'tda'): Promise<Page> => {
  const r = await get(`/search?${new URLSearchParams(qs).toString()}`, who);
  expect(r.status, r.raw).toBe(200);
  return r.body as unknown as Page;
};

beforeAll(async () => {
  pg = await startMigratedPg();
  await loadCommonEdition(pg.owner.db, unpackEdition(JSON.parse(readFileSync(seedFile, 'utf8')) as PackedEdition));
  for (const a of TEST_ACCOUNTS.filter((x) => ALLOWED.includes(x.id) || x.id === 'tdatmp')) {
    const until = a.untilDays === undefined ? null : new Date(Date.now() + a.untilDays * 86_400_000).toISOString().slice(0, 10);
    await addUser(pg.db, { id: a.id, roles: [...a.roles], until, temp: a.pwTemp ?? false });
  }
  api = await startApi(appUrl(pg));
  for (const id of [...ALLOWED, 'tdatmp']) {
    const r = await api.login(id, PW);
    expect(r.status, `${id} ${r.raw}`).toBe(200);
    cookies[id] = r.cookie!;
  }
});
afterAll(async () => {
  await api?.close();
  await pg?.stop();
});

describe('[T-P2-102] 사전 검색 API', () => {
  it('[ST-R03] 빈 검색 = 전체 — 정확한 건수 16,648(공통 판, 상한 없음) · 이름 · id · 종류 순 50건 · 다음 쪽 cursor', async () => {
    // [T-P3-008 · F-305] 원본 폐기(공통 retired)는 기본으로 뺀다(계약 disc 0 · 생략) — 공통 판 전체는 disc=1
    const retired = (await pg.pool.query<{ n: number }>(`select (select count(*) from dict.words where status = 'retired') + (select count(*) from dict.terms where status = 'retired') + (select count(*) from dict.codes where status = 'retired') + (select count(*) from dict.domains where status = 'retired')::int as n`)).rows[0]!.n;
    expect(Number(retired)).toBeGreaterThan(0);
    expect((await search({})).total).toBe(COMMON_TOTAL - Number(retired));
    const p = await search({ disc: '1' });
    expect(p).toMatchObject({ total: COMMON_TOTAL, totalCapped: false, mode: 'all' });
    expect(p.items).toHaveLength(50);
    expect(p.nextCursor).toBe(encodeSearchCursor({ name: p.items[49]!.name, id: `${p.items[49]!.kind}:${p.items[49]!.id}` })); // id 칸 = 종류:id(TP2102-02)
    const order = (await pg.pool.query<{ id: string }>(`select id from (select id, name, 'word' as kind from dict.words union all select id, name, 'domain' from dict.domains union all select id, name, 'term' from dict.terms
      union all select id, name, 'entity-term' from dict.entity_terms union all select id, name, 'code' from dict.codes) u order by name, id, kind limit 50`)).rows.map((r) => r.id);
    expect(p.items.map((i) => i.id)).toEqual(order);
    expect((await search({ src: 'common', disc: '1' })).total).toBe(COMMON_TOTAL);
    expect((await search({ src: 'org' })).total).toBe(0);
  });

  it('[ST-R03] cursor로 1만 건 뒤도 — page 200(9,951 ~ 10,000) 다음은 nextCursor로, 직접 SQL과 같은 순서', async () => {
    const p200 = await search({ page: '200', limit: '50', disc: '1' });
    expect(p200.nextCursor).not.toBeNull();
    const after = await search({ cursor: p200.nextCursor!, disc: '1' });
    const want = (await pg.pool.query<{ id: string }>(`select id from (select id, name, 'word' as kind from dict.words union all select id, name, 'domain' from dict.domains union all select id, name, 'term' from dict.terms
      union all select id, name, 'entity-term' from dict.entity_terms union all select id, name, 'code' from dict.codes) u order by name, id, kind offset 10000 limit 50`)).rows.map((r) => r.id);
    expect(after.items.map((i) => i.id)).toEqual(want);
    expect(after.total).toBe(COMMON_TOTAL);
    const r = await get('/search?page=201&limit=50');
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'page' });
  });

  it('[F-287] page ≥ 2 + cursor = 400 field cursor · [D-032] 검색어 + cursor = 400 field cursor · 깨진 cursor = 400 VALIDATION_MALFORMED', async () => {
    const c = encodeSearchCursor({ name: '가', id: 'W-C0001' });
    expect((await get(`/search?page=2&cursor=${c}`)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    expect((await get(`/search?q=${encodeURIComponent('고객')}&cursor=${c}`)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    const bad = await get('/search?cursor=@@');
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    expect((await get(`/search?q=${'가'.repeat(101)}`)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'q' });
    expect((await get('/search?kind=table')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
  });

  it('2글자 = 이름 · 약어 앞부분 일치만(mode prefix)', async () => {
    const p = await search({ q: '고객', limit: '200' });
    expect(p.mode).toBe('prefix');
    expect(p.items.length).toBeGreaterThan(0);
    for (const i of p.items) expect(i.name.startsWith('고객') || i.abbr.startsWith('고객'), i.name).toBe(true);
    for (const i of (await search({ q: '통상', limit: '200' })).items) expect(i.name.startsWith('통상'), i.name).toBe(true); // 설명으로 찾지 않는다
  });

  it('[D-085] match=contains — 2글자도 용어명 · 약어(대문자) 포함 일치 · 80건 + 총건수 · 정확 → 앞부분 → 포함 순 · 설명으로 찾지 않음 · % 이스케이프', async () => {
    const auto = await search({ q: '번호', kind: 'term', limit: '80' });
    const p = await search({ q: '번호', kind: 'term', limit: '80', match: 'contains' });
    expect(p.mode).toBe('contains');
    expect(p.items).toHaveLength(80);
    expect(p.total).toBeGreaterThan(auto.total); // 앞부분(auto)보다 많다 — ‘<n>건 중 80건’
    for (const i of p.items) expect(i.name.includes('번호') || i.abbr.includes('번호'), i.name).toBe(true);
    expect(p.items.some((i) => !i.name.startsWith('번호')), '이름 가운데 ‘번호’').toBe(true);
    const firstMid = p.items.findIndex((i) => !i.name.startsWith('번호'));
    expect(p.items.slice(firstMid).every((i) => !i.name.startsWith('번호'))).toBe(true); // 앞부분 → 포함 순
    const ab = await search({ q: 'no', kind: 'term', limit: '200', match: 'contains' });
    expect(ab.items.length).toBeGreaterThan(0);
    for (const i of ab.items) expect(i.name.toUpperCase().includes('NO') || i.abbr.includes('NO'), i.abbr).toBe(true);
    for (const i of (await search({ q: '통상', kind: 'term', limit: '200', match: 'contains' })).items) expect(i.name.includes('통상'), i.name).toBe(true); // 설명(search_extra)으로 찾지 않는다
    expect((await search({ q: '%', kind: 'term', match: 'contains' })).total).toBe(0); // % 는 글자 그대로
    const bad = await get('/search?q=%EB%B2%88%ED%98%B8&match=prefix');
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'match' });
  });

  it('[TPG6F24-01] match=contains에 초성만 입력하면 초성 열을 보지 않는다 — 이름 · 약어에 입력이 없는 용어는 안 나온다(초성 검색은 auto)', async () => {
    const auto = await search({ q: 'ㄱㄱ', kind: 'term', limit: '200' });
    expect(auto.total).toBeGreaterThan(0); // auto = 초성 앞부분(사전 화면 회귀 없음)
    const p = await search({ q: 'ㄱㄱ', kind: 'term', limit: '200', match: 'contains' });
    for (const i of p.items) expect(i.name.includes('ㄱㄱ') || i.abbr.includes('ㄱㄱ'), i.name).toBe(true);
    expect(p.total).toBe(0);
  });

  it('[TPG6F24-02] match=name — 이름 포함만(약어만 맞는 용어 제외) · 정확 → 앞부분 → 포함 순', async () => {
    const c = await search({ q: 'no', kind: 'term', limit: '200', match: 'contains' });
    expect(c.items.some((i) => !i.name.toUpperCase().includes('NO')), '약어로만 맞는 용어(contains)').toBe(true);
    const n = await search({ q: 'no', kind: 'term', limit: '200', match: 'name' });
    for (const i of n.items) expect(i.name.toUpperCase().includes('NO'), `${i.name} ${i.abbr}`).toBe(true);
    const p = await search({ q: '번호', kind: 'term', limit: '30', match: 'name' });
    expect(p.mode).toBe('contains');
    expect(p.items).toHaveLength(30);
    for (const i of p.items) expect(i.name.includes('번호'), i.name).toBe(true);
    const firstMid = p.items.findIndex((i) => !i.name.startsWith('번호'));
    if (firstMid >= 0) expect(p.items.slice(firstMid).every((i) => !i.name.startsWith('번호'))).toBe(true);
  });

  it('3글자 이상 = 부분 일치(mode contains — 이름 가운데 · 설명 · 약어)', async () => {
    const p = await search({ q: '섭취참고', kind: 'term' });
    expect(p.mode).toBe('contains');
    expect(p.items.map((i) => i.id)).toContain('T-C00001'); // 1회섭취참고량명 — 이름 가운데
    expect((await search({ q: '통상적으로', kind: 'term', limit: '200' })).items.map((i) => i.id)).toContain('T-C00001'); // 설명(search_extra)
  });

  it('초성만 = 초성 열 앞부분(2자)', async () => {
    const p = await search({ q: 'ㄱㄱ', limit: '200' });
    expect(p.items.length).toBeGreaterThan(0);
    for (const i of p.items) expect(chosungOf(i.name).startsWith('ㄱㄱ'), i.name).toBe(true);
  });

  it('여러 단어 — 단어마다 AND(순서 무관) · 붙여 쓴 말', async () => {
    expect((await search({ q: '참고량 1회섭취', kind: 'term' })).items.map((i) => i.id)).toContain('T-C00001');
    expect((await search({ q: '1회섭취 참고량명', kind: 'term' })).items.map((i) => i.id)).toContain('T-C00001');
    expect((await search({ q: '참고량 없는단어zz' })).total).toBe(0);
  });

  it('[F-302] 6단어 검색 — 앞 5단어로 찾는다(6번째 단어는 버림, 붙이지 않음)', async () => {
    // T-C00001 설명: ‘만 3세 이상 소비계층이 통상적으로 소비하는 식품별 1회 섭취량과 …’ — 6번째 단어는 어디에도 없는 말
    const p = await search({ q: '소비계층이 통상적으로 소비하는 식품별 섭취량과 없는단어zz', kind: 'term' });
    expect(p.items.map((i) => i.id)).toContain('T-C00001');
    expect((await search({ q: '소비계층이 통상적으로 소비하는 식품별 섭취량과없는단어zz', kind: 'term' })).total).toBe(0); // 5단어째가 틀리면 못 찾는다
  });

  it('[F-298] 금칙어로 맞은 항목이 맨 위(‘디폴트’ → 표준 단어 ‘기본’) · 그다음 이름 정확 → 앞부분 → 부분 · 이름 길이', async () => {
    const p = await search({ q: '디폴트' });
    expect(p.items[0]).toMatchObject({ id: 'W-C0512', name: '기본', kind: 'word' });
    expect((await search({ q: '메세지' })).items[0]).toMatchObject({ id: 'W-C0799', name: '메시지' });
    const q = await search({ q: '고객번호', limit: '200' });
    const rank = (i: Item) => (i.name === '고객번호' || i.abbr === '고객번호' ? 1 : i.name.startsWith('고객번호') ? 2 : 3);
    const ranks = q.items.map(rank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(q.items[0]!.name).toBe('고객번호');
    for (let k = 1; k < q.items.length; k++) if (ranks[k] === ranks[k - 1]) expect(q.items[k]!.name.length).toBeGreaterThanOrEqual(q.items[k - 1]!.name.length);
    expect(q.nextCursor).toBeNull(); // 검색어가 있으면 cursor 없음(D-032)
  });

  it('[TP2102-01] 여러 단어 — 첫 단어가 금칙어로 맞은 항목이 금칙어 순위(0)로 맨 위', async () => {
    const ins = (id: string, name: string, cols: Record<string, string | string[]>) => {
      const keys = Object.keys(cols);
      return pg.owner.pool.query(`insert into dict.words (id, src, name, chosung${keys.map((k) => `, ${k}`).join('')}) values ($1, 'org', $2, $3${keys.map((_, i) => `, $${i + 4}`).join('')})`, [id, name, chosungOf(name), ...Object.values(cols)]);
    };
    // A: 첫 단어 '뷁꽑쀍'은 금칙어로만, 둘째 단어 '퓛뛟읅'은 설명으로 맞음 — 붙여 쓴 말 '뷁꽑쀍퓛뛟읅'은 어디에도 없음
    await ins('W-ZR01', '랅헿쿪긿앍이름길게', { forbidden: ['뷁꽑쀍'], description: '퓛뛟읅 설명' });
    // B: 첫 단어가 이름으로 맞음(금칙어 아님) — 이름이 짧아 순위가 같으면 먼저
    await ins('W-ZR02', '뷁꽑쀍짧', { description: '퓛뛟읅' });
    const p = await search({ q: '뷁꽑쀍 퓛뛟읅' });
    expect(p.items.map((i) => i.id)).toEqual(['W-ZR01', 'W-ZR02']);
    await pg.owner.pool.query(`delete from dict.words where id like 'W-ZR%'`);
  });

  it('[TP2102-01 · F-310] 영문명 · 설명 · 이음동의어에서 먼저 맞은 항목은 금칙어에도 있어도 금칙어 순위가 아니다', async () => {
    const ins = (id: string, name: string, eng: string, description: string, synonyms: string[], forbidden: string[]) =>
      pg.owner.pool.query('insert into dict.words (id, src, name, chosung, eng, description, synonyms, forbidden) values ($1, \'org\', $2, $3, $4, $5, $6, $7)', [id, name, chosungOf(name), eng, description, synonyms, forbidden]);
    await ins('W-ZF01', '퀣', '', '', [], ['쀏뙭퓺']); // 금칙어로만 맞음 → 0
    await ins('W-ZF02', '쀏뙭퓺집합', '', '', [], []); // 이름 앞부분 → 2
    await ins('W-ZF03', '퀣A', 'xx쀏뙭퓺', '', [], ['쀏뙭퓺']); // 영문명이 먼저 → 3
    await ins('W-ZF04', '퀣B', '', '쀏뙭퓺 설명', [], ['쀏뙭퓺']); // 설명이 먼저 → 3
    await ins('W-ZF05', '퀣C', '', '', ['쀏뙭 퓺'], ['쀏뙭퓺']); // 이음동의어(공백 흡수)가 먼저 → 3
    const p = await search({ q: '쀏뙭퓺' });
    expect(p.items.map((i) => i.id)).toEqual(['W-ZF01', 'W-ZF02', 'W-ZF03', 'W-ZF04', 'W-ZF05']);
    await pg.owner.pool.query(`delete from dict.words where id like 'W-ZF%'`);
  });

  it('[TP2102-02] 빈 검색 cursor — 다른 표에 이름 · id가 같은 두 행이 쪽 경계에 걸려도 건너뛰지 않는다(정렬 이름 · id · 종류) · OFFSET 쪽도 같은 순서', async () => {
    await pg.owner.pool.query(`insert into dict.words (id, src, name, chosung) values ('ZZ-DUP', 'org', '뀱중복경계', 'ㄲㅈㅂㄱㄱ')`);
    await pg.owner.pool.query(`insert into dict.domains (id, src, name, chosung, data_type) values ('ZZ-DUP', 'org', '뀱중복경계', 'ㄲㅈㅂㄱㄱ', 'VARCHAR')`);
    const all = (await pg.pool.query<{ id: string; kind: string }>(`select id, kind from (select id, name, 'word' as kind from dict.words where src = 'org' union all select id, name, 'domain' from dict.domains where src = 'org'
      union all select id, name, 'term' from dict.terms where src = 'org' union all select id, name, 'entity-term' from dict.entity_terms where src = 'org' union all select id, name, 'code' from dict.codes where src = 'org') u order by name, id, kind`)).rows;
    const at = all.findIndex((r) => r.id === 'ZZ-DUP');
    expect(all[at + 1]).toEqual({ id: 'ZZ-DUP', kind: 'word' }); // domain < word
    // 첫 쪽이 첫 행(domain)에서 끝나도록 — 다음 쪽은 같은 이름 · id의 word부터
    const p1 = await search({ src: 'org', limit: String(at + 1) });
    expect(p1.items.at(-1)).toMatchObject({ id: 'ZZ-DUP', kind: 'domain' });
    const seen = p1.items.map((i) => `${i.kind}:${i.id}`);
    let cursor = p1.nextCursor;
    while (cursor) {
      const p = await search({ src: 'org', limit: '200', cursor });
      seen.push(...p.items.map((i) => `${i.kind}:${i.id}`));
      cursor = p.nextCursor;
    }
    expect(seen).toEqual(all.map((r) => `${r.kind}:${r.id}`));
    // OFFSET 쪽(쪽 크기 1) — 같은 이름 · id 두 행이 쪽마다 하나씩 domain → word
    for (const [pg1, kind] of [[at + 1, 'domain'], [at + 2, 'word']] as const) expect((await search({ src: 'org', limit: '1', page: String(pg1) })).items[0]).toMatchObject({ id: 'ZZ-DUP', kind });
    await pg.owner.pool.query(`delete from dict.words where id = 'ZZ-DUP'`);
    await pg.owner.pool.query(`delete from dict.domains where id = 'ZZ-DUP'`);
  });

  it('종류 · 출처 필터 — 고른 종류만 · 용어는 도메인 이름', async () => {
    const d = await search({ kind: 'domain', limit: '200' });
    expect(d.items.every((i) => i.kind === 'domain')).toBe(true);
    expect(d.total).toBe((await pg.pool.query<{ n: number }>('select count(*)::int as n from dict.domains')).rows[0]!.n);
    const t = await search({ q: '섭취참고', kind: 'term' });
    expect(t.items.every((i) => i.kind === 'term' && typeof i.domainName === 'string')).toBe(true);
    expect((await search({ q: '고객', src: 'org' })).total).toBe(0);
  });

  it('[ST-R03] totalCapped 경계 — 1,000건이면 total 1,000 · false, 1,001건이면 total 1,000 · true · 상한 뒤 쪽은 빈 목록', async () => {
    await pg.owner.pool.query(`insert into dict.words (id, src, name, chosung) select 'W-ZZ' || lpad(i::text, 4, '0'), 'org', '경계시험' || lpad(i::text, 4, '0'), 'ㄱㄱㅅㅎ' || lpad(i::text, 4, '0') from generate_series(1, 1000) i`);
    const a = await search({ q: '경계시험' });
    expect(a).toMatchObject({ total: 1000, totalCapped: false, mode: 'contains' });
    await pg.owner.pool.query(`insert into dict.words (id, src, name, chosung) values ('W-ZZ1001', 'org', '경계시험1001', 'ㄱㄱㅅㅎ1001')`);
    const b = await search({ q: '경계시험' });
    expect(b).toMatchObject({ total: 1000, totalCapped: true });
    expect((await search({ q: '경계시험', page: '20', limit: '50' })).items).toHaveLength(50);
    expect((await search({ q: '경계시험', page: '21', limit: '50' })).items).toHaveLength(0);
    const org = await search({ src: 'org' });
    expect(org).toMatchObject({ total: 1001, totalCapped: false }); // 빈 검색은 정확한 건수
    expect(org.items.every((i) => i.src === 'org')).toBe(true);
  });
});

describe('[T-P2-102] 사전 상세 · 공통표준 판 API', () => {
  it('용어 상세 — 기본 칸 · 구성 단어(순서) · 도메인 · 빈 사용처 · 이력 · 신청', async () => {
    const r = await get('/term/T-C00001');
    expect(r.status, r.raw).toBe(200);
    const b = r.body as Detail;
    expect(b).toMatchObject({ id: 'T-C00001', kind: 'term', src: 'common', editionVer: '2025.11', name: '1회섭취참고량명', word: null, domain: null, code: null, usages: [], history: [], pending: [] });
    expect(b.term).toEqual(expect.objectContaining({ allowed: expect.any(String), storeFmt: expect.any(String), showFmt: expect.any(String) }));
    const ids = (await pg.pool.query<{ word_ids: string[]; domain_id: string }>(`select word_ids, domain_id from dict.terms where id = 'T-C00001'`)).rows[0]!;
    expect(b.relations.words.items.map((w: Item) => w.id)).toEqual(ids.word_ids);
    expect(b.relations.domain).toMatchObject({ id: ids.domain_id, kind: 'domain' });
    expect(Number.isNaN(Date.parse(b.updatedAt))).toBe(false);
  });

  it('단어 · 도메인 · 코드 · 엔터티 용어 상세 — 연관(단어 ↔ 용어 ↔ 도메인 · 코드 · 코드값)', async () => {
    const w = (await get('/word/W-C0512')).body as Detail;
    expect(w).toMatchObject({ kind: 'word', forbidden: ['디폴트'], term: null });
    expect(w.word).toEqual(expect.objectContaining({ isFormat: expect.any(Boolean), entityWord: expect.any(Boolean) }));
    expect(w.relations.terms.total).toBeGreaterThan(0);
    expect(w.relations.terms.items.length).toBeLessThanOrEqual(50);
    expect(w.relations.domain).toBeNull(); // F-306
    const domId = (await pg.pool.query<{ domain_id: string }>(`select domain_id from dict.terms where id = 'T-C00001'`)).rows[0]!.domain_id;
    const d = (await get(`/domain/${domId}`)).body as Detail;
    expect(d.domain).toEqual(expect.objectContaining({ dataType: expect.any(String), security: expect.objectContaining({ personal: expect.any(Boolean) }) }));
    expect(d.relations.terms.items.map((t: Item) => t.id).concat(d.relations.terms.total > 50 ? ['T-C00001'] : [])).toContain('T-C00001');
    const codeId = (await pg.pool.query<{ code_id: string }>('select code_id from dict.code_values group by code_id order by code_id limit 1')).rows[0]!.code_id;
    const c = (await get(`/code/${codeId}`)).body as Detail;
    expect(c.code!.values.length).toBeGreaterThan(0);
    expect(c.code!.values[0]).toEqual(expect.objectContaining({ value: expect.any(String), meaning: expect.any(String), status: expect.any(String) }));
    // 공통표준 판에는 엔터티 용어가 없다 — 기관 항목 하나(단어 2개, 순서 = 기본 · 메시지)
    await pg.owner.pool.query(`insert into dict.entity_terms (id, src, name, chosung, word_ids) values ('E-ZZ01', 'org', '기본메시지', 'ㄱㅂㅁㅅㅈ', array['W-C0512', 'W-C0799'])`);
    const etId = { id: 'E-ZZ01', word_ids: ['W-C0512', 'W-C0799'] };
    const et = (await get(`/entity-term/${etId.id}`)).body as Detail;
    expect(et).toMatchObject({ kind: 'entity-term', term: null });
    expect(et.relations.words.items.map((x: Item) => x.id)).toEqual(etId.word_ids);
  });

  it('없는 id 404 NOT_FOUND · 모르는 kind 400 field kind', async () => {
    const nf = await get('/word/W-NOPE');
    expect(nf.status).toBe(404);
    expect(nf.body).toMatchObject({ code: 'NOT_FOUND' });
    const bad = await get('/table/W-C0512');
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ code: 'VALIDATION_FORMAT', message: '열지 않았습니다. 사전 항목 종류를 알 수 없습니다. 목록에서 항목을 다시 고르세요', field: 'kind' });
  });

  it('공통표준 판 목록 — 2025.11 · 건수 · 지금 판', async () => {
    const r = await get('/common-editions');
    expect(r.status).toBe(200);
    const items = (r.body as { items: Record<string, unknown>[] }).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ver: '2025.11', current: true, baseDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    const n = items[0]!;
    expect((n.words as number) + (n.terms as number) + (n.entityTerms as number) + (n.domains as number) + (n.codes as number)).toBe(COMMON_TOTAL);
  });
});

describe('[T-P2-102] 권한 — dict.view(역할 *)', () => {
  it('시험 계정 11개(9개 + 겸임 · 업무 담당자) 모두 세 API 200', async () => {
    for (const id of ALLOWED) {
      expect((await get('/search?q=%EA%B3%A0%EA%B0%9D', id)).status, id).toBe(200);
      expect((await get('/word/W-C0512', id)).status, id).toBe(200);
      expect((await get('/common-editions', id)).status, id).toBe(200);
    }
  });
  it('미로그인 401 AUTH_REQUIRED · 임시 비밀번호(변경만 허용) 세션 403 SESSION_PASSWORD_CHANGE_REQUIRED', async () => {
    for (const url of ['/search', '/word/W-C0512', '/common-editions']) {
      const r = await api.call('GET', `/api/v1/dictionary${url}`);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(AUTH_REQUIRED);
      const t = await get(url, 'tdatmp');
      expect(t.status).toBe(403);
      expect(t.body).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
    }
  });
});

describe('[T-P2-102] 실행 계획 — 참고 SQL과 같은 색인 사용(F-297 측정은 T-P2-104)', () => {
  async function planOf(q: string): Promise<{ index: string[]; seqTerms: boolean }> {
    const { text, values } = buildSearchSql(parseSearchQuery({ q }));
    const plan = (await pg.pool.query(`explain (format json) ${text}`, values)).rows[0]['QUERY PLAN'];
    const index = new Set<string>();
    let seqTerms = false;
    const walk = (n: Record<string, unknown>) => {
      if (n['Relation Name'] === 'terms' && n['Node Type'] === 'Seq Scan') seqTerms = true;
      if (typeof n['Index Name'] === 'string' && n['Index Name'].startsWith('terms_')) index.add(n['Index Name']);
      for (const k of (n.Plans as Record<string, unknown>[] | undefined) ?? []) walk(k);
    };
    walk(plan[0].Plan);
    const out = { index: [...index].sort(), seqTerms };
    console.log(`[실행 계획] ${q} → ${out.index.join(', ') || '없음'} · terms 순차 검색 ${out.seqTerms ? '예' : '아니오'}`);
    return out;
  }
  it('3글자 = terms_name_trgm + terms_extra_trgm · 2글자 = terms_name_prefix(search_extra 없음) · 초성 2자 = 초성 색인 · 순차 검색 없음', async () => {
    const c3 = await planOf('섭취참');
    expect(c3.seqTerms).toBe(false);
    expect(c3.index).toEqual(expect.arrayContaining(['terms_name_trgm', 'terms_extra_trgm']));
    const p2 = await planOf('고객');
    expect(p2.seqTerms).toBe(false);
    expect(p2.index).toContain('terms_name_prefix');
    expect(p2.index).not.toContain('terms_extra_trgm');
    const ch2 = await planOf('ㄱㄱ');
    expect(ch2.seqTerms).toBe(false);
    expect(ch2.index.length).toBeGreaterThan(0);
    expect(ch2.index.every((i) => i.startsWith('terms_chosung_'))).toBe(true);
    const multi = await planOf('참고량 1회섭취');
    expect(multi.seqTerms).toBe(false);
  });
});
describe('[T-P2-102b] 검색 성능 구조 — 고치기 전 · 뒤 같은 결과 · 실행 계획', () => {
  type SqlText = { text: string; values: unknown[] };
  type PlanNode = Record<string, unknown> & { Plans?: PlanNode[] };
  /** 서비스와 같은 경로 — 읽기 전용 트랜잭션, 빈 검색은 enable_sort off(dict.service.ts sortedByIndex) */
  async function inTx<T>(st: SqlText, sortOff: boolean, prefix = ''): Promise<T> {
    const c = await pg.pool.connect();
    try {
      await c.query('begin read only');
      if (sortOff) await c.query('set local enable_sort = off');
      const row = (await c.query(`${prefix}${st.text}`, st.values)).rows[0] as T;
      await c.query('commit');
      return row;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }
  const run = (st: SqlText, all: boolean) => inTx<{ counted: number; rows: unknown[] }>(st, all);
  const planOf = async (st: SqlText, all: boolean): Promise<PlanNode> =>
    (await inTx<{ 'QUERY PLAN': { Plan: PlanNode }[] }>(st, all, 'explain (analyze, format json) '))['QUERY PLAN'][0]!.Plan;
  const nodes = (n: PlanNode): PlanNode[] => [n, ...(n.Plans ?? []).flatMap(nodes)];
  const ordered = async () =>
    (await pg.pool.query<{ name: string; id: string; kind: 'word' | 'domain' | 'term' | 'entity-term' | 'code' }>(`select name, id, kind from (select name, id, 'word' as kind from dict.words
      union all select name, id, 'domain' from dict.domains union all select name, id, 'term' from dict.terms union all select name, id, 'entity-term' from dict.entity_terms
      union all select name, id, 'code' from dict.codes) u order by name, id, kind`)).rows;

  it('[T-P2-102b] 검색어 · 쪽 · 종류 · 출처 · cursor마다 새 SQL과 고치기 전 SQL(5d423d0)의 건수 · 순서 · 칸이 같다', async () => {
    const names = (await pg.pool.query<{ name: string }>(`select name from dict.terms where name ~ '^[가-힣]{4,}$' order by id`)).rows.map((r) => r.name);
    const mixed = (await pg.pool.query<{ name: string }>(`select name from dict.terms where name ~ '[A-Za-z0-9]' and name ~ '[가-힣]' order by id limit 20`)).rows.map((r) => r.name);
    const cases: Record<string, string>[] = [
      ...['의이름', 'ㄱㄱ', '공', 'ㄱㄴㅇ', '일련번', '고객', '자', '가', 'ㄱ', 'API', 'URL', '코드', '관리', '정보', '번호', 'ㅂㅎ', '디폴트', '고객 번호', '참고량 1회섭취', 'cust', '1회', '여부', '일자', '주소'].map((q) => ({ q })),
      ...Array.from({ length: 30 }, (_, i) => names[(i * 397) % names.length]!).flatMap((n) => [{ q: n.slice(1, 4) }, { q: n.slice(0, 2) }, { q: chosungOf(n).slice(0, 3) }]),
      ...mixed.flatMap((n) => [{ q: n.slice(0, 2) }, { q: chosungOf(n).slice(0, 2) }]),
      { q: '정보', page: '2', limit: '200' }, { q: '코드', page: '3', limit: '50' }, { q: '관리', page: '4', limit: '30' },
      { q: '의이름', page: '5', limit: '200' }, { q: '의이름', page: '6', limit: '200' }, { q: 'ㄱㄱ', page: '2', limit: '100' }, { q: '자', page: '2', limit: '150' },
      { q: '번호', kind: 'term' }, { q: '코드', kind: 'code' }, { q: '코드', kind: 'domain', src: 'common' }, { q: '고객', src: 'org' },
      {}, { page: '3', limit: '50' }, { kind: 'term', page: '10', limit: '200' }, { kind: 'word' }, { src: 'common', page: '50', limit: '200' },
    ];
    const all = await ordered();
    for (const i of [0, 1, 1000, 8000, all.length - 300, all.length - 2]) {
      const r = all[i]!;
      cases.push({ cursor: encodeDictCursor({ name: r.name, kind: r.kind, id: r.id }), limit: '200' });
    }
    expect(cases.length).toBeGreaterThan(150);
    let rowsCompared = 0;
    for (const raw of cases) {
      // 고치기 전 SQL에는 필터 조건이 없다 — 원본 폐기 포함(disc=1)으로 같은 행 집합을 견준다(T-P3-008)
      const q = parseSearchQuery({ ...raw, disc: '1' });
      const isAll = q.plan.mode === 'all';
      const before = await run(legacySearchSql(q), isAll);
      const after = await run(buildSearchSql(q), isAll);
      expect(after, JSON.stringify(raw)).toEqual(before);
      rowsCompared += before.rows.length;
    }
    expect(rowsCompared).toBeGreaterThan(5_000);
  });

  it('[F-333] 빈 검색 cursor — 표마다 (name, id) 색인 순서로 창 끝까지만 읽고 병합한다(terms 순차 검색 · 전체 정렬 없음)', async () => {
    const all = await ordered();
    for (const i of [1000, all.length - 400]) {
      const r = all[i]!;
      const plan = await planOf(buildSearchSql(parseSearchQuery({ cursor: encodeDictCursor({ name: r.name, kind: r.kind, id: r.id }), limit: '200' })), true);
      const ns = nodes(plan);
      // 키셋(이름) 조건으로 terms를 순차 검색하지 않는다 — 건수 가지(조건 없음)는 새 DB에서 순차 검색일 수 있어 보지 않는다
      expect(ns.some((n) => n['Relation Name'] === 'terms' && n['Node Type'] === 'Seq Scan' && String(n.Filter ?? '').includes('name'))).toBe(false);
      // 한 쪽을 고르는 키셋 가지(색인 조건에 name) — 건수 가지(select 1 from dict.terms)는 다른 색인만 훑는다
      const terms = ns.filter((n) => n['Relation Name'] === 'terms' && String(n['Index Cond'] ?? '').includes('name'));
      expect(terms.length).toBeGreaterThan(0);
      expect(terms.every((n) => n['Node Type'] !== 'Seq Scan' && n['Index Name'] === 'terms_sort')).toBe(true);
      // 창 끝 = 0 + 201 + 4 — 1.3만 건 표를 끝까지 읽지 않는다
      expect(Math.max(...terms.map((n) => Number(n['Actual Rows'])))).toBeLessThanOrEqual(205);
      expect(ns.some((n) => n['Node Type'] === 'Merge Append')).toBe(true);
    }
  });

  it('[T-P2-102b] 순위 검색 — 기본 정렬 규칙(이름)으로 정렬하는 행은 쪽 경계 (rk, nlen) 묶음 후보뿐(일치 전체가 아니다)', async () => {
    for (const q of ['의이름', 'ㄱㄱ', '공', '자']) {
      const plan = await planOf(buildSearchSql(parseSearchQuery({ q, limit: '200' })), false);
      const ns = nodes(plan);
      const hits = Number(ns.find((n) => n['Subplan Name'] === 'CTE hits')!['Actual Rows']);
      // 이름(기본 정렬 규칙 — COLLATE "C"가 아닌 x.name)을 정렬 키로 가진 정렬 노드의 입력 행 수
      const nameSorts = ns.filter((n) => String(n['Node Type']).endsWith('Sort') && ((n['Sort Key'] as string[] | undefined) ?? []).some((k) => /^[a-z]+[.]name$/.test(k)));
      expect(nameSorts.length, q).toBeGreaterThan(0);
      const sorted = Math.max(...nameSorts.map((n) => Number(n.Plans![0]!['Actual Rows'])));
      console.log(`[순위 정렬] ${q} — 일치 ${hits}건 중 이름 정렬 ${sorted}건`);
      expect(hits, q).toBeGreaterThan(200);
      expect(sorted, q).toBeLessThan(hits);
    }
  });
});
