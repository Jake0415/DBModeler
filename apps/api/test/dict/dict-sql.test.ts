import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { encodeSearchCursor, SEARCH_SPACE_CLASS } from '@neodb/rules';
import { dictCursorKey, encodeDictCursor, parseSearchQuery } from '../../src/dict/dict.query.js';
import { buildSearchSql, rankSql } from '../../src/dict/dict.sql.js';

/** 빈 검색에만 붙는 삭제 보관 빼기(T-P3-202b) — 구조를 보는 시험에서는 걷어 낸다(조건 자체는 아래 [MD-24] 시험) */
const ARCH = "not \\(\\w+\\.status = 'retired' and exists \\(select 1 from appr\\.doc_items dx where [^()]*\\)\\)";
const bare = (text: string) => text.replace(new RegExp(` where ${ARCH} and `, 'g'), ' where ').replace(new RegExp(` (?:where|and) ${ARCH}`, 'g'), '');
const raw0 = (raw: Record<string, string>) => buildSearchSql(parseSearchQuery(raw));
const build = (raw: Record<string, string>) => { const r = raw0(raw); return { ...r, text: bare(r.text) }; };
const rank = (q: string) => {
  const values: unknown[] = [];
  // 같은 값은 같은 번호(buildSearchSql의 binder와 같음)
  const text = rankSql(parseSearchQuery({ q }), (v) => { const i = values.indexOf(v); if (i < 0) values.push(v); return `$${i < 0 ? values.length : i + 1}`; });
  return { text, values };
};

describe('[T-P2-102] 사전 검색 SQL 조립', () => {
  it('[ST-R03 · TP2102-02] 빈 검색 — 5개 표 정확한 건수(상한 없음) + 이름 · id · 종류 순 한 쪽(limit + 1) — 색인 순 창(앞 0 · 뒤 4건 여유) 안에서만 종류 정렬 · [T-P2-102b] 가지마다 창 끝까지 LIMIT', () => {
    // disc=1 — 원본 폐기 조건(T-P3-008 기본 뺌)을 빼고 구조만 본다(기본 조건은 아래 T-P3-008 시험)
    const { text, values } = build({ disc: '1' });
    expect(text).toContain('select (select count(*)::int from (select 1 from dict.words union all select 1 from dict.domains union all select 1 from dict.terms union all select 1 from dict.entity_terms union all select 1 from dict.codes) c)');
    expect(text).toContain('order by name, id limit $1) w order by name, id, kind limit $2');
    // 가지(표)마다 (name, id) 순 창 끝(0 + 51 + 4)까지만 — 색인 순서 병합(Merge Append)
    expect(text.match(/from dict\.\w+ order by name, id limit \$1\)/g)).toHaveLength(5);
    expect(text).not.toContain('hits'); // 상한 집계 없음
    expect(values).toEqual([55, 51]);
    // 3쪽(OFFSET 100) — 창은 96부터 59건(앞 4 + 51 + 뒤 4), 창 안에서 4건 뒤부터 51건
    const p3 = build({ page: '3', limit: '50', disc: '1' });
    expect(p3.text).toContain('from dict.terms order by name, id limit $1) union all');
    expect(p3.text).toContain('order by name, id offset $2 limit $3) w order by name, id, kind offset $4 limit $5');
    expect(p3.values).toEqual([155, 96, 59, 4, 51]); // 가지 창 끝 = 100 + 51 + 4
    // 종류 하나(표 하나)면 묶음이 없어 여유분 0
    const one = build({ page: '3', limit: '50', kind: 'term', disc: '1' });
    expect(one.text).toContain('from dict.terms order by name, id offset $1 limit $2) w order by name, id, kind limit $2'); // 표 하나 — 병합이 없어 가지 LIMIT 없음
    expect(one.values).toEqual([100, 51]);
  });

  it('[TP2102-02] 빈 검색 + cursor — 키셋 (name, id, kind): 뒤 종류 (name, id) >= · 같거나 앞 종류 (name, id) >, OFFSET 없음', () => {
    const { text, values } = build({ cursor: encodeDictCursor({ name: '고객', kind: 'term', id: 'T-C00009' }), disc: '1' });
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
    // F-767 — 부분 일치는 순위도 대소문자 무시(ILIKE)
    expect(text).toBe('case when h.name ilike $1 or h.abbr ilike $1 then 1 when h.name ilike $2 or h.abbr ilike $2 then 2 else 3 end');
    // [TPG6F24-02] match=name — 이름 포함만(약어 열 없음) · 순위도 이름만 정확 → 앞부분 → 포함
    const n = build({ q: 'cust', match: 'name' });
    expect(n.text).toContain('(name ilike $1)');
    expect(n.text).not.toContain('abbr ilike');
    expect(n.text).not.toContain('search_extra ilike');
    const nv: unknown[] = [];
    const nt = rankSql(parseSearchQuery({ q: '고객번호', match: 'name' }), (v) => { const i = nv.indexOf(v); if (i < 0) nv.push(v); return `$${i < 0 ? nv.length : i + 1}`; });
    expect(nt).toBe('case when h.name ilike $1 then 1 when h.name ilike $2 then 2 else 3 end'); // F-767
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
    // F-371 · F-400 — 공백은 목업 JS \s 집합(SEARCH_SPACE_CLASS, $4)으로 지운다(NBSP 포함)
    const one = (c: string) => `regexp_replace(coalesce(h.${c}, ''), $4, '', 'g') ilike $3`;
    expect(r.text).toBe(
      `case when (exists (select 1 from unnest(h.forbidden) v where regexp_replace(v, $4, '', 'g') ilike $3) and not (${['name', 'abbr', 'eng', 'description'].map(one).join(' or ')} or exists (select 1 from unnest(h.synonyms) v where regexp_replace(v, $4, '', 'g') ilike $3))) then 0 when h.name ilike $1 or h.abbr ilike $1 then 1 when h.name ilike $2 or h.abbr ilike $2 then 2 else 3 end`, // F-767 — 부분 일치는 순위도 ILIKE
    );
    expect(r.values).toEqual(['고객번호', '고객번호%', '%고객번호%', SEARCH_SPACE_CLASS]); // 같은 값은 같은 자리표시(한글은 대문자로 바꿔도 같다)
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

describe('[T-P3-008] 사전 검색 필터 팝오버 조건 · 최근 변경 순 SQL', () => {
  const env = { me: 'u-me', now: new Date('2026-12-10T03:00:00Z'), used: ['term|id:T-1', 'term|name:고객번호'] };
  const b = (raw: Record<string, string>) => buildSearchSql(parseSearchQuery(raw), env);

  it('[MD-24] 삭제 보관(폐기 + 반영된 삭제 항목)은 빈 검색에서 빼고, 검색어가 있으면 빼지 않는다', () => {
    const n = (t: string) => (t.match(new RegExp(ARCH, 'g')) ?? []).length;
    expect(n(raw0({}).text)).toBe(10); // 건수 5 + 한 쪽 5
    expect(n(raw0({ kind: 'word', st: 'retired', disc: '1' }).text)).toBe(2);
    expect(n(raw0({ kind: 'word', sort: 'recent' }).text)).toBe(1);
    for (const q of [{ q: '고객번호' }, { q: '고객', sort: 'recent' }] as Array<Record<string, string>>) expect(n(raw0(q).text)).toBe(0);
    expect(raw0({ kind: 'word' }).text).toContain("dx.kind = 'word' and dx.item_id = words.id and dx.op = 'delete' and dx.status = 'applied'");
  });

  it('[F-305] 원본 폐기 — 기본은 공통 retired를 뺀다(표마다) · disc=1이면 조건 없음', () => {
    const d = b({});
    expect(d.text.match(/not \(\w+\.src = 'common' and \w+\.status = 'retired'\)/g)!.length).toBe(10); // 건수 5 + 한 쪽 5
    expect(bare(b({ disc: '1' }).text)).not.toContain("status = 'retired'");
  });

  it('[F-305] 도메인 그룹 · 길이 — 도메인은 제 칸, 용어 · 코드는 그 도메인, 단어 · 엔터티 용어는 표를 고르지 않는다', () => {
    const g = b({ dg: 'G-01', disc: '1' });
    expect(g.text).toContain('from dict.domains where domains.group_id = $1');
    expect(g.text).toContain('exists (select 1 from dict.domains dd where dd.id = terms.domain_id and dd.group_id = $1)');
    expect(g.text).toContain('dd.id = codes.domain_id');
    expect(g.text).not.toContain('dict.words');
    expect(g.text).not.toContain('dict.entity_terms');
    expect(g.values[0]).toBe('G-01');
    const l = b({ flen: '0-10', disc: '1', kind: 'domain' });
    expect(l.text).toContain('domains.length between $1::int and $2::int');
    expect(l.values.slice(0, 2)).toEqual(['0', '10']);
    // 단어만 고르고 도메인 그룹을 주면 표가 없다 — 빈 결과
    expect(b({ dg: 'G-01', kind: 'word' })).toEqual({ text: `select 0 as counted, '[]'::json as rows`, values: [] });
  });

  it('[F-305] 도메인 연결 — 용어만(y = 반영된 사용 중 도메인 · n = 없거나 사용 중지, TP3008-03)', () => {
    const y = b({ fdom: 'y', disc: '1' });
    expect(y.text).toContain("from dict.terms where exists (select 1 from dict.domains dd where dd.id = terms.domain_id and dd.status = 'active')");
    expect(y.text).not.toContain('dict.codes');
    expect(b({ fdom: 'n', disc: '1' }).text).toContain("not exists (select 1 from dict.domains dd where dd.id = terms.domain_id and dd.status = 'active')");
  });

  it('[TP3008-01] 검색어와 숫자 필터가 같은 글자여도 자리표시를 따로 — 형이 다른 자리(::numeric · ::int)는 같은 번호를 쓰지 않는다', () => {
    const r = b({ q: '8', fcha: '8', match: 'contains', disc: '1' });
    const num = /::numeric = \$(\d+)::numeric/.exec(r.text)!;
    expect(r.values[Number(num[1]) - 1]).toBe('8');
    expect(r.text).not.toMatch(new RegExp(`(like|=) \\$${num[1]}(?!\\d|::)`));
    const l = b({ q: '10', flen: '10-10', match: 'contains', disc: '1' });
    const [, lo, hi] = /between \$(\d+)::int and \$(\d+)::int/.exec(l.text)!;
    expect(lo).toBe(hi); // 같은 형 · 같은 값은 같은 번호
    expect(l.text).not.toMatch(new RegExp(`ilike \\$${lo}(?!\\d)`));
  });

  it('[F-305 · D-073] 적용 범위 — only-sys = 시스템 전용만 · 시스템 코드 = 그 시스템 전용 + 기관 공통(다섯 종류 모두)', () => {
    expect(b({ fscope: 'only-sys', disc: '1' }).text.match(/\w+\.scope = 'system'/g)!.length).toBe(10);
    const s = b({ fscope: 'ERP', disc: '1' });
    expect(s.text).toContain("(words.scope = 'common' or words.target_system = $1)");
    expect(s.values[0]).toBe('ERP');
  });

  it('[F-819] 제정 차수 — 원문 앞 숫자(numeric 비교) · [F-305] 변경일 — 한국 날짜 n일 전 0시(dictChangeSince)', () => {
    const c = b({ fcha: '8', disc: '1' });
    expect(c.text).toContain("substring(words.enact_round from '^[0-9]+')::numeric = $1::numeric");
    expect(c.values[0]).toBe('8');
    const s = b({ since: '7', disc: '1' });
    expect(s.text).toContain('terms.updated_at >= $1::timestamptz');
    expect(s.values[0]).toBe('2026-12-02T15:00:00.000Z'); // 12-10 KST 0시 − 7일
  });

  it('[F-305] 상태 칩 — retired · 신청 중(편집 예약 + 결재 중) · 내 신청 중(신청자 = 나) · 보완 필요(내 신청의 반려 항목) · 안 씀(볼 수 있는 사용 키에 없음)', () => {
    expect(b({ st: 'retired', disc: '1' }).text).toContain("words.status = 'retired'");
    const p = b({ st: 'pending', disc: '1' }).text;
    expect(p).toContain("rr.res = 'edit' and rr.kind = 'entity-term' and rr.item_id = entity_terms.id and ad.step in ('da', 'biz', 'final')");
    const m = b({ st: 'mine', disc: '1' });
    expect(m.text).toContain('and ad.req = $1)');
    expect(m.values[0]).toBe('u-me');
    const f = b({ st: 'needFix', disc: '1' });
    expect(f.text).toContain("di.item_id = codes.id and di.status = 'rejected' and ad.req = $1 and ad.step in ('da', 'biz', 'final')");
    const u = b({ st: 'unused', disc: '1' });
    expect(u.text).toContain("words.status = 'active' and not ('word|id:' || words.id = any($1::text[]))");
    expect(u.text).toContain("'entity_term|name:' || translate(btrim(normalize(entity_terms.name, NFC)");
    expect(u.values[0]).toEqual(env.used);
  });

  it('[BH-dictionary-031] 최근 변경 순 — 변경일 내림차순 · id · 종류, OFFSET 한 쪽(limit건 — cursor 없음), 빈 검색은 정확한 건수', () => {
    const r = b({ sort: 'recent', src: 'org', limit: '8' });
    expect(r.text).toContain('select * from hits order by updated_at desc, id, kind offset $2 limit $3');
    expect(r.text).toContain('(select count(*)::int from (select 1 from hits) c)');
    expect(r.text).toContain(', updated_at, null::text as domain_id');
    expect(r.values).toEqual(['org', 0, 8]);
    const q = b({ sort: 'recent', q: '고객번호', page: '2', limit: '10' });
    expect(q.text).toContain('search_extra ilike');
    expect(q.text).toContain('select 1 from hits limit $');
    expect(q.values.slice(-2)).toEqual([1001, 10]); // 쪽 OFFSET 10 · limit 10 — 같은 값은 같은 자리표시
  });

  it('[F-767] 부분 일치 순위는 ILIKE(대소문자 무시)로 정확 · 앞부분을 본다 — 앞부분 일치 검색(LIKE)은 그대로', () => {
    const values: unknown[] = [];
    const ph = (v: unknown) => { const i = values.indexOf(v); if (i < 0) values.push(v); return `$${i < 0 ? values.length : i + 1}`; };
    expect(rankSql(parseSearchQuery({ q: 'cust', match: 'contains' }), ph)).toBe('case when h.name ilike $1 or h.abbr ilike $2 then 1 when h.name ilike $3 or h.abbr ilike $4 then 2 else 3 end');
    expect(values).toEqual(['cust', 'CUST', 'cust%', 'CUST%']);
    expect(rank('번호').text).toBe('case when h.name = $1 or h.abbr = $1 then 1 when h.name like $2 or h.abbr like $2 then 2 else 3 end');
  });
});
});
