// @vitest-environment jsdom
// T-P2-204 수정 3(재리뷰 2) — 제출 직전 비교 = 요청 본문 전체(R2-02) · 형식이 틀린 2xx 미리 검사 응답은 막음(R2-03)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { requestSig } from '../src/pages/dictionary/request/submit';
import { EMPTY_BASKET, basketStorageKey, readBasket, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const bk = () => readBasket(localStorage, 'tmod');
const names = () => bk().items.map((x) => x.name);
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
type Ans = { status: number; body?: unknown };
function later<T>() {
  let open!: (v: T) => void;
  const p = new Promise<T>((r) => (open = r));
  return { p, open };
}
const otherTab = (fn: (b: ReturnType<typeof bk>) => ReturnType<typeof bk>) =>
  act(() => {
    writeBasket(localStorage, 'tmod', fn(bk()), new Date());
    window.dispatchEvent(new StorageEvent('storage', { key: basketStorageKey('tmod') }));
  });
const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
const domChg = (chg: BasketRow['chg']): BasketRow => ({ key: 'd', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '코드C1', chg });

function panel(items: BasketRow[], opts: { me?: () => Ans | Promise<Ans> } = {}) {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason: '사유' }, new Date());
  const f = fakeRequest((url) =>
    new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? (opts.me ? opts.me() : { status: 200, body: meOf('tmod') }) : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } },
  );
  renderPanel('tmod', f.responder, rulesCheckPort(null));
  return f;
}
const READ_FAIL = '검사 결과를 읽지 못했습니다 — 다시 시도하세요';

describe('[R2-02] 제출 직전 비교 = 요청 본문 전체', () => {
  it('서명은 정렬된 본문 JSON — 칸 순서와 상관없고, 도메인 변경의 허용 값 · 물리 타입이 바뀌면 달라진다', () => {
    const a = requestSig({ ...EMPTY_BASKET, items: [domChg({ '허용 값': ['A', 'A,B'], '물리 타입': ['C', 'V'] })], reason: '사유' });
    expect(requestSig({ ...EMPTY_BASKET, items: [domChg({ '물리 타입': ['C', 'V'], '허용 값': ['A', 'A,B'] })], reason: '사유' })).toBe(a);
    expect(requestSig({ ...EMPTY_BASKET, items: [domChg({ '허용 값': ['A', 'X'], '물리 타입': ['C', 'V'] })], reason: '사유' })).not.toBe(a);
    expect(requestSig({ ...EMPTY_BASKET, items: [domChg({ '허용 값': ['A', 'A,B'], '물리 타입': ['C', 'N'] })], reason: '사유' })).not.toBe(a);
    expect(requestSig({ ...EMPTY_BASKET, items: [domChg({ '허용 값': ['A', 'A,B'], '물리 타입': ['C', 'V'] })], reason: '다른 사유' })).not.toBe(a);
  });
  it('[TP2204-02][BH-dictionary-195] 검사 대기 중 도메인 변경 행의 허용 값이 바뀌면 그 누름은 올리지 않는다', async () => {
    const f = panel([domChg({ '허용 값': ['A', 'A,B'] })]);
    const wait = later<Ans>();
    f.check = () => wait.p;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
    await otherTab((b) => ({ ...b, items: b.items.map((x) => ({ ...x, chg: { '허용 값': ['A', 'A,B,C'] } })) }));
    await act(async () => wait.open({ status: 501, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
  });
  it('[TP2204-02][BH-dictionary-195] 사용자 확인 대기 중 물리 타입이 바뀌면 올리지 않고, 다시 누르면 바뀐 값으로 올린다', async () => {
    const me = later<Ans>();
    let first = true;
    const f = panel([domChg({ '물리 타입': ['C', 'V'] })], { me: () => (first ? ((first = false), me.p) : { status: 200, body: meOf('tmod') }) });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.checks.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    await otherTab((b) => ({ ...b, items: b.items.map((x) => ({ ...x, chg: { '물리 타입': ['C', 'N'] } })) }));
    await act(async () => me.open({ status: 200, body: meOf('tmod') }));
    await new Promise((r) => setTimeout(r, 50));
    expect(f.sent).toHaveLength(0);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.sent[0]!.body.items[0]!.after).toEqual({ dataType: 'N', length: null, scale: null }); // 204b: 물리 타입은 dataType · length · scale로 나눠 보낸다(괄호 없음 = 길이 없음)
  });
});

describe('[R2-03] 형식이 틀린 2xx 미리 검사 응답', () => {
  for (const [label, body] of [
    ['results 없음', {}],
    ['results가 배열이 아님', { results: 'x' }],
    ['결과 항목에 problems 없음', { results: [{ key: 'a' }] }],
    ['본문 없음', null],
  ] as const) {
    it(`[TP2204-04] 제출 — ${label}이면 막고 ‘${READ_FAIL}’`, async () => {
      writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
      const d = fakeDict(fakeAuth(meOf('tmod')), [], []);
      const f = fakeRequest(d.responder as Responder);
      f.check = () => ({ status: 200, body });
      renderApp('/dictionary?basket=1', f.responder);
      await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
      fireEvent.click($('#rq-go')!);
      await waitFor(() => expect(toastText()).toContain(READ_FAIL));
      await new Promise((r) => setTimeout(r, 30));
      expect(f.sent).toHaveLength(0);
    });
  }
  it('[TP2204-04] 담기 — 형식이 틀린 2xx면 담지 않는다', async () => {
    const d = fakeDict(fakeAuth(meOf('tmod')), [], []);
    const r = fakeRequest(d.responder as Responder);
    r.check = () => ({ status: 200, body: { results: null } });
    renderApp('/dictionary?req=word', r.responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.change($('#wd-name')!, { target: { value: '에이' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'AA' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(toastText()).toContain(READ_FAIL));
    expect(names()).toEqual([]);
  });
  it.each([
    ['503', () => ({ status: 503, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } })],
    ['501', () => ({ status: 501, body: { code: 'SERVER_INTERNAL', message: 'x. y. z' } })],
    ['네트워크 오류', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('[TP2204-04][TP3054-02] 제출 때 사전 검사가 %s면 올리지 않고 바구니 · 사유를 그대로 둔다 — 다시 누르면 검사부터', async (_n, fail) => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [word('a', '에이')], reason: '사유' }, new Date());
    const f = fakeRequest(fakeDict(fakeAuth(meOf('tmod')), [], []).responder as Responder);
    f.check = fail as NonNullable<typeof f.check>;
    renderApp('/dictionary?basket=1', f.responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(toastText()).toContain('신청하지 않았습니다 — 사전 검사를 하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요'));
    expect(f.sent).toHaveLength(0);
    const n = f.checks.length;
    expect(($('#rq-why') as HTMLTextAreaElement).value).not.toBe('');
    expect(document.querySelectorAll('#q-body tr[data-key]')).toHaveLength(1);
    f.check = undefined;
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.checks.length).toBeGreaterThan(n);
  });
});
