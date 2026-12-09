// @vitest-environment jsdom
// T-P2-G6F04 수정 5 — 재리뷰 4 지적의 회귀 시험.
//  R4-01: ‘불러온 이름’의 단어 조회가 성공으로 끝나기 전에는 언제나 미정이다 — 단어 탭에 같은 단어를 써서 분해 결과가 바뀌어도 미정이 풀리지 않는다.
//         조회가 끝났는지는 표의 단어를 빼고 분해한 조각(사전 조회 대상)으로 본다. 판별에 쓰는 자동값은 표 단어 + 사전 — 약어가 빈 단어 행은 아는 단어로 치지 않는다.
//  R4-02(기각): 따라감으로 판별된 용어는 단어 탭에서 그 단어의 약어를 바꾸면 함께 바뀐다 — 목업 compute(426 ~ 429)가 사양이다.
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
import { autoAbbr, ldKeys, ldStep, rowFromItem, rowSig, type GridState, type Lookup } from '../src/pages/dict-grid/grid';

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
/** 단어 찾기를 붙잡는(hold) 서버 — 도착 시점을 시험이 정한다. asked = 서버가 받은 단어 검색어 */
function open(path: string, o: { hold?: Promise<void> } = {}) {
  const d = fakeDict(fakeAuth(meOf('tmod')), ITEMS, DETAILS);
  const r = fakeRequest(d.responder);
  r.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
  const asked: string[] = [];
  const wrapped: Responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    const wordSearch = u.pathname === SEARCH && u.searchParams.get('kind') === 'word';
    if (wordSearch) asked.push(u.searchParams.get('q') ?? '');
    if (wordSearch && o.hold) await o.hold;
    return r.responder(url, init);
  };
  return { d, r, asked, view: renderApp(path, wrapped) };
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const cell = (label: string, row = 1) => screen.getByLabelText<HTMLInputElement>(`${label} ${row}행`);
const type = (label: string, v: string, row = 1) => fireEvent.change(cell(label, row), { target: { value: v } });
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const tab = (k: string) => fireEvent.click($(`#ktabs [data-k="${k}"]`)!);
const term = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'term', op: 'add', name, abbr, dom: '번호V20' });
const word = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const stored = () => (JSON.parse(localStorage.getItem('neodb-grid-tmod')!) as GridState).bk!;
const storedTerms = () => stored().rows.term.map((r) => ({ abbr: r.v.abbr, ld: r.ld ?? null, abbrT: r.abbrT ?? false }));
const storedWords = () => stored().rows.word.filter((r) => r.v.name).map((r) => [r.v.name, r.v.abbr ?? '']);
const putBasket = (rows: BasketRow[]) => writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: rows }, new Date());
const WAIT = [{ abbr: 'CUST', ld: { name: '고객', abbr: 'CUST' }, abbrT: false }];

describe('[TPG6F04-R4-01] 불러온 이름의 단어 조회가 끝나기 전에는 단어 탭 입력이 미정을 풀지 못한다', () => {
  it('[TPG6F04-R4-01][SC-11][BH-dict-grid-021] 조회 전에 단어 탭에 같은 단어를 약어 없이 써도 미정 그대로 — 조회가 끝나면 따라감으로 판별하고, 용어명을 고치면 새 자동값', async () => {
    putBasket([term('t1', '고객', 'CUST')]);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    // 단어 조회는 아직 끝나지 않았다 — 단어 탭에 같은 단어를 약어 없이 쓴다
    tab('word');
    type('단어명', '고객');
    await tick(500);
    expect(storedWords()).toEqual([['고객', '']]);
    // 미정 그대로: 약어를 건드리지도 잠그지도 않는다(‘?’와 견줘 잠그지 않는다)
    expect(storedTerms()).toEqual(WAIT);
    tab('term');
    expect(cell('영문약어명').value).toBe('CUST');
    // 조회 성공 — 약어 없는 단어 행은 아는 단어로 치지 않고 사전 값(CUST)으로 판별한다: 따라감(잠금 없음)
    await act(async () => slow.open());
    await waitFor(() => expect(storedTerms().map((x) => [x.ld, x.abbrT])).toEqual([[null, false]]));
    // 판별 뒤로는 새로 쓴 행과 같다 — 잠기지 않은 약어는 지금 표의 단어 조합을 따라간다(목업 compute 426 ~ 429, R4-02 고정 시험).
    // 사용자가 단어 탭에 약어 없이 써 둔 ‘고객’은 지금 구현의 분해(decomp)에서 ‘약어 미입력 · 작성 중’ 조각이라 조합이 ?가 된다(판별이 바꾼 값이 아니다)
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: '?', ld: null, abbrT: false }]));
    expect(cell('영문약어명').value).toBe('?');
    // 이름을 고치면 새 자동값
    type('용어명', '고객번호');
    await waitFor(() => expect(cell('영문약어명').value).toBe('?_NO'));
    // 단어 탭에서 그 단어의 약어를 채우면 따라간다 — 잠기지 않았다
    tab('word');
    type('영문약어명', 'CLNT');
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CLNT_NO', ld: null, abbrT: false }]));
  });
  it('[TPG6F04-R4-01][SC-11][BH-dict-grid-021][BH-dict-grid-083] 조회 전에 썼던 약어 없는 단어 행을 지우면 — 조회가 끝나도 값은 불러온 그대로(고친 행이 되지 않는다)', async () => {
    putBasket([term('t1', '고객', 'CUST')]);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word');
    type('단어명', '고객');
    await tick(300);
    expect(storedTerms()).toEqual(WAIT);
    type('단어명', '');
    await tick(300);
    expect(storedTerms()).toEqual(WAIT);
    await act(async () => slow.open());
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CUST', ld: null, abbrT: false }]));
    await tick(100);
    const B = stored();
    expect(B.rows.term.map((r) => rowSig(r) === B.base![r.bkey!])).toEqual([true]);
  });
  it('[TPG6F04-R4-01][SC-11][BH-dict-grid-021] 조회 전에 단어 탭에 같은 단어를 다른 약어로 써도 미정 그대로 — 조회가 끝나면 표의 단어 약어(사전 값보다 우선)와 견줘 잠근다', async () => {
    putBasket([term('t1', '고객', 'CUST')]);
    const slow = later();
    open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 1건을 표로 열었습니다');
    tab('word');
    type('단어명', '고객');
    type('영문약어명', 'CLIENT');
    await tick(500);
    expect(storedWords()).toEqual([['고객', 'CLIENT']]);
    // 조회가 끝나기 전에는 표의 단어를 알아도 판별하지 않는다
    expect(storedTerms()).toEqual(WAIT);
    await act(async () => slow.open());
    // 지금 구현의 값 우선순위: 표에 쓴 단어 약어(CLIENT) > 사전 약어(CUST) — 불러온 CUST ≠ CLIENT라 직접 넣은 값으로 보고 잠근다
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CUST', ld: null, abbrT: true }]));
    tab('term');
    expect(cell('영문약어명').value).toBe('CUST');
    // 잠긴 약어는 이름을 고쳐도 그대로
    type('용어명', '고객번호');
    await tick(600);
    expect(cell('영문약어명').value).toBe('CUST');
  });
  it('[TPG6F04-R4-01][SC-11][BH-dict-grid-021] 함께 불러온 단어(사전에 없음)로 된 용어 — 불러온 이름의 조각을 사전에서 찾은 뒤에 표의 단어 약어로 판별한다', async () => {
    putBasket([word('w1', '가', 'GA'), term('t1', '가번호', 'GA_NO'), term('t2', '가', 'MINE')]);
    const slow = later();
    const { asked } = open('/dict-grid?mode=basket&tab=term', { hold: slow.p });
    await screen.findByText('바구니 3건을 표로 열었습니다');
    await tick(500);
    // 표가 아는 단어(가)여도 불러온 이름의 조회 대상에서 빠지지 않는다 — 조회가 끝날 때까지 미정
    expect(asked).toEqual(expect.arrayContaining(['가', '가번', '번호', '번', '호']));
    expect(storedTerms().map((x) => [x.abbr, !!x.ld, x.abbrT])).toEqual([['GA_NO', true, false], ['MINE', true, false]]); // prettier-ignore
    await act(async () => slow.open());
    // 조회가 끝나면 표 단어(약어 있음) + 사전으로 판별: 조합과 같으면 따라감, 다르면 잠금
    await waitFor(() => expect(storedTerms().map((x) => [x.abbr, !!x.ld, x.abbrT])).toEqual([['GA_NO', false, false], ['MINE', false, true]])); // prettier-ignore
  });
});

describe('[TPG6F04-R4-02] 따라가는 용어 약어는 단어 약어를 따라 바뀐다(기각의 근거)', () => {
  it('[TPG6F04-R4-02][SC-11][BH-dict-grid-021] 목업 426 ~ 429 — 사용자가 단어 약어를 바꾸면 따라간다: 따라감으로 판별된 용어는 단어 탭에서 그 단어 약어를 바꾸면 함께 바뀐다', async () => {
    putBasket([term('t1', '고객', 'CUST')]);
    open('/dict-grid?mode=basket&tab=term');
    await screen.findByText('바구니 1건을 표로 열었습니다');
    // 판별이 끝났다 — 따라감. 판별만으로는 값이 바뀌지 않는다(규칙 4의 뜻)
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CUST', ld: null, abbrT: false }]));
    expect(cell('영문약어명').value).toBe('CUST');
    const B = stored();
    expect(B.rows.term.map((r) => rowSig(r) === B.base![r.bkey!])).toEqual([true]);
    // 사용자가 단어 탭에서 그 단어의 약어를 정한다 — 잠기지 않은 용어 약어는 매번 단어 조합으로 다시 쓴다(목업 compute)
    tab('word');
    type('단어명', '고객');
    type('영문약어명', 'CLIENT');
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CLIENT', ld: null, abbrT: false }]));
    tab('term');
    expect(cell('영문약어명').value).toBe('CLIENT');
    // 단어 약어를 다시 바꾸면 또 따라간다
    tab('word');
    type('영문약어명', 'CLNT');
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CLNT', ld: null, abbrT: false }]));
  });
});

describe('[TPG6F04-R4-01] 약어 잠금 판별 — 조회 대상은 표의 단어를 빼고, 자동값은 약어가 있는 표 단어 + 사전(단위)', () => {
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
  const KEYS = ['고객', '고', '객'];
  const DONE = new Set(KEYS);
  const BLANK = new Map([['고객', '']]);
  const SAME = new Map([['고객', 'CUST']]);
  const OTHER = new Map([['고객', 'CLIENT']]);
  const r = () => rowFromItem(term('t', '고객', 'CUST'))!;
  it('[TPG6F04-R4-01][BH-dict-grid-021] 불러온 이름의 조회 대상은 사전만으로 분해한 모르는 조각이다 — 표에 쓴 단어와 상관없다', () => {
    expect(ldKeys('고객', none)).toEqual(KEYS);
    expect(ldKeys('고객번호', { ...none, words: new Map([['고객', { abbr: 'CUST', ok: true }]]) })).toEqual(['번호', '번', '호']);
    expect(ldKeys('고객번호', full)).toEqual([]);
    expect(ldKeys('', none)).toEqual([]);
  });
  it('[TPG6F04-R4-01][BH-dict-grid-021] 조회가 끝나기 전에는 표에 그 단어가 있어도(약어 없이 · 약어와 함께) 미정이다', () => {
    for (const bw of [BLANK, SAME, OTHER]) {
      expect(ldStep(r(), bw, none, SEP, new Set())).toBe('wait');
      expect(ldStep(r(), bw, none, SEP, new Set(KEYS.slice(1)))).toBe('wait');
      // 미정인 동안에는 약어를 건드리지 않는다 — 이름을 바꿨어도
      expect(autoAbbr(r(), bw, none, SEP, new Set())).toBeNull();
      expect(autoAbbr({ ...r(), v: { ...r().v, name: '번호' }, an: '번호' }, bw, none, SEP, new Set())).toBeNull();
    }
  });
  it('[TPG6F04-R4-01][BH-dict-grid-021] 조회가 끝나면 약어 없는 단어 행은 아는 단어로 치지 않는다 — 사전 값으로 판별한다(‘?’와 견줘 잠그지 않는다)', () => {
    expect(ldStep(r(), BLANK, full, SEP, new Set())).toBe('auto');
    expect(ldStep(r(), BLANK, full, SEP, DONE)).toBe('auto');
    // 따라감이어도 이름이 불러온 그대로면 다시 쓰지 않는다
    expect(autoAbbr(r(), BLANK, full, SEP, DONE)).toBeNull();
    // 사전에도 없는 단어면 조합이 되지 않는다 — 불러온 약어는 직접 넣은 값: 잠금(표에 약어 없는 단어 행이 있든 없든 같다)
    expect(ldStep(r(), BLANK, none, SEP, DONE)).toBe('lock');
    expect(ldStep(r(), new Map(), none, SEP, DONE)).toBe('lock');
  });
  it('[TPG6F04-R4-01][BH-dict-grid-021] 조회가 끝나면 약어가 있는 표 단어는 사전 값보다 먼저 쓴다 — 같으면 따라감, 다르면 잠금', () => {
    expect(ldStep(r(), SAME, none, SEP, DONE)).toBe('auto');
    expect(ldStep(r(), SAME, full, SEP, DONE)).toBe('auto');
    expect(ldStep(r(), OTHER, full, SEP, DONE)).toBe('lock');
    expect(autoAbbr(r(), OTHER, full, SEP, DONE)).toBeNull();
    // 불러온 행이 아니면 판별할 것이 없다
    expect(ldStep({ rid: 'n', v: { name: '고객' } }, BLANK, full, SEP, DONE)).toBe('none');
  });
});
