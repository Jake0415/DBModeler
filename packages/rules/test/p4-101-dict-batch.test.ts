import { describe, expect, it } from 'vitest';
import { DICT_BATCH_DESC_APPEND, DICT_BATCH_HEADER_SPECS, defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { DESC_APPEND_KEY, classifyDictRow, classifyDictRows, mapHeaders, pickRow, type DictBatchCtx, type DictRowInput } from '../src/index.js';

/** T-P4-101 사전 일괄 계약 보강 — F-1315(설명에 덧붙이기) · F-1324(dupOf · 코드값 경고) */
const W = (id: string, name: string, abbr: string): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active' });
const CTX: DictBatchCtx = { dict: [W('W-0102', '산출물', 'DLVRBL'), W('W-2', '승인', 'APRV')], policy: defaultCheckPolicy(), classes: [], groups: [], types: [], open: [] };
const word = (n: number, v: Partial<DictRowInput['values']>, o: Partial<DictRowInput> = {}): DictRowInput => ({ kind: 'word', n, r: n + 1, values: { name: '', abbr: '', eng: '', desc: '', ...v }, ...o });

describe('F-1315 열 매핑 ‘설명에 덧붙이기’(BH-excel-import-033)', () => {
  const H = ['단어명', '영문약어', '영문명', '단어설명', '형식단어여부', '비고'];
  it('[BH-excel-import-033][F-1315] 예약 값 @desc+ = 그 열을 설명 끝에 ‘머리글: 값’ 줄로 덧붙인다 — 열 순서대로, 빈 칸은 건너뜀', () => {
    expect(DESC_APPEND_KEY).toBe(DICT_BATCH_DESC_APPEND);
    expect(DESC_APPEND_KEY).toBe('@desc+');
    const m = mapHeaders(H, DICT_BATCH_HEADER_SPECS.word, { 4: DESC_APPEND_KEY, 5: DESC_APPEND_KEY });
    expect(m.columns.slice(4)).toEqual([{ index: 4, header: '형식단어여부', key: null, status: 'append' }, { index: 5, header: '비고', key: null, status: 'append' }]);
    expect(m.missing).toEqual([]);
    expect(pickRow(['완화', 'MTGT', 'mitigation', '위험을 줄임', 'N', ' 2차 검토 '], m).desc).toBe('위험을 줄임\n형식단어여부: N\n비고: 2차 검토');
    expect(pickRow(['완화', 'MTGT', 'mitigation', '', 'N', ''], m).desc).toBe('형식단어여부: N');
    expect(pickRow(['완화', 'MTGT', 'mitigation', '설명', '', ''], m).desc).toBe('설명');
  });
  it('[BH-excel-import-033][F-1315] 설명 열이 없는 파일이어도 덧붙인 값이 설명이 되고, (가져오지 않음) null과 구분된다', () => {
    const m = mapHeaders(['단어명', '영문약어', '영문명', '비고'], DICT_BATCH_HEADER_SPECS.word, { 3: DESC_APPEND_KEY });
    expect(pickRow(['완화', 'MTGT', 'mitigation', '검토'], m)).toEqual({ name: '완화', abbr: 'MTGT', eng: 'mitigation', desc: '비고: 검토' });
    const off = mapHeaders(['단어명', '영문약어', '영문명', '비고'], DICT_BATCH_HEADER_SPECS.word, { 3: null });
    expect(off.columns[3]!.status).toBe('ignored');
    expect(pickRow(['완화', 'MTGT', 'mitigation', '검토'], off).desc).toBeUndefined();
  });
  it('[BH-excel-import-033][F-1315] 설명 칸이 없는 명세(코드값)에는 쓸 수 없다', () => {
    expect(() => mapHeaders(['코드명', '코드값', '코드값명', '비고'], DICT_BATCH_HEADER_SPECS.code, { 3: DESC_APPEND_KEY })).toThrow('설명 칸이 없는 양식');
  });
});

describe('F-1324 행 판정 보강', () => {
  it('[BH-excel-import-088][F-1324] 사전의 같은 이름(X-NAMEDUP)이면 dupOf = 그 항목 ID — ‘기존 항목(ID) 변경으로’ 버튼 근거', () => {
    const r = classifyDictRow(word(1, { name: '산출물', abbr: 'DLVRB', eng: 'deliverable' }), CTX);
    expect(r).toMatchObject({ st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-0102' });
    // 파일 안 겹침(같이 작성 중인 행)은 사전 항목이 아니라 dupOf 없음
    const rows = classifyDictRows([word(1, { name: '완화', abbr: 'MTGT', eng: 'mitigation' }), word(2, { name: '완화', abbr: 'MTGA', eng: 'mitigation' })], CTX);
    expect(rows[1]).toMatchObject({ st: 'err', rule: 'X-NAMEDUP' });
    expect(rows[1]!.dupOf ?? null).toBeNull();
    // 오류가 아니면 dupOf 없음
    expect(classifyDictRow(word(1, { name: '완화', abbr: 'MTGT', eng: 'mitigation' }), CTX).dupOf ?? null).toBeNull();
  });
  it('[BH-excel-import-087][F-1324] 항목 ID를 지우면(itemId null) 새 항목으로 다시 판정', () => {
    const cur = { id: 'W-0102', ver: 2, values: { name: '산출물', abbr: 'DLVRBL', eng: 'deliverable', desc: '' } };
    expect(classifyDictRow(word(1, { name: '산출물', abbr: 'DLVRBL', eng: 'deliverable' }, { itemId: 'W-0102', cur }), CTX).st).toBe('same');
    expect(classifyDictRow(word(1, { name: '완화', abbr: 'MTGT', eng: 'mitigation' }, { itemId: null, cur: null }), CTX)).toMatchObject({ st: 'new', itemId: null });
  });
  it('[F-1324][F-1264-02] 코드값 경고(검수 기준 lvl warn)는 행 warn에 싣는다 — 막지 않고 신청 때 확인', () => {
    const ctx: DictBatchCtx = { ...CTX, codes: { 상태: { id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 10, vals: [] } } };
    const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp: '상태', v, nm, ord: String(n) } });
    const r = classifyDictRow(code(1, '0-7', '칠'), ctx);
    expect(r.st).toBe('new');
    expect(r.warn).toMatch(/코드값/);
    expect(classifyDictRow(code(1, '0007', '칠'), ctx).warn).toBeNull();
  });
});
