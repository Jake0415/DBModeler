import { describe, expect, it } from 'vitest';
import { dictChangeOriginOf, dictDirectDocKey, DICT_DIRECT_KEY_PREFIX, type CheckItem } from '@neodb/domain';
import { checkItems, dictChangeFields, dictChangeSince, hasBlocking, parseDictChangeQuery } from '@neodb/rules';

// T-P2-201b 변경 내역(SC-16, dict-history.html) 판정 · 여러 항목 검사(POST /dictionary/check) 계약.

describe('변경 내역 목록 매개변수 — parseDictChangeQuery', () => {
  it('기본 = 종류 전체 · 최근 30일 · 1쪽 50건', () => {
    expect(parseDictChangeQuery({})).toEqual({ ok: true, q: '', words: [], act: 'all', per: '30', offset: 0, limit: 50 });
  });
  it('검색어 정규화 · 종류 · 기간 · 쪽', () => {
    expect(parseDictChangeQuery({ q: '  REQ  2026 ', act: 'retire', per: 'pub', page: '3', limit: '20' })).toEqual({ ok: true, q: 'req 2026', words: ['req', '2026'], act: 'retire', per: 'pub', offset: 40, limit: 20 });
  });
  it('[TP2201b-03] 검색 낱말 — 전각 영숫자 · 전각 공백 · 연속 공백 정규화, 소문자, 공백으로 나눈 낱말(목업 listMatch normQ)', () => {
    expect(parseDictChangeQuery({ q: '　ＲＥＱ－2026　 산출물  ' })).toMatchObject({ ok: true, q: 'req-2026 산출물', words: ['req-2026', '산출물'] });
    expect(parseDictChangeQuery({ q: 'ㄱㄴ' })).toMatchObject({ words: ['ㄱㄴ'] }); // 호환 자모는 그대로(NFKC 아님)
    expect(parseDictChangeQuery({ q: 'Status  CLASS' })).toMatchObject({ words: ['status', 'class'] }); // 영문 s도 그대로 · 연속 공백 하나
  });
  it('[TP2201b-02] 쪽 번호 방식 상한 — page × limit 10,000건까지, 넘으면 VALIDATION_FORMAT(page) · 기간으로 좁히라는 안내', () => {
    expect(parseDictChangeQuery({ page: '200', limit: '50' })).toMatchObject({ ok: true, offset: 9950, limit: 50 });
    expect(parseDictChangeQuery({ page: '201', limit: '50' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'page', reason: '10,000건 뒤는 기간 · 검색으로 좁혀 보세요' });
    expect(parseDictChangeQuery({ page: '51', limit: '200' })).toMatchObject({ ok: false, field: 'page' });
  });
  it('모르는 값 · 범위 밖은 VALIDATION_FORMAT + 칸', () => {
    expect(parseDictChangeQuery({ act: 'delete' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'act' });
    expect(parseDictChangeQuery({ per: '90' })).toMatchObject({ ok: false, code: 'VALIDATION_FORMAT', field: 'per' });
    expect(parseDictChangeQuery({ page: '0' })).toMatchObject({ ok: false, field: 'page' });
    expect(parseDictChangeQuery({ limit: '201' })).toMatchObject({ ok: false, field: 'limit' });
    expect(parseDictChangeQuery({ q: 'x'.repeat(101) })).toMatchObject({ ok: false, field: 'q' });
    expect(parseDictChangeQuery({ page: '300', limit: '50' })).toMatchObject({ ok: false, field: 'page' });
  });
});

describe('기간 시작 — dictChangeSince(한국 시각 날짜 기준, 목업 inPer)', () => {
  const now = new Date('2026-12-07T03:00:00Z'); // 한국 2026-12-07 12:00
  it('최근 7일 = 한국 날짜로 7일 전 0시부터', () => {
    expect(dictChangeSince('7', now)?.toISOString()).toBe('2026-11-29T15:00:00.000Z'); // 한국 11-30 00:00
    expect(dictChangeSince('30', now)?.toISOString()).toBe('2026-11-06T15:00:00.000Z');
  });
  it('한국 날짜가 바뀐 직후(UTC 전날 밤)도 한국 날짜로', () => {
    expect(dictChangeSince('7', new Date('2026-12-06T15:30:00Z'))?.toISOString()).toBe('2026-11-29T15:00:00.000Z');
  });
  it('직전 공표 이후 · 전체 기간 = 제한 없음(공표 기록 P3 전까지)', () => {
    expect(dictChangeSince('pub', now)).toBeNull();
    expect(dictChangeSince('all', now)).toBeNull();
  });
});

describe('칸별 전후 — dictChangeFields(목업 c.fields)', () => {
  it('바뀐 칸만 · 목록은 쉼표 · 빈 값은 빈 문자열 · 사용상태 말로', () => {
    expect(
      dictChangeFields(
        { id: 'W-1', ver: 1, name: '산출서', abbr: 'CALC', status: 'active', synonyms: [], description: '', chosung: 'ㅅㅊㅅ' },
        { id: 'W-1', ver: 2, name: '산출서', abbr: 'CALC', status: 'retired', synonyms: ['계산서', '산출물'], description: '산출물로 통합', chosung: 'ㅅㅊㅅ' },
      ),
    ).toEqual([
      { field: 'status', label: '사용상태', before: '사용', after: '미사용' },
      { field: 'synonyms', label: '이음동의어', before: '', after: '계산서, 산출물' },
      { field: 'description', label: '설명', before: '', after: '산출물로 통합' },
    ]);
  });
  it('추가(이전 값 없음)는 칸별 전후가 없다 · 모르는 칸은 칸 이름 그대로 · 이전에만 있던 칸', () => {
    expect(dictChangeFields(null, { id: 'W-9', name: '고객' })).toEqual([]);
    expect(dictChangeFields({ x: 1, gone: true }, { x: 2 })).toEqual([
      { field: 'x', label: 'x', before: '1', after: '2' },
      { field: 'gone', label: 'gone', before: 'true', after: '' },
    ]);
    expect(dictChangeFields({ o: { a: 1 } }, { o: { a: 2 } })).toEqual([{ field: 'o', label: 'o', before: '{"a":1}', after: '{"a":2}' }]);
  });
});

describe('반영 구분 — 직접 반영(데이터 보완) 문서 key', () => {
  it('direct key 접두어로 구분 — 그 밖은 사용자 변경 승인', () => {
    expect(dictDirectDocKey('r-1')).toBe(`${DICT_DIRECT_KEY_PREFIX}r-1`);
    expect(dictChangeOriginOf(dictDirectDocKey('r-1'))).toBe('direct');
    expect(dictChangeOriginOf('dict:basket-1')).toBe('approved');
  });
});

describe('여러 항목 검사 — checkItems(POST /dictionary/check)', () => {
  const dict = [{ id: 'W-1', kind: 'word' as const, name: '고객', abbr: 'CUST', ver: 1, status: 'active' as const }];
  it('항목마다 나머지 항목이 바구니 · 변경 항목은 자기 자신 제외 · key로 짝짓기', () => {
    const items: CheckItem[] = [
      { key: 'a', kind: 'word', name: '주소', abbr: 'ADDR' },
      { key: 'b', kind: 'word', name: '주소', abbr: 'ADR' },
      { key: 'c', kind: 'word', name: '고객', abbr: 'CUST', op: 'change', id: 'W-1' },
    ];
    const r = checkItems(items, { dict });
    expect(r.map((x) => x.key)).toEqual(['a', 'b', 'c']);
    expect(r[0]!.problems).toContainEqual({ f: 'name', msg: '같이 작성 중인 행과 이름이 겹침', lvl: 'block' });
    expect(r[2]!.problems).toEqual([]);
    expect(hasBlocking(r[0]!.problems)).toBe(true);
    expect(hasBlocking(r[2]!.problems)).toBe(false);
    expect(hasBlocking([{ f: 'abbr', msg: 'x', lvl: 'warn' }])).toBe(false);
  });
});
