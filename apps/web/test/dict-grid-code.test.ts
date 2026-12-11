// @vitest-environment jsdom
// 직접 등록 — 코드 · 코드값 탭(T-P3-903 · MD-30 ~ 33, 목업 dict-grid.html 322 ~ 330 · 392 ~ 396 · 753 ~ 819) —
// 코드 표의 열 · 판정 · 담기(코드 하나 = 바구니 1건), 아래 코드값 표(줄 검사 · 키보드 · 붙여넣기 · 잠금), 코드 고치기(원래 목록의 상위 값 · 유효기간 보존)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { defaultCheckPolicy } from '@neodb/domain';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { EMPTY_BASKET, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { updateBasketNow } from '../src/pages/dictionary/request/basketStore';
import { afterOf } from '../src/pages/dictionary/request/values';
import { bkSetOf, changeRowOf, codeProbs, colsOf, editColsOf, editProbs, editRowOf, editable, emptyRows, isEmpty, itemOf, overLimit, rowFromItem, rowSig, tabOfParam, whyNot, type ColCtx, type GridRow } from '../src/pages/dict-grid/grid';
import { normVals, pasteVals, valProbs, valRows, vblank, type ValRow } from '../src/pages/dict-grid/codeValues';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const rel0 = { items: [], total: 0 };
const V = (value: string, meaning: string, sort: number, over: object = {}) => ({ value, meaning, sort, parentValue: null, status: 'active' as const, validFrom: null, validTo: null, ...over });
const CODE = detailOf('code', {
  id: 'C-O1', src: 'org', name: '산출물유형', abbr: 'DLVRBL_TY', eng: '', description: '', ver: 2, scope: 'common', targetSystem: null,
  code: { codeType: '기관', values: [V('01', '문서', 1), V('02', '코드', 2, { parentValue: '01', validFrom: '2026-01-01' })], scope: 'common', targetSystem: null, structure: 'tree', orgName: '', partial: false },
  relations: { words: rel0, terms: rel0, domain: { id: 'D-1', kind: 'domain', name: '코드C2', abbr: '' }, codes: rel0 },
} as unknown as Partial<DictItemDetail>);

/* ---------- 순수 함수 ---------- */
const ctx = (domains: string[] = ['코드C2', '여부C1', '명V100']): ColCtx => ({
  lk: { pol: defaultCheckPolicy(), words: new Map(), wordCls: new Map(), fmtWords: new Set(), domains, domUse: new Map(), basket: [], scopes: [['공통', '기관 공통'], ['RQMS', '요구사항관리']] },
  rows: emptyRows(),
});
const val = (v: string, nm: string, o: Partial<ValRow> = {}): ValRow => ({ ...vblank(), v, nm, ...o });
const row = (v: Record<string, string> = {}, vals: ValRow[] = []): GridRow => ({ rid: 'r1', v: { scope: '공통', ctype: '자체', ...v }, vals });
const msgs = (r: GridRow) => codeProbs(r, []).map((p) => `${p.f}|${p.lvl}|${p.msg}`);

describe('코드 탭 — 순수', () => {
  it('[SC-11][BH-dict-grid-030] 열 구성 · 선택지 — 대상 시스템은 시스템 코드일 때만, 값 수는 자동', () => {
    const cols = colsOf('code', ctx());
    expect(cols.map((c) => c.l)).toEqual(['코드명(한글)', '영문 코드명', '도메인', '적용 범위', '대상 시스템', '코드 타입', '값 수', '설명']);
    const col = (f: string) => cols.find((c) => c.f === f)!;
    expect(col('scope').opts!(null)).toEqual([['공통', '공통'], ['시스템', '시스템']]);
    expect(col('sys').opts!(null)).toEqual([['', '선택'], ['RQMS', '요구사항관리']]);
    expect(col('ctype').opts!(null).map((x) => x[0])).toEqual(['자체', '기관', '법정']);
    expect([col('sys').dis!(row() as never), col('sys').dis!(row({ scope: '시스템' }) as never)]).toEqual([true, false]);
    expect(col('vals').calc!(row({}, [val('01', '문서'), vblank()]))).toBe('1개');
    expect(col('vals').calc!(row({}, [vblank()]))).toBe('');
    expect(col('dom').list).toBe('dl-cdom');
    expect(tabOfParam('code')).toBe('code');
  });
  it('[SC-11][BH-dict-grid-032] 도메인이 비었거나 코드 · 여부 · 구분 목록에 없으면 막음', () => {
    const ok = [val('01', '문서')];
    expect(msgs(row({ name: '가' }, ok))).toEqual(['dom|block|도메인이 비어 있음']);
    expect(msgs(row({ name: '가', dom: '명V100' }, ok))).toEqual(['dom|block|도메인 ‘명V100’이 사전에 없음 — 코드 · 여부 · 구분 도메인을 고르세요']);
    expect(msgs(row({ name: '가', dom: '코드C2' }, ok))).toEqual([]);
    // 같은 뜻의 서버 문구는 겹쳐 보이지 않는다
    expect(codeProbs(row({ dom: '코드C9' }, ok), [{ f: 'dom', lvl: 'block', msg: "도메인 '코드C9'이 사전에 없음" }]).filter((p) => p.f === 'dom')).toHaveLength(1);
    // 읽어 둔 목록에 없는 도메인은 서버가 판정한다(수정 1 · 05)
    expect(msgs(row({ dom: '구분C2' }, ok))).toEqual([]);
  });
  it('[SC-11][BH-dict-grid-033] 시스템 코드인데 대상 시스템이 없으면 막음', () => {
    expect(msgs(row({ dom: '코드C2', scope: '시스템' }, [val('01', '문서')]))).toEqual(['sys|block|시스템 코드인데 대상 시스템이 없음']);
    expect(msgs(row({ dom: '코드C2', scope: '시스템', sys: 'RQMS' }, [val('01', '문서')]))).toEqual([]);
  });
  it('[SC-11][BH-dict-grid-034] 이름 · 값이 빈 코드값은 코드 행에 막음', () => {
    const m = msgs(row({ dom: '코드C2' }, [val('01', ''), val('02', ''), val('', '이름만')]));
    expect(m).toContain('vals|block|이름이 빈 코드값: 01, 02');
    expect(m).toContain('vals|block|값이 빈 코드값이 있음');
    expect(msgs(row({ dom: '코드C2' }, [vblank()]))).toContain('vals|block|코드값이 없음');
  });
  it('[SC-11][BH-dict-grid-059] 값 줄 검사 — 빈 값 · 중복 · 길이 · 빈 이름은 막음, 순서는 경고', () => {
    const L = [val('', '이름만'), val('01', '문서'), val('01', '코드'), val('123', '세자'), val('05', '', { ord: 'x' }), vblank()];
    const m = valProbs(L, '코드C2');
    expect(L.map((x) => (m.get(x.rid) ?? []).map((p) => `${p.f}|${p.lvl}|${p.msg}`))).toEqual([
      ['v|block|값이 비어 있음'],
      ['v|block|값 01 중복'],
      ['v|block|값 01 중복'],
      ['v|block|도메인 코드C2 길이 2자와 다름(3자)'],
      ['nm|block|이름이 비어 있음', 'ord|warn|순서는 숫자로'],
      [],
    ]);
    // 길이까지인 도메인(V) · 도메인 없음 · 자체 규격
    expect([...valProbs([val('1', '가')], '코드V10').keys()]).toEqual([]);
    expect(valProbs([val('12345678901', '가')], '코드V10').size).toBe(1);
    expect(valProbs([val('1', '가')], '').size).toBe(0);
    expect([...valProbs([val('1', '가')], '자체 규격 CHAR(2)').values()][0]![0]!.msg).toBe('자체 규격 CHAR(2) 길이 2자와 다름(1자)');
  });
  it('[SC-11][BH-dict-grid-059] 도메인의 사전 값을 알면 이름 대신 그것으로 — 타입 · 허용값(T-P3-902)', () => {
    const dict = [{ id: 'D', kind: 'domain' as const, name: '코드C2', abbr: '', ver: 1, status: 'active' as const, dataType: 'VARCHAR', length: 2, allowed: '1:가, 2:나' }];
    expect([...valProbs([val('1', '가')], '코드C2', dict).values()]).toEqual([]);
    expect([...valProbs([val('3', '다')], '코드C2', dict).values()][0]!.map((p) => `${p.f}|${p.lvl}|${p.msg}`)).toEqual(['v|block|도메인 코드C2 허용값에 없음']);
    expect(codeProbs(row({ dom: '코드C2' }, [val('1', '가')]), [], dict)).toEqual([]);
    expect(codeProbs(row({ dom: '코드C2' }, [val('3', '다')]), [], dict).map((p) => p.msg)).toEqual(['도메인 코드C2 허용값에 없는 값: 3']);
  });
  it('[SC-11][BH-dict-grid-062] 붙여넣기 — 그 칸부터 채우고 줄을 더한다 · 앞자리 0 · 미사용 글', () => {
    const r = pasteVals([val('99', '옛값')], 0, 0, '01\t문서\t1\tY\n02\t코드\t2\t미사용\n003\t기타\t\t아니오\n');
    expect(r.n).toBe(3);
    expect(r.vals.map((x) => [x.v, x.nm, x.ord, x.st])).toEqual([['01', '문서', '1', 'Y'], ['02', '코드', '2', 'N'], ['003', '기타', '', 'N']]);
    expect(pasteVals([val('01', '')], 0, 1, '문서\n코드').vals.map((x) => [x.v, x.nm])).toEqual([['01', '문서'], ['', '코드']]);
  });
  it('[SC-11][BH-dict-grid-078] 코드 행 하나(값 포함) = 바구니 1건 — 빈 줄 제외 · 순서 · 미사용 · 시스템', () => {
    const r = row({ name: ' 시험코드 ', abbr: 'zqcd', dom: '코드C2', scope: '시스템', sys: 'RQMS', ctype: '기관', desc: '설명' }, [val('01', '문서'), vblank(), val('00', '없음', { ord: '9', st: 'N' })]);
    const it0 = itemOf('code', r, ctx());
    expect(it0).toMatchObject({ kind: 'code', op: 'add', name: '시험코드', abbr: 'ZQCD', dom: '코드C2', scope: { code: 'RQMS', name: '요구사항관리' }, codeVals: [{ value: '01', sort: 1, status: 'active' }, { value: '00', sort: 9, status: 'retired' }] });
    expect(afterOf(it0)).toMatchObject({ codeType: '기관', description: '설명', scope: 'system', targetSystem: 'RQMS', values: [{ value: '01' }, { value: '00', status: 'retired' }] });
    expect(itemOf('code', row({ name: '가', scope: '공통', sys: 'RQMS' }), ctx()).scope).toBeUndefined();
    // 바구니 → 표 → 바구니(같은 값)
    const back = rowFromItem(it0)!;
    expect(back.v).toMatchObject({ name: '시험코드', abbr: 'ZQCD', dom: '코드C2', scope: '시스템', sys: 'RQMS', ctype: '기관', desc: '설명' });
    expect(itemOf('code', back, ctx())).toEqual(it0);
    // 자체 규격 코드는 이 표에 칸이 없다 — 보이지 않는 항목으로 그대로 둔다
    const own: BasketRow = { key: 'o', kind: 'code', op: 'add', name: '자체', abbr: 'OWN', vals: { ownType: 'CHAR', ownLen: '2' }, codeVals: [] };
    expect(rowFromItem(own)).toBeNull();
    expect(bkSetOf([own], 'x', undefined, new Map())).toMatchObject({ skip: 1, keys: [] });
  });
  it('빈 코드 행 · 행 서명 — 코드값도 본다(빈 줄은 보지 않음)', () => {
    expect(isEmpty('code', row({}, [vblank()]))).toBe(true);
    expect(isEmpty('code', row({}, [val('01', '')]))).toBe(false);
    expect(rowSig(row({}, [vblank()]))).toBe(rowSig(row({}, [])));
    expect(rowSig(row({}, [val('01', '가')]))).not.toBe(rowSig(row({}, [val('01', '나')])));
    expect(overLimit({ vals: [{ v: 'x'.repeat(101), nm: '' }] })).toMatchObject([{ f: 'vals', lvl: 'block' }]);
    expect(overLimit({ vals: Array.from({ length: 1001 }, () => ({ v: '1', nm: '' })) })).toMatchObject([{ f: 'vals' }]);
  });
});

describe('코드 고치기 — 순수', () => {
  it('[SC-11][BH-dict-grid-070] 칸 — 코드명 · 영문명 · 설명 · 적용 범위 · 대상 시스템 · 코드값(개수)', () => {
    const cols = editColsOf('code', ctx());
    expect(cols.map((c) => c.l)).toEqual(['코드명', '영문명', '설명', '적용 범위', '대상 시스템', '코드값']);
    expect(cols[5]!.calc!(editRowOf(CODE) as never)).toBe('2개');
    expect(editable(CODE)).toBe(true);
    expect(editable({ ...CODE, src: 'common' })).toBe(false);
    expect(whyNot({ ...CODE, src: 'common' }, '원문')).toBe('원문');
  });
  it('코드값을 고치면 그 값의 상위 값 · 유효기간을 지켜 바꾼 목록을 담는다', () => {
    const r = editRowOf(CODE);
    expect(editProbs(r, [])).toEqual([]);
    r.vals = r.vals!.map((x) => (x.v === '02' ? { ...x, nm: '소스' } : x)).concat(val('03', '기타'));
    r.cur['코드값'] = '01 문서\n02 소스\n03 기타';
    const b = changeRowOf(r);
    expect(Object.keys(b.chg!)).toEqual(['코드값']);
    expect(b.chg!['코드값']).toEqual(['01 문서\n02 코드', '01 문서\n02 소스\n03 기타']);
    expect(b.codeVals![1]).toMatchObject({ value: '02', meaning: '소스', parentValue: '01', validFrom: '2026-01-01' });
    // 다시 표로
    const B = bkSetOf([b], 'x', undefined, new Map([['C-O1', CODE]]));
    expect(B.edit[0]!.vals!.map((x) => [x.v, x.nm])).toEqual([['01', '문서'], ['02', '소스'], ['03', '기타']]);
    expect(changeRowOf(B.edit[0]!).codeVals).toEqual(b.codeVals);
  });
  it('적용 범위 · 대상 시스템은 한 값으로 담는다(신청 값 scope · targetSystem)', () => {
    const r = editRowOf(CODE);
    r.cur['적용 범위'] = '시스템';
    expect(editProbs(r, []).map((p) => p.msg)).toEqual(['시스템 코드인데 대상 시스템이 없음']);
    r.cur['대상 시스템'] = 'RQMS';
    expect(editProbs(r, [])).toEqual([]);
    const b = changeRowOf(r);
    expect(b.chg).toEqual({ '적용 범위': ['공통', 'RQMS'] });
    expect(afterOf(b)).toEqual({ scope: 'system', targetSystem: 'RQMS' });
    const back = bkSetOf([b], 'x', undefined, new Map([['C-O1', CODE]])).edit[0]!;
    expect([back.cur['적용 범위'], back.cur['대상 시스템']]).toEqual(['시스템', 'RQMS']);
    const sysCode = editRowOf({ ...CODE, scope: 'system', targetSystem: 'RQMS' } as DictItemDetail);
    sysCode.cur['적용 범위'] = '공통';
    sysCode.cur['대상 시스템'] = '';
    expect(changeRowOf(sysCode).chg).toEqual({ '적용 범위': ['RQMS', '공통'] });
  });
  it('코드값을 모두 지우면 막는다 · 바꾸지 않은 코드값의 문제는 말하지 않는다', () => {
    const r = editRowOf(CODE);
    r.cur['코드명'] = '새이름';
    const ps = editProbs(r, [{ f: 'vals', lvl: 'block', msg: '코드값이 없음' }]);
    expect(ps.map((p) => p.lvl)).toEqual(['warn']);
    r.vals = [];
    r.cur['코드값'] = '';
    expect(editProbs(r, []).map((p) => p.msg)).toContain('코드값이 없음');
  });
  it('normVals ↔ valRows — 순서가 없으면 줄 번호, 사용 중지는 N', () => {
    expect(valRows([V('01', '가', 3, { status: 'retired' })])[0]).toMatchObject({ v: '01', nm: '가', ord: '3', st: 'N' });
    expect(normVals([val(' 01 ', ' 가 ', { ord: 'x' })])).toEqual([{ value: '01', meaning: '가', sort: 1, parentValue: null, status: 'active' }]);
  });
});

/* ---------- 화면 ---------- */
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'D-1', kind: 'domain', name: '코드C2', abbr: '' }),
  searchItem({ id: 'D-2', kind: 'domain', name: '여부C1', abbr: '' }),
  searchItem({ id: 'C-O1', kind: 'code', src: 'org', name: '산출물유형', abbr: 'DLVRBL_TY', ver: 2 }),
];
function open(path = '/dict-grid?tab=code', id = 'tmod', codeCheck: (items: ReadonlyArray<{ kind: string }>) => object[] = () => []) {
  const d = fakeDict(fakeAuth(meOf(id)), ITEMS, [CODE]);
  const r = fakeRequest(d.responder);
  r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: it.kind === 'code' ? codeCheck(b.items) : [] })) } });
  const responder: Responder = (url, init) =>
    new URL(url, 'http://x').pathname === '/api/v1/systems' && (init.method ?? 'GET') === 'GET' ? { status: 200, body: { items: [{ code: 'RQMS', name: '요구사항관리' }], nextCursor: null } } : r.responder(url, init);
  renderApp(path, responder);
  return screen.findByRole('heading', { level: 1, name: '직접 등록' });
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const cell = (l: string, i = 1) => screen.getByLabelText<HTMLInputElement>(`${l} ${i}행`);
const type = (l: string, v: string, i = 1) => fireEvent.change(cell(l, i), { target: { value: v } });
const title = () => $('#v-title')!.textContent;
const vmsg = () => $('#vmsg')!.textContent;
const toasts = () => $$('.toast').map((x) => x.textContent ?? '').join(' | ');
const paste = (el: Element, text: string) => fireEvent.paste(el, { clipboardData: { getData: () => text } });
const vtrs = () => $$('#vb tr.gr');
const bk = () => readBasket(localStorage, 'tmod').items;
const st = (i = 0) => $$('#gb tr.gr td.c-st')[i]!.textContent;

describe('코드 탭 — 화면', () => {
  it('[SC-11][BH-dict-grid-009][BH-dict-grid-057] 안내 · 처음은 첫 행의 값 표(빈 줄 3개), 포커스한 행을 따라간다', async () => {
    await open();
    expect($('#khint')!.textContent).toBe('코드 행을 고르면 아래 표에서 그 코드의 값을 씁니다 · 코드 하나(값 포함)가 바구니 1건입니다');
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    expect(title()).toBe('코드값 — (코드명 없음) · 도메인 미지정');
    expect(vmsg()).toBe('값을 쓰거나 "01⇥문서" 줄을 붙여 넣으세요');
    type('코드명(한글)', '둘째', 2);
    fireEvent.focus(cell('코드명(한글)', 2));
    type('도메인', '코드C2', 2);
    expect(title()).toBe('코드값 — 둘째 · 도메인 코드C2 (길이 2)');
    expect($('#gb tr.gr.sel')!.getAttribute('data-r')).toBe('1');
  });
  it('[SC-11][BH-dict-grid-043] 번호 칸을 누르면 그 코드의 값 표', async () => {
    await open();
    await waitFor(() => expect($$('#gb tr.gr')).toHaveLength(3));
    type('코드명(한글)', '셋째', 3);
    fireEvent.click($('#gb .c-no[data-no="2"]')!);
    expect(title()).toContain('셋째');
    fireEvent.click($('#gb .c-no[data-no="0"]')!);
    expect(title()).toContain('(코드명 없음)');
  });
  it('[SC-11][BH-dict-grid-031] 공통으로 바꾸면 대상 시스템이 비워지고 흐려진다', async () => {
    await open();
    await waitFor(() => expect(cell('대상 시스템').disabled).toBe(true));
    type('적용 범위', '시스템');
    expect(cell('대상 시스템').disabled).toBe(false);
    type('대상 시스템', 'RQMS');
    fireEvent.blur(cell('대상 시스템'));
    await waitFor(() => expect(cell('대상 시스템').value).toBe('요구사항관리'));
    type('적용 범위', '공통');
    expect(cell('대상 시스템').disabled).toBe(true);
    expect(cell('대상 시스템').value).toBe('');
  });
  it('[SC-11][BH-dict-grid-059][BH-dict-grid-060] 줄 검사 문구 · 값 추가 · 삭제(마지막 줄이면 빈 줄 하나) · 값 수', async () => {
    await open();
    type('도메인', '코드C2');
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    type('코드값 값', '1');
    expect(vmsg()).toContain('1행 값도메인 코드C2 길이 2자와 다름(1자)');
    expect(vmsg()).toContain('1행 이름이름이 비어 있음');
    expect(cell('코드값 값').getAttribute('aria-invalid')).toBe('true');
    type('코드값 값', '01');
    type('코드값 이름', '문서');
    expect(vmsg()).toBe('값 1개 · 길이 · 중복 · 이름 정상');
    fireEvent.click($('#b-vadd')!);
    expect(vtrs()).toHaveLength(4);
    expect(document.activeElement).toBe(cell('코드값 값', 4));
    type('코드값 값', '02', 4);
    expect($('#gb tr.gr')!.textContent).toContain('2개');
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: '값 1행 삭제' }));
    expect(vtrs()).toHaveLength(1);
    expect(cell('코드값 값').value).toBe('');
    expect($('#gb tr.gr td:nth-child(9)')!.textContent).toBe('—');
  });
  it('[SC-11][BH-dict-grid-061] 키보드 — Tab 이동 · Enter 다음 줄(끝이면 새 줄) · Ctrl+Enter 줄 넣기 · 빈 줄 Delete · Y/N 한 글자', async () => {
    await open();
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    const v1 = cell('코드값 값');
    v1.focus();
    fireEvent.keyDown(v1, { key: 'Tab' });
    expect(document.activeElement).toBe(cell('코드값 이름'));
    fireEvent.keyDown(cell('코드값 이름'), { key: 'Tab' });
    fireEvent.keyDown(cell('코드값 순서'), { key: 'Enter' }); // Tab을 시작한 열(값)로
    expect(document.activeElement).toBe(cell('코드값 값', 2));
    fireEvent.keyDown(cell('코드값 값', 2), { key: 'Enter', ctrlKey: true });
    expect(vtrs()).toHaveLength(4);
    expect(document.activeElement).toBe(cell('코드값 값', 3));
    fireEvent.keyDown(cell('코드값 값', 3), { key: 'Delete' });
    expect(vtrs()).toHaveLength(3);
    const last = cell('코드값 이름', 3);
    last.focus();
    fireEvent.keyDown(last, { key: 'Enter' });
    expect(vtrs()).toHaveLength(4);
    expect(document.activeElement).toBe(cell('코드값 이름', 4));
    fireEvent.keyDown(cell('코드값 사용'), { key: 'n' });
    expect(cell('코드값 사용').value).toBe('N');
  });
  it('[SC-11][BH-dict-grid-062][BH-dict-grid-045] 줄 붙여넣기 알림 · 행 복제는 코드값도 함께', async () => {
    await open();
    type('코드명(한글)', '산출물유형코드');
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    paste(cell('코드값 값'), '01\t문서\n02\t코드');
    expect(toasts()).toContain('코드값 2행을 붙여 넣었습니다 — 길이 · 중복을 바로 검사했습니다');
    expect([cell('코드값 값').value, cell('코드값 이름', 2).value]).toEqual(['01', '코드']);
    fireEvent.click($$('#gb [data-act="dup"]')[0]!);
    fireEvent.click($('#gb .c-no[data-no="1"]')!);
    expect([cell('코드값 값').value, cell('코드값 이름', 2).value]).toEqual(['01', '코드']);
    type('코드값 이름', '바뀜');
    fireEvent.click($('#gb .c-no[data-no="0"]')!);
    expect(cell('코드값 이름').value).toBe('문서');
  });
  it('[SC-11][BH-dict-grid-063][BH-dict-grid-078] 담으면 코드 하나가 바구니 1건 · 값 표는 잠긴다', async () => {
    await open();
    type('코드명(한글)', '산출물유형코드');
    type('영문 코드명', 'zqcd');
    type('도메인', '코드C2');
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    paste(cell('코드값 값'), '01\t문서\n02\t코드');
    await waitFor(() => expect(st()).toBe('정상'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk()).toHaveLength(1));
    expect(bk()[0]).toMatchObject({ kind: 'code', name: '산출물유형코드', abbr: 'ZQCD', dom: '코드C2', codeVals: [{ value: '01' }, { value: '02' }] });
    await waitFor(() => expect(cell('코드값 값').disabled).toBe(true));
    expect($('#b-vadd')?.hasAttribute('disabled') ?? true).toBe(true);
    expect(screen.queryByRole('button', { name: '값 1행 삭제' })).toBeNull();
  });
  it('[SC-11][BH-dict-grid-063] 조회 전용이면 값 표도 잠긴다', async () => {
    await open('/dict-grid?tab=code', 'taud');
    await waitFor(() => expect($('#ro-banner')).toBeTruthy());
    expect($$<HTMLInputElement>('#vb .gi').every((x) => x.disabled)).toBe(true);
    expect($$('#vb [data-vdel]')).toHaveLength(0);
  });
  it('[SC-11][BH-dict-grid-057][BH-dict-grid-009][BH-dict-grid-064] 고치기 — 고칠 코드가 없으면 값 표를 숨기고, 넣으면 지금 값 · 바뀐 값 안내', async () => {
    await open('/dict-grid?mode=edit&tab=code');
    expect($('#khint')!.textContent).toContain(' · 공통(행정표준) 코드는 공통표준 원문 — 공통표준 관리에서 새 판 신청');
    expect($('#vpane')).toBeNull();
    fireEvent.click(await screen.findByLabelText('산출물유형 선택'));
    fireEvent.click($('#b-pick')!);
    await waitFor(() => expect(vtrs()).toHaveLength(2));
    expect(title()).toBe('코드값 — 산출물유형 · 도메인 코드C2 (길이 2)');
    expect(st()).toBe('변경 없음');
    type('코드값 이름', '문서류');
    expect(vmsg()).toBe('값 2개 · 길이 · 중복 · 이름 정상 · 바뀐 값은 코드값 변경(전후 목록)으로 신청됩니다');
    await waitFor(() => expect(st()).toContain('정상'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk()).toHaveLength(1));
    expect(bk()[0]).toMatchObject({ kind: 'code', op: 'change', id: 'C-O1', chg: { 코드값: ['01 문서\n02 코드', '01 문서류\n02 코드'] }, codeVals: [{ value: '01', meaning: '문서류' }, { value: '02', parentValue: '01' }] });
  });
  it('[TP3048-02] 바구니의 도메인 변경을 빼면 그 도메인의 코드는 옛 판정으로 담기지 않는다 — 다시 검사한다', async () => {
    const dom = { key: 'd', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '코드C2', chg: { '물리 타입': ['CHAR(2)', 'CHAR(3)'] } } as unknown as BasketRow;
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [dom] }, new Date());
    // 도메인 변경이 함께 오면 통과, 없으면 길이가 달라 막음
    await open('/dict-grid?tab=code', 'tmod', (items) => (items.some((x) => x.kind === 'domain') ? [] : [{ f: 'vals', lvl: 'block', msg: '길이 2자와 다름' }]));
    type('코드명(한글)', '산출물유형코드');
    type('영문 코드명', 'zqcd');
    type('도메인', '코드C2');
    await waitFor(() => expect(vtrs()).toHaveLength(3));
    paste(cell('코드값 값'), '001\t문서');
    await act(() => new Promise((r) => setTimeout(r, 500))); // 화면 짐작이 아니라 서버 판정이 온 뒤의 ‘정상’
    expect(st()).toBe('정상');
    act(() => updateBasketNow('tmod', (b) => ({ ...b, items: [] })));
    fireEvent.click($('#b-send')!); // 다시 검사하기 전(200ms)에 누른다
    await waitFor(() => expect(toasts()).toMatch(/담을 행이 없습니다|바구니에 담았습니다/));
    expect(toasts()).toContain('담을 행이 없습니다');
    expect(bk()).toEqual([]);
  });
  it('바구니 표 — 담긴 코드의 값을 고쳐 반영한다', async () => {
    const item: BasketRow = { key: 'k', kind: 'code', op: 'add', name: '시험코드', abbr: 'ZQCD', dom: '코드C2', vals: { ctype: '자체' }, codeVals: [{ value: '01', meaning: '문서', sort: 1 }] };
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [item] }, new Date());
    await open('/dict-grid?mode=basket&tab=code');
    await waitFor(() => expect(cell('코드값 이름').value).toBe('문서'));
    type('코드값 이름', '문서류');
    await waitFor(() => expect(st()).toBe('정상'));
    fireEvent.click($('#b-send')!);
    await waitFor(() => expect(bk()[0]!.codeVals![0]!.meaning).toBe('문서류'));
    expect(bk()).toHaveLength(1);
  });
});
