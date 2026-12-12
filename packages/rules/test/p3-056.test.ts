import { describe, expect, it } from 'vitest';
import { POLICY_NA_FIELD, POLICY_RULE_FIELDS, checkPolicyProposalBody, policyProposalFields } from '@neodb/domain';
import { POL_FIELD_NAME, dictVersionFields, naPatternOf } from '@neodb/rules';

/*
 * T-P3-056 — P3 관문 전 마지막 계약 두 가지.
 * ① 표준 제외 규칙 추가 신청(BH-standardize-035): 검수 기준 제안이 속성 종류의 ‘표준 제외 규칙 이름 패턴’ 칸(naPattern)을 받는다.
 * ② 사전 항목 한 버전 엑셀(BH-dictionary-086): 그 버전의 반영 값(이력 after) → 칸 · 값 줄.
 */
describe('표준 제외 규칙 추가 신청 — 검수 기준 제안 칸', () => {
  it('[BH-standardize-035] 속성 종류만 naPattern 칸을 받는다 — 규칙 칸(POLICY_RULE_FIELDS)은 그대로', () => {
    expect(POLICY_NA_FIELD).toBe('naPattern');
    expect(policyProposalFields('attr')).toEqual([...POLICY_RULE_FIELDS.attr, 'naPattern']);
    expect(policyProposalFields('word')).toEqual([...POLICY_RULE_FIELDS.word]);
    // 규칙 칸 목록에는 더하지 않는다(규칙 표 · 변경 비교가 이 목록을 돈다)
    expect(POLICY_RULE_FIELDS.attr).toEqual(['name', 'phys']);
    expect(checkPolicyProposalBody({ k: 'attr', f: 'naPattern', want: ' ETL_*, TMP_LOAD_DT ', why: ' 연계 임시 컬럼 ' })).toEqual({
      ok: true, value: { k: 'attr', f: 'naPattern', want: 'ETL_*, TMP_LOAD_DT', why: '연계 임시 컬럼' },
    });
    expect(checkPolicyProposalBody({ k: 'word', f: 'naPattern', want: 'X', why: 'Y' })).toEqual({ ok: false, field: 'f' });
    expect(checkPolicyProposalBody({ k: 'entity', f: 'naPattern', want: 'X', why: 'Y' })).toEqual({ ok: false, field: 'f' });
  });

  it('[BH-standardize-035] 제안 이름 — ‘속성(모델) · 표준 제외 규칙 이름 패턴’', () => {
    expect(POL_FIELD_NAME.attr.naPattern).toBe('표준 제외 규칙 이름 패턴');
  });

  it('[BH-standardize-035] 같은 이름 패턴 — 고른 컬럼 물리명(없으면 논리명)을 대문자로, 겹치지 않게 쉼표로, 500자 안', () => {
    expect(naPatternOf([{ phys: 'etl_load_dt', name: '적재일시' }, { phys: 'ETL_LOAD_DT', name: '적재일시' }, { phys: '', name: '임시칸' }, { phys: 'TMP_X', name: 'x' }])).toBe('ETL_LOAD_DT, 임시칸, TMP_X');
    expect(naPatternOf([])).toBe('');
    const many = Array.from({ length: 80 }, (_, i) => ({ phys: `COL_${String(i).padStart(4, '0')}`, name: '' }));
    const p = naPatternOf(many);
    expect(p.length).toBeLessThanOrEqual(500);
    expect(p.split(', ').every((x) => /^COL_\d{4}$/.test(x))).toBe(true);
  });
});

describe('사전 항목 한 버전 엑셀 — 칸 · 값', () => {
  it('[BH-dictionary-086] 그 버전의 반영 값을 칸 이름 · 값으로 — 식별 · 버전 · 시각 칸과 빈 칸은 뺀다', () => {
    const after = { id: 'W-O0001', ver: 2, name: '고객', abbr: 'CUST', eng: 'Customer', description: '바뀐 설명', synonyms: ['손님', '거래처'], status: 'active', isFormat: false, forbidden: [], updatedAt: '2026-12-11T00:00:00.000Z', entitySuffix: null };
    expect(dictVersionFields(after)).toEqual([
      { field: 'name', label: '이름', value: '고객' },
      { field: 'abbr', label: '영문약어', value: 'CUST' },
      { field: 'eng', label: '영문명', value: 'Customer' },
      { field: 'description', label: '설명', value: '바뀐 설명' },
      { field: 'synonyms', label: '이음동의어', value: '손님, 거래처' },
      { field: 'status', label: '사용상태', value: '사용' },
      { field: 'isFormat', label: '형식단어', value: '아니오' },
    ]);
    expect(dictVersionFields(null)).toEqual([]);
  });
});
