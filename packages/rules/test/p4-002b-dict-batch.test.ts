import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry } from '@neodb/domain';
import { abbrAfterEdit, classifyDictRow, DICT_ABBR_PREV_MAX, DICT_BATCH_UNDO_MAX, dictAbbrManual, dictAbbrMark, dictAbbrMarkSet, dictEditUndoable, dictFixedCells, dictNameKept, dictRow088, dictRowItem, dictRowNewItem, dictUndoRestores, type DictBatchCtx, type DictRowInput } from '../src/index.js';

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

describe('T-P4-002b 수정 1 — 자동 약어 다시 계산 · 새 항목 의도 · 재검사 짝(TP4002b-01 · 02 · 03)', () => {
  it('[BH-excel-import-075][F-1351][TP4002b-03] 자동 계산 약어(NM_V91)는 분류를 바꾸면 새 분류 단어로 다시 짓고, 분류 단어가 없으면 짓지 않는다', () => {
    const first = classifyDictRow(dom({ dg: '명', type: 'V', len: '91' }), CTX);
    expect(first.values.abbr).toBe('NM_V91');
    const prev = first.values;
    // 분류 단어가 없는 그룹으로 — 옛 약어(NM_V9x)를 쓰지 않는다
    const none = classifyDictRow(dom({ ...prev, dg: '없는분류', len: '93' }, { abbrAuto: true }), CTX);
    expect(none.values.abbr ?? '').toBe('');
    // 다른 분류 단어로 — 새 분류 단어 약어 + 끝
    expect(classifyDictRow(dom({ ...prev, dg: '수량', len: '93' }, { abbrAuto: true }), CTX).values.abbr).toBe('QTY_V93');
    // 같은 분류에서 길이만 — 끝만(앞 시험과 같은 결과)
    expect(classifyDictRow(dom({ ...prev, len: '93' }, { abbrAuto: true }), CTX).values.abbr).toBe('NM_V93');
  });
  it('[F-1351][TP4002b-03] 사람이 넣은 약어(자동 계산 값과 다름)는 분류를 바꿔도 앞부분을 지키고 끝만 바꾼다', () => {
    const prev = { dg: '명', type: 'V', len: '91', scale: '', desc: '', name: '명V91', abbr: 'NAME_V91' };
    expect(classifyDictRow(dom({ ...prev, dg: '없는분류', len: '93' }), CTX).values.abbr).toBe('NAME_V93');
  });
  it('[F-1351][TP4002b-R03] 사람이 넣은 약어가 자동 계산 값과 같아도(NM_V91) 표시(abbrAuto)가 없으면 앞부분을 지킨다 — 문자열로 견주지 않는다', () => {
    const prev = { dg: '명', type: 'V', len: '91', scale: '', desc: '', name: '명V91', abbr: 'NM_V91' };
    expect(classifyDictRow(dom({ ...prev, dg: '수량', len: '93' }), CTX).values.abbr).toBe('NM_V93');
    expect(classifyDictRow(dom({ ...prev, dg: '수량', len: '93' }, { abbrAuto: true }), CTX).values.abbr).toBe('QTY_V93');
  });
  it('[TP4002b-R02][TP4002b-R03] 보정 기록 내부 표시 — dictAbbrManual · dictRow088 · dictFixedCells(@ 칸은 화면 · 응답에서 뺀다)', () => {
    expect(dictAbbrManual({ '@abbr': 'manual' })).toBe(true);
    expect(dictAbbrManual({ abbr: 'NM_V91' })).toBe(false);
    expect(dictAbbrManual(null)).toBe(false);
    expect(dictRow088({ '@088': '1' })).toBe(true);
    expect(dictRow088({ id: '' })).toBe(false);
    expect(dictFixedCells({ '@abbr': 'manual', '@088': '1' })).toBeNull();
    expect(dictFixedCells({ '@abbr': 'manual', abbr: '', id: 'W-1' })).toEqual({ abbr: '', id: 'W-1' });
    expect(dictFixedCells(null)).toBeNull();
  });
  it('[BH-excel-import-087][TP4002b-02] 새 항목으로 바꾼 행 — dictRowNewItem: 항목 ID가 없고 fixed.id(지운 파일 ID)가 있을 때만', () => {
    expect(dictRowNewItem(null, { id: 'W-9' })).toBe(true);
    expect(dictRowNewItem(null, { id: '' })).toBe(false);
    expect(dictRowNewItem('W-9', { id: '' })).toBe(false);
    expect(dictRowNewItem(null, null)).toBe(false);
  });
  it('[BH-excel-import-123][TP4002b-01] peers(같이 신청하는 다른 행)와 약어가 겹치면 오류, 겹친 짝을 고치면 신규', () => {
    const word = (name: string, abbr: string, o: Partial<DictRowInput> = {}): DictRowInput => ({ kind: 'word', n: 1, r: 2, values: { name, abbr, eng: 'x', desc: '' }, ...o });
    const ctx: DictBatchCtx = { ...CTX, dict: [W('W-1', '명', 'NM')] };
    expect(classifyDictRow(word('가나', 'GANA'), ctx).st).toBe('new');
    const blocked = classifyDictRow(word('가나', 'GANA', { peers: [dictRowItem('word', { name: '다라', abbr: 'GANA' })] }), ctx);
    expect(blocked).toMatchObject({ st: 'err', bad: 'abbr' });
    expect(classifyDictRow(word('가나', 'GANA', { peers: [dictRowItem('word', { name: '다라', abbr: 'DARA' })] }), ctx).st).toBe('new');
  });
});

/* ---------- 수정 3(재리뷰 2 TP4002b-R03 · R05 — 원인 점검): 자동 약어 표시(@abbrAuto)가 있을 때만 다시 짓는다 ---------- */
describe('TP4002b-R03 · R05 도메인 자동 약어 표시 — abbrAfterEdit(편집 전 상태, 편집) 판정 조합 표', () => {
  const S = (abbr: string, auto: boolean) => ({ abbr, auto });
  const mk = (fixed: Record<string, string> | null, abbr: string) => ({ abbr, mark: dictAbbrMark(fixed) });
  it('[TP4002b-R03] 표시 읽기 — 보정 기록 없음 = 처음 판정 그대로(자동), 표시 없이 보정 기록만 있는 옛 행 · 수정 2 사람 표시 = 사람 값', () => {
    expect(dictAbbrMark(null)).toEqual({ auto: true, prev: [] });
    expect(dictAbbrMark({})).toEqual({ auto: true, prev: [] });
    expect(dictAbbrMark({ abbr: '' }).auto).toBe(false);
    expect(dictAbbrMark({ '@abbr': 'manual' }).auto).toBe(false);
    expect(dictAbbrMark({ abbr: '', '@abbrAuto': '1' }).auto).toBe(true);
    expect(dictAbbrMark({ '@abbrAuto': '0' }).auto).toBe(false);
    expect(dictAbbrMark({ '@abbrAuto': '1', '@abbrPrev': JSON.stringify([['NM_V91', 1], ['A', 0]]) }).prev).toEqual([S('NM_V91', true), S('A', false)]);
    // 깨진 기록은 빈 기록으로
    expect(dictAbbrMark({ '@abbrAuto': '1', '@abbrPrev': '{x' }).prev).toEqual([]);
  });
  // [편집 전 표시, 편집 전 값, 편집, 기대 판정 입력('' = 다시 짓기), 기대 표시]
  const table: Array<[string, Record<string, string> | null, string, Parameters<typeof abbrAfterEdit>[1], string, boolean]> = [
    ['다시 검증(편집 없음) · 자동', null, 'NM_V91', null, '', true],
    ['다시 검증(편집 없음) · 표시 없는 옛 행', { abbr: '' }, 'NAME_V91', null, 'NAME_V91', false],
    ['분류만 바꿈 · 자동', { '@abbrAuto': '1' }, 'NM_V91', { undo: false }, '', true],
    ['분류만 바꿈 · 표시 없는 옛 행', { abbr: '' }, 'NAME_V91', { undo: false }, 'NAME_V91', false],
    ['분류만 바꿈 · 사람 값', { '@abbrAuto': '0' }, 'NM_V91', { undo: false }, 'NM_V91', false],
    ['사람이 자동 값과 같은 문자열 입력', null, 'NM_V91', { abbr: 'NM_V91', undo: false }, 'NM_V91', false],
    ['사람이 다른 값 입력', null, 'NM_V91', { abbr: 'NAME_V91', undo: false }, 'NAME_V91', false],
    ['사람이 약어를 비움 → 다시 자동', { '@abbrAuto': '0' }, 'NAME_V91', { abbr: '', undo: false }, '', true],
    ['실행 취소 · 기록에 없는 값 → 사람 값', { '@abbrAuto': '1' }, 'NM_V91', { abbr: 'ZZ_V91', undo: true }, 'ZZ_V91', false],
  ];
  it.each(table)('[TP4002b-R03] %s', (_t, fixed, abbr, edit, input, auto) => {
    const r = abbrAfterEdit(mk(fixed, abbr), edit);
    expect(r.input).toBe(input);
    expect(r.mark.auto).toBe(auto);
  });
  it('[TP4002b-R05] 자동 NM_V91 → 사람 NAME_V91 → 실행 취소(앞 값 NM_V91) → 자동 표시까지 되돌린다(분류를 바꾸면 다시 짓는다)', () => {
    const e1 = abbrAfterEdit(mk(null, 'NM_V91'), { abbr: 'NAME_V91', undo: false });
    expect(e1).toEqual({ input: 'NAME_V91', mark: { auto: false, prev: [S('NM_V91', true)] } });
    const fx = dictAbbrMarkSet({}, e1.mark);
    const u = abbrAfterEdit(mk(fx, 'NAME_V91'), { abbr: 'NM_V91', undo: true });
    expect(u).toEqual({ input: '', mark: { auto: true, prev: [] } });
    const c = abbrAfterEdit(mk(dictAbbrMarkSet(fx, u.mark), 'NM_V91'), { undo: false });
    expect(c.input).toBe('');
    expect(classifyDictRow(dom({ dg: '수량', type: 'V', len: '91', abbr: 'NM_V91' }, { abbrAuto: c.mark.auto }), CTX).values.abbr).toBe('QTY_V91');
  });
  it('[TP4002b-R05] 사람 A → 사람 B → 실행 취소(A) → 사람 값 그대로(분류를 바꿔도 A 앞부분 유지)', () => {
    const a = abbrAfterEdit(mk(null, 'NM_V91'), { abbr: 'AA_V91', undo: false });
    const b = abbrAfterEdit(mk(dictAbbrMarkSet({}, a.mark), 'AA_V91'), { abbr: 'BB_V91', undo: false });
    expect(b.mark.prev).toEqual([S('NM_V91', true), S('AA_V91', false)]);
    const u = abbrAfterEdit(mk(dictAbbrMarkSet({}, b.mark), 'BB_V91'), { abbr: 'AA_V91', undo: true });
    expect(u).toEqual({ input: 'AA_V91', mark: { auto: false, prev: [S('NM_V91', true)] } });
    // 한 번 더 실행 취소하면 처음 자동 값으로 — 표시도 자동
    const u2 = abbrAfterEdit(mk(dictAbbrMarkSet({}, u.mark), 'AA_V91'), { abbr: 'NM_V91', undo: true });
    expect(u2).toEqual({ input: '', mark: { auto: true, prev: [] } });
    expect(classifyDictRow(dom({ dg: '수량', type: 'V', len: '91', abbr: 'AA_V91' }, { abbrAuto: u.mark.auto }), CTX).values.abbr).toBe('AA_V91');
  });
  it('[TP4002b-R05] 분류를 바꿔 다시 지은 약어를 실행 취소(분류 · 약어 앞 값을 함께 보냄) — 앞 값의 자동 표시를 되돌린다', () => {
    const c = abbrAfterEdit(mk(null, 'NM_V91'), { undo: false });
    expect(c.mark.prev).toEqual([S('NM_V91', true)]);
    const u = abbrAfterEdit(mk(dictAbbrMarkSet({}, c.mark), 'QTY_V91'), { abbr: 'NM_V91', undo: true });
    expect(u.mark.auto).toBe(true);
  });
  it('[TP4002b-R05] 같은 상태는 기록에 겹쳐 쌓지 않고, 기록은 최근 DICT_ABBR_PREV_MAX개만', () => {
    let m = dictAbbrMark(null);
    for (let i = 0; i < 3; i += 1) m = abbrAfterEdit({ abbr: 'NM_V91', mark: m }, { undo: false }).mark;
    expect(m.prev).toEqual([S('NM_V91', true)]);
    for (let i = 0; i < DICT_ABBR_PREV_MAX + 5; i += 1) m = abbrAfterEdit({ abbr: `A${i}`, mark: m }, { abbr: `A${i + 1}`, undo: false }).mark;
    expect(m.prev).toHaveLength(DICT_ABBR_PREV_MAX);
    expect(m.prev.at(-1)).toEqual(S(`A${DICT_ABBR_PREV_MAX + 4}`, false));
  });
  it('[TP4002b-R06] 편집 전 상태 기록 상한 = 화면 되돌리기 상한(같은 상수 DICT_BATCH_UNDO_MAX)', () => {
    expect(DICT_BATCH_UNDO_MAX).toBe(50);
    expect(DICT_ABBR_PREV_MAX).toBe(DICT_BATCH_UNDO_MAX);
  });
  // 자동 NM_V91 행을 k번 사람 값으로 고친 뒤(화면 되돌리기 기록 k개 — 상한을 넘으면 오래된 것부터 빠짐) 화면이 되돌릴 수 있는 작업을 모두 실행 취소(앞 값을 다시 보냄)
  const editUndo = (k: number) => {
    let cur = mk(null, 'NM_V91');
    const vals = ['NM_V91'];
    for (let i = 1; i <= k; i += 1) {
      vals.push(`X${i}_V91`);
      cur = { abbr: vals[i]!, mark: abbrAfterEdit(cur, { abbr: vals[i]!, undo: false }).mark };
    }
    const undone = Math.min(k, DICT_BATCH_UNDO_MAX);
    for (let i = k; i > k - undone; i -= 1) cur = { abbr: vals[i - 1]!, mark: abbrAfterEdit(cur, { abbr: vals[i - 1]!, undo: true }).mark };
    return cur;
  };
  it.each([21, DICT_BATCH_UNDO_MAX])('[TP4002b-R06] 자동 NM_V91을 %i번 고친 뒤 모두 되돌리면 자동 표시가 남아 분류를 수량으로 바꾸면 QTY_V91', (k) => {
    const cur = editUndo(k);
    expect(cur.abbr).toBe('NM_V91');
    expect(cur.mark).toEqual({ auto: true, prev: [] });
    const qty = abbrAfterEdit(cur, { undo: false });
    expect(classifyDictRow(dom({ dg: '수량', type: 'V', len: '91', abbr: qty.input }, { abbrAuto: qty.mark.auto }), CTX).values.abbr).toBe('QTY_V91');
  });
  it('[TP4002b-R06] 상한을 넘은 51번째(가장 오래된) 편집은 기록에서 빠진다 — 화면도 그 작업을 되돌리지 못한다(되돌리기 기록 50개)', () => {
    const cur = editUndo(DICT_BATCH_UNDO_MAX + 1);
    // 화면이 되돌릴 수 있는 50개를 모두 되돌린 상태 = 첫 편집 뒤(X1_V91, 사람 값) — 첫 편집 전(자동 NM_V91) 기록은 남지 않는다
    expect(cur.abbr).toBe('X1_V91');
    expect(cur.mark).toEqual({ auto: false, prev: [] });
  });
  /* ---------- 수정 5(재리뷰 4 TP4002b-R06): 서버 기록 칸을 화면 되돌리기 작업과 짝짓는다 — 화면 이력에 없는 저장은 칸을 쓰지 않는다 ---------- */
  it('[TP4002b-R06] dictEditUndoable — 화면 되돌리기 기록에 남는 편집 = 값 · 후보 · 선택을 바꾸거나 기존 항목 ID를 붙임(088)', () => {
    expect(dictEditUndoable({ valuesChanged: true })).toBe(true);
    expect(dictEditUndoable({ valuesChanged: false, pickChanged: true })).toBe(true);
    expect(dictEditUndoable({ valuesChanged: false, choiceChanged: true })).toBe(true);
    expect(dictEditUndoable({ valuesChanged: false, itemIdTo: 'D-1' })).toBe(true);
    // 바뀌는 것이 없는 저장(지금 값 다시 보냄) · 사용 중지 사유 — 화면 이력에 남지 않는다
    expect(dictEditUndoable({ valuesChanged: false })).toBe(false);
    // T-P4-002c(F-1390 · D-138): 087 새 항목으로(ID 지우기)도 화면 되돌리기 목록에 든다(목업 as-new pushUndo) — 옛 단언(false)을 새 기준으로 바꿈
    expect(dictEditUndoable({ valuesChanged: false, itemIdTo: null })).toBe(true);
  });
  // 자동 NM_V91을 50번(화면 되돌리기 상한) 고치고, 화면 이력에 없는 저장 1회를 at번째 편집 뒤에 끼운 뒤 화면 작업 50개를 모두 되돌린다
  const editUndoWithUnrecorded = (at: number) => {
    let cur = mk(null, 'NM_V91');
    const vals = ['NM_V91'];
    const unrec = () => { cur = { abbr: cur.abbr, mark: abbrAfterEdit(cur, { undo: false, rec: dictEditUndoable({ valuesChanged: false }) }).mark }; };
    for (let i = 1; i <= DICT_BATCH_UNDO_MAX; i += 1) {
      if (at === i - 1) unrec();
      vals.push(`X${i}_V91`);
      cur = { abbr: vals[i]!, mark: abbrAfterEdit(cur, { abbr: vals[i]!, undo: false, rec: dictEditUndoable({ valuesChanged: true }) }).mark };
    }
    if (at === DICT_BATCH_UNDO_MAX) unrec();
    expect(cur.mark.prev.length).toBeLessThanOrEqual(DICT_BATCH_UNDO_MAX);
    for (let i = DICT_BATCH_UNDO_MAX; i >= 1; i -= 1) cur = { abbr: vals[i - 1]!, mark: abbrAfterEdit(cur, { abbr: vals[i - 1]!, undo: true }).mark };
    return cur;
  };
  it.each([['앞', 0], ['중간', 25], ['끝', DICT_BATCH_UNDO_MAX]])('[TP4002b-R06] 50번 고침 + 화면 이력에 없는 저장 1회(%s) → 50개 모두 되돌리면 자동 표시가 남아 분류를 수량으로 바꾸면 QTY_V91', (_w, at) => {
    const cur = editUndoWithUnrecorded(at as number);
    expect(cur.abbr).toBe('NM_V91');
    expect(cur.mark.auto).toBe(true);
    const qty = abbrAfterEdit(cur, { undo: false });
    expect(classifyDictRow(dom({ dg: '수량', type: 'V', len: '91', abbr: qty.input }, { abbrAuto: qty.mark.auto }), CTX).values.abbr).toBe('QTY_V91');
  });
  it('[TP4002b-R06] 화면 이력에 없는 저장은 약어 · 표시를 바꾸지 않고 기록 칸도 쓰지 않는다', () => {
    const c = abbrAfterEdit(mk(dictAbbrMarkSet({}, { auto: false, prev: [S('NM_V91', true)] }), 'X1_V91'), { undo: false, rec: false });
    expect(c).toEqual({ input: 'X1_V91', mark: { auto: false, prev: [S('NM_V91', true)] } });
  });
  it('[TP4002b-R03] dictAbbrMarkSet — 표시 · 기록을 쓰고 수정 2 표시(@abbr)는 지운다, 응답 · 보정본(dictFixedCells)에는 나가지 않는다', () => {
    const fx = dictAbbrMarkSet({ '@abbr': 'manual', abbr: '' }, { auto: true, prev: [S('NM_V91', false)] });
    expect(fx).toEqual({ abbr: '', '@abbrAuto': '1', '@abbrPrev': JSON.stringify([['NM_V91', 0]]) });
    expect(dictAbbrMarkSet({}, { auto: false, prev: [] })).toEqual({ '@abbrAuto': '0' });
    expect(dictFixedCells(fx)).toEqual({ abbr: '' });
    expect(dictFixedCells(dictAbbrMarkSet({}, { auto: true, prev: [] }))).toBeNull();
  });
});

/* ---------- T-P4-002c(F-1390 · D-138): 이름 다시 계산 제안 · 087 새 항목으로도 되돌린다(목업 excel-import.html 412 · 690 · 723 — pushUndo · undo) ---------- */
describe('[F-1390] 제안 적용 · 새 항목으로 되돌리기 — 서버 기록(@abbrPrev)과 판정', () => {
  const CTX5: DictBatchCtx = { ...CTX, classes: [{ name: '수량', active: true }] as never };
  const S = (abbr: string, auto: boolean, name?: string) => ({ abbr, auto, ...(name !== undefined ? { name } : {}) });
  it('[F-1390] dictEditUndoable — 이름만 다시 계산된 편집(제안 적용) · ID 지우기(087)도 남는 편집, 빈 ID는 아님', () => {
    expect(dictEditUndoable({ valuesChanged: false, nameChanged: true })).toBe(true);
    expect(dictEditUndoable({ valuesChanged: false, itemIdTo: null })).toBe(true);
    expect(dictEditUndoable({ valuesChanged: false, itemIdTo: '' })).toBe(false);
    expect(dictEditUndoable({ valuesChanged: false, nameChanged: false })).toBe(false);
  });
  it('[F-1390][BH-excel-import-086] 목업 5행 — 제안 적용 CNT_N5 → QTY_N5 → 되돌림 → CNT_N5(이름 건수N5 · D-NAMERULE · 자동 표시까지)', () => {
    // 처음: 파일 행 그대로(보정 기록 없음 = 자동) — 이름 건수N5 ≠ 분류+타입+길이
    const first = classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: 'CNT_N5' }, { keepName: true }), CTX5);
    expect([first.values.name, first.values.abbr, first.st, first.rule]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    const start = { abbr: 'CNT_N5', mark: dictAbbrMark(null) };
    // 제안 적용(구성 칸 지금 값을 다시 보냄 — 이름 · 약어만 다시 계산): 편집 전 이름과 약어 · 표시를 한 칸에 남긴다
    const sug = abbrAfterEdit(start, { undo: false, rec: dictEditUndoable({ valuesChanged: false, nameChanged: true }), prevName: '건수N5' });
    expect(sug.mark).toEqual({ auto: true, prev: [S('CNT_N5', true, '건수N5')] });
    const after = classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: sug.input }, { abbrAuto: sug.mark.auto }), CTX5);
    expect([after.values.name, after.values.abbr, after.st]).toEqual(['수량N5', 'QTY_N5', 'new']);
    // 기록은 보정 기록에 [약어, 표시, 이름]으로 남고 다시 읽힌다
    const fx = dictAbbrMarkSet({}, sug.mark);
    expect(fx['@abbrPrev']).toBe(JSON.stringify([['CNT_N5', 1, '건수N5']]));
    expect(dictAbbrMark(fx)).toEqual(sug.mark);
    // 되돌리기(화면이 앞 이름 · 약어를 보냄) — 기록 칸을 꺼내 이름 · 약어를 그대로 되살린다(다시 짓지 않음)
    const un = abbrAfterEdit({ abbr: 'QTY_N5', mark: dictAbbrMark(fx) }, { undo: true, abbr: 'CNT_N5', name: '건수N5' });
    expect(un).toEqual({ input: 'CNT_N5', mark: { auto: true, prev: [] }, name: '건수N5' });
    const back = classifyDictRow(dom({ name: un.name, dg: '수량', type: 'N', len: '5', abbr: un.input }, { keepName: true }), CTX5);
    expect([back.values.name, back.values.abbr, back.st, back.rule]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    // 자동 표시가 남아 다시 제안을 적용하면 또 QTY_N5
    const again = abbrAfterEdit({ abbr: 'CNT_N5', mark: un.mark }, { undo: false, rec: true, prevName: '건수N5' });
    expect(classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: again.input }, { abbrAuto: again.mark.auto }), CTX5).values.abbr).toBe('QTY_N5');
  });
  it('[F-1390] 도메인명 유지 표시(@nameKeep) — 켜진 행만 이름을 다시 계산하지 않는다, 응답 · 보정본(dictFixedCells)에는 나가지 않는다', () => {
    expect(dictNameKept({ '@nameKeep': '1' })).toBe(true);
    expect(dictNameKept(null)).toBe(false);
    expect(dictNameKept({ name: '건수N5' })).toBe(false);
    expect(dictFixedCells({ '@nameKeep': '1', '@idVer': '1' })).toBeNull();
  });
  it('[F-1390] 기록에 없는 이름은 되살리지 않는다(name 없음 — API가 계산 칸 편집으로 건너뜀), keepName이 없으면 이름은 늘 다시 계산', () => {
    const un = abbrAfterEdit({ abbr: 'QTY_N5', mark: { auto: true, prev: [S('CNT_N5', true)] } }, { undo: true, abbr: 'CNT_N5', name: '건수N5' });
    expect(un.name).toBeUndefined();
    expect(classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5' }), CTX5).values.name).toBe('수량N5');
  });
  it('[F-1390][BH-excel-import-087] 약어를 싣지 않는 작업(새 항목으로 · 후보 · 선택)의 되돌리기는 그 작업이 쓴 기록 칸을 비운다 — 화면 50개와 짝', () => {
    const start = { abbr: 'NM_V91', mark: dictAbbrMark(null) };
    const asNew = abbrAfterEdit(start, { undo: false, rec: dictEditUndoable({ valuesChanged: false, itemIdTo: null }) });
    expect(asNew.mark.prev).toEqual([S('NM_V91', true)]);
    const un = abbrAfterEdit({ abbr: 'NM_V91', mark: asNew.mark }, { undo: true });
    expect(un.mark).toEqual({ auto: true, prev: [] });
    // 지금 상태와 다른 칸은 남긴다(약어 앞 값은 약어 되돌리기가 찾는다)
    const keep = abbrAfterEdit({ abbr: 'X1_V91', mark: { auto: false, prev: [S('NM_V91', true)] } }, { undo: true });
    expect(keep.mark.prev).toEqual([S('NM_V91', true)]);
  });
  it.each([['앞', 0], ['중간', 25], ['끝', DICT_BATCH_UNDO_MAX - 1]])('[F-1390][TP4002b-R06] 50개 작업 중 하나가 새 항목으로(%s) — 50개 모두 되돌리면 처음 자동 NM_V91', (_w, at) => {
    let cur = { abbr: 'NM_V91', mark: dictAbbrMark(null) };
    const ops: Array<{ abbr?: string }> = [];
    for (let i = 0; i < DICT_BATCH_UNDO_MAX; i += 1) {
      if (i === at) {
        cur = { abbr: cur.abbr, mark: abbrAfterEdit(cur, { undo: false, rec: dictEditUndoable({ valuesChanged: false, itemIdTo: null }) }).mark };
        ops.push({});
        continue;
      }
      const v = `X${i}_V91`;
      ops.push({ abbr: cur.abbr });
      cur = { abbr: v, mark: abbrAfterEdit(cur, { abbr: v, undo: false, rec: true }).mark };
    }
    expect(cur.mark.prev.length).toBeLessThanOrEqual(DICT_BATCH_UNDO_MAX);
    for (let i = ops.length - 1; i >= 0; i -= 1) {
      const o = ops[i]!;
      const r = abbrAfterEdit(cur, o.abbr !== undefined ? { undo: true, abbr: o.abbr } : { undo: true });
      cur = { abbr: o.abbr ?? cur.abbr, mark: r.mark };
    }
    expect(cur).toEqual({ abbr: 'NM_V91', mark: { auto: true, prev: [] } });
  });
});

/* ---------- T-P4-002c 수정 1(리뷰 1 TP4002c-01 · 03): 파일 도메인명 그대로 판정 · 구성 칸 편집 전 이름 유지 상태 기록 ---------- */
describe('[F-1390][TP4002c-01][TP4002c-03] 파일 도메인명 판정 · 이름 유지 상태 기록', () => {
  const CTX5: DictBatchCtx = { ...CTX, classes: [{ name: '수량', active: true }] as never };
  it('[TP4002c-01][BH-excel-import-086] 첫 판정(nameAsIs) — 파일 도메인명이 분류+타입+길이와 다르면 덮어쓰지 않고 D-NAMERULE ‘도메인명 ‘건수N5’ ≠ 분류+타입+길이 ‘수량N5’’(목업 412)', () => {
    const j = classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: 'CNT_N5' }, { nameAsIs: true }), CTX5);
    expect([j.values.name, j.values.abbr, j.st, j.rule, j.bad]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE', 'name']);
    expect(j.why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
    // 도메인 파일 양식에는 영문약어명 열이 없다 — 약어는 적힌 이름의 분류 단어로 짓는다(목업 5행 건수N5 → 건수 단어 약어 + _N5, 이 사전의 건수 = CNT)
    const CTXW: DictBatchCtx = { ...CTX5, dict: [...CTX5.dict, W('W-9', '건수', 'CNT')] };
    const j2 = classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5' }, { nameAsIs: true }), CTXW);
    expect([j2.values.name, j2.values.abbr, j2.rule]).toEqual(['건수N5', 'CNT_N5', 'D-NAMERULE']);
    // 자동 약어(abbrAuto)여도 적힌 이름 그대로 판정하는 동안은 그 이름의 분류 단어로
    expect(classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: 'QTY_N5' }, { nameAsIs: true, abbrAuto: true }), CTXW).values.abbr).toBe('CNT_N5');
    // 같은 이름 · 빈 이름은 계산 값으로 그대로 판정
    expect(classifyDictRow(dom({ name: '수량N5', dg: '수량', type: 'N', len: '5' }, { nameAsIs: true }), CTX5).rule).not.toBe('D-NAMERULE');
    expect(classifyDictRow(dom({ name: '', dg: '수량', type: 'N', len: '5' }, { nameAsIs: true }), CTX5).values.name).toBe('수량N5');
    // 되살린 이름(keepName)도 같은 사유
    expect(classifyDictRow(dom({ name: '건수N5', dg: '수량', type: 'N', len: '5', abbr: 'CNT_N5' }, { keepName: true }), CTX5).why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
  });
  it('[TP4002c-03] 기록 칸에 이름 유지 상태를 함께 남기고([약어, 표시, 이름, 1]) 되돌리면 그대로 돌려준다(keep)', () => {
    const start = { abbr: 'CNT_N5', mark: { auto: true, prev: [] } };
    const ed = abbrAfterEdit(start, { abbr: undefined, undo: false, rec: true, prevName: '건수N5', prevKeep: true });
    expect(ed.mark.prev).toEqual([{ abbr: 'CNT_N5', auto: true, name: '건수N5', keep: true }]);
    const fx = dictAbbrMarkSet({}, ed.mark);
    expect(fx['@abbrPrev']).toBe(JSON.stringify([['CNT_N5', 1, '건수N5', 1]]));
    expect(dictAbbrMark(fx)).toEqual(ed.mark);
    expect(abbrAfterEdit({ abbr: 'QTY_N6', mark: dictAbbrMark(fx) }, { undo: true, name: '건수N5' })).toEqual({ input: 'CNT_N5', mark: { auto: true, prev: [] }, name: '건수N5', keep: true });
    // 유지 상태가 없던 칸은 keep false
    const plain = abbrAfterEdit(start, { undo: false, rec: true, prevName: '수량N5' });
    expect(abbrAfterEdit({ abbr: 'QTY_N6', mark: plain.mark }, { undo: true, name: '수량N5' }).keep).toBeFalsy();
  });
});

/* ---------- T-P4-002c 수정 3(재리뷰 2 TP4002c-R04 · R03 남은 몫 — 조정자 원인 점검): 편집 전 상태 전체를 한 덩어리로 남기고, 결재 대기 행 되돌리기는 그 덩어리와 정확히 같을 때만 ---------- */
describe('[TP4002c-R04][TP4002c-R03] 편집 전 상태 덩어리(snap)와 결재 대기 행 되돌리기 판정(dictUndoRestores)', () => {
  const snap0 = { name: '건수N5', dg: '수량', type: 'N', len: '5', scale: '', keep: true };
  // 건수N5(이름 유지) · CNT_N5 → 길이 5→6(수량N6 · QTY_N6): 편집 전 상태 덩어리가 이름 · 약어와 함께 남는다
  const lenEdit = abbrAfterEdit({ abbr: 'CNT_N5', mark: dictAbbrMark(null) }, { undo: false, rec: true, prevName: '건수N5', prevKeep: true, prevSnap: snap0 });
  const top = lenEdit.mark.prev[lenEdit.mark.prev.length - 1];
  const cur = { name: '수량N6', abbr: 'QTY_N6', dg: '수량', type: 'N', len: '6', scale: '' };
  it('기록 칸에 편집 전 상태 덩어리가 남고 보정 기록으로 다시 읽힌다', () => {
    expect(lenEdit.mark.prev).toEqual([{ abbr: 'CNT_N5', auto: true, name: '건수N5', keep: true, snap: snap0 }]);
    const fx = dictAbbrMarkSet({}, lenEdit.mark);
    expect(dictAbbrMark(fx)).toEqual(lenEdit.mark);
    // 덩어리 없는 옛 칸은 그대로 읽힌다
    expect(dictAbbrMark({ '@abbrPrev': JSON.stringify([['CNT_N5', 1, '건수N5', 1]]) }).prev).toEqual([{ abbr: 'CNT_N5', auto: true, name: '건수N5', keep: true }]);
  });
  it('구성 칸(길이) 편집의 화면 되돌리기 본문(앞 길이 · 이름 · 약어)은 덩어리와 같아 받는다', () => {
    expect(dictUndoRestores(top, cur, { len: '5', name: '건수N5', abbr: 'CNT_N5' })).toBe(true);
  });
  it.each([
    ['설명을 섞음', { len: '5', name: '건수N5', abbr: 'CNT_N5', desc: '다른 설명' }],
    ['다른 약어', { len: '5', name: '건수N5', abbr: 'ZZZ_N5' }],
    ['다른 길이', { len: '7', name: '건수N5', abbr: 'CNT_N5' }],
    ['길이를 빼고 이름 · 약어만', { name: '건수N5', abbr: 'CNT_N5' }],
    ['이름 유지 행인데 이름을 빼고 구성 칸만', { len: '5', abbr: 'CNT_N5' }],
    ['다른 분류를 섞음', { len: '5', name: '건수N5', abbr: 'CNT_N5', dg: '건수' }],
  ])('덩어리와 다른 요청(%s)은 받지 않는다', (_w, sent) => {
    expect(dictUndoRestores(top, cur, sent)).toBe(false);
  });
  it('덩어리가 없는 칸(옛 기록) · 기록이 없으면 받지 않는다', () => {
    expect(dictUndoRestores({ abbr: 'CNT_N5', auto: true, name: '건수N5', keep: true }, cur, { len: '5', name: '건수N5', abbr: 'CNT_N5' })).toBe(false);
    expect(dictUndoRestores(undefined, cur, { len: '5', name: '건수N5', abbr: 'CNT_N5' })).toBe(false);
  });
  it('이름 유지가 아닌 행의 분류 편집(건수N5 → 수량N5) — 이름 없이 앞 분류 · 약어만 보내도 덩어리와 같다', () => {
    const s = { name: '건수N5', dg: '건수', type: 'N', len: '5', scale: '', keep: false };
    const e = abbrAfterEdit({ abbr: 'CNT_N5', mark: dictAbbrMark(null) }, { undo: false, rec: true, prevName: '건수N5', prevSnap: s });
    const t = e.mark.prev[e.mark.prev.length - 1];
    const now = { name: '수량N5', abbr: 'QTY_N5', dg: '수량', type: 'N', len: '5', scale: '' };
    expect(dictUndoRestores(t, now, { dg: '건수', abbr: 'CNT_N5' })).toBe(true);
    expect(dictUndoRestores(t, now, { dg: '건수', abbr: 'CNT_N5', name: '건수N5' })).toBe(true);
    expect(dictUndoRestores(t, now, { dg: '건수', abbr: 'CNT_N5', name: '다른N5' })).toBe(false);
  });
  it('이름 다시 계산(제안 적용) — 앞 이름 · 약어만 보내는 되돌리기는 덩어리와 같다', () => {
    const s = { name: '건수N5', dg: '수량', type: 'N', len: '5', scale: '', keep: true };
    const e = abbrAfterEdit({ abbr: 'CNT_N5', mark: dictAbbrMark(null) }, { undo: false, rec: true, prevName: '건수N5', prevKeep: true, prevSnap: s });
    const t = e.mark.prev[0];
    const now = { name: '수량N5', abbr: 'QTY_N5', dg: '수량', type: 'N', len: '5', scale: '' };
    expect(dictUndoRestores(t, now, { name: '건수N5', abbr: 'CNT_N5' })).toBe(true);
    expect(dictUndoRestores(t, now, { name: '건수N5', abbr: 'CNT_N5', desc: 'x' })).toBe(false);
  });
  it('[TP4002c-R05] 사람 약어 그대로인 분류 편집 — 앞 분류만 보내는 되돌리기도 덩어리와 같고, 그 검증에 쓴 맨 끝 칸(이름 있는 칸)을 꺼낸다(restores)', () => {
    const s = { name: '건수N9', dg: '건수', type: 'N', len: '9', scale: '', keep: false };
    const older = { abbr: 'CNT_N9', auto: true };
    const e = abbrAfterEdit({ abbr: 'CNTX_N9', mark: { auto: false, prev: [older] } }, { undo: false, rec: true, prevName: '건수N9', prevSnap: s });
    expect(e.mark.prev).toHaveLength(2);
    const t = e.mark.prev[e.mark.prev.length - 1];
    const now = { name: '수량N9', abbr: 'CNTX_N9', dg: '수량', type: 'N', len: '9', scale: '' };
    expect(dictUndoRestores(t, now, { dg: '건수' })).toBe(true);
    // 검증에 쓴 칸을 꺼낸다 — 앞 칸(약어 편집 전 상태)만 남는다
    const u = abbrAfterEdit({ abbr: 'CNTX_N9', mark: e.mark }, { undo: true, restores: true });
    expect([u.input, u.mark.auto, u.mark.prev]).toEqual(['CNTX_N9', false, [older]]);
    // restores 없는 되돌리기는 옛 규칙 그대로(이름 있는 칸은 남긴다)
    expect(abbrAfterEdit({ abbr: 'CNTX_N9', mark: e.mark }, { undo: true }).mark.prev).toHaveLength(2);
  });
  it('[TP4002c-R06] 분류 편집과 함께 자동 약어와 같은 문자열을 사람 값으로 저장 — 앞 분류만 보내는 되돌리기는 꺼낸 칸의 자동 표시까지 되살린다', () => {
    const s = { name: '건수N6', dg: '건수', type: 'N', len: '6', scale: '', keep: false };
    // 편집 전: CNT_N6 자동 → 분류 수량 + 약어 CNT_N6(사람 값)
    const e = abbrAfterEdit({ abbr: 'CNT_N6', mark: { auto: true, prev: [] } }, { undo: false, abbr: 'CNT_N6', rec: true, prevName: '건수N6', prevSnap: s });
    expect([e.input, e.mark.auto, e.mark.prev]).toEqual(['CNT_N6', false, [{ abbr: 'CNT_N6', auto: true, name: '건수N6', snap: s }]]);
    const now = { name: '수량N6', abbr: 'CNT_N6', dg: '수량', type: 'N', len: '6', scale: '' };
    expect(dictUndoRestores(e.mark.prev.at(-1), now, { dg: '건수' })).toBe(true);
    // 칸을 꺼내면 그 칸이 담은 편집 전 상태(자동 표시) 전체를 되살린다 — input '' = 서버가 다시 짓는다
    const u = abbrAfterEdit({ abbr: 'CNT_N6', mark: e.mark }, { undo: true, restores: true });
    expect([u.input, u.mark.auto, u.mark.prev]).toEqual(['', true, []]);
  });
});
