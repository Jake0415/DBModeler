// T-P3-903 수정 1 — 리뷰 1의 막는 지적(순수 함수): 다시 연 코드값 보존(01) · 잘못된 줄(02) · 순번만 바꿈(03) · 도메인 판정(05) · 보완 규격(06) · 무규격(07) · 왕복 완료(09)
import { describe, expect, it } from 'vitest';
import type { DictItemDetail } from '@neodb/api-client';
import { C0, codeChange, codeFormOf, codeHelp, codeRow, keepSorts, type CodeForm } from '../src/pages/dictionary/request/codeForm';
import { chgFields, chgOf, withSortOnly } from '../src/pages/dictionary/request/change';
import type { BasketRow } from '../src/pages/dictionary/request/basket';
import { bkSetOf, changed, changeRowOf, codeProbs, editProbs, editRowOf, setEditVals, type GridRow } from '../src/pages/dict-grid/grid';
import { vblank } from '../src/pages/dict-grid/codeValues';
import { suppCheck } from '../src/pages/std-common/supplement';
import { entryBanner } from '../src/pages/excel-import/submitRules';

const SYS = [{ code: 'RQMS', name: '요구사항관리' }];
const val = (value: string, meaning: string, sort: number, x: object = {}) => ({ value, meaning, sort, parentValue: null, status: 'active' as const, ...x });
const detail = (values: object[], x: object = {}) =>
  ({
    id: 'C-O1', kind: 'code', src: 'org', name: '산출물유형', abbr: 'TY', eng: '', description: '', ver: 2, status: 'active', scope: 'common', targetSystem: null, synonyms: [], forbidden: [], pending: [],
    relations: { terms: { items: [], total: 0 }, domain: { id: 'D-1', name: '코드C2' } }, code: { codeType: '기관', values, scope: 'common', targetSystem: null, structure: 'flat', orgName: '', partial: false }, ...x,
  }) as unknown as DictItemDetail;

describe('01 다시 연 코드 — 상위 값 · 유효기간 · 순번을 지킨다', () => {
  const row: BasketRow = { key: 'k', kind: 'code', op: 'add', name: '가', abbr: 'A', dom: '코드C2', codeVals: [val('01', '문서', 10), val('02', '그림', 20, { parentValue: '01', validFrom: '2026-01-01' })] };
  const vals = (f: CodeForm) => {
    const r = codeRow(f, SYS);
    if (!('row' in r)) throw new Error(r.error);
    return r.row.codeVals;
  };
  it('그대로 다시 담으면 같은 값, 한 줄만 고치면 나머지는 그대로', () => {
    expect(vals(codeFormOf(row))).toEqual(row.codeVals);
    const f = codeFormOf(row);
    expect(vals({ ...f, vals: '01 문서\n02 그림판\n03 표' })).toEqual([val('01', '문서', 10), val('02', '그림판', 20, { parentValue: '01', validFrom: '2026-01-01' }), val('03', '표', 21)]);
  });
  it('순번 — 차례를 바꾸거나 사이에 자리가 없으면 다시 매긴다', () => {
    const base = [val('01', 'a', 10), val('02', 'b', 20)];
    const s = (L: string[], b = base) => keepSorts(L.map((x, i) => val(x, x, i + 1)), b).map((x) => x.sort);
    expect(s(['01', '05', '02'])).toEqual([10, 11, 20]);
    expect(s(['02', '01'])).toEqual([1, 2]);
    expect(s(['01', '05', '02'], [val('01', 'a', 1), val('02', 'b', 2)])).toEqual([1, 2, 3]);
    expect(s(['01', '02', '03'], [val('01', 'a', 9), val('02', 'b', 3)])).toEqual([9, 3, 10]);
    expect(s(['01'], [])).toEqual([1]);
  });
  it('변경을 다시 열면 사전 원본이 아니라 바구니 값이 이긴다 — 바구니에 없는 칸은 사전 것', () => {
    const d = detail([val('01', '문서', 1), val('02', '그림', 2, { parentValue: null, validFrom: '2025-01-01' })]);
    const c = codeChange(d, { 코드값: '01 문서\n02 그림' }, [], [val('01', '문서', 5), { value: '02', meaning: '그림', sort: 6, parentValue: '01' }]);
    expect(c.codeVals).toEqual([val('01', '문서', 5), val('02', '그림', 6, { parentValue: '01', validFrom: '2025-01-01' })]);
    // 엑셀에서 온 행(값 · 이름 · 순서만)은 사전의 상위 값을 지우지 않는다
    const e = codeChange(detail([val('01', '문서', 1), val('02', '그림', 2, { parentValue: '01' })]), { 코드값: '01 문서\n02 그림' }, [], [{ value: '02', meaning: '그림', sort: 2 }]);
    expect(e.codeVals![1]).toMatchObject({ value: '02', parentValue: '01' });
  });
  it('표로 열어도 같다', () => {
    const d = detail([val('01', '문서', 1), val('02', '그림', 2, { parentValue: '01' })]);
    const r = bkSetOf([{ key: 'k', kind: 'code', op: 'change', id: 'C-O1', name: '산출물유형', chg: { 코드값: ['x', 'y'] }, codeVals: [{ value: '01', meaning: '문서류', sort: 1 }, { value: '02', meaning: '그림', sort: 2 }] }], 'x', undefined, new Map([['C-O1', d]]));
    expect(changeRowOf(r.edit[0]!).codeVals![1]).toMatchObject({ value: '02', parentValue: '01' });
  });
});

describe('02 꼴이 잘못된 줄이 하나라도 있으면 담지 않는다', () => {
  const bad = '01 하나\n(미사용)';
  it('도움말 · 새 코드 · 변경', () => {
    const f: CodeForm = { ...C0, name: '가', abbr: 'A', dom: '코드C2', scope: 'common', vals: bad };
    expect(codeHelp(f)).toMatchObject({ tone: 'bad', text: expect.stringContaining('‘(미사용)’') });
    expect(codeRow(f, SYS)).toMatchObject({ field: 'cd-vals', error: expect.stringContaining('‘(미사용)’') });
    expect(codeChange(detail([val('01', '하나', 1)]), { 코드값: bad }).problems[0]).toContain('‘(미사용)’');
  });
});

describe('03 순번만 바꿔도 변경이다(BH-dict-grid-059)', () => {
  const d = detail([val('01', '문서', 1), val('02', '그림', 2)]);
  const sorted = () => {
    const r = editRowOf(d);
    setEditVals(r, r.vals!.map((x, i) => ({ ...x, ord: String((i + 1) * 10) })));
    return r;
  };
  it('표 — 바뀐 행으로 세고 새 순번을 담는다, 되돌리면 변경 없음', () => {
    const r = sorted();
    expect(changed(r)).toEqual(['코드값']);
    expect(changeRowOf(r).codeVals!.map((x) => x.sort)).toEqual([10, 20]);
    setEditVals(r, r.vals!.map((x, i) => ({ ...x, ord: String(i + 1) })));
    expect(changed(r)).toEqual([]);
    const back = bkSetOf([changeRowOf(sorted())], 'x', undefined, new Map([['C-O1', d]])).edit[0]!;
    expect(changed(back)).toEqual(['코드값']);
  });
  it('담긴 순번 변경을 폼에서 다시 열어 다른 칸만 고쳐도 남는다', () => {
    const row = changeRowOf(sorted());
    const cv = { 설명: '새', 코드값: '01 문서\n02 그림' };
    expect(Object.keys(withSortOnly(chgOf(chgFields(d), cv), cv, row)).sort()).toEqual(['설명', '코드값']);
    expect(Object.keys(withSortOnly(chgOf(chgFields(d), { 설명: '새' }), { 설명: '새' }, undefined))).toEqual(['설명']);
    expect(codeChange(d, { 코드값: cv['코드값'] }, [], row.codeVals).codeVals!.map((x) => x.sort)).toEqual([10, 20]);
  });
});

describe('05 도메인이 있는지는 서버가 판정한다(BH-dict-grid-032)', () => {
  const row = (dom: string): GridRow => ({ rid: 'r', v: { scope: '공통', dom }, vals: [{ ...vblank(), v: '01', nm: '가' }] });
  const dom = (d: string, ps: Parameters<typeof codeProbs>[1] = []) => codeProbs(row(d), ps).filter((p) => p.f === 'dom').map((p) => p.msg);
  it('읽어 둔 목록에 없어도 서버가 통과시키면 막지 않고, 서버가 없다고 하면 막는다', () => {
    expect(dom('구분C2')).toEqual([]);
    expect(dom('구분C2', [{ f: 'dom', lvl: 'block', msg: "도메인 '구분C2'이 사전에 없음" }])).toEqual(['도메인 ‘구분C2’이 사전에 없음 — 코드 · 여부 · 구분 도메인을 고르세요']);
    // 읽어 둔 목록에 있어도 서버 판정이 먼저(사용 중지)
    expect(dom('코드C2', [{ f: 'dom', lvl: 'block', msg: "도메인 '코드C2'이 사전에 없음" }])).toHaveLength(1);
    expect(dom('명V100')).toHaveLength(1);
    expect(dom('')).toEqual(['도메인이 비어 있음']);
  });
});

describe('06 보완 검사 — 도메인의 실제 타입 · 길이 · 허용 목록, 자체 규격', () => {
  const c = (x: object = {}) => detail([val('01', '본인', 1)], { src: 'common', ...x });
  it('이름이 아니라 사전 값으로 본다', () => {
    const vc = { dataType: 'VARCHAR', length: 5, allowed: '' };
    expect(suppCheck(c({ relations: { domain: { id: 'D', name: '코드V5' }, terms: { items: [], total: 0 } } }), '01 : 본인\n123 : 셋', vc).problems).toEqual([]);
    expect(suppCheck(c(), '01 : 본인\n02 : 둘', { dataType: 'CHAR', length: 2, allowed: '01, 03' }).problems[0]).toContain('허용값에 없는 값: 02');
    expect(suppCheck(c({ relations: { domain: null, terms: { items: [], total: 0 } }, code: { ...c().code, ownType: 'CHAR', ownLength: 3 } }), '01 : 본인\n02 : 둘', null).problems[0]).toContain('길이 3자와 다른 값');
  });
  it('순번만 1, 3이던 값을 그대로 두면 지금과 같다고 본다', () => {
    expect(suppCheck(detail([val('01', 'a', 1), val('02', 'b', 3)]), '01 : a\n02 : b', null).problems).toEqual(['지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요']);
  });
  it('[BH-std-common-019] 줄이 없으면 ‘코드값이 없습니다’ 하나(목업 std-common.html 272줄), 꼴이 틀린 줄만 있으면 그 줄 문구', () => {
    expect(suppCheck(c(), '', null).problems).toEqual(['코드값이 없습니다']);
    expect(suppCheck(c(), '  \n', null).problems).toEqual(['코드값이 없습니다']);
    expect(suppCheck(c(), '12 셋', null).problems[0]).toBe('‘12 셋’ — ‘값 : 이름’ 꼴이 아닙니다');
  });
});

describe('07 규격 없는 기존 코드 — 코드값만 더할 수 없다(F-1184)', () => {
  const none = detail([val('01', '가', 1)], { relations: { domain: null, terms: { items: [], total: 0 } } });
  const why = '도메인을 고르거나 자체 규격(타입 · 길이)을 정하세요';
  it('변경 폼 — 바뀐 뒤 규격으로 본다', () => {
    expect(codeChange(none, { 코드값: '01 가\n02 나' }).problems).toEqual([why]);
    expect(codeChange(none, { 코드값: '01 가\n02 나', 도메인: '코드C2' }).problems).toEqual([]);
    expect(codeChange(none, { 코드값: '01 가\n02 나', 도메인: '자체 규격 CHAR(2)' }).problems).toEqual([]);
    expect(codeChange(none, { 코드명: '나' }).problems).toEqual([]);
  });
  it('표 — 막고 어디서 고치는지 알린다', () => {
    const r = editRowOf(none);
    setEditVals(r, [...r.vals!, { ...vblank(), v: '02', nm: '나' }]);
    expect(editProbs(r, [])).toMatchObject([{ f: 'vals', lvl: 'block', msg: expect.stringContaining('사전 화면') }]);
    const ok = editRowOf(detail([val('01', '가', 1)]));
    setEditVals(ok, [...ok.vals!, { ...vblank(), v: '02', nm: '나' }]);
    expect(editProbs(ok, [])).toEqual([]);
  });
});

describe('09 왕복 완료는 서버 기록이 있을 때만(BH-excel-import-131)', () => {
  const b = (o: object = {}) => ({ id: 'u', no: 'UP-2026-0007', fileName: 'a.xlsx', byName: '나', status: 'submitted', docs: [{ id: 'REQ-2026-0031', step: 'done', n: 12 }], roundTripAt: null, ...o });
  const at = (v: unknown, o: object = {}) => entryBanner({ kind: 'verify', b: b(o), v } as never, false)!;
  it('모두 같아도 서버가 기록하지 않았으면 완료라고 하지 않는다', () => {
    const x = at({ st: 'ok', r: { total: 7, diff: 0, rows: [], batch: { roundTripAt: null } } });
    expect(x.tone).toBe('warning');
    expect(x.html).not.toContain('왕복 완료.');
    expect(x.html).toContain('왕복 완료로 기록하지 않았습니다');
    expect(at({ st: 'ok', r: { total: 7, diff: 0, rows: [], batch: { roundTripAt: '2026-12-11T01:05:00Z' } } }).html).toContain('7행 모두 동일 → 왕복 완료');
  });
  it('지난 기록만 있으면 그 시각으로만 — 지금 같은지 · 행 수를 말하지 않는다', () => {
    const x = at(undefined, { roundTripAt: '2026-12-11T01:05:00Z' });
    expect(x.tone).toBe('info');
    expect(x.html).toContain('지난 확인 2026-12-11 10:05');
    expect(x.html).not.toContain('12행');
    expect(x.html).not.toContain('모두 동일');
  });
});
