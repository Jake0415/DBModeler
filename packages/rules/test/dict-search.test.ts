import { describe, expect, it } from 'vitest';
import {
  DICT_KINDS, DICT_SEARCH_MATCH, DICT_SRC, SEARCH_COUNT_CAP, SEARCH_CURSOR_MAX, SEARCH_LIMIT_DEFAULT, SEARCH_LIMIT_MAX, SEARCH_OFFSET_MAX, SEARCH_PREFIX_MAX_LEN, SEARCH_QUERY_MAX, SEARCH_WORDS_MAX, TEST_ACCOUNTS,
} from '@neodb/domain';
import {
  actorOf,
  canUser,
  capTotal,
  DICT_KINDS_RULE,
  DICT_SRC_RULE,
  DICT_SEARCH_MATCH_RULE,
  SEARCH_RULE_NUMBERS,
  SEARCH_COLUMNS_RULE,
  chosungOf,
  decodeSearchCursor,
  encodeSearchCursor,
  escapeLike,
  isChosungOnly,
  matrixCtx,
  normalizeSearchQuery,
  parseDictKind,
  parseSearchFilters,
  planPage,
  planSearch,
} from '../src/index.js';

// T-P2-101 사전 검색 규칙 — 23-performance-spike §6-1 #1 · 05 §1(목록) · 설계 §6.1(GET /dictionary/search?q=&kind=)
// 실제 SQL은 BE(T-P2-102)가 이 계획(plan)을 그대로 옮긴다.

describe('normalizeSearchQuery — 검색어 정규화', () => {
  it('앞뒤 공백을 지우고 안쪽 연속 공백은 하나로', () => {
    expect(normalizeSearchQuery('  고객   번호 ')).toEqual({ ok: true, q: '고객 번호' });
  });
  it('없음 · 공백만 = 빈 검색(전체)', () => {
    expect(normalizeSearchQuery(undefined)).toEqual({ ok: true, q: '' });
    expect(normalizeSearchQuery('   ')).toEqual({ ok: true, q: '' });
  });
  it('NFC로 맞춘다 — 풀어 쓴 한글(NFD)도 같은 검색어', () => {
    const nfd = '고객'.normalize('NFD');
    expect(nfd).not.toBe('고객');
    expect(normalizeSearchQuery(nfd)).toEqual({ ok: true, q: '고객' });
  });
  it(`길이 상한(${SEARCH_QUERY_MAX}자)까지는 받고, 넘으면 VALIDATION_FORMAT(q)로 거부`, () => {
    expect(normalizeSearchQuery('가'.repeat(SEARCH_QUERY_MAX))).toMatchObject({ ok: true });
    expect(normalizeSearchQuery('가'.repeat(SEARCH_QUERY_MAX + 1))).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'q' });
  });
  it('길이는 정규화 뒤 글자(코드 포인트)로 센다 — 앞뒤 공백 · NFD 자모는 길이를 늘리지 않는다', () => {
    expect(normalizeSearchQuery(`  ${'가'.repeat(SEARCH_QUERY_MAX).normalize('NFD')}  `)).toMatchObject({ ok: true });
  });
  it('제어 문자(NUL 등)가 있으면 VALIDATION_FORMAT(q)', () => {
    expect(normalizeSearchQuery('고객\u0000')).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'q' });
  });
});

describe('escapeLike — LIKE 특수 문자', () => {
  it('% _ \\ 를 역슬래시로 감싼다(PostgreSQL LIKE 기본 이스케이프 문자)', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('CUST_NO')).toBe('CUST\\_NO');
    expect(escapeLike('a\\b')).toBe('a\\\\b');
    expect(escapeLike('고객번호')).toBe('고객번호');
  });
});

describe('chosungOf — 초성 열 값(앱이 채운다)', () => {
  it('한글 음절은 초성으로', () => {
    expect(chosungOf('고객번호')).toBe('ㄱㄱㅂㅎ');
  });
  it('겹받침 · 쌍자음 — 받침은 버리고 초성만(닭 → ㄷ, 빨 → ㅃ)', () => {
    expect(chosungOf('닭갈비')).toBe('ㄷㄱㅂ');
    expect(chosungOf('값없음')).toBe('ㄱㅇㅇ');
    expect(chosungOf('빨래')).toBe('ㅃㄹ');
  });
  it('영문 · 숫자 · 기호는 그대로 둔다', () => {
    expect(chosungOf('1회섭취참고량')).toBe('1ㅎㅅㅊㅊㄱㄹ');
    expect(chosungOf('IP주소')).toBe('IPㅈㅅ');
    expect(chosungOf('A-1번')).toBe('A-1ㅂ');
  });
  it('NFD로 들어와도 같은 결과', () => {
    expect(chosungOf('고객'.normalize('NFD'))).toBe('ㄱㄱ');
  });
  it('빈 문자열은 빈 문자열', () => {
    expect(chosungOf('')).toBe('');
  });
});

describe('isChosungOnly — 초성만 입력', () => {
  it('초성 19자로만 된 검색어', () => {
    expect(isChosungOnly('ㄱㄱ')).toBe(true);
    expect(isChosungOnly('ㄲㅃㅆ')).toBe(true);
  });
  it('음절이 섞이거나 · 받침 전용 겹자음(ㄳ) · 모음 · 빈 문자열은 아니다', () => {
    expect(isChosungOnly('ㄱ가')).toBe(false);
    expect(isChosungOnly('ㄳ')).toBe(false);
    expect(isChosungOnly('ㅏ')).toBe(false);
    expect(isChosungOnly('')).toBe(false);
  });
});

describe('planSearch — 모드 판정(23 §6-1) · 검색 대상 열 · 여러 단어(목업 dictionary.html match1 · match)', () => {
  const IDX = ['name', 'abbr'];
  /** 계획의 첫 갈래 첫 조건 */
  const one = (q: string) => {
    const p = planSearch(q);
    if (p.mode === 'all') throw new Error('모드');
    return p.anyOf[0]![0]!;
  };
  const cols = (q: string) => one(q).any.map((m) => m.col);

  it('[ST-R03] 0글자 = 전체(검색 조건 없음 · 정확한 총건수)', () => {
    expect(planSearch('')).toEqual({ mode: 'all', countCap: null });
  });
  it('1글자 = 앞부분 일치 — 색인 열(이름)만, 약어에 올 수 없는 글자면 약어 열은 보지 않는다', () => {
    expect(planSearch('고')).toEqual({
      mode: 'prefix', q: '고', countCap: SEARCH_COUNT_CAP,
      anyOf: [[{ word: '고', mode: 'prefix', any: [{ col: 'name', op: 'like', pattern: '고%' }] }]],
    });
  });
  it('2글자 = 앞부분 일치(trigram이 듣지 않는 길이) — search_extra(영문 · 설명 · 이음동의어 · 금칙어)는 보지 않는다', () => {
    expect(one('고객')).toMatchObject({ mode: 'prefix', any: [{ col: 'name', op: 'like', pattern: '고객%' }] });
    expect(one('cu').any).toEqual([
      { col: 'name', op: 'like', pattern: 'cu%' },
      { col: 'abbr', op: 'like', pattern: 'CU%' },
    ]);
  });
  it('3글자 이상 = 부분 일치 — 색인 3열(이름 · 약어) 먼저, 그다음 search_extra(영문 · 설명 · 이음동의어 · 금칙어 — D-030)', () => {
    const c = one('고객번');
    expect(c.mode).toBe('contains');
    expect(c.any.map((m) => m.col)).toEqual(['name', 'search_extra']);
    expect(c.any[0]).toEqual({ col: 'name', op: 'ilike', pattern: '%고객번%' });
    expect(cols('cust')).toEqual([...IDX, 'search_extra']);
    expect(SEARCH_COLUMNS_RULE.indexed).toEqual(['name', 'abbr', 'chosung']);
    expect(SEARCH_COLUMNS_RULE.extra).toEqual(['eng', 'description', 'synonyms', 'forbidden']);
    expect(SEARCH_COLUMNS_RULE.extraColumn).toBe('search_extra');
  });
  it('[TP2101-01] 원본 이음동의어로 찾는다 — 1회섭취참고량이름은 search_extra(이음동의어 포함) 부분 일치 대상', () => {
    const c = one('1회섭취참고량이름');
    expect(c.any).toContainEqual({ col: 'search_extra', op: 'ilike', pattern: '%1회섭취참고량이름%' });
  });
  it('[TP2101-01] 원본 4열은 search_extra 한 열로 — 열마다 따로 OR하지 않는다(색인 없는 열이 OR에 끼면 순차 검색)', () => {
    const c = one('고객번호');
    expect(c.any.filter((m) => m.col === 'search_extra')).toHaveLength(1);
    expect(c.any.map((m) => m.col).some((k) => (SEARCH_COLUMNS_RULE.extra as readonly string[]).includes(k))).toBe(false);
  });
  it('초성만 2자 = 초성 열 앞부분 일치, 3자 = 초성 열 부분 일치(이름 · 약어 · search_extra는 보지 않음)', () => {
    expect(planSearch('ㄱㄱ')).toEqual({
      mode: 'prefix', q: 'ㄱㄱ', countCap: SEARCH_COUNT_CAP,
      anyOf: [[{ word: 'ㄱㄱ', mode: 'prefix', any: [{ col: 'chosung', op: 'like', pattern: 'ㄱㄱ%' }] }]],
    });
    expect(one('ㄱㄱㅂ')).toEqual({ word: 'ㄱㄱㅂ', mode: 'contains', any: [{ col: 'chosung', op: 'like', pattern: '%ㄱㄱㅂ%' }] });
  });
  it('영문 약어: 약어 열 패턴은 대문자(약어는 대문자로 저장) · 이름 열 패턴은 그대로', () => {
    expect(one('cust').any.slice(0, 2)).toEqual([
      { col: 'name', op: 'ilike', pattern: '%cust%' },
      { col: 'abbr', op: 'ilike', pattern: '%CUST%' },
    ]);
  });
  it('약어에 올 수 없는 글자(한글 · 기호)가 섞이면 약어 열은 보지 않는다', () => {
    expect(cols('CUST-NO')).not.toContain('abbr');
    expect(cols('고객번')).not.toContain('abbr');
  });
  it('% _ 는 이스케이프된 패턴으로 — 약어 _ 는 그대로 찾는다', () => {
    expect(one('10%').any[0]).toMatchObject({ pattern: '%10\\%%' });
    expect(one('cust_no').any.slice(0, 2).map((m) => m.pattern)).toEqual(['%cust\\_no%', '%CUST\\_NO%']);
  });
  it('[TP2101-01] 여러 단어 = (붙여 쓴 검색어) 또는 (단어마다 AND — 단어 하나는 한 열 안에서 맞아야 함)', () => {
    const p = planSearch('고객 번호');
    if (p.mode === 'all') throw new Error('모드');
    expect(p.q).toBe('고객 번호');
    expect(p.anyOf).toHaveLength(2);
    expect(p.anyOf[0]!.map((c) => c.word)).toEqual(['고객번호']); // 붙여 쓴 형태(목업: "고객 번호" → 고객번호)
    expect(p.anyOf[0]![0]!.mode).toBe('contains');
    expect(p.anyOf[1]!.map((c) => c.word)).toEqual(['고객', '번호']);
  });
  it('[TP2101-01] 여러 단어에 3자 이상 단어가 있으면 모든 단어를 부분 일치 — 짧은 단어는 긴 단어가 고른 결과를 거르기만 한다', () => {
    const p = planSearch('번호 고객관리');
    if (p.mode === 'all') throw new Error('모드');
    const each = p.anyOf[1]!;
    expect(each.map((c) => [c.word, c.mode])).toEqual([['번호', 'contains'], ['고객관리', 'contains']]);
    expect(each[0]!.any.map((m) => m.col)).toEqual(['name', 'search_extra']);
    expect(each[0]!.any[0]!.pattern).toBe('%번호%');
  });
  it('[TP2101-01] 여러 단어가 모두 2자 이하면 단어마다 앞부분 일치(색인 열만) — 색인 없이 전체를 훑지 않는다', () => {
    const p = planSearch('고 번');
    if (p.mode === 'all') throw new Error('모드');
    expect(p.mode).toBe('prefix'); // 붙여 쓴 형태도 2자 = 앞부분 일치
    expect(p.anyOf[0]).toEqual([{ word: '고번', mode: 'prefix', any: [{ col: 'name', op: 'like', pattern: '고번%' }] }]);
    expect(p.anyOf[1]!.map((c) => [c.word, c.mode, c.any.map((m) => m.col).join()])).toEqual([['고', 'prefix', 'name'], ['번', 'prefix', 'name']]);
  });
  it('[TP2101-01] 초성 단어는 단어마다 초성 열 — 붙여 쓴 초성도 초성 열', () => {
    const p = planSearch('ㄱㄱ ㅂㅎ');
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf[0]).toEqual([{ word: 'ㄱㄱㅂㅎ', mode: 'contains', any: [{ col: 'chosung', op: 'like', pattern: '%ㄱㄱㅂㅎ%' }] }]);
    expect(p.anyOf[1]!.map((c) => c.any.map((m) => m.col).join())).toEqual(['chosung', 'chosung']);
  });
  it(`[TP2101-01] 단어는 ${SEARCH_RULE_NUMBERS.wordsMax}개까지 — 넘는 단어는 버리지 않고 마지막 단어에 붙인다(조건 수 상한)`, () => {
    const p = planSearch('가나다 라 마 바 사 아');
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf[1]!.map((c) => c.word)).toEqual(['가나다', '라', '마', '바', '사아']);
  });
  it('여러 단어 갈래가 붙여 쓴 검색어와 같으면(단어 하나) 갈래는 하나', () => {
    const p = planSearch('고객번호');
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf).toHaveLength(1);
  });
});

describe('capTotal — 총건수 상한(1,000건)', () => {
  it('상한 이하면 그대로 · 넘으면 1,000 + 상한 표시', () => {
    expect(capTotal(0, SEARCH_COUNT_CAP)).toEqual({ total: 0, totalCapped: false });
    expect(capTotal(1000, SEARCH_COUNT_CAP)).toEqual({ total: 1000, totalCapped: false });
    expect(capTotal(1001, SEARCH_COUNT_CAP)).toEqual({ total: 1000, totalCapped: true });
  });
  it('상한 없음(전체 모드) = 정확한 건수', () => {
    expect(capTotal(17_000, null)).toEqual({ total: 17_000, totalCapped: false });
  });
});

describe('검색 커서(키셋 — 정렬 키 이름 · id)', () => {
  it('인코딩한 커서를 다시 읽으면 같은 키', () => {
    const c = encodeSearchCursor({ name: '고객번호', id: 'T-C00001' });
    expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSearchCursor(c)).toEqual({ ok: true, after: { name: '고객번호', id: 'T-C00001' } });
  });
  it('깨진 커서 = VALIDATION_MALFORMED(cursor)', () => {
    for (const bad of ['%%%', 'bm90IGpzb24', Buffer.from('[1,2]').toString('base64url'), Buffer.from('{"name":"a"}').toString('base64url'), 'A'.repeat(2000)]) {
      expect(decodeSearchCursor(bad), bad.slice(0, 20)).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED', field: 'cursor' });
    }
  });
});

describe('planPage — 쪽 · 쪽 크기 · OFFSET 한계(1만 건 뒤는 키셋)', () => {
  it(`기본 = 1쪽 · ${SEARCH_LIMIT_DEFAULT}건`, () => {
    expect(planPage({})).toEqual({ ok: true, kind: 'offset', offset: 0, limit: SEARCH_LIMIT_DEFAULT });
  });
  it('쿼리 문자열 숫자를 받는다', () => {
    expect(planPage({ page: '3', limit: '20' })).toEqual({ ok: true, kind: 'offset', offset: 40, limit: 20 });
  });
  it(`쪽 크기 1 ~ ${SEARCH_LIMIT_MAX} 밖 · 정수 아님 = VALIDATION_FORMAT(limit)`, () => {
    expect(planPage({ limit: SEARCH_LIMIT_MAX })).toMatchObject({ ok: true, limit: SEARCH_LIMIT_MAX });
    for (const limit of [0, SEARCH_LIMIT_MAX + 1, '1.5', 'abc', '-1']) {
      expect(planPage({ limit }), String(limit)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'limit' });
    }
  });
  it('쪽 0 · 정수 아님 = VALIDATION_FORMAT(page)', () => {
    for (const page of [0, '0', 'x', 2.5]) expect(planPage({ page }), String(page)).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'page' });
  });
  it(`OFFSET + 쪽 크기가 ${SEARCH_OFFSET_MAX}건을 넘으면 VALIDATION_FORMAT(page) — 커서로 넘긴다`, () => {
    expect(planPage({ page: 200, limit: 50 })).toMatchObject({ ok: true, offset: 9950 });
    expect(planPage({ page: 201, limit: 50 })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'page' });
  });
  it('커서가 있으면 키셋', () => {
    const cursor = encodeSearchCursor({ name: '가', id: 'W-C0001' });
    expect(planPage({ cursor, limit: 30 })).toEqual({ ok: true, kind: 'keyset', after: { name: '가', id: 'W-C0001' }, limit: 30 });
  });
  it('커서와 2쪽 이상을 함께 주면 VALIDATION_FORMAT(cursor) · 깨진 커서는 VALIDATION_MALFORMED', () => {
    const cursor = encodeSearchCursor({ name: '가', id: 'W-C0001' });
    expect(planPage({ cursor, page: 2 })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'cursor' });
    expect(planPage({ cursor: '%%' })).toMatchObject({ ok: false, code: 'VALIDATION_MALFORMED', field: 'cursor' });
  });
});

describe('종류 · 출처 필터', () => {
  it('[ST-R06] 상세 경로 종류: 엔터티 용어(entity-term)가 속성 용어(term)와 따로 있다 · 모르는 값은 없음', () => {
    expect(parseDictKind('entity-term')).toBe('entity-term');
    expect(parseDictKind('term')).toBe('term');
    expect(parseDictKind('terms')).toBeNull();
    expect(parseDictKind(undefined)).toBeNull();
  });
  it('[ST-R01] 검색 필터: kind = all | 종류 5개, src = all | common | org — 사용자 · 프로젝트 사전 선택값이 없다', () => {
    expect(parseSearchFilters({})).toEqual({ ok: true, kind: 'all', src: 'all', match: 'auto' });
    expect(parseSearchFilters({ kind: 'entity-term', src: 'org' })).toEqual({ ok: true, kind: 'entity-term', src: 'org', match: 'auto' });
    expect(parseSearchFilters({ kind: 'project' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'kind' });
    expect(parseSearchFilters({ src: 'user' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'src' });
  });
  it('[D-085] 일치 방식 match = auto(기본) | contains — 모르는 값은 VALIDATION_FORMAT field match', () => {
    expect(DICT_SEARCH_MATCH).toEqual(['auto', 'contains', 'name', 'list']); // list = 공통 코드 목록(T-P4-001 · F-1262)
    expect(parseSearchFilters({ match: 'contains' })).toEqual({ ok: true, kind: 'all', src: 'all', match: 'contains' });
    // 빈 값은 생략과 다르다 — 400(F-766 · T-P3-007, 생략만 기본값 auto)
    expect(parseSearchFilters({ match: '' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'match' });
    expect(parseSearchFilters({})).toMatchObject({ ok: true, match: 'auto' });
    expect(parseSearchFilters({ match: 'prefix' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'match' });
  });
});

describe('[D-085] planSearch match=contains — 모델 화면 사전 탭 · 자동완성(목업 model.html 217 · 1659: 용어명 · 약어(대문자) 포함)', () => {
  it('2글자도 포함 일치 — 이름 · 약어만(영문 · 설명 · 이음동의어 search_extra는 보지 않는다)', () => {
    const p = planSearch('번호', { match: 'contains' });
    expect(p).toEqual({
      mode: 'contains', match: 'contains', q: '번호', countCap: SEARCH_COUNT_CAP,
      anyOf: [[{ word: '번호', mode: 'contains', any: [{ col: 'name', op: 'ilike', pattern: '%번호%' }] }]],
    });
  });
  it('약어 글자면 약어 열(대문자) 포함 · % _ 이스케이프', () => {
    const p = planSearch('no', { match: 'contains' });
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf[0]![0]!.any).toEqual([{ col: 'name', op: 'ilike', pattern: '%no%' }, { col: 'abbr', op: 'ilike', pattern: '%NO%' }]);
    const e = planSearch('1%_', { match: 'contains' });
    if (e.mode === 'all') throw new Error('모드');
    expect(e.anyOf[0]![0]!.any.map((m) => m.pattern)).toEqual(['%1\\%\\_%']);
  });
  it('여러 단어 = 붙여 쓴 검색어 또는 단어마다 AND — 모든 갈래 포함 일치 · search_extra 없음', () => {
    const p = planSearch('고 번', { match: 'contains' });
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf.flat().map((c) => [c.word, c.mode, c.any.map((m) => m.col).join()])).toEqual([['고번', 'contains', 'name'], ['고', 'contains', 'name'], ['번', 'contains', 'name']]);
  });
  it('[TPG6F24-01] 초성만 입력해도 초성 열을 보지 않는다 — 이름 · 약어 포함만(목업 217 · 1659, 초성 검색은 auto에만)', () => {
    const p = planSearch('ㄱㄱ', { match: 'contains' });
    if (p.mode === 'all') throw new Error('모드');
    expect(p.anyOf[0]).toEqual([{ word: 'ㄱㄱ', mode: 'contains', any: [{ col: 'name', op: 'ilike', pattern: '%ㄱㄱ%' }] }]);
    expect(p.anyOf.flat().flatMap((c) => c.any.map((m) => m.col))).not.toContain('chosung');
    // auto는 그대로 초성 열(사전 화면 회귀 없음)
    const a = planSearch('ㄱㄱ');
    if (a.mode === 'all') throw new Error('모드');
    expect(a.anyOf[0]![0]!.any[0]!.col).toBe('chosung');
  });
  it('[TPG6F24-02] match=name — 이름 포함만(약어 · 초성 · search_extra 없음, 목업 1659 자동완성 · 1660 비슷한 용어)', () => {
    const p = planSearch('cust', { match: 'name' });
    expect(p).toEqual({
      mode: 'contains', match: 'name', q: 'cust', countCap: SEARCH_COUNT_CAP,
      anyOf: [[{ word: 'cust', mode: 'contains', any: [{ col: 'name', op: 'ilike', pattern: '%cust%' }] }]],
    });
    const c = planSearch('ㄱㄱ', { match: 'name' });
    if (c.mode === 'all') throw new Error('모드');
    expect(c.anyOf[0]![0]!.any).toEqual([{ col: 'name', op: 'ilike', pattern: '%ㄱㄱ%' }]);
    const w = planSearch('고 no', { match: 'name' });
    if (w.mode === 'all') throw new Error('모드');
    expect(w.anyOf.flat().map((x) => x.any.map((m) => m.col).join())).toEqual(['name', 'name', 'name']);
    expect(parseSearchFilters({ match: 'name' })).toEqual({ ok: true, kind: 'all', src: 'all', match: 'name' });
  });
  it('빈 검색은 전체 · match=auto는 지금 계획 그대로(사전 화면 회귀 없음)', () => {
    expect(planSearch('', { match: 'contains' })).toEqual({ mode: 'all', countCap: null });
    expect(planSearch('번호', { match: 'auto' })).toEqual(planSearch('번호'));
    expect(planSearch('고객번호', { match: 'auto' })).toEqual(planSearch('고객번호'));
    expect(planSearch('번호')).not.toHaveProperty('match');
  });
});

describe('권한 — dict.view(PERMS 역할 * · 범위 org)', () => {
  const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
  const ctx = matrixCtx(actors);
  it('[ST-R01] 로그인할 수 있는 시험 계정은 모두 사전을 본다(조회만 tview · 임시 비밀번호 포함 — 403 없음)', () => {
    const allowed = actors.filter((u) => canUser(ctx, u, 'dict.view')).map((u) => u.id);
    expect(allowed).toEqual(['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'town2', 'taud', 'tview', 'tdatmp', 'tmulti', 'tbiz']);
  });
  it('기한 만료 · 사용 중지 계정은 로그인 자체가 막혀(세션 없음 → 401) 판정에서도 거부', () => {
    const denied = actors.filter((u) => !canUser(ctx, u, 'dict.view')).map((u) => u.id);
    expect(denied).toEqual(['texp', 'tstop']);
  });
});

describe('domain 상수와 같다(rules 사본 — worktree 접합 대비)', () => {
  it('검색 숫자 · 종류 · 출처가 @neodb/domain dict.ts와 같다', () => {
    expect(SEARCH_RULE_NUMBERS).toEqual({
      countCap: SEARCH_COUNT_CAP, prefixMaxLen: SEARCH_PREFIX_MAX_LEN, offsetMax: SEARCH_OFFSET_MAX,
      limitDefault: SEARCH_LIMIT_DEFAULT, limitMax: SEARCH_LIMIT_MAX, queryMax: SEARCH_QUERY_MAX, cursorMax: SEARCH_CURSOR_MAX, wordsMax: SEARCH_WORDS_MAX,
    });
    expect(DICT_KINDS_RULE).toEqual(DICT_KINDS);
    expect(DICT_SRC_RULE).toEqual(DICT_SRC);
    expect(DICT_SEARCH_MATCH_RULE).toEqual(DICT_SEARCH_MATCH);
  });
  it('커서는 Buffer base64url과 같은 글자(서버 · 브라우저 어디서 만들어도 같다)', () => {
    for (const k of [{ name: '고객번호', id: 'T-C00001' }, { name: 'a', id: 'b' }, { name: '1회섭취참고량😀', id: 'W-C0001' }]) {
      expect(encodeSearchCursor(k)).toBe(Buffer.from(JSON.stringify([k.name, k.id]), 'utf8').toString('base64url'));
    }
  });
});
