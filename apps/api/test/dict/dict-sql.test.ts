import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { encodeSearchCursor } from '@neodb/rules';
import { dictCursorKey, encodeDictCursor, parseSearchQuery } from '../../src/dict/dict.query.js';
import { buildSearchSql, rankSql } from '../../src/dict/dict.sql.js';

const build = (raw: Record<string, string>) => buildSearchSql(parseSearchQuery(raw));
const rank = (q: string) => {
  const values: unknown[] = [];
  // 같은 값은 같은 번호(buildSearchSql의 binder와 같음)
  const text = rankSql(parseSearchQuery({ q }), (v) => { const i = values.indexOf(v); if (i < 0) values.push(v); return `$${i < 0 ? values.length : i + 1}`; });
  return { text, values };
};

describe('[T-P2-102] 사전 검색 SQL 조립', () => {
  it('[ST-R03 · TP2102-02] 빈 검색 — 5개 표 정확한 건수(상한 없음) + 이름 · id · 종류 순 한 쪽(limit + 1) — 색인 순 창(앞 0 · 뒤 4건 여유) 안에서만 종류 정렬 · [T-P2-102b] 가지마다 창 끝까지 LIMIT', () => {
    const { text, values } = build({});
    expect(text).toContain('select (select count(*)::int from (select 1 from dict.words union all select 1 from dict.domains union all select 1 from dict.terms union all select 1 from dict.entity_terms union all select 1 from dict.codes) c)');
    expect(text).toContain('order by name, id limit $1) w order by name, id, kind limit $2');
    // 가지(표)마다 (name, id) 순 창 끝(0 + 51 + 4)까지만 — 색인 순서 병합(Merge Append)
    expect(text.match(/from dict\.\w+ order by name, id limit \$1\)/g)).toHaveLength(5);
    expect(text).not.toContain('hits'); // 상한 집계 없음
    expect(values).toEqual([55, 51]);
    // 3쪽(OFFSET 100) — 창은 96부터 59건(앞 4 + 51 + 뒤 4), 창 안에서 4건 뒤부터 51건
    const p3 = build({ page: '3', limit: '50' });
    expect(p3.text).toContain('from dict.terms order by name, id limit $1) union all');
    expect(p3.text).toContain('order by name, id offset $2 limit $3) w order by name, id, kind offset $4 limit $5');
    expect(p3.values).toEqual([155, 96, 59, 4, 51]); // 가지 창 끝 = 100 + 51 + 4
    // 종류 하나(표 하나)면 묶음이 없어 여유분 0
    const one = build({ page: '3', limit: '50', kind: 'term' });
    expect(one.text).toContain('from dict.terms order by name, id offset $1 limit $2) w order by name, id, kind limit $2'); // 표 하나 — 병합이 없어 가지 LIMIT 없음
    expect(one.values).toEqual([100, 51]);
  });

  it('[TP2102-02] 빈 검색 + cursor — 키셋 (name, id, kind): 뒤 종류 (name, id) >= · 같거나 앞 종류 (name, id) >, OFFSET 없음', () => {
    const { text, values } = build({ cursor: encodeDictCursor({ name: '고객', kind: 'term', id: 'T-C00009' }) });
    expect(text).toContain('from dict.words where (name, id) >= ($1, $2) order by name, id limit $3)'); // word > term — 가지마다 키셋 + 창 끝 LIMIT
    expect(text).toContain('from dict.domains where (name, id) > ($1, $2)'); // domain < term
    expect(text).toContain('from dict.terms where (name, id) > ($1, $2)');
    expect(text).toContain('from dict.entity_terms where (name, id) > ($1, $2)');
    expect(text).toContain('from dict.codes where (name, id) > ($1, $2)');
    expect(text).toContain('order by name, id limit $3) w order by name, id, kind limit $4');
    expect(text).not.toContain('offset');
    expect(values).toEqual(['고객', 'T-C00009', 55, 51]);
  });

  it('[TP2102-02] cursor id 칸 = 종류:id — 종류가 없거나 모르면 400 VALIDATION_MALFORMED(field cursor)', () => {
    expect(dictCursorKey({ name: 'a', id: 'entity-term:E:1' })).toEqual({ name: 'a', kind: 'entity-term', id: 'E:1' });
    for (const id of ['T-C00009', 'bogus:T1', ':T1', 'term:']) expect(dictCursorKey({ name: 'a', id })).toBeNull();
    expect(() => build({ cursor: encodeSearchCursor({ name: '고객', id: 'T-C00009' }) })).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'VALIDATION_MALFORMED', field: 'cursor' }) }));
  });

  it('종류 필터 = 표 고르기 · 출처 필터 = src 조건(값은 자리표시)', () => {
    const { text, values } = build({ q: '고객번호', kind: 'term', src: 'org' });
    expect(text).toContain('from dict.terms');
    expect(text).not.toMatch(/dict\.(words|entity_terms|codes)\b/);
    expect(text).not.toContain('from dict.domains where'); // 도메인 표는 도메인 이름 조인(left join dict.domains d)에만
    expect(text).toContain('src = $1');
    expect(values[0]).toBe('org');
  });

  it('[ST-R03 · T-P2-102b] 검색어 — hits(계획 조건) · 건수는 1,001건까지만 · 순위 순 한 쪽(정수 (rk, nlen) 경계 → C 정렬 선정렬 → 기본 정렬 규칙 row_number)', () => {
    const { text, values } = build({ q: '고객번' });
    expect(text).toMatch(/^with hits as \(/);
    expect(text).toContain('(name ilike $1 or search_extra ilike $1)');
    expect(text).toContain('from (select 1 from hits limit $2) c');
    expect(values[1]).toBe(1001);
    expect(text).toContain('r as materialized (select h.*, ');
    expect(text).toContain('row_number() over (order by c.rk, c.nlen, c.name, c.id) as rn'); // 진짜 순서 = 기본 정렬 규칙(순위 · 이름 길이 · 이름 · id)
    expect(text).toContain(`order by r.rk, r.nlen, lower(regexp_replace(r.name, '[가-힣]', '', 'g')) collate "C", r.name collate "C", r.id collate "C" offset 0`);
    expect(text).toContain('order by p.rn limit');
    expect(text).toContain('order by x.rn) from'); // 목록 JSON은 rn(정수) 순
    expect(values.slice(-3)).toEqual([0, 49, 50]); // 쪽 첫 행 · 끝 행 위치(0 · 49) · limit 50
  });

  it('2글자 = 이름 · 약어 앞부분만(like, search_extra 없음) · 초성만 = 초성 열', () => {
    const two = build({ q: 'ab' });
    expect(two.text).toContain('(name like $1 or abbr like $2)');
    expect(two.text).not.toContain('search_extra ilike');
    expect(two.values.slice(0, 2)).toEqual(['ab%', 'AB%']);
    const ch = build({ q: 'ㄱㄱ' });
    expect(ch.text).toContain('(chosung like $1)');
    expect(ch.values[0]).toBe('ㄱㄱ%');
  });

  it('[D-085] match=contains — 2글자도 이름 · 약어 포함(ilike %..%) · search_extra 없음 · 순위 정확 → 앞부분 → 포함(금칙어 0 없음) · % 이스케이프', () => {
    const c = build({ q: 'no', match: 'contains' });
    expect(c.text).toContain('(name ilike $1 or abbr ilike $2)');
    expect(c.text).not.toContain('search_extra ilike');
    expect(c.text).not.toContain('unnest(h.forbidden)');
    expect(c.values.slice(0, 2)).toEqual(['%no%', '%NO%']);
    expect(build({ q: '번호', match: 'contains' }).values[0]).toBe('%번호%');
    expect(build({ q: '1%', match: 'contains' }).values[0]).toBe('%1\\%%');
    const values: unknown[] = [];
    const text = rankSql(parseSearchQuery({ q: '고객번호', match: 'contains' }), (v) => { const i = values.indexOf(v); if (i < 0) values.push(v); return `$${i < 0 ? values.length : i + 1}`; });
    expect(text).toBe('case when h.name = $1 or h.abbr = $1 then 1 when h.name like $2 or h.abbr like $2 then 2 else 3 end');
    // [TPG6F24-02] match=name — 이름 포함만(약어 열 없음) · 순위도 이름만 정확 → 앞부분 → 포함
    const n = build({ q: 'cust', match: 'name' });
    expect(n.text).toContain('(name ilike $1)');
    expect(n.text).not.toContain('abbr ilike');
    expect(n.text).not.toContain('search_extra ilike');
    const nv: unknown[] = [];
    const nt = rankSql(parseSearchQuery({ q: '고객번호', match: 'name' }), (v) => { const i = nv.indexOf(v); if (i < 0) nv.push(v); return `$${i < 0 ? nv.length : i + 1}`; });
    expect(nt).toBe('case when h.name = $1 then 1 when h.name like $2 then 2 else 3 end');
    // 기본(auto) 3글자 이상은 그대로 search_extra · 금칙어 순위(사전 화면 회귀 없음)
    expect(build({ q: '고객번호' }).text).toContain('search_extra ilike');
    expect(rank('고객번호').text).toContain('then 0');
  });

  it('LIKE 특수 글자 · 따옴표는 이스케이프된 패턴 값으로만(SQL 글자에 검색어가 들어가지 않는다)', () => {
    const { text, values } = build({ q: "a%_'zq" });
    expect(text).not.toContain('zq');
    expect(values).toContain("%a\\%\\_'zq%");
  });

  it('[D-032] 검색어가 있으면 총건수 상한 안에서만 넘긴다 — 상한 뒤 쪽은 빈 목록, 걸친 쪽은 남은 만큼', () => {
    expect(build({ q: '고객번', page: '20', limit: '50' }).values.slice(-3)).toEqual([950, 999, 50]);
    const after = build({ q: '고객번', page: '21', limit: '50' });
    expect(after.text).toContain(`'[]'::json as rows`);
    expect(after.text).not.toContain('row_number()');
    expect(after.values).not.toContain(1000);
    expect(build({ q: '고객번', page: '6', limit: '180' }).values.slice(-3)).toEqual([900, 999, 100]);
  });

  it('[F-298 · TP2102-01 · F-310] 순위 — 금칙어 0(이름 · 약어 · 영문 · 설명 · 이음동의어에서 먼저 맞지 않음) → 이름 · 약어 정확 1 → 앞부분 2 → 부분 3', () => {
    const r = rank('고객번호');
    const one = (c: string) => `replace(coalesce(h.${c}, ''), ' ', '') ilike $3`;
    expect(r.text).toBe(
      `case when (exists (select 1 from unnest(h.forbidden) v where replace(v, ' ', '') ilike $3) and not (${['name', 'abbr', 'eng', 'description'].map(one).join(' or ')} or exists (select 1 from unnest(h.synonyms) v where replace(v, ' ', '') ilike $3))) then 0 when h.name = $1 or h.abbr = $1 then 1 when h.name like $2 or h.abbr like $2 then 2 else 3 end`,
    );
    expect(r.values).toEqual(['고객번호', '고객번호%', '%고객번호%']); // 같은 값은 같은 자리표시(한글은 대문자로 바꿔도 같다)
    expect(rank('cust').values).toContain('CUST'); // 약어는 대문자로 비교
  });

  it('[TP2102-01] 여러 단어 — 붙여 쓴 말로 맞았으면 그 말의 금칙어 판정, 아니면 첫 단어의 금칙어 판정(목업 match first)', () => {
    const r = rank('고객 번호값');
    expect(r.text).toMatch(/^case when \(coalesce\(\(h\.name ilike \$\d+ or h\.search_extra ilike \$\d+\), false\) and \(exists .+\)\) or \(not coalesce\(.+\), false\) and \(exists .+\)\) then 0 when/);
    expect(r.values).toContain('%고객번호값%'); // 붙여 쓴 말
    expect(r.values).toContain('%고객%'); // 첫 단어(3자 이상 단어가 있어 모든 단어가 부분 일치)
    expect(r.values).not.toContain('%번호값%'); // 둘째 단어는 순위에 쓰지 않는다
    // 단어가 모두 2자 이하면 단어 갈래는 앞부분 일치 — 첫 단어 금칙어 판정 없음, 붙여 쓴 말(3자 이상)만
    const s = rank('고객 번호');
    expect(s.values).not.toContain('%고객%');
    expect(s.text).toContain('then 0 when');
  });

  it('[F-298] 순위 — 2글자는 금칙어 순위 없음 · 초성만은 초성 정확 · 앞부분 · 여러 단어는 붙여 쓴 말 기준', () => {
    expect(rank('고객').text).toBe('case when h.name = $1 or h.abbr = $1 then 1 when h.name like $2 or h.abbr like $2 then 2 else 3 end');
    expect(rank('ㄱㄱㅂ').text).toBe('case when h.chosung = $1 then 1 when h.chosung like $2 then 2 else 3 end');
    expect(rank('고객 번호').values).toContain('고객번호');
    expect(rankSql(parseSearchQuery({}), () => '$1')).toBe('0');
  });
});
