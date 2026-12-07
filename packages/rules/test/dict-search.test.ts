import { describe, expect, it } from 'vitest';
import {
  DICT_KINDS, DICT_SRC, SEARCH_COUNT_CAP, SEARCH_CURSOR_MAX, SEARCH_LIMIT_DEFAULT, SEARCH_LIMIT_MAX, SEARCH_OFFSET_MAX, SEARCH_PREFIX_MAX_LEN, SEARCH_QUERY_MAX, TEST_ACCOUNTS,
} from '@neodb/domain';
import {
  actorOf,
  canUser,
  capTotal,
  DICT_KINDS_RULE,
  DICT_SRC_RULE,
  SEARCH_RULE_NUMBERS,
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

describe('planSearch — 모드 판정(23 §6-1)', () => {
  it('[ST-R03] 0글자 = 전체(검색 조건 없음 · 정확한 총건수)', () => {
    expect(planSearch('')).toEqual({ mode: 'all', countCap: null });
  });
  it('1글자 = 앞부분 일치', () => {
    expect(planSearch('고')).toEqual({ mode: 'prefix', on: 'text', q: '고', like: '고%', abbrLike: null, countCap: SEARCH_COUNT_CAP });
  });
  it('2글자 = 앞부분 일치(trigram이 듣지 않는 길이)', () => {
    expect(planSearch('고객')).toMatchObject({ mode: 'prefix', on: 'text', like: '고객%' });
  });
  it('3글자 이상 = 부분 일치', () => {
    expect(planSearch('고객번')).toEqual({ mode: 'contains', on: 'text', q: '고객번', like: '%고객번%', abbrLike: null, countCap: SEARCH_COUNT_CAP });
  });
  it('초성만 2자 = 초성 열 앞부분 일치, 3자 = 초성 열 부분 일치(약어는 보지 않음)', () => {
    expect(planSearch('ㄱㄱ')).toEqual({ mode: 'prefix', on: 'chosung', q: 'ㄱㄱ', like: 'ㄱㄱ%', abbrLike: null, countCap: SEARCH_COUNT_CAP });
    expect(planSearch('ㄱㄱㅂ')).toMatchObject({ mode: 'contains', on: 'chosung', like: '%ㄱㄱㅂ%', abbrLike: null });
  });
  it('영문 약어: 약어 열 패턴은 대문자(약어는 대문자로 저장) · 이름 열 패턴은 그대로', () => {
    expect(planSearch('cust')).toEqual({ mode: 'contains', on: 'text', q: 'cust', like: '%cust%', abbrLike: '%CUST%', countCap: SEARCH_COUNT_CAP });
    expect(planSearch('cu')).toMatchObject({ mode: 'prefix', like: 'cu%', abbrLike: 'CU%' });
  });
  it('약어에 올 수 없는 글자(한글 · 공백 · 기호)가 섞이면 약어 열은 보지 않는다', () => {
    expect(planSearch('고객 번호')).toMatchObject({ abbrLike: null });
    expect(planSearch('CUST-NO')).toMatchObject({ abbrLike: null });
  });
  it('% _ 는 이스케이프된 패턴으로 — 약어 _ 는 그대로 찾는다', () => {
    expect(planSearch('10%')).toMatchObject({ mode: 'contains', like: '%10\\%%' });
    expect(planSearch('cust_no')).toMatchObject({ like: '%cust\\_no%', abbrLike: '%CUST\\_NO%' });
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
    expect(parseSearchFilters({})).toEqual({ ok: true, kind: 'all', src: 'all' });
    expect(parseSearchFilters({ kind: 'entity-term', src: 'org' })).toEqual({ ok: true, kind: 'entity-term', src: 'org' });
    expect(parseSearchFilters({ kind: 'project' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'kind' });
    expect(parseSearchFilters({ src: 'user' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'src' });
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
      limitDefault: SEARCH_LIMIT_DEFAULT, limitMax: SEARCH_LIMIT_MAX, queryMax: SEARCH_QUERY_MAX, cursorMax: SEARCH_CURSOR_MAX,
    });
    expect(DICT_KINDS_RULE).toEqual(DICT_KINDS);
    expect(DICT_SRC_RULE).toEqual(DICT_SRC);
  });
  it('커서는 Buffer base64url과 같은 글자(서버 · 브라우저 어디서 만들어도 같다)', () => {
    for (const k of [{ name: '고객번호', id: 'T-C00001' }, { name: 'a', id: 'b' }, { name: '1회섭취참고량😀', id: 'W-C0001' }]) {
      expect(encodeSearchCursor(k)).toBe(Buffer.from(JSON.stringify([k.name, k.id]), 'utf8').toString('base64url'));
    }
  });
});
