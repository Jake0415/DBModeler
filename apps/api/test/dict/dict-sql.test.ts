import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { encodeSearchCursor } from '@neodb/rules';
import { parseSearchQuery } from '../../src/dict/dict.query.js';
import { buildSearchSql, rankSql } from '../../src/dict/dict.sql.js';

const build = (raw: Record<string, string>) => buildSearchSql(parseSearchQuery(raw));
const rank = (q: string) => {
  const values: unknown[] = [];
  const text = rankSql(parseSearchQuery({ q }), (v) => (values.push(v), `$${values.length}`));
  return { text, values };
};

describe('[T-P2-102] 사전 검색 SQL 조립', () => {
  it('[ST-R03] 빈 검색 — 5개 표 정확한 건수(상한 없음) + 이름 · id 순 한 쪽(limit + 1)', () => {
    const { text, values } = build({});
    expect(text).toContain('select (select count(*)::int from (select 1 from dict.words union all select 1 from dict.domains union all select 1 from dict.terms union all select 1 from dict.entity_terms union all select 1 from dict.codes) c)');
    expect(text).toContain('order by name, id offset $1 limit $2');
    expect(text).not.toContain('hits'); // 상한 집계 없음
    expect(values).toEqual([0, 51]);
  });

  it('빈 검색 + cursor — 키셋 (name, id) > (이름, id), OFFSET 없음', () => {
    const { text, values } = build({ cursor: encodeSearchCursor({ name: '고객', id: 'T-C00009' }) });
    expect(text).toContain('(name, id) > ($1, $2)');
    expect(text).not.toContain('offset');
    expect(values).toEqual(['고객', 'T-C00009', 51]);
  });

  it('종류 필터 = 표 고르기 · 출처 필터 = src 조건(값은 자리표시)', () => {
    const { text, values } = build({ q: '고객번호', kind: 'term', src: 'org' });
    expect(text).toContain('from dict.terms');
    expect(text).not.toMatch(/dict\.(words|entity_terms|codes)\b/);
    expect(text).not.toContain('from dict.domains where'); // 도메인 표는 도메인 이름 조인(left join dict.domains d)에만
    expect(text).toContain('src = $1');
    expect(values[0]).toBe('org');
  });

  it('[ST-R03] 검색어 — hits(계획 조건) · 건수는 1,001건까지만 · 순위 순 OFFSET', () => {
    const { text, values } = build({ q: '고객번' });
    expect(text).toMatch(/^with hits as \(/);
    expect(text).toContain('(name ilike $1 or search_extra ilike $1)');
    expect(text).toContain('from (select 1 from hits limit $2) c');
    expect(values[1]).toBe(1001);
    expect(text).toContain('order by rk, nlen, h.name, h.id offset');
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

  it('LIKE 특수 글자 · 따옴표는 이스케이프된 패턴 값으로만(SQL 글자에 검색어가 들어가지 않는다)', () => {
    const { text, values } = build({ q: "a%_'zq" });
    expect(text).not.toContain('zq');
    expect(values).toContain("%a\\%\\_'zq%");
  });

  it('[D-032] 검색어가 있으면 총건수 상한 안에서만 넘긴다 — 상한 뒤 쪽은 limit 0, 걸친 쪽은 남은 만큼', () => {
    expect(build({ q: '고객번', page: '20', limit: '50' }).values.slice(-2)).toEqual([950, 50]);
    expect(build({ q: '고객번', page: '21', limit: '50' }).values.slice(-2)).toEqual([1000, 0]);
    expect(build({ q: '고객번', page: '6', limit: '180' }).values.slice(-2)).toEqual([900, 100]);
  });

  it('[F-298] 순위 — 금칙어 0 → 이름 · 약어 정확 1 → 앞부분 2 → 부분 3(3글자 이상)', () => {
    const r = rank('고객번호');
    expect(r.text).toBe(
      "case when exists (select 1 from unnest(h.forbidden) f where replace(f, ' ', '') ilike $5) and not (h.name ilike $6 or h.abbr ilike $7) then 0 when h.name = $1 or h.abbr = $2 then 1 when h.name like $3 or h.abbr like $4 then 2 else 3 end",
    );
    expect(r.values).toEqual(['고객번호', '고객번호', '고객번호%', '고객번호%', '%고객번호%', '%고객번호%', '%고객번호%']);
    expect(rank('cust').values).toContain('CUST'); // 약어는 대문자로 비교
  });

  it('[F-298] 순위 — 2글자는 금칙어 순위 없음 · 초성만은 초성 정확 · 앞부분 · 여러 단어는 붙여 쓴 말 기준', () => {
    expect(rank('고객').text).toBe('case when h.name = $1 or h.abbr = $2 then 1 when h.name like $3 or h.abbr like $4 then 2 else 3 end');
    expect(rank('ㄱㄱㅂ').text).toBe('case when h.chosung = $1 then 1 when h.chosung like $2 then 2 else 3 end');
    expect(rank('고객 번호').values).toContain('고객번호');
    expect(rankSql(parseSearchQuery({}), () => '$1')).toBe('0');
  });
});
