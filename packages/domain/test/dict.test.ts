import { describe, expect, it } from 'vitest';
import {
  DICT_KINDS,
  DICT_KIND_NAME,
  DICT_SRC,
  DICT_SRC_NAME,
  DICT_STATUS,
  DICT_STATUS_NAME,
  ERROR_CODES,
  SEARCH_COUNT_CAP,
  SEARCH_LIMIT_DEFAULT,
  SEARCH_LIMIT_MAX,
  SEARCH_OFFSET_MAX,
  SEARCH_QUERY_MAX,
  SEARCH_PREFIX_MAX_LEN,
  searchCapMessage,
} from '../src/index.js';

// T-P2-101 사전 계약 상수 — 23-performance-spike §6-1 · 05 §1(목록 limit) · 30 §2.1
describe('사전 상수', () => {
  it('[ST-R10] 사전 항목 종류 = 단어 · 도메인 · 용어(속성) · 엔터티 용어 · 코드 — 엔터티 용어가 따로 있다', () => {
    expect(DICT_KINDS).toEqual(['word', 'domain', 'term', 'entity-term', 'code']);
    expect(DICT_KIND_NAME).toEqual({ word: '단어', domain: '도메인', term: '용어', 'entity-term': '엔터티 용어', code: '코드' });
  });

  it('[ST-R01] 출처는 공통 · 기관 둘뿐 — 사용자 · 프로젝트별 사전 출처가 없다', () => {
    expect(DICT_SRC).toEqual(['common', 'org']);
    expect(DICT_SRC_NAME).toEqual({ common: '공통', org: '기관' });
  });

  it('상태 = 사용 · 폐기', () => {
    expect(DICT_STATUS).toEqual(['active', 'retired']);
    expect(DICT_STATUS_NAME).toEqual({ active: '사용', retired: '폐기' });
  });

  it('검색 숫자(23 §6-1): 총건수 1,000건 상한 · 2글자 이하 앞부분 일치 · OFFSET 1만 건 · 쪽 크기 기본 50 · 최대 200', () => {
    expect(SEARCH_COUNT_CAP).toBe(1000);
    expect(SEARCH_PREFIX_MAX_LEN).toBe(2);
    expect(SEARCH_OFFSET_MAX).toBe(10_000);
    expect(SEARCH_LIMIT_DEFAULT).toBe(50);
    expect(SEARCH_LIMIT_MAX).toBe(200);
    expect(SEARCH_QUERY_MAX).toBe(100);
  });

  it('상한 안내 문구는 ‘1,000건 이상 — 더 입력하세요’', () => {
    expect(searchCapMessage()).toBe('1,000건 이상 — 더 입력하세요');
  });

  it('검색 오류에 쓰는 코드는 기존 domain 오류 코드다(새 코드 없음)', () => {
    for (const c of ['VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'NOT_FOUND', 'AUTH_REQUIRED']) expect(ERROR_CODES).toContain(c);
  });
});
