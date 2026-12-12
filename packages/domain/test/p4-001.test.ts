import { describe, expect, it } from 'vitest';
import {
  COMMON_CODE_ORG_MAX, COMMON_CODE_ORG_NONE, COMMON_CODE_PARTS, DICT_SEARCH_MATCH, ERRORS, EXPORT_COVER_DEFAULT, EXPORT_TEMPLATE_DEFAULT, EXPORT_TEMPLATE_NAME, EXPORT_TEMPLATES,
  commonCodeResultLine, dictBaselineNarrowed, dictBaselineScopeLabel, isOutsideBaseline, scopeDeniedDetail, type CommonCodeSummary,
} from '../src/index.js';

/** T-P4-001 — P3에서 넘어온 계약 묶음의 domain 몫(F-1262 · F-1266 · F-1271 · F-1272 · F-1260) */
describe('T-P4-001 공통표준 코드 목록(F-1262)', () => {
  it('[BH-std-common-006][BH-std-common-007] 질의 값 — 소관기관 표기 없음 = ‘-’, 원문 칩 p(일부) · f(전체), 일치 방식 list', () => {
    expect(COMMON_CODE_ORG_NONE).toBe('-');
    expect(COMMON_CODE_PARTS).toEqual(['p', 'f']);
    expect(COMMON_CODE_ORG_MAX).toBe(100);
    expect(DICT_SEARCH_MATCH).toEqual(['auto', 'contains', 'name', 'list']);
  });
  it('[BH-std-common-008] 결과 줄 — 조건이 없으면 ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’, 있으면 ‘n종 중 m종’', () => {
    const s: CommonCodeSummary = { codes: 12, partial: 3, full: 9, linkedTerms: 40, orgs: [{ org: '행정안전부', count: 10 }, { org: null, count: 2 }] };
    expect(commonCodeResultLine(s, 12, false)).toBe('행정표준코드 12종 · 원문 일부 3종 · 연결 용어 40건');
    expect(commonCodeResultLine(s, 4, true)).toBe('12종 중 4종');
    expect(commonCodeResultLine({ ...s, codes: 1234, linkedTerms: 5678 }, 0, false)).toBe('행정표준코드 1,234종 · 원문 일부 3종 · 연결 용어 5,678건');
  });
});

describe('T-P4-001 산출물 양식 · 표지(F-1266)', () => {
  it('[BH-outputs-019] 양식 = 기관 양식(기본) · 기본 양식, 표지 기본 켬', () => {
    expect(EXPORT_TEMPLATES).toEqual(['org', 'basic']);
    expect(EXPORT_TEMPLATE_DEFAULT).toBe('org');
    expect(EXPORT_COVER_DEFAULT).toBe(true);
    expect(EXPORT_TEMPLATE_NAME).toEqual({ org: '기관 양식', basic: '기본 양식' });
  });
});

describe('T-P4-001 엑셀 가져오기 기준본 범위(F-1271 · F-1272)', () => {
  it('[BH-excel-import-003] 기준본 범위 이름 — 종류 · 검색 결과(q) · 필터 · 기관 사전 전체', () => {
    expect(dictBaselineScopeLabel('term', { scope: 'filter', q: '요구사항', filters: {} })).toBe('용어 · 검색 결과(요구사항)');
    expect(dictBaselineScopeLabel('word', { scope: 'filter', q: '', filters: { st: 'pending', dg: 'DG01' } })).toBe('단어 · 필터(조건 2개)');
    expect(dictBaselineScopeLabel('code', { scope: 'filter', q: '고객', filters: { st: 'pending' } })).toBe('코드값 · 검색 결과(고객) · 필터(조건 1개)');
    expect(dictBaselineScopeLabel('domain', { scope: 'org' })).toBe('도메인 · 기관 사전 전체');
    expect(dictBaselineScopeLabel('term', { scope: 'filter' })).toBe('용어 · 기관 사전 전체');
    expect(dictBaselineScopeLabel('term', {})).toBe('용어 · 기관 사전 전체');
  });
  it('[BH-excel-import-052] 좁힌 기준본(검색어 · 필터로 내려받음)만 범위 밖 행을 뺀다 — 항목 ID 없는 행(새 항목)은 늘 범위 안', () => {
    expect(dictBaselineNarrowed({ scope: 'filter', q: '요구사항' })).toBe(true);
    expect(dictBaselineNarrowed({ scope: 'filter', q: ' ', filters: { st: 'pending' } })).toBe(true);
    expect(dictBaselineNarrowed({ scope: 'filter', q: '', filters: {} })).toBe(false);
    expect(dictBaselineNarrowed({ scope: 'org', q: '요구사항' })).toBe(false);
    expect(dictBaselineNarrowed(null)).toBe(false);
    const bl = { narrowed: true, itemIds: new Set(['T-1', 'T-2']) };
    expect(isOutsideBaseline(bl, 'T-3')).toBe(true);
    expect(isOutsideBaseline(bl, 'T-1')).toBe(false);
    expect(isOutsideBaseline(bl, null)).toBe(false);
    expect(isOutsideBaseline(bl, '')).toBe(false);
    expect(isOutsideBaseline({ narrowed: false, itemIds: new Set(['T-1']) }, 'T-3')).toBe(false);
  });
});

describe('T-P4-001 범위 거부의 시스템 코드(F-1260 · D-123 ⑤)', () => {
  it('[BH-error-021] 요청에 넣은 시스템 코드를 그대로 되돌릴 때만 싣는다 — 꼴이 맞지 않으면 싣지 않는다', () => {
    expect(scopeDeniedDetail('RQMS')).toEqual({ systemCode: 'RQMS' });
    expect(scopeDeniedDetail('rqms')).toBeUndefined();
    expect(scopeDeniedDetail('')).toBeUndefined();
    expect(scopeDeniedDetail(undefined)).toBeUndefined();
    expect(scopeDeniedDetail(['RQMS'])).toBeUndefined();
    expect(scopeDeniedDetail('R<script>')).toBeUndefined();
  });
  it('[BH-error-022] 있는 시스템과 없는 시스템에 같은 모양 — 입력만으로 정해지고 새 정보(이름 · 존재 · 담당자)가 없다', () => {
    const exists = scopeDeniedDetail('ERP');
    const missing = scopeDeniedDetail('ZZZ9');
    expect(Object.keys(exists!)).toEqual(['systemCode']);
    expect(Object.keys(missing!)).toEqual(['systemCode']);
    expect(scopeDeniedDetail.length).toBe(1);
    expect(ERRORS.FORBIDDEN_SCOPE.status).toBe(403);
  });
});
