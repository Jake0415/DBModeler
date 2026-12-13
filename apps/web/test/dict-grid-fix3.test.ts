// @vitest-environment jsdom
// T-P2-G6F04 수정 3 — 재리뷰 2 지적의 회귀 시험: 화면 자신의 초기 불러오기는 편집 세대를 올리지 않는다(R2-04) ·
// 상세 조회 실패 행은 표시 상한 50에 세지 않는다(R2-07) · 용어 약어 잠금은 값으로 판별하고 이름이 바뀔 때마다 자동값을 다시 넣는다(R2-10)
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
import { bkSetOf, freshState, ldStep, relock, rowFromItem, rowSig, type GridRow, type GridState, type Lookup } from '../src/pages/dict-grid/grid';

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
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
];
const DETAILS: DictItemDetail[] = [detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }), detailOf('word', { id: 'W-2', ver: 1 }), detailOf('term', { id: 'T-1', ver: 3 })];
/** 길(path)마다 응답을 붙잡아 두는 서버 — 도착 순서를 시험이 정한다 */
function open(path: string, o: { items?: DictSearchItem[]; details?: DictItemDetail[]; hold?: Record<string, Promise<void>> } = {}) {
  const d = fakeDict(fakeAuth(meOf('tmod')), o.items ?? ITEMS, o.details ?? DETAILS);
  const r = fakeRequest(d.responder);
  r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
  const held: Responder = async (url, init) => {
    const w = o.hold?.[new URL(url, 'http://x').pathname];
    if (w) await w;
    return r.responder(url, init);
  };
  return { d, r, view: renderApp(path, held) };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const cell = (label: string, row = 1) => screen.getByLabelText<HTMLInputElement>(`${label} ${row}행`);
const type = (label: string, v: string, row = 1) => fireEvent.change(cell(label, row), { target: { value: v } });
const ready = () => screen.findByRole('heading', { level: 1, name: '직접 등록' });
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const sel = (k: string) => $(`#ktabs [data-k="${k}"]`)!.getAttribute('aria-selected');
const CHG: BasketRow = { key: 'k3', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '손님'] } };
const T_PATH = '/api/v1/dictionary/term/T-1';
const W_PATH = '/api/v1/dictionary/word/W-1';

describe('[TPG6F04-R2-04] 화면 자신의 초기 불러오기는 편집 세대를 올리지 않는다', () => {
  async function enter(first: 'basket' | 'ids') {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [CHG] }, new Date());
    const slowT = later();
    const slowW = later();
    open('/dict-grid?ids=T-1&mode=basket', { hold: { [T_PATH]: slowT.p, [W_PATH]: slowW.p } });
    await ready();
    await tick(30);
    if (first === 'basket') {
      await act(async () => slowW.open());
      await screen.findByText('바구니 1건을 표로 열었습니다');
      await act(async () => slowT.open());
    } else {
      await act(async () => slowT.open());
      // ids 응답이 반영됐다(고칠 행이 저장본에 들어감) — 첫 탭은 바구니 표까지 읽은 뒤 한 번 정한다(T-P4-003c 수정 3 · TP4003c-R12)
      await waitFor(() => expect((JSON.parse(localStorage.getItem('neodb-grid-tmod') ?? '{}') as { edit?: { id: string }[] }).edit?.map((e) => e.id)).toContain('T-1'));
      await act(async () => slowW.open());
      await screen.findByText('바구니 1건을 표로 열었습니다');
    }
    // 사용자 입력이 없었다 — 첫 항목(용어)의 종류 탭이 골라져 있고(목업 979 ~ 989), 고칠 목록에 그 행이 있다
    await waitFor(() => expect(sel('term')).toBe('true'));
    expect($('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집');
    fireEvent.click($('#mode [data-mode="edit"]')!);
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
    expect(cell('용어명').value).toBe('고객번호');
  }
  it('[TPG6F04-R2-04][SC-11][BH-dict-grid-074][BH-dict-grid-075] ?ids=<용어>&mode=basket — 바구니 응답이 먼저 와도 용어 탭 + 대상 행', () => enter('basket'));
  it('[TPG6F04-R2-04][SC-11][BH-dict-grid-074][BH-dict-grid-075] ?ids=<용어>&mode=basket — ids 응답이 먼저 와도 용어 탭 + 대상 행', () => enter('ids'));
  it('[TPG6F04-R2-04][SC-11][BH-dict-grid-074] 사용자가 종류 탭을 바꾼 뒤 온 ids 응답은 탭을 덮지 않는다(세대는 사용자 동작만 올린다)', async () => {
    const slowT = later();
    open('/dict-grid?ids=T-1', { hold: { [T_PATH]: slowT.p } });
    await ready();
    fireEvent.click($('#ktabs [data-k="domain"]')!);
    await act(async () => slowT.open());
    await waitFor(() => expect($('#ktabs [data-k="term"] .n')!.textContent).toBe('1'));
    expect(sel('domain')).toBe('true');
  });
});

describe('[TPG6F04-R2-07] 상세 조회 실패 행은 표시 상한 50에 세지 않는다', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => searchItem({ id: `W-${100 + i}`, kind: 'word', name: `대량${i}`, abbr: `BK${i}` }));
  const det = (L: DictSearchItem[], failIds: string[]) => L.filter((x) => !failIds.includes(x.id)).map((x) => detailOf('word', { id: x.id, name: x.name, abbr: x.abbr }));
  const boxes = () => $$<HTMLInputElement>('#eres tr input[type="checkbox"]');
  it('[TPG6F04-R2-07][SC-11][BH-dict-grid-066] 51건 · 첫 건 실패 — 정상 50건을 모두 고를 수 있고 실패 1건은 따로 보인다', async () => {
    const L = many(51);
    open('/dict-grid?mode=edit', { items: L, details: det(L, ['W-100']) });
    await ready();
    await waitFor(() => expect(boxes().filter((x) => !x.disabled)).toHaveLength(50));
    expect(screen.getByLabelText<HTMLInputElement>('대량50 선택').disabled).toBe(false);
    const bad = boxes().filter((x) => x.disabled);
    expect(bad).toHaveLength(1);
    expect(bad[0]!.closest('tr')!.textContent).toContain('확인 실패');
    expect(screen.getByRole('button', { name: '대량0 다시 확인' })).toBeTruthy();
    expect($('#eres tr.er-more')).toBeNull(); // 정상 결과는 50건 — 잘린 것이 없다
    await waitFor(() => expect($('#list-live')!.textContent).toBe('50건'));
  });
  it('[TPG6F04-R2-07][SC-11][BH-dict-grid-066] 60건 · 실패 2건 — 정상 50건 + ‘더 있음’ 안내 + 실패 2건', async () => {
    const L = many(60);
    open('/dict-grid?mode=edit', { items: L, details: det(L, ['W-100', 'W-130']) });
    await ready();
    await waitFor(() => expect(boxes().filter((x) => !x.disabled)).toHaveLength(50));
    expect(boxes().filter((x) => x.disabled)).toHaveLength(2);
    expect($('#eres tr.er-more')!.textContent).toBe('58건 중 앞 50건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 좁히세요');
    await waitFor(() => expect($('#list-live')!.textContent).toBe('58건, 앞 50건 표시'));
    // 실패 행만 있을 때는 ‘없습니다’ 안내 대신 실패 행
    expect($('#eres tr.er.none')).toBeNull();
  });
});

describe('[TPG6F04-R2-10] 용어 약어 잠금은 값으로 판별한다', () => {
  const POL = defaultCheckPolicy();
  const SEP = POL.naming.sep;
  const lk: Lookup = {
    pol: POL,
    words: new Map([
      ['고객', { abbr: 'CUST', ok: true }],
      ['번호', { abbr: 'NO', ok: true }],
    ]),
    wordCls: new Map(),
    fmtWords: new Set(),
    domains: [],
    domUse: new Map(),
    basket: [],
    scopes: [],
  };
  const AUTO = `CUST${SEP}NO`;
  const term = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'term', op: 'add', name, abbr, dom: '번호V20' });
  // 수정 4(조정자 결정): 판별 시점은 ‘행이 처음 바뀔 때’가 아니라 ‘불러온 이름의 단어 조회가 끝났을 때’ — 손대지 않은 행도 판별한다(값은 그대로 — dict-grid-fix4)
  it('[TPG6F04-R2-10][BH-dict-grid-021] 불러온 행의 잠금 판별 — 불러온 약어가 불러온 이름의 단어 조합이었는지로 한 번 정한다(행이 바뀌었는지와 상관없이)', () => {
    const r = rowFromItem(term('t', '고객번호', AUTO))!;
    expect(ldStep(r, new Map(), lk, SEP)).toBe('auto');
    r.v.name = '고객';
    expect(ldStep(r, new Map(), lk, SEP)).toBe('auto');
    const own = rowFromItem(term('t', '고객번호', 'MY_OWN'))!;
    own.v.name = '고객';
    expect(ldStep(own, new Map(), lk, SEP)).toBe('lock');
    expect(ldStep({ rid: 'n', v: { name: '고객' } }, new Map(), lk, SEP)).toBe('none');
  });
  it('[TPG6F04-R2-10][BH-dict-grid-021] relock은 바구니에서 온 용어 행을 미정(ld)으로 만든다 — 값은 그대로(수정 4부터 바구니에서 새로 불러올 때만 쓴다)', () => {
    const old: GridRow = { rid: 'o', bkey: 't', v: { name: '고객번호', abbr: AUTO }, abbrT: true, an: '고객번호' };
    const sig = rowSig(old);
    const r = relock(old);
    expect(r.abbrT).toBeUndefined();
    expect(r.ld).toEqual({ name: '고객번호', abbr: AUTO });
    expect(rowSig(r)).toBe(sig); // 값은 그대로 — 고친 행이 되지 않는다
    expect(rowFromItem(term('t', '고객번호', AUTO))!.ld).toEqual(r.ld);
    // 약어가 없으면 판별할 것이 없다 · 새로 쓴 행(바구니 키 없음)은 그대로
    expect(relock({ rid: 'e', bkey: 't', v: { name: '고객' }, abbrT: true }).ld).toBeUndefined();
    expect(relock({ rid: 'n', v: { name: '고객', abbr: 'X' }, abbrT: true })).toEqual({ rid: 'n', v: { name: '고객', abbr: 'X' }, abbrT: true });
  });
  function oldStore(rows: BasketRow[]) {
    // 앞 버전(수정 1)이 남긴 저장본: 행 서명은 있고, 바구니에서 연 용어는 약어가 있으면 모두 abbrT: true
    const T0 = new Date('2026-12-09T00:00:00.000Z');
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: rows }, T0);
    const B = bkSetOf(rows, T0.toISOString(), undefined, new Map());
    for (const r of B.rows.term) {
      delete r.ld;
      r.abbrT = true;
    }
    const s: GridState = { ...freshState(), mode: 'basket', tab: 'term', bk: B };
    localStorage.setItem('neodb-grid-tmod', JSON.stringify(s));
  }
  it('[TPG6F04-R2-10][SC-11][BH-dict-grid-021] 저장본의 잠금(abbrT true)은 복원한 뒤에도 그대로 — 용어명을 고쳐도 약어가 바뀌지 않는다(약어 = 자동값이어도 · 직접 넣은 약어도)', async () => {
    oldStore([term('t1', '고객번호', 'CUST_NO'), term('t2', '번호고객', 'MY_OWN')]);
    open('/dict-grid');
    await screen.findByText('바구니 2건을 표로 열었습니다');
    await waitFor(() => expect($$('#gb .anl').length).toBe(2));
    expect([cell('영문약어명').value, cell('영문약어명', 2).value]).toEqual(['CUST_NO', 'MY_OWN']);
    // 수정 4(조정자 결정 — 앞 버전 저장본 호환 R2-10 ①은 뺌): 저장본의 abbrT를 그대로 믿는다 — 다시 판별하지 않으므로 잠긴 채 그대로다(R3-02)
    type('용어명', '고객');
    await tick(500);
    expect(cell('영문약어명').value).toBe('CUST_NO');
    type('용어명', '번호', 2);
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST', '번호NO']));
    await tick(50);
    expect(cell('영문약어명', 2).value).toBe('MY_OWN');
  });
  it('[TPG6F04-R2-10][SC-11][BH-dict-grid-021] 이름 A → B → A — 약어는 A의 자동값으로 돌아온다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [term('t1', '고객번호', 'CUST_NO')] }, new Date());
    open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 1건을 표로 열었습니다');
    await waitFor(() => expect($$('#gb .anl').length).toBe(1));
    type('용어명', '고객');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
    type('용어명', '고객번호');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST_NO'));
  });
  it('[TPG6F04-R2-10][SC-11][BH-dict-grid-021] 직접 고친 약어는 이름을 바꿔도 그대로 잠기고, 비우면 다시 따라간다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [term('t1', '고객번호', 'CUST_NO')] }, new Date());
    open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 1건을 표로 열었습니다');
    await waitFor(() => expect($$('#gb .anl').length).toBe(1));
    type('영문약어명', 'MINE');
    type('용어명', '고객');
    await waitFor(() => expect($$('#gb .anl .wchip').map((x) => x.textContent)).toEqual(['고객CUST']));
    await tick(50);
    expect(cell('영문약어명').value).toBe('MINE');
    type('영문약어명', '');
    await waitFor(() => expect(cell('영문약어명').value).toBe('CUST'));
  });
});
