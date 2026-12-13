import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { classifyDictRow, type DictBatchCtx, type DictRowInput } from '../src/index.js';

/** T-P4-002b — E2E에서 드러난 판정 결함(F-1351 · F-1352) */
const W = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' });
const TYPES = [{ ab: 'V', n: 'VARCHAR', arg: 'n', active: true }, { ab: 'N', n: 'NUMERIC', arg: 'p,s', active: true }, { ab: 'C', n: 'CHAR', arg: 'n', active: true }];
const CTX: DictBatchCtx = {
  dict: [W('W-1', '명', 'NM'), W('W-2', '수량', 'QTY'), W('W-3', '고객', 'CUST'), W('W-4', '번호', 'NO')],
  policy: defaultCheckPolicy(), classes: [], groups: [], types: TYPES as never, open: [],
};
const dom = (v: Partial<DictRowInput['values']>, o: Partial<DictRowInput> = {}): DictRowInput => ({ kind: 'domain', n: 1, r: 2, values: { dg: '', type: '', len: '', scale: '', desc: '', ...v }, ...o });

describe('F-1351 도메인 영문약어명 계산(BH-excel-import-075 · 목업 derive — CD_C2 · AMT_N15 · QTY_N5)', () => {
  it('[BH-excel-import-075][F-1351] 새 도메인 — 영문약어명 = 분류 단어 약어 + _{타입}{길이}(파일에 약어 열이 없어도)', () => {
    expect(classifyDictRow(dom({ dg: '명', type: 'V', len: '91' }), CTX).values).toMatchObject({ name: '명V91', abbr: 'NM_V91' });
    expect(classifyDictRow(dom({ dg: '수량', type: 'N', len: '18', scale: '2' }), CTX).values).toMatchObject({ name: '수량N18,2', abbr: 'QTY_N18_2' });
  });
  it('[BH-excel-import-075][F-1351] 길이를 고치면 약어 끝도 다시 계산 — 이미 있는 약어는 끝(_{타입}{길이})만 바꾼다', () => {
    expect(classifyDictRow(dom({ dg: '명', type: 'V', len: '93', abbr: 'NM_V91' }), CTX).values.abbr).toBe('NM_V93');
    expect(classifyDictRow(dom({ dg: '명', type: 'V', len: '93', abbr: 'NAME_V91' }), CTX).values.abbr).toBe('NAME_V93');
  });
  it('[BH-excel-import-075][F-1351] 이미 있는 도메인 — 이름이 같으면 사전 약어 그대로(비교 대상 아님), 분류 단어가 없으면 약어를 지어내지 않는다', () => {
    const cur = { id: 'D-1', ver: 1, values: { name: '명V91', abbr: '', dg: '명', type: 'V', len: '91', scale: '', desc: '' } };
    const j = classifyDictRow(dom({ dg: '명', type: 'V', len: '91' }, { itemId: 'D-1', cur }), CTX);
    expect(j.st).toBe('same');
    expect(j.values.abbr).toBe('');
    expect(classifyDictRow(dom({ dg: '없는분류', type: 'V', len: '10' }), CTX).values.abbr ?? '').toBe('');
  });
});

describe('F-1352 이름을 고친 재판정의 미등록 단어명(BH-excel-import-076)', () => {
  const term = (name: string, o: Partial<DictRowInput> = {}): DictRowInput => ({ kind: 'term', n: 1, r: 2, values: { name, dom: '명V91', desc: '' }, ...o });
  it('[BH-excel-import-076][F-1352] 미등록 단어 사유에 모르는 조각 이름이 들어간다 — 처음 판정 · 고친 재판정(이전 parts · pick이 남아도) 같은 사유', () => {
    const first = classifyDictRow(term('고객없는말쀍'), CTX);
    expect(first).toMatchObject({ st: 'err', rule: 'T-UNKWORD' });
    expect(first.why).toMatch(/^미등록 단어: [^—]*쀍[^—]* — 단어부터 등록하세요$/);
    const again = classifyDictRow(term('고객없는말쀍', { pick: 0 }), CTX);
    expect(again.why).toBe(first.why);
  });
  it('[BH-excel-import-076][F-1352] 공백이 든 이름은 공백 조각을 미등록 단어로 세지 않는다 — 이름 칸 규칙(T-SPACE)이 사유, 빈 단어명 사유 없음', () => {
    const r = classifyDictRow(term('고객 번호'), CTX);
    expect(r).toMatchObject({ st: 'err', rule: 'T-SPACE', bad: 'name' });
    expect(r.why).not.toMatch(/미등록 단어:\s*(—|,|$)/);
    // 공백 말고도 모르는 조각이 있으면 그 조각 이름만(공백 조각은 빼고)
    const u = classifyDictRow(term('고객 없는말쀍'), CTX);
    expect(u).toMatchObject({ st: 'err', rule: 'T-UNKWORD' });
    expect(u.why).toBe('미등록 단어: 없는말쀍 — 단어부터 등록하세요');
  });
});
