import { describe, expect, it } from 'vitest';
import {
  COMMON_CODE_ORG_MAX, COMMON_CODE_ORG_NONE, COMMON_CODE_PARTS, DICT_SEARCH_MATCH, ERRORS, EXPORT_COVER_DEFAULT, EXPORT_TEMPLATE_DEFAULT, EXPORT_TEMPLATE_NAME, EXPORT_TEMPLATES,
  commonCodeResultLine, dictBaselineNarrowed, dictBaselineScopeLabel, dictBaselineScopeRecord, isOutsideBaseline, scopeDeniedDetail, type CommonCodeSummary,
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
    expect(dictBaselineScopeLabel('word', { scope: 'filter', q: '', filters: { st: 'pending', dg: 'DG01' } })).toBe('단어 · 기관 사전 전체'); // 편집용 다운로드는 filters를 적용하지 않는다(TP4001-03)
    expect(dictBaselineScopeLabel('code', { scope: 'filter', q: '고객', filters: { st: 'pending' } })).toBe('코드값 · 검색 결과(고객)');
    expect(dictBaselineScopeLabel('domain', { scope: 'org' })).toBe('도메인 · 기관 사전 전체');
    expect(dictBaselineScopeLabel('term', { scope: 'filter' })).toBe('용어 · 기관 사전 전체');
    expect(dictBaselineScopeLabel('term', {})).toBe('용어 · 기관 사전 전체');
  });
  it('[BH-excel-import-052] 좁힌 기준본(검색어 · 필터로 내려받음)만 범위 밖 행을 뺀다 — 항목 ID 없는 행(새 항목)은 늘 범위 안', () => {
    expect(dictBaselineNarrowed({ scope: 'filter', q: '요구사항' })).toBe(true);
    expect(dictBaselineNarrowed({ scope: 'filter', q: ' ', filters: { st: 'pending' } })).toBe(false);
    expect(dictBaselineNarrowed({ scope: 'filter', q: '', filters: {} })).toBe(false);
    expect(dictBaselineNarrowed(null)).toBe(false);
    const bl = { narrowed: true, itemIds: new Set(['T-1', 'T-2']) };
    expect(isOutsideBaseline(bl, 'T-3')).toBe(true);
    expect(isOutsideBaseline(bl, 'T-1')).toBe(false);
    expect(isOutsideBaseline(bl, null)).toBe(false);
    expect(isOutsideBaseline(bl, '')).toBe(false);
    expect(isOutsideBaseline({ narrowed: false, itemIds: new Set(['T-1']) }, 'T-3')).toBe(false);
  });
  it('[BH-excel-import-052] TP4001-03 — 기록(applied 있음): 다운로드에 실제 적용된 검색어 · 조건만 좁힌 범위다', () => {
    // 기관 사전 전체(scope=org)에도 검색어를 적용했으면 좁힌 범위
    const org = dictBaselineScopeRecord({ scope: 'org', q: '요구사항', filters: null });
    expect(org).toEqual({ scope: 'org', q: '요구사항', filters: null, applied: { q: '요구사항', ids: null } });
    expect(dictBaselineNarrowed(org)).toBe(true);
    expect(dictBaselineScopeLabel('term', org)).toBe('용어 · 검색 결과(요구사항)');
    // 일반 편집용 다운로드가 적용하지 않은 filters 키는 좁힌 범위가 아니다
    const f = dictBaselineScopeRecord({ scope: 'filter', q: null, filters: { st: 'pending', dg: 'DG01' } });
    expect(f.applied).toEqual({ q: null, ids: null });
    expect(dictBaselineNarrowed(f)).toBe(false);
    expect(dictBaselineScopeLabel('word', f)).toBe('단어 · 기관 사전 전체');
    // 반영본(항목 ID로 거름)은 좁힌 범위
    const ap = dictBaselineScopeRecord({ scope: 'filter', q: null, filters: { ids: ['T-1', 'T-2'] } }, ['T-1', 'T-2']);
    expect(ap.applied).toEqual({ q: null, ids: 2 });
    expect(dictBaselineNarrowed(ap)).toBe(true);
    expect(dictBaselineScopeLabel('code', ap)).toBe('코드값 · 반영 항목(2건)');
    // 검색어 앞뒤 공백 · 빈 검색어
    expect(dictBaselineScopeRecord({ scope: 'filter', q: '  ', filters: {} }).applied).toEqual({ q: null, ids: null });
    // 빈 양식은 기준본이 없다 — 좁힌 범위 아님
    expect(dictBaselineNarrowed(dictBaselineScopeRecord({ scope: 'blank', q: '고객', filters: null }))).toBe(false);
    // 기록의 applied가 원래 요청보다 우선(filters에 st가 있어도 applied에 없으면 좁히지 않음)
    expect(dictBaselineNarrowed({ scope: 'filter', q: '고객', filters: { st: 'pending' }, applied: { q: null, ids: null } })).toBe(false);
  });
  it('[BH-excel-import-052] TP4001-03 — 예전 기록(applied 없음)은 당시 다운로드 동작으로 해석: 검색어는 scope와 상관없이 적용, filters는 반영본의 ids만 적용', () => {
    expect(dictBaselineNarrowed({ scope: 'org', q: '요구사항' })).toBe(true);
    expect(dictBaselineScopeLabel('term', { scope: 'org', q: '요구사항' })).toBe('용어 · 검색 결과(요구사항)');
    expect(dictBaselineNarrowed({ scope: 'filter', q: '', filters: { st: 'pending', dg: 'DG01' } })).toBe(false);
    expect(dictBaselineScopeLabel('word', { scope: 'filter', q: '', filters: { st: 'pending', dg: 'DG01' } })).toBe('단어 · 기관 사전 전체');
    // 반영본(파일 이름 ‘…_반영본.xlsx’ — dict-batch-files 반영본 내려받기)으로 확인될 때만 filters.ids를 적용 조건으로 본다
    const reflected = { fileName: '용어_일괄_반영본.xlsx' };
    expect(dictBaselineNarrowed({ scope: 'filter', q: null, filters: { ids: ['C-1'] } }, reflected)).toBe(true);
    expect(dictBaselineScopeLabel('code', { scope: 'filter', q: null, filters: { ids: ['C-1', 'C-2'] } }, reflected)).toBe('코드값 · 반영 항목(2건)');
    expect(dictBaselineNarrowed({ scope: 'blank', q: '고객' })).toBe(false);
  });

  it('[BH-excel-import-052] TP4001-R1 — 일반 편집용 내려받기가 무시한 filters.ids는 예전 기록에서도 적용 조건이 아니다(narrowed=false)', () => {
    const general = { fileName: 'KDA표준사전_용어_202612131200_기준.xlsx' };
    expect(dictBaselineNarrowed({ scope: 'org', q: null, filters: { ids: ['T-1', 'T-2'] } }, general)).toBe(false);
    expect(dictBaselineScopeLabel('term', { scope: 'org', q: null, filters: { ids: ['T-1', 'T-2'] } }, general)).toBe('용어 · 기관 사전 전체');
    expect(dictBaselineNarrowed({ scope: 'filter', q: null, filters: { ids: ['T-1'] } }, general)).toBe(false);
    // 반영본인지 알 수 없으면(파일 이름을 넘기지 않음) ids를 적용하지 않는다 — 수정 전과 같이
    expect(dictBaselineNarrowed({ scope: 'org', q: null, filters: { ids: ['T-1'] } })).toBe(false);
    expect(dictBaselineNarrowed({ scope: 'filter', q: null, filters: { ids: ['T-1'] } })).toBe(false);
    // 반영본 이름이어도 반영본 꼴(scope filter)이 아니면 ids를 적용하지 않는다. 검색어는 그대로 적용
    expect(dictBaselineNarrowed({ scope: 'org', q: null, filters: { ids: ['T-1'] } }, { fileName: 'x_반영본.xlsx' })).toBe(false);
    expect(dictBaselineScopeLabel('code', { scope: 'org', q: '고객', filters: { ids: ['C-1', 'C-2'], st: 'pending' } }, general)).toBe('코드값 · 검색 결과(고객)');
    // applied가 있는 새 기록은 파일 이름과 상관없이 applied를 따른다
    expect(dictBaselineNarrowed({ scope: 'filter', q: null, filters: { ids: ['T-1'] }, applied: { q: null, ids: 1 } }, general)).toBe(true);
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
