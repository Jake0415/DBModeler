// @vitest-environment jsdom
// T-P2-G6F04 수정 4 — 재리뷰 3 지적의 회귀 시험. 약어 잠금 규칙 하나:
//  바구니에서 불러온 용어 행은 ‘불러온 이름 · 약어’(ld)를 가진 미정으로 시작한다 → 불러온 이름의 단어 조회가 성공으로 끝났을 때 한 번 판별한다(R3-01) ·
//  미정인 동안에는 약어를 건드리지도 잠그지도 않는다 · 약어 칸을 직접 고치면 그 자리에서 잠근다 · 손대지 않은 행은 값이 바뀌지 않는다 ·
//  저장본을 읽을 때는 다시 판별하지 않는다(R3-02). 그리고 [다시 확인]으로 정상 결과가 50 → 51건이 되는 전환(R3-04)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { defaultCheckPolicy } from '@neodb/domain';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { EMPTY_BASKET, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { autoAbbr, bkSetOf, freshState, ldStep, lookupKeys, rowFromItem, rowSig, WORD_RETRY_MS, type GridRow, type GridState, type Lookup } from '../src/pages/dict-grid/grid';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const later = () => {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
};
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
];
const DETAILS: DictItemDetail[] = [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }), detailOf('word', { id: 'W-2', ver: 1 })];
const SEARCH = '/api/v1/dictionary/search';
/** 단어 찾기를 붙잡거나(hold) 실패시키는(down) 서버 — 도착 시점과 성공 여부를 시험이 정한다 */
function open(path: string, o: { items?: DictSearchItem[]; details?: DictItemDetail[]; hold?: Promise<void>; down?: { on: boolean } } = {}) {
  const d = fakeDict(fakeAuth(meOf('tmod')), o.items ?? ITEMS, o.details ?? DETAILS);
  const r = fakeRequest(d.responder);
  r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
  const wrapped: Responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    const wordSearch = u.pathname === SEARCH && u.searchParams.get('kind') === 'word';
    if (wordSearch && o.hold) await o.hold;
    if (wordSearch && o.down?.on) return { status: 500, body: { code: 'INTERNAL', message: '서버 오류' } };
    return r.responder(url, init);
  };
  return { d, r, view: renderApp(path, wrapped) };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const cell = (label: string, row = 1) => screen.getByLabelText<HTMLInputElement>(`${label} ${row}행`);
const type = (label: string, v: string, row = 1) => fireEvent.change(cell(label, row), { target: { value: v } });
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const abbrs = () => [cell('영문약어명').value, cell('영문약어명', 2).value];
const chips = () => $$('#gb .anl .wchip').map((x) => x.textContent);
const term = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'term', op: 'add', name, abbr, dom: '번호V20' });
/** 맞는 약어(= 단어 조합) 한 건 + 직접 넣은 약어 한 건 */
const TWO = [term('t1', '고객번호', 'CUST_NO'), term('t2', '번호고객', 'MY_OWN')];
const stored = () => (JSON.parse(localStorage.getItem('neodb-grid-tmod')!) as GridState).bk!;
const storedTerms = () => stored().rows.term.map((r) => ({ abbr: r.v.abbr, ld: r.ld ?? null, abbrT: r.abbrT ?? false }));
const putBasket = (rows: BasketRow[], at = new Date()) => writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: rows }, at);

describe('[TPG6F04-R3-01] 약어 잠금은 불러온 이름의 단어 조회가 성공으로 끝났을 때 한 번 판별한다', () => {
  it('[TPG6F04-R3-01][SC-11][BH-dict-grid-021] 단어 조회가 끝나기 전에 용어명을 바꿔도 판별을 미룬다 — 끝나면 맞던 약어는 새 이름을 따라가고, 다르던 약어는 그대로 잠긴다', async () => {
    putBasket(TWO);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 2건을 표로 열었습니다');
    // 바구니를 열자마자 이름을 바꾼다 — 단어 조회는 아직 끝나지 않았다
    type('용어명', '고객');
    type('용어명', '번호', 2);
    await tick(500);
    // 미정인 동안에는 약어를 건드리지도 잠그지도 않는다(규칙 2)
    expect(abbrs()).toEqual(['CUST_NO', 'MY_OWN']);
    expect(storedTerms()).toEqual([
      { abbr: 'CUST_NO', ld: { name: '고객번호', abbr: 'CUST_NO' }, abbrT: false },
      { abbr: 'MY_OWN', ld: { name: '번호고객', abbr: 'MY_OWN' }, abbrT: false },
    ]);
    await act(async () => slow.open());
    // (가) 불러온 약어 = 불러온 이름의 단어 조합 → 따라간다: 지금 이름의 약어로
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
    // (나) 다르던 약어는 불러온 값 그대로 잠긴다
    await waitFor(() => expect(chips()).toEqual(['고객CUST', '번호NO']));
    await tick(50);
    expect(cell('영문약어명', 2).value).toBe('MY_OWN');
    expect(storedTerms()).toEqual([
      { abbr: 'CUST', ld: null, abbrT: false },
      { abbr: 'MY_OWN', ld: null, abbrT: true },
    ]);
    // 판별이 끝난 뒤로는 새로 쓴 행과 같다 — 잠긴 행은 이름을 바꿔도 그대로, 따라가는 행은 따라간다
    type('용어명', '고객', 2);
    type('용어명', '번호');
    await waitFor(() => expect(cell('영문약어명').value).toBe('NO'));
    await waitFor(() => expect(chips()).toEqual(['번호NO', '고객CUST']));
    await tick(50);
    expect(cell('영문약어명', 2).value).toBe('MY_OWN');
  });
  it('[TPG6F04-R3-01][SC-11][BH-dict-grid-021] 단어 조회가 실패하면 미정 그대로 — 다음에 성공한 조회에서 판별한다', async () => {
    putBasket(TWO);
    const down = { on: true };
    open('/dict-grid?mode=basket&tab=term', { down });
    await screen.findByText('바구니 2건을 표로 열었습니다');
    type('용어명', '고객');
    await tick(500);
    // 조회가 실패했다 — 판별하지 않는다: 약어 그대로, 잠그지도 않는다
    expect(abbrs()).toEqual(['CUST_NO', 'MY_OWN']);
    expect(storedTerms().map((x) => [!!x.ld, x.abbrT])).toEqual([
      [true, false],
      [true, false],
    ]);
    // 서버가 돌아온 뒤 다음 조회(재시도 간격 WORD_RETRY_MS가 지난 뒤 이름을 다시 고칠 때 — F-715 R4-04)에서 판별한다
    await tick(WORD_RETRY_MS);
    down.on = false;
    type('용어명', '번호');
    await waitFor(() => expect(cell('영문약어명').value).toBe('NO'));
    await waitFor(() =>
      expect(storedTerms()).toEqual([
        { abbr: 'NO', ld: null, abbrT: false },
        { abbr: 'MY_OWN', ld: null, abbrT: true },
      ]),
    );
  });
  it('[TPG6F04-R3-01][SC-11][BH-dict-grid-021][BH-dict-grid-083] 손대지 않은 불러온 행 — 조회가 끝나면 판별만 하고 값은 그대로(고친 행이 되지 않는다)', async () => {
    putBasket(TWO);
    open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 2건을 표로 열었습니다');
    await waitFor(() => expect(chips()).toEqual(['고객CUST', '번호NO', '번호NO', '고객CUST']));
    // 행을 바꾸지 않았어도 판별은 끝난다(규칙 1) — 맞던 약어는 따라감(잠그지 않음), 다르던 약어는 잠금
    await waitFor(() =>
      expect(storedTerms()).toEqual([
        { abbr: 'CUST_NO', ld: null, abbrT: false },
        { abbr: 'MY_OWN', ld: null, abbrT: true },
      ]),
    );
    expect(abbrs()).toEqual(['CUST_NO', 'MY_OWN']);
    const B = stored();
    expect(B.rows.term.map((r) => rowSig(r) === B.base![r.bkey!])).toEqual([true, true]);
  });
  it('[TPG6F04-R3-01][SC-11][BH-dict-grid-021] 미정인 동안 약어 칸을 직접 고치면 그 자리에서 잠근다 — 조회가 끝나도 그대로, 비우면 다시 따라간다', async () => {
    putBasket([term('t1', '고객번호', 'CUST_NO')]);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    type('영문약어명', 'MINE');
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'MINE', ld: null, abbrT: true }]));
    type('용어명', '고객');
    await act(async () => slow.open());
    await waitFor(() => expect(chips()).toEqual(['고객CUST']));
    await tick(50);
    expect(cell('영문약어명').value).toBe('MINE');
    type('영문약어명', '');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
  });
  it('[TPG6F04-R3-01][SC-11][BH-dict-grid-021] 미정인 행을 복제하면 복제한 행도 미정이다 — 직접 넣은 약어가 자동값으로 덮이지 않는다', async () => {
    putBasket([term('t2', '번호고객', 'MY_OWN')]);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    fireEvent.click($('#gb tr [data-act="dup"]')!);
    await waitFor(() => expect($$('#gb tr [data-act="dup"]')).toHaveLength(2));
    await tick(50);
    expect(abbrs()).toEqual(['MY_OWN', 'MY_OWN']);
    await act(async () => slow.open());
    await waitFor(() => expect(storedTerms().map((x) => [x.abbr, !!x.ld, x.abbrT])).toEqual([['MY_OWN', false, true], ['MY_OWN', false, true]])); // prettier-ignore
    expect(abbrs()).toEqual(['MY_OWN', 'MY_OWN']);
  });
});

describe('[TPG6F04-R3-02] 저장본을 읽을 때는 약어 잠금을 다시 판별하지 않는다', () => {
  it('[TPG6F04-R3-02][SC-11][BH-dict-grid-021] 자동값과 같은 값으로 직접 다시 써서 잠근 약어 — 저장 → 복원 → 용어명을 바꿔도 그대로', async () => {
    putBasket([term('t1', '고객번호', 'CUST_NO')]);
    const first = open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 1건을 표로 열었습니다');
    await waitFor(() => expect(chips()).toEqual(['고객CUST', '번호NO']));
    // 직접 입력 — 값은 자동값과 같다
    type('영문약어명', 'CUST_N');
    type('영문약어명', 'CUST_NO');
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CUST_NO', ld: null, abbrT: true }]));
    first.view.unmount();
    cleanup();
    // 같은 저장본을 복원한다(바구니는 그대로)
    open('/dict-grid');
    await waitFor(() => expect(cell('용어명').value).toBe('고객번호'));
    await waitFor(() => expect(chips()).toEqual(['고객CUST', '번호NO']));
    expect(storedTerms()).toEqual([{ abbr: 'CUST_NO', ld: null, abbrT: true }]);
    type('용어명', '고객');
    await waitFor(() => expect(chips()).toEqual(['고객CUST']));
    await tick(50);
    expect(cell('영문약어명').value).toBe('CUST_NO');
  });
  it('[TPG6F04-R3-02][SC-11][BH-dict-grid-021] 저장본의 미정(ld)도 그대로 — 복원한 뒤 단어 조회가 끝나면 판별한다', async () => {
    const T0 = new Date('2026-12-09T00:00:00.000Z');
    putBasket(TWO, T0);
    const s: GridState = { ...freshState(), mode: 'basket', tab: 'term', bk: bkSetOf(TWO, T0.toISOString(), undefined, new Map()) };
    localStorage.setItem('neodb-grid-tmod', JSON.stringify(s));
    open('/dict-grid');
    await waitFor(() => expect(cell('용어명').value).toBe('고객번호'));
    type('용어명', '고객');
    type('용어명', '번호', 2);
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
    await waitFor(() => expect(chips()).toEqual(['고객CUST', '번호NO']));
    await tick(50);
    expect(cell('영문약어명', 2).value).toBe('MY_OWN');
  });
});

describe('[TPG6F04-R3-01] 약어 잠금 판별 — 값으로(단위)', () => {
  const POL = defaultCheckPolicy();
  const SEP = POL.naming.sep;
  const base = { pol: POL, wordCls: new Map(), fmtWords: new Set<string>(), domains: [], domUse: new Map(), basket: [], scopes: [] };
  const none: Lookup = { ...base, words: new Map() };
  const full: Lookup = {
    ...base,
    words: new Map([
      ['고객', { abbr: 'CUST', ok: true }],
      ['번호', { abbr: 'NO', ok: true }],
    ]),
  };
  const AUTO = `CUST${SEP}NO`;
  const KEYS = ['고객', '고', '객번', '객', '번호', '번', '호'];
  it('[TPG6F04-R3-01][BH-dict-grid-021] 이름의 모르는 조각마다 찾을 검색어(앞 2글자 · 1글자) — 아는 단어는 찾지 않는다', () => {
    expect(lookupKeys('고객번호', new Map(), none)).toEqual(KEYS);
    expect(lookupKeys('고객번호', new Map(), full)).toEqual([]);
    expect(lookupKeys('고객번호', new Map(), { ...none, words: new Map([['고객', { abbr: 'CUST', ok: true }]]) })).toEqual(['번호', '번', '호']);
    expect(lookupKeys('', new Map(), none)).toEqual([]);
  });
  it('[TPG6F04-R3-01][BH-dict-grid-021] 조회가 끝나기 전에는 미정(wait) — 행이 바뀌었는지와 상관없이, 끝나면 불러온 값으로 한 번', () => {
    const r = rowFromItem(term('t', '고객번호', AUTO))!;
    const own = rowFromItem(term('t', '고객번호', 'MY_OWN'))!;
    // 조회 전 · 일부만 끝남 — 미정. 이름을 바꿔도 미정
    expect(ldStep(r, new Map(), none, SEP, new Set())).toBe('wait');
    expect(ldStep(r, new Map(), none, SEP, new Set(KEYS.slice(1)))).toBe('wait');
    r.v.name = '고객';
    r.an = '고객';
    expect(ldStep(r, new Map(), none, SEP, new Set())).toBe('wait');
    expect(autoAbbr(r, new Map(), none, SEP, new Set())).toBeNull();
    // 이름을 비워도 미정인 동안에는 약어를 건드리지 않는다
    expect(autoAbbr({ ...r, v: { ...r.v, name: '' } }, new Map(), none, SEP, new Set())).toBeNull();
    // 조회가 성공으로 끝났다 — 불러온 약어 = 불러온 이름의 단어 조합이면 따라감, 다르면 잠금
    expect(ldStep(r, new Map(), full, SEP, new Set(KEYS))).toBe('auto');
    expect(autoAbbr(r, new Map(), full, SEP, new Set(KEYS))).toBe('CUST');
    expect(ldStep(own, new Map(), full, SEP, new Set(KEYS))).toBe('lock');
    expect(autoAbbr(own, new Map(), full, SEP, new Set(KEYS))).toBeNull();
    // 사전에 없는 단어 — 조회는 끝났고 조합이 되지 않는다: 잠금
    expect(ldStep(own, new Map(), none, SEP, new Set(KEYS))).toBe('lock');
    // 불러온 행이 아니면 판별할 것이 없다
    expect(ldStep({ rid: 'n', v: { name: '고객' } }, new Map(), full, SEP, new Set())).toBe('none');
  });
  it('[TPG6F04-R3-01][BH-dict-grid-021][BH-dict-grid-083] 따라감으로 판별돼도 이름이 불러온 그대로면 약어를 다시 쓰지 않는다 · 이름이 바뀌었으면 분석이 끝난 이름일 때만 넣는다', () => {
    const r: GridRow = rowFromItem(term('t', '고객번호', AUTO))!;
    expect(ldStep(r, new Map(), full, SEP, new Set())).toBe('auto');
    expect(autoAbbr(r, new Map(), full, SEP, new Set())).toBeNull();
    // 이름을 바꿨지만 아직 분석 전(400ms) — 넣지 않는다
    r.v.name = '번호';
    expect(autoAbbr(r, new Map(), full, SEP, new Set())).toBeNull();
    r.an = '번호';
    expect(autoAbbr(r, new Map(), full, SEP, new Set())).toBe('NO');
    // 이름을 비웠으면 약어도 비운다(목업 429)
    expect(autoAbbr({ ...r, v: { ...r.v, name: ' ' } }, new Map(), full, SEP, new Set())).toBe('');
  });
});

describe('[TPG6F04-R3-04] [다시 확인]으로 정상 결과가 50건에서 51건이 된다', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `대량${i}`, abbr: `BK${i}` }));
  const boxes = () => $$<HTMLInputElement>('#eres tr input[type="checkbox"]');
  it('[TPG6F04-R3-04][TPG6F04-R2-07][SC-11][BH-dict-grid-066] 51건 · 첫 건 실패 → [다시 확인] 성공 — 앞 50건 + ‘더 있음’ 안내, 실패 행은 사라진다', async () => {
    const L = many(51);
    const { d } = open('/dict-grid?mode=edit', { items: L, details: L.slice(1).map((x) => detailOf('word', { id: x.id, name: x.name, abbr: x.abbr })) });
    await screen.findByRole('heading', { level: 1, name: '직접 등록' });
    await waitFor(() => expect(boxes().filter((x) => !x.disabled)).toHaveLength(50));
    expect(boxes().filter((x) => x.disabled)).toHaveLength(1);
    expect($('#eres tr.er-more')).toBeNull();
    await waitFor(() => expect($('#list-live')!.textContent).toBe('50건'));
    // 상세를 읽을 수 있게 된 뒤 [다시 확인]
    d.details['word/W-100'] = detailOf('word', { id: 'W-100', name: '대량0', abbr: 'BK0' });
    fireEvent.click(screen.getByRole('button', { name: '대량0 다시 확인' }));
    await waitFor(() => expect($('#eres tr.er-more')!.textContent).toBe('51건 중 앞 50건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 좁히세요'));
    await waitFor(() => expect($('#list-live')!.textContent).toBe('51건, 앞 50건 표시'));
    expect(boxes()).toHaveLength(50);
    expect(boxes().filter((x) => x.disabled)).toHaveLength(0);
    expect(screen.queryByText('확인 실패')).toBeNull();
    // 앞 50건 — 다시 확인한 첫 건이 들어오고 51번째 건이 잘린다
    expect(screen.getByLabelText<HTMLInputElement>('대량0 선택').disabled).toBe(false);
    expect(screen.queryByLabelText('대량50 선택')).toBeNull();
  });
});
