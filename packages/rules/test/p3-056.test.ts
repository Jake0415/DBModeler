import { describe, expect, it } from 'vitest';
import { POLICY_NA_FIELD, POLICY_RULE_FIELDS, checkPolicyProposalBody, policyProposalFields } from '@neodb/domain';
import { POL_FIELD_NAME, codeValuesAt, dictVersionFields, dictVersionValueRows, naPatternChunks } from '@neodb/rules';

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

  it('[BH-standardize-035] 같은 이름 패턴 — 고른 컬럼 물리명(없으면 논리명)을 대문자로, 겹치지 않게 쉼표로', () => {
    expect(naPatternChunks([{ phys: 'etl_load_dt', name: '적재일시' }, { phys: 'ETL_LOAD_DT', name: '적재일시' }, { phys: '', name: '임시칸' }, { phys: 'TMP_X', name: 'x' }])).toEqual({ chunks: ['ETL_LOAD_DT, 임시칸, TMP_X'], tooLong: [] });
    expect(naPatternChunks([])).toEqual({ chunks: [], tooLong: [] });
  });

  it('[BH-standardize-035] 이름 패턴 합이 500자를 넘으면 — 잘라 버리지 않고 500자 안 묶음 여러 개로 나눈다(TP3056-02)', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ phys: `COL_${String(i).padStart(4, '0')}`, name: '' }));
    const { chunks, tooLong } = naPatternChunks(many);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 500)).toBe(true);
    // 빠진 이름 없이 · 순서대로 · 한 번씩
    expect(chunks.join(', ').split(', ')).toEqual(many.map((r) => r.phys));
    expect(tooLong).toEqual([]);
    // 한 이름이 혼자 한도를 넘으면 싣지 않고 tooLong으로 알린다(성공처럼 보이지 않게)
    const long = 'X'.repeat(501);
    expect(naPatternChunks([{ phys: long, name: '' }, { phys: 'A', name: '' }])).toEqual({ chunks: ['A'], tooLong: [long] });
    expect(naPatternChunks([{ phys: 'A', name: '' }, { phys: 'B', name: '' }], 3)).toEqual({ chunks: ['A', 'B'], tooLong: [] });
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

  it('[BH-dictionary-086] 코드값은 칸 줄에서 빼고 목록 표로 — 값 · 이름 · 상위 · 순서 · 유효 시작 · 종료 · 상태(TP3056-01)', () => {
    expect(dictVersionFields({ name: '상태코드', values: [{ value: 'A', meaning: '가', sort: 1 }] })).toEqual([{ field: 'name', label: '이름', value: '상태코드' }]);
    expect(dictVersionValueRows([
      { value: 'B', meaning: '나', parentValue: 'A', sort: 2, validFrom: null, validTo: null, status: 'retired', codeId: 'C-1' },
      { value: 'A', meaning: '가', parentValue: null, sort: 1, validFrom: '2026-01-01', validTo: '2026-12-31', status: 'active', codeId: 'C-1' },
    ])).toEqual([
      ['코드값', '코드값명', '상위 코드값', '순서', '유효 시작일', '유효 종료일', '상태'],
      ['A', '가', '', '1', '2026-01-01', '2026-12-31', '사용'],
      ['B', '나', 'A', '2', '', '', '미사용'],
    ]);
    expect(dictVersionValueRows([])).toEqual([]);
  });

  it('[BH-dictionary-086] 그 버전 당시 코드값 — 그 버전까지 코드값을 실은 마지막 반영, 없으면 뒤 반영의 before, 그것도 없으면 지금 값(TP3056-01)', () => {
    const v1 = [{ value: 'A', meaning: '가' }], v2 = [{ value: 'A', meaning: '가가', validFrom: '2026-01-01' }], now = [{ value: 'Z' }];
    const hist = [
      { ver: 4, before: { name: 'x' }, after: { name: 'x', status: 'retired' } },
      { ver: 3, before: { description: 'a' }, after: { description: 'b' } },
      { ver: 2, before: { values: v1 }, after: { values: v2 } },
      { ver: 1, before: null, after: { values: v1 } },
    ];
    expect(codeValuesAt(hist, 1, now)).toBe(v1);
    expect(codeValuesAt(hist, 2, now)).toBe(v2);
    expect(codeValuesAt(hist, 3, now)).toBe(v2);
    expect(codeValuesAt(hist, 4, now)).toBe(v2);
    // 처음 반영에 코드값이 없던 항목(시드 등) — 다음 코드값 변경의 before가 그 시점 값
    expect(codeValuesAt([{ ver: 2, before: { values: v1 }, after: { values: v2 } }, { ver: 1, before: null, after: { name: 'x' } }], 1, now)).toBe(v1);
    expect(codeValuesAt([{ ver: 1, before: null, after: { name: 'x' } }], 1, now)).toBe(now);
  });
});
