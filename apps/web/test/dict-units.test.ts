// 표준 사전(SC-10 · PN-11) · 공통표준(SC-18) 순수 함수 — 주소 ↔ 조건 · 건수 줄 · 단어 수 안내 · 강조 · 저장한 검색 · 상세 칸 · 판 표기.
import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { SEARCH_WORDS_MAX, searchCapMessage, type DictItemRef } from '@neodb/domain';
import { DEFAULT_COND, PAGE_LIMIT, nextParam, condCount, condParams, contextText, countText, highlight, isFiltered, liveText, matchNote, readCond, searchQuery, wordsNote, writeCond } from '../src/pages/dictionary/cond';
import { SAVED_MAX, addSaved, loadSaved, nowStr, removeSaved, savedKey, savedLink, storeSaved } from '../src/pages/dictionary/saved';
import { codeValueRows, domainFormat, kvRows, relationRows, relationTotal } from '../src/pages/dictionary/detail';
import { editionLabel, headBadge, histRows, prevEdition, readStd, writeStd } from '../src/pages/std-common/edition';
import { commonEdition, detailOf } from './dictServer';
import { ListError, retryNextPage } from '../src/pages/dictionary/fail';

describe('주소 ↔ 조건(L-3 · MD-36)', () => {
  it('[MD-36][BH-dictionary-052] q · kind · src · sel을 읽고 쓰면 같은 조건으로 돌아온다(왕복) — 다른 키는 그대로 둔다', () => {
    const search = '?q=%EA%B3%A0%EA%B0%9D&kind=term&src=%EA%B3%B5%ED%86%B5&sel=T-1&as=lee&ret=x'; // st는 이제 이 목록 키(목업 OWN · F-305)
    const r = readCond(search);
    expect(r.cond).toEqual({ q: '고객', kind: 'term', src: 'common' });
    expect(r.sel).toBe('T-1');
    const back = writeCond('?as=lee&ret=x', r.cond, r.sel);
    expect(readCond(back)).toEqual(r);
    expect(new URLSearchParams(back).get('as')).toBe('lee');
    expect(new URLSearchParams(back).get('ret')).toBe('x');
  });
  it('[MD-36] src는 목업 글자(공통 · 기관)와 계약 값(common · org)을 모두 읽고, 주소에는 목업 글자로 쓴다', () => {
    expect(readCond('?src=org').cond.src).toBe('org');
    expect(readCond('?src=기관').cond.src).toBe('org');
    expect(new URLSearchParams(writeCond('', { ...DEFAULT_COND, src: 'common' }, '')).get('src')).toBe('공통');
  });
  it('[MD-36] 모르는 kind · src는 기본(전체), 기본값 · 빈 sel은 주소에 쓰지 않는다', () => {
    expect(readCond('?kind=zzz&src=bad').cond).toEqual(DEFAULT_COND);
    expect(writeCond('?q=a', DEFAULT_COND, '')).toBe('');
    expect(writeCond('', { q: '  산출  ', kind: '', src: '' }, '')).toBe('?q=%EC%82%B0%EC%B6%9C');
  });
  it('[ST-R03] 목록 질의 — 빈 검색은 q 없이(전체), 전체 종류 · 출처는 보내지 않고, 쪽 크기는 계약 최대 200 · cursor는 이어 받기만', () => {
    expect(searchQuery(DEFAULT_COND)).toEqual({ limit: PAGE_LIMIT });
    expect(PAGE_LIMIT).toBe(200);
    expect(searchQuery({ q: ' 고객 ', kind: 'word', src: 'org' }, { page: 2, cursor: null })).toEqual({ q: '고객', kind: 'word', src: 'org', limit: 200, page: 2 });
    expect(searchQuery(DEFAULT_COND, { page: 1, cursor: 'c1' })).toEqual({ limit: 200, cursor: 'c1' });
  });
  it('[ST-R03][BH-dictionary-030] 이어 받기(D-032) — 빈 검색은 nextCursor, 검색어가 있으면 page + 1(nextCursor는 늘 null) · 짧은 쪽이나 총건수에 닿으면 끝', () => {
    const pg = (n: number, total: number, nextCursor: string | null = null) => ({ items: Array.from({ length: n }), total, nextCursor });
    expect(nextParam(DEFAULT_COND, pg(200, 450, 'k200'), { page: 1, cursor: null }, 200)).toEqual({ page: 1, cursor: 'k200' });
    expect(nextParam(DEFAULT_COND, pg(50, 450), { page: 1, cursor: 'k400' }, 450)).toBeUndefined();
    const q = { ...DEFAULT_COND, q: '고객' };
    expect(nextParam(q, pg(200, 450), { page: 1, cursor: null }, 200)).toEqual({ page: 2, cursor: null });
    expect(nextParam(q, pg(200, 400), { page: 2, cursor: null }, 400)).toBeUndefined();
    expect(nextParam(q, pg(120, 1000), { page: 3, cursor: null }, 520)).toBeUndefined();
    expect(nextParam(q, pg(200, 1000), { page: 50, cursor: null }, 10000)).toBeUndefined();
  });
  it('[MD-36] 조건 수 · 거름 여부 · 링크 키', () => {
    expect(condCount(DEFAULT_COND)).toBe(0);
    expect(isFiltered(DEFAULT_COND)).toBe(false);
    expect(condCount({ q: 'a', kind: 'code', src: 'org' })).toBe(3);
    expect(isFiltered({ q: '', kind: '', src: 'org' })).toBe(true);
    expect(condParams({ q: 'a', kind: '', src: 'common' })).toEqual({ q: 'a', src: '공통' });
  });
});

describe('건수 줄(L-5) · 단어 수 안내(F-302)', () => {
  it('[BH-dictionary-029][ST-R03] 1,000건 경계 — totalCapped가 아니면 정확한 건수만, totalCapped면 searchCapMessage()를 붙인다', () => {
    expect(countText({ total: 1000, totalCapped: false })).toEqual({ count: '1,000건', cap: null });
    expect(countText({ total: 1000, totalCapped: true })).toEqual({ count: '1,000건', cap: searchCapMessage() });
    expect(countText({ total: 0, totalCapped: false })).toEqual({ count: '0건', cap: null });
    expect(countText({ total: 16384, totalCapped: false }).count).toBe('16,384건');
  });
  it('[BH-dictionary-026][BH-dictionary-027][BH-dictionary-048] 상황 문구 — 전체 · 검색 · 앞부분 일치(mode=prefix) · 초성 · 필터 결과', () => {
    expect(contextText(DEFAULT_COND, 'all')).toBe('전체 사전(원본 폐기 · V0 삭제 보관 제외)'); // 목업 313줄 — [전체 보기](BH-dictionary-032)
    expect(contextText({ q: '', kind: 'term', src: '' }, 'all')).toBe('필터 결과');
    expect(contextText({ q: '고객', kind: '', src: '' }, 'prefix')).toBe('‘고객’ 검색 — 2글자 이하는 앞부분 일치로 찾습니다');
    expect(contextText({ q: '고객번호', kind: '', src: '' }, 'contains')).toBe('‘고객번호’ 검색');
    expect(contextText({ q: 'ㅅㅊㅁ', kind: '', src: '' }, 'prefix')).toBe('‘ㅅㅊㅁ’ 검색 (초성)');
  });
  it('[BH-dictionary-048] 화면 낭독 건수 — 건수만, 상한이면 ‘1,000건 이상’', () => {
    expect(liveText({ total: 12, totalCapped: false })).toBe('12건');
    expect(liveText({ total: 1000, totalCapped: true })).toBe('1,000건 이상');
  });
  it(`[F-302] ${SEARCH_WORDS_MAX}단어까지는 안내 없음, 넘으면 안내 한 줄`, () => {
    expect(wordsNote('가 나 다 라 마')).toBeNull();
    expect(wordsNote('  ')).toBeNull();
    expect(wordsNote('가 나 다 라 마 바')).toBe('검색어가 5단어를 넘어 앞 5단어로 찾았습니다');
  });
});

describe('결과 줄 강조 · 일치 이유(BH-dictionary-024)', () => {
  it('[BH-dictionary-024] 검색어 낱말을 대소문자 무시로 표시하고, 초성 · 빈 검색은 표시하지 않는다', () => {
    expect(highlight('CUST_NO', 'cust')).toEqual([
      { text: 'CUST', mark: true },
      { text: '_NO', mark: false },
    ]);
    expect(highlight('고객번호', '고객 번호')).toEqual([
      { text: '고객', mark: true },
      { text: '번호', mark: true },
    ]);
    expect(highlight('산출물', 'ㅅㅊ')).toEqual([{ text: '산출물', mark: false }]);
    expect(highlight('a.b', '.')).toEqual([
      { text: 'a', mark: false },
      { text: '.', mark: true },
      { text: 'b', mark: false },
    ]);
    expect(highlight('x', '')).toEqual([{ text: 'x', mark: false }]);
  });
  it('[BH-dictionary-024] 이름이 아니라 약어 · 설명으로 맞으면 그 칸 이름, 초성이면 ‘초성’, 이름이면 없음, 셋 다 아니면 ‘다른 칸’', () => {
    const it0 = { name: '고객번호', abbr: 'CUST_NO', description: '고객을 구별하는 번호' };
    expect(matchNote(it0, '고객')).toBeNull();
    expect(matchNote(it0, 'cust')).toBe('약어');
    expect(matchNote(it0, '구별')).toBe('영문·설명');
    expect(matchNote(it0, 'ㄱㄱ')).toBe('초성');
    expect(matchNote(it0, '손님')).toBe('다른 칸');
    expect(matchNote(it0, '')).toBeNull();
  });
});

describe('저장한 검색(BH-dictionary-053 ~ 057 · 사용자별 브라우저 저장)', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  it('[BH-dictionary-054] 맨 위에 저장하고 최대 20개만 남긴다 — 이름이 비면 ‘{검색어 또는 검색} · {시각}’', () => {
    let L = loadSaved(mem(), 'tda');
    expect(L).toEqual([]);
    for (let i = 0; i < SAVED_MAX + 3; i++) L = addSaved(L, `s${i}`, { q: `q${i}`, kind: '', src: '' }, new Date(2026, 11, 7, 9, 5));
    expect(L).toHaveLength(20);
    expect(L[0]!.name).toBe('s22');
    expect(addSaved([], '  ', { q: '고객', kind: '', src: '' }, new Date(2026, 11, 7, 9, 5))[0]!.name).toBe('고객 · 2026-12-07 09:05');
    expect(addSaved([], '', { q: '', kind: 'code', src: '' }, new Date(2026, 0, 2, 13, 4))[0]!.name).toBe('검색 · 2026-01-02 13:04');
  });
  it('[BH-dictionary-053][BH-dictionary-057] 키는 사용자별(dbm-saved-search-{id}) · 지우기 · 깨진 값은 빈 목록', () => {
    const s = mem();
    expect(savedKey('tmod')).toBe('dbm-saved-search-tmod');
    storeSaved(s, 'tmod', [{ name: 'a', c: { q: 'a' } }, { name: 'b', c: { kind: 'word' } }]);
    expect(loadSaved(s, 'tmod').map((x) => x.name)).toEqual(['a', 'b']);
    expect(loadSaved(s, 'tda')).toEqual([]);
    expect(removeSaved(loadSaved(s, 'tmod'), 0).map((x) => x.name)).toEqual(['b']);
    s.setItem(savedKey('x'), '{깨짐');
    expect(loadSaved(s, 'x')).toEqual([]);
    s.setItem(savedKey('y'), '[1,{"name":2},{"name":"ok","c":{"q":"z"}}]');
    expect(loadSaved(s, 'y')).toEqual([{ name: 'ok', c: { q: 'z' } }]);
    s.setItem(savedKey('z'), '{"a":1}');
    expect(loadSaved(s, 'z')).toEqual([]);
  });
  it('[BH-dictionary-056] 링크는 그 조건이 담긴 주소', () => {
    expect(savedLink('http://h', '/dictionary', { q: '고객', kind: 'term' })).toBe('http://h/dictionary?q=%EA%B3%A0%EA%B0%9D&kind=term');
    expect(nowStr(new Date(2026, 11, 7, 9, 5))).toBe('2026-12-07 09:05');
  });
});

describe('상세 칸(PN-11)', () => {
  it('[BH-dictionary-081] 용어 — 영문약어명 · 도메인 / 형식 · 허용 값 · 이음동의어 · 금칙어 · 설명 · 항목 버전 · 제정차수 · 변경일', () => {
    const d = detailOf('term');
    const kv = Object.fromEntries(kvRows(d).map((r) => [r.k, r.v]));
    expect(Object.keys(kv)).toEqual(['영문약어명', '도메인 / 형식', '허용 값', '이음동의어', '금칙어', '설명', '항목 버전', '제정차수', '변경일']);
    expect(kv['도메인 / 형식']).toBe('번호V20');
    expect(kv['이음동의어']).toBe('손님번호, 고객ID');
    expect(kv['금칙어']).toBe('—');
    expect(kv['항목 버전']).toBe('V3');
    expect(kv['제정차수']).toBe('2차');
    expect(kv['변경일']).toBe('2026-11-20');
  });
  it('[BH-dictionary-081] 공통 항목의 제정차수는 ‘(공통 원문)’, 허용 값이 없으면 칸을 빼고, 설명이 비면 영문명, 둘 다 비면 —', () => {
    const d = { ...detailOf('domain'), src: 'common' as const, enactRound: '8차', description: '', eng: '' };
    const kv = Object.fromEntries(kvRows(d).map((r) => [r.k, r.v]));
    expect(kv['제정차수']).toBe('8차 (공통 원문)');
    expect(kv['허용 값']).toBeUndefined();
    expect(kv['설명']).toBe('—');
    expect(Object.fromEntries(kvRows({ ...d, eng: 'Amount' }).map((r) => [r.k, r.v]))['설명']).toBe('Amount');
    expect(kv['도메인 / 형식']).toBe('NUMERIC(15,2)');
    const w = Object.fromEntries(kvRows({ ...detailOf('word'), enactRound: '' }).map((r) => [r.k, r.v]));
    expect(w['도메인 / 형식']).toBe('형식단어 · 번호');
    expect(w['제정차수']).toBe('—');
  });
  it('[BH-dictionary-081] 도메인 형식 — 길이 · 소수점이 없으면 타입만', () => {
    expect(domainFormat({ dataType: 'DATE', length: null, scale: null })).toBe('DATE');
    expect(domainFormat({ dataType: 'VARCHAR', length: 20, scale: null })).toBe('VARCHAR(20)');
    expect(domainFormat({ dataType: 'NUMERIC', length: 15, scale: 2 })).toBe('NUMERIC(15,2)');
  });
  it('[BH-dictionary-087] 연관 — 종류별 관계 이름, 총건수는 목록 총합(+도메인 1)', () => {
    const term = detailOf('term');
    const rows = relationRows(term);
    expect(rows.map((r) => [r.rel, r.ref.name])).toEqual([
      ['구성 단어', '고객'],
      ['구성 단어', '번호'],
      ['도메인', '번호V20'],
    ]);
    expect(relationTotal(term)).toBe(3);
    const ref = (name: string): DictItemRef => ({ id: name, kind: 'term', name, abbr: '' });
    const word = { ...detailOf('word'), relations: { words: { items: [], total: 0 }, terms: { items: [ref('고객번호')], total: 120 }, domain: null, codes: { items: [], total: 0 } } };
    expect(relationRows(word).map((r) => r.rel)).toEqual(['이 단어를 쓰는 용어']);
    expect(relationTotal(word)).toBe(120);
    const dom = { ...detailOf('domain'), relations: { words: { items: [], total: 0 }, terms: { items: [ref('금액')], total: 1 }, domain: null, codes: { items: [ref('통화코드')], total: 1 } } };
    expect(relationRows(dom).map((r) => r.rel)).toEqual(['이 도메인의 용어', '코드']);
    const code = { ...detailOf('code'), relations: { words: { items: [], total: 0 }, terms: { items: [ref('성별코드')], total: 1 }, domain: null, codes: { items: [], total: 0 } } };
    expect(relationRows(code).map((r) => r.rel)).toEqual(['같은 도메인의 코드 용어']);
  });
  it('[BH-dictionary-083] 코드값 표 — 값 · 이름 · 순서 · 상태(사용 · 미사용)', () => {
    expect(codeValueRows(detailOf('code'))).toEqual([
      { value: '1', meaning: '남자', sort: 1, status: '사용' },
      { value: '9', meaning: '기타', sort: 3, status: '미사용' },
    ]);
    expect(codeValueRows(detailOf('word'))).toEqual([]);
  });
});

describe('공통표준 판 표기(SC-18)', () => {
  it('[BH-std-common-051][BH-std-common-001] 판은 ‘{n}차({판})’, 머리 배지는 ‘공통표준 {n}차({판})’', () => {
    const e = commonEdition();
    expect(editionLabel(e)).toBe('8차(2025.11)');
    expect(headBadge([e])).toBe('공통표준 8차(2025.11)');
    expect(headBadge([])).toBe('공통표준 —');
  });
  it('[BH-std-common-002][BH-std-common-051] 이전 판 — 현재 판 다음(오래된) 판, 하나뿐이면 없음', () => {
    const cur = commonEdition({ ver: '2026.05', round: 9, current: true });
    const old = commonEdition({ current: false });
    expect(prevEdition([cur, old])).toBe(old);
    expect(prevEdition([commonEdition()])).toBeNull();
    expect(prevEdition([])).toBeNull();
  });
  it('[BH-std-common-050][BH-std-common-053] 적재 이력 — 맨 아래 초기 적재(현재 판 / 이전 판), 반영으로 바뀐 판은 ‘보관 판 · 이전 판 · 읽기 전용’(기간)', () => {
    const one = histRows([commonEdition()]);
    expect(one).toEqual([{ ver: '8차(2025.11)', kind: '초기 적재', state: '현재 판', at: '2025-11-30', by: '시스템', content: '단어 3,284 · 용어 13,176 · 도메인 129 · 행정표준코드 59' }]);
    const cur = commonEdition({ ver: '2026.05', round: 9, current: true, loadedAt: '2026-05-20T01:00:00Z', words: 3300 });
    const mid = commonEdition({ ver: '2026.01', round: 8.5 as number, current: false, loadedAt: '2026-01-10T00:00:00Z' });
    const init = commonEdition({ current: false });
    const rows = histRows([cur, mid, init]);
    expect(rows.map((r) => [r.ver, r.kind, r.state, r.at])).toEqual([
      ['9차(2026.05)', '새 판 반영', '현재 판', '2026-05-20'],
      ['8.5차(2026.01)', '보관 판', '이전 판 · 읽기 전용', '2026-01-10 ~ 2026-05-20'],
      ['8차(2025.11)', '초기 적재', '이전 판', '2025-11-30'],
    ]);
  });
  it('[BH-std-common-003][BH-std-common-010] 주소 — ?tab=new · hist, q · sel, ?code=는 sel 별칭 · 다른 키는 둔다', () => {
    expect(readStd('?tab=hist&q=성별&code=C-1')).toEqual({ tab: 'hist', q: '성별', sel: 'C-1' });
    expect(readStd('?tab=zz&sel=C-2&code=C-1')).toEqual({ tab: 'codes', q: '', sel: 'C-2' });
    expect(writeStd('?as=lee&code=C-1', { tab: 'codes', q: '', sel: '' })).toBe('?as=lee');
    expect(writeStd('', { tab: 'new', q: '성별', sel: 'C-1' })).toBe('?tab=new&q=%EC%84%B1%EB%B3%84&sel=C-1');
  });
});

describe('이어 받기 [다시 시도](TP2103-02 · L-6)', () => {
  const key = ['t', 'list'];
  const err = (status: number) => new ListError(status, { code: 'X', message: 'x' } as never);
  it('[TP2103-02] 400이 아니면(네트워크 · 5xx) 같은 위치를 다시 받고 받은 쪽은 그대로 둔다', () => {
    const qc = new QueryClient();
    qc.setQueryData(key, { pages: [1, 2], pageParams: ['a', 'b'] });
    const next = vi.fn();
    retryNextPage(qc, key, err(500), next);
    retryNextPage(qc, key, new TypeError('Failed to fetch'), next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(qc.getQueryData(key)).toEqual({ pages: [1, 2], pageParams: ['a', 'b'] });
  });
  it('[TP2103-02] 400이면 첫 쪽만 남기고 다시 받는다 — 다음 쪽 요청은 보내지 않는다', () => {
    const qc = new QueryClient();
    qc.setQueryData(key, { pages: [1, 2], pageParams: ['a', 'b'] });
    const next = vi.fn();
    retryNextPage(qc, key, err(400), next);
    expect(next).not.toHaveBeenCalled();
    expect(qc.getQueryData(key)).toEqual({ pages: [1], pageParams: ['a'] });
    retryNextPage(new QueryClient(), key, err(400), next);
    expect(next).not.toHaveBeenCalled();
  });
});
