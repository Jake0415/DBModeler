// @vitest-environment jsdom
// T-P6-G6B2 · F-720(G6F04 재리뷰 5 R5-01 — 수정 5의 회귀): 표 단어 약어 분해의 조각 조회가 실패해도 잠그지 않는다.
//  표 단어 `고객번/CLNT`와 용어 `고객번호/CLNT_HO`를 함께 불러온 뒤 `호` 조회만 실패하면 — 표 단어를 뺀 분해(고객 + 번호)는 조회가 끝났지만,
//  견주는 자동값(표 단어를 넣은 분해 고객번 + 호)은 `CLNT_?`다. 그 조각(호)의 조회가 성공으로 끝날 때까지 미정이어야 하고, 성공하면 따라감(잠금 없음).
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
import { autoAbbr, ldStep, rowFromItem, WORD_RETRY_MS, type GridState, type Lookup } from '../src/pages/dict-grid/grid';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const term = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'term', op: 'add', name, abbr, dom: '번호V20' });
const word = (key: string, name: string, abbr: string): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });

describe('[F-720] 약어 잠금 판별 — 견주는 자동값(표 단어를 넣은 분해)의 조각도 조회가 끝나야 판별한다(단위)', () => {
  const POL = defaultCheckPolicy();
  const SEP = POL.naming.sep;
  const base = { pol: POL, wordCls: new Map(), fmtWords: new Set<string>(), domains: [], domUse: new Map(), basket: [], scopes: [] };
  const dict = (more: Array<[string, { abbr: string; ok: boolean }]> = []): Lookup => ({
    ...base,
    words: new Map([['고객', { abbr: 'CUST', ok: true }], ['번호', { abbr: 'NO', ok: true }], ...more]),
  });
  const BW = new Map([['고객번', 'CLNT']]);
  const r = () => rowFromItem(term('t', '고객번호', `CLNT${SEP}HO`))!;
  const ALL = ['고객', '고', '객번', '객', '번호', '번', '호'];
  it('[F-720][BH-dict-grid-021] 표 단어를 넣은 분해의 조각(호) 조회가 실패했으면 미정(wait) — 잠그지도 약어를 건드리지도 않는다', () => {
    const looked = new Set(ALL.filter((x) => x !== '호'));
    expect(ldStep(r(), BW, dict(), SEP, looked)).toBe('wait');
    expect(autoAbbr(r(), BW, dict(), SEP, looked)).toBeNull();
  });
  it('[F-720][BH-dict-grid-021] 그 조각 조회가 뒤에 성공하면 불러온 약어(CLNT_HO) = 단어 조합이라 따라감(auto)', () => {
    expect(ldStep(r(), BW, dict([['호', { abbr: 'HO', ok: true }]]), SEP, new Set(ALL))).toBe('auto');
    // 사전에도 없는 조각이면(조회는 끝났다) 조합이 되지 않는다 — 불러온 약어는 직접 넣은 값: 잠금
    expect(ldStep(r(), BW, dict(), SEP, new Set(ALL))).toBe('lock');
  });
});

describe('[F-720] 표 단어 약어 분해 조각 조회가 실패했다가 성공하면 잠금이 남지 않는다(화면)', () => {
  const ITEMS: DictSearchItem[] = [
    searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
    searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
    searchItem({ id: 'W-3', kind: 'word', name: '호', abbr: 'HO', ver: 1 }),
  ];
  const DETAILS: DictItemDetail[] = [
    detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 }),
    detailOf('word', { id: 'W-2', ver: 1 }),
    detailOf('word', { id: 'W-3', name: '호', abbr: 'HO', ver: 1 }),
  ];
  const SEARCH = '/api/v1/dictionary/search';
  const tick = (ms: number) => act(() => new Promise<void>((res) => setTimeout(res, ms)));
  const stored = () => (JSON.parse(localStorage.getItem('neodb-grid-tmod')!) as GridState).bk!;
  const storedTerms = () => stored().rows.term.map((x) => ({ abbr: x.v.abbr, ld: !!x.ld, abbrT: x.abbrT ?? false }));
  it('[F-720][SC-11][BH-dict-grid-021] `호` 조회만 실패 — 미정 그대로(잠그지 않음), 다시 물어 성공하면 따라감으로 판별하고 잠금이 없다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('w1', '고객번', 'CLNT'), term('t1', '고객번호', 'CLNT_HO')] }, new Date());
    let failHo = true;
    const asked: string[] = [];
    const d = fakeDict(fakeAuth(meOf('tmod')), ITEMS, DETAILS);
    const rq = fakeRequest(d.responder);
    rq.check = (b) => ({ status: 200, body: { results: b.items.map((it) => ({ key: it.key, problems: [] })) } });
    const wrapped: Responder = async (url, init) => {
      const u = new URL(url, 'http://x');
      const q = u.searchParams.get('q') ?? '';
      const wordSearch = u.pathname === SEARCH && u.searchParams.get('kind') === 'word';
      if (wordSearch) asked.push(q);
      if (wordSearch && q === '호' && failHo) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      return rq.responder(url, init);
    };
    renderApp('/dict-grid?mode=basket&tab=term', wrapped);
    await screen.findByText('바구니 2건을 표로 열었습니다');
    await waitFor(() => expect(asked).toContain('호'));
    await waitFor(() => expect(asked).toEqual(expect.arrayContaining(['고객', '번호'])));
    await tick(200);
    // 호 조회만 실패 — 표 단어를 뺀 분해(고객 + 번호)는 끝났어도 견주는 자동값의 조각(호)이 남아 미정: 잠그지 않는다
    expect(storedTerms()).toEqual([{ abbr: 'CLNT_HO', ld: true, abbrT: false }]);
    // 재시도 간격이 지난 뒤 다음 입력에서 다시 묻고, 이번엔 성공한다
    failHo = false;
    await tick(WORD_RETRY_MS + 50);
    fireEvent.change(screen.getByLabelText<HTMLInputElement>('설명 1행'), { target: { value: 'a' } });
    // 조회가 끝나면 불러온 약어(CLNT_HO) = 단어 조합(고객번 + 호) — 따라감: 잠금이 남지 않는다(값은 불러온 그대로)
    await waitFor(() => expect(storedTerms()).toEqual([{ abbr: 'CLNT_HO', ld: false, abbrT: false }]));
  });
});
