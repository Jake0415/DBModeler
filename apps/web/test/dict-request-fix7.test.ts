// @vitest-environment jsdom
// T-P2-G6F03 수정 4 — 재리뷰 3 TPG6F03-R3-01(줄 [고치기] 응답이 계정을 확인하지 않음) · R3-04(계정 전환 시험의 빈 곳).
// 계정 전환은 applyIdentity를 직접 부르지 않는다 — 서버의 나(/auth/me)를 바꾸고 다시 묻게 해, 새 계정이 실제로 표시된 뒤 앞 계정의 늦은 응답을 보낸다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictCheckRequest, DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { QueryClient } from '@tanstack/react-query';
import { applyIdentity, ME_QUERY_KEY } from '../src/session/sessionIdentity';
import { lateGuard } from '../src/pages/dictionary/request/late';
import { openForAccount } from '../src/pages/dictionary/request/RequestPanel';
import { readBasket, writeBasket, EMPTY_BASKET, type BasketRow } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => localStorage.clear());

const rel0 = { items: [], total: 0 };
const termRef = { id: 'T-1', kind: 'term' as const, name: '고객번호', abbr: 'CUST_NO' };
const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', domainName: '번호V20', ver: 3 }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 }),
  searchItem({ id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1 }),
];
const wordDetail = (terms: { items: Array<typeof termRef>; total: number }): DictItemDetail =>
  detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, relations: { words: rel0, terms, domain: null, codes: rel0 } });

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const type = (id: string, v: string) => fireEvent.change($(`#${id}`)!, { target: { value: v } });
const ok = (body: DictCheckRequest) => ({ status: 200, body: { policyVer: 3, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: [] })) } });
const settle = () => new Promise((r) => setTimeout(r, 80));
/** 화면의 모든 입력 칸 값 */
const formValues = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#pn-request input, #pn-request textarea')].map((x) => x.value);

/** 가짜 서버 — slow 경로의 첫 요청은 release()까지 답하지 않는다(앞 계정이 보낸 요청) */
function server(slow: string, details: DictItemDetail[]) {
  const auth = fakeAuth(meOf('tmod'));
  const d = fakeDict({ responder: auth.responder }, ITEMS, details);
  const r = fakeRequest(d.responder);
  let release: () => void = () => {};
  const gate = new Promise<void>((res) => (release = res));
  let asks = 0;
  const responder: Responder = async (url, init) => {
    if (new URL(url, 'http://x').pathname === slow) {
      asks++;
      if (asks === 1) await gate;
    }
    return r.responder(url, init);
  };
  return { auth, d, r, responder, release: () => release(), asks: () => asks };
}

/**
 * 같은 주소에서 다른 계정으로 — 다른 탭에서 로그인해 세션이 바뀐 뒤 나(/auth/me)를 다시 물은 경우(D-056).
 * 새 계정이 실제로 표시될 때까지 기다린다: 사용자 메뉴 이름 · 신청 패널은 그대로(새 계정도 dict.request) · 새 계정의 바구니(비어 있음).
 */
async function switchAccount(view: ReturnType<typeof renderApp>, s: ReturnType<typeof server>, to: string) {
  s.auth.state.me = meOf(to);
  await act(() => view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
  await waitFor(() => expect($(`[aria-label="사용자 메뉴 · ${meOf(to).name}"]`)).not.toBeNull());
  expect($('#pn-request')).not.toBeNull();
  await waitFor(() => expect(qRows()).toHaveLength(0));
}

describe('[TPG6F03-R3-01] lateGuard — 늦은 응답을 버리는 조건 한 곳(살아 있음 + 계정 epoch + 폼 서명)', () => {
  /** 계정 정체를 실제로 바꾼다(직전 나 = tmod → tda) */
  const changeIdentity = () => {
    const qc = new QueryClient();
    qc.setQueryData(ME_QUERY_KEY, meOf('tmod'));
    expect(applyIdentity(qc, meOf('tda'))).toBe(true);
  };
  it('[TPG6F03-R3-01][BH-dictionary-180] 요청 때와 같으면 true — 패널이 사라지면 false', () => {
    const alive = { current: true };
    const fresh = lateGuard(alive);
    expect(fresh()).toBe(true);
    alive.current = false;
    expect(fresh()).toBe(false);
  });
  it('[TPG6F03-R3-01][BH-dictionary-180] 계정 정체가 바뀌면 false — 서명을 주지 않은 길(줄 고치기)도, 바뀐 뒤 새로 잡은 것은 true', () => {
    const alive = { current: true };
    const fresh = lateGuard(alive);
    const withSig = lateGuard(alive, () => 'a');
    changeIdentity();
    expect(fresh()).toBe(false);
    expect(withSig()).toBe(false);
    expect(lateGuard(alive)()).toBe(true);
  });
  it('[TPG6F03-R3-01][BH-dictionary-114] 폼 서명이 요청 때와 다르면 false — 같은 값으로 돌아오면 true', () => {
    let sig = 'a';
    const fresh = lateGuard({ current: true }, () => sig);
    expect(fresh()).toBe(true);
    sig = 'b';
    expect(fresh()).toBe(false);
    sig = 'a';
    expect(fresh()).toBe(true);
  });
});

describe('[TPG6F03-R3-01] 계정이 바뀐 뒤 도착한 앞 계정의 응답은 버린다(D-056) — 줄 고치기 · 변경 반영 · 새 항목 담기', () => {
  const OLD = '앞 계정의 미신청 값';
  const chgRow: BasketRow = { key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['고객을 구별하는 번호', OLD] } };

  it('[TPG6F03-R3-01][BH-dictionary-180] 줄 [고치기] — 새 계정이 표시된 뒤 온 상세 응답은 폼에 채우지 않고 새 계정 바구니에 아무것도 쓰지 않는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [chgRow] }, new Date());
    const s = server('/api/v1/dictionary/word/W-1', [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail(rel0)]);
    const view = renderApp('/dictionary?basket=1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '고객 고치기' }));
    await waitFor(() => expect(s.asks()).toBe(1));
    await switchAccount(view, s, 'tda');
    s.release();
    await settle();
    // 앞 계정의 변경 폼이 열리지 않는다 — 앞 계정이 담아 둔 값이 새 계정의 화면 어디에도 없다
    expect($('#chg-body')).toBeNull();
    expect($('#cf-ok')).toBeNull();
    expect(formValues()).not.toContain(OLD);
    expect(document.body.textContent).not.toContain(OLD);
    // 새 계정 바구니는 비어 있고, 앞 계정 바구니는 그대로
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(qRows()).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toEqual([chgRow]);
    expect(toastText()).not.toContain('불러오지 못했습니다');
  });

  it('[TPG6F03-R3-01][BH-dictionary-180] 줄 [고치기] — 계정이 그대로면 늦은 응답도 폼에 채운다(버리는 조건은 계정 · 패널뿐)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [chgRow] }, new Date());
    const s = server('/api/v1/dictionary/word/W-1', [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail(rel0)]);
    renderApp('/dictionary?basket=1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '고객 고치기' }));
    await waitFor(() => expect(s.asks()).toBe(1));
    s.release();
    await waitFor(() => expect($<HTMLTextAreaElement>('#chg-body textarea')?.value).toBe(OLD));
  });

  it('[TPG6F03-R3-01][BH-dictionary-114] 변경 반영 — 새 계정이 표시된 뒤 온 버전 조회 응답은 어느 계정 바구니에도 담지 않고, 반영 잠금이 남지 않는다', async () => {
    const s = server('/api/v1/dictionary/term/T-1', [detailOf('term', { id: 'T-1', ver: 7 }), wordDetail({ items: [termRef], total: 1 }), detailOf('word', { id: 'W-2', name: '번호', abbr: 'NO', ver: 1 })]);
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(screen.getByLabelText('영문약어명', { selector: '#chg-body *' }), { target: { value: 'CSTM' } });
    fireEvent.click($('#cf-ok')!);
    await waitFor(() => expect(s.asks()).toBe(1));
    await switchAccount(view, s, 'tda');
    s.release();
    await settle();
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(qRows()).toHaveLength(0);
    expect(toastText()).not.toContain('반영했습니다');
    expect(toastText()).not.toContain('확인하지 못해');
    // 앞 계정이 연 변경 폼은 새 계정 화면에 남지 않는다(수정 4 덧붙임) — 다시 누를 단추가 없어 요청도 더 나가지 않는다
    expect($('#cf-ok')).toBeNull();
    expect(s.asks()).toBe(1);
  });

  it('[TPG6F03-R3-01][BH-dictionary-132] 새 항목 담기 — 새 계정이 표시된 뒤 온 서버 검사 응답은 어느 계정 바구니에도 담지 않고, 담기 잠금이 남지 않는다', async () => {
    const s = server('/none', [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail(rel0)]);
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    let body: DictCheckRequest | null = null;
    s.r.check = (b) => {
      body = b;
      return new Promise((res) => {
        release = res;
      });
    };
    const view = renderApp('/dictionary?basket=1', s.responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('[data-rq="word"].chip')!);
    type('wd-name', '제출');
    type('wd-abbr', 'SBMT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(s.r.checks.length).toBe(1));
    await switchAccount(view, s, 'tda');
    release(ok(body!));
    await settle();
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(qRows()).toHaveLength(0);
    expect(toastText()).not.toContain('바구니에 담았습니다');
    // 앞 계정이 쓰던 새 항목 폼 값은 새 계정 화면에 남지 않는다(수정 4 덧붙임)
    expect(formValues()).not.toContain('제출');
    expect(formValues()).not.toContain('SBMT');
    // 담기 잠금이 남지 않는다 — 새 계정이 자기 값을 넣고 누르면 새 검사 요청이 나가고 새 계정 바구니에만 담긴다
    s.r.check = ok;
    fireEvent.click($('[data-rq="word"].chip')!);
    type('wd-name', '접수');
    type('wd-abbr', 'RCPT');
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(readBasket(localStorage, 'tda').items.map((x) => x.name)).toEqual(['접수']));
    expect(s.r.checks.length).toBe(2);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
  });
});

describe('[TPG6F03-R3-01] 계정이 바뀌면 앞 계정이 열어 둔 폼 상태를 쓰지 않는다(D-056) — 패널을 새로 만든다', () => {
  const OLD = '앞 계정의 미신청 값';
  const chgRow: BasketRow = { key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['고객을 구별하는 번호', OLD] } };
  const details = () => [detailOf('term', { id: 'T-1', ver: 3 }), wordDetail(rel0)];
  const abbrBox = () => screen.getByLabelText('영문약어명', { selector: '#chg-body *' }) as HTMLInputElement;
  /** 앞 계정의 값이 입력 칸 · 화면 글 어디에도 없다 */
  const nowhere = (...vals: string[]) => {
    for (const v of vals) {
      expect(formValues()).not.toContain(v);
      expect(document.body.textContent).not.toContain(v);
    }
  };
  /** 변경 폼이 닫혀 있다 */
  const chgClosed = () => {
    expect($('#chg-body')).toBeNull();
    expect($('#cf-ok')).toBeNull();
  };
  /** 같은 계정으로 나(/auth/me)를 다시 확인 — 정체가 그대로라 아무것도 바뀌지 않아야 한다 */
  async function recheckSame(view: ReturnType<typeof renderApp>, s: ReturnType<typeof server>) {
    const meAsks = () => s.auth.sent.filter((x) => x.url.endsWith('/api/v1/auth/me')).length;
    const before = meAsks();
    await act(() => view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
    await waitFor(() => expect(meAsks()).toBeGreaterThan(before));
    await settle();
  }

  it('[TPG6F03-R3-01][BH-dictionary-105] 상세 [변경 담기]로 연 변경 폼 — 새 계정이 표시되면 닫혀 있고 앞 계정이 넣은 값이 어디에도 없다', async () => {
    const s = server('/none', details());
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(abbrBox(), { target: { value: 'CSTM' } });
    await switchAccount(view, s, 'tda');
    await settle();
    chgClosed();
    nowhere('CSTM');
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    // 신청 패널은 그대로 열려 있다(닫힘 · 열림은 바꾸지 않는다)
    expect($('#pn-request')).not.toBeNull();
  });

  it('[TPG6F03-R3-01][BH-dictionary-180] 바구니 줄 [고치기]로 연 변경 폼 — 새 계정이 표시되면 닫혀 있고 앞 계정의 변경값이 어디에도 없다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [chgRow] }, new Date());
    const s = server('/none', details());
    const view = renderApp('/dictionary?basket=1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '고객 고치기' }));
    await waitFor(() => expect($<HTMLTextAreaElement>('#chg-body textarea')?.value).toBe(OLD));
    await switchAccount(view, s, 'tda');
    await settle();
    chgClosed();
    nowhere(OLD);
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toEqual([chgRow]);
  });

  it('[TPG6F03-R3-01][BH-dictionary-132] 새 항목 폼 — 새 계정이 표시되면 앞 계정이 쓰던 값이 비워져 있고, 새 계정이 눌러도 담기지 않는다', async () => {
    const s = server('/none', details());
    s.r.check = ok;
    const view = renderApp('/dictionary?basket=1', s.responder);
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    fireEvent.click($('[data-rq="word"].chip')!);
    type('wd-name', '제출');
    type('wd-abbr', 'SBMT');
    fireEvent.change($('#wd-desc')!, { target: { value: '앞 계정이 쓰던 설명' } });
    await switchAccount(view, s, 'tda');
    await settle();
    nowhere('제출', 'SBMT', '앞 계정이 쓰던 설명');
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('');
    expect($<HTMLInputElement>('#wd-abbr')!.value).toBe('');
    // 새 계정이 그대로 [바구니에 담기]를 눌러도 앞 계정의 값이 담기지 않는다
    fireEvent.click($('#add-word')!);
    await settle();
    expect(s.r.checks).toHaveLength(0);
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
  });

  it('[TPG6F03-R3-01][BH-dictionary-105] 계정이 그대로면(같은 계정으로 다시 확인) 변경 폼 · 새 항목 폼의 값이 남는다', async () => {
    const s = server('/none', details());
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    fireEvent.change(abbrBox(), { target: { value: 'CSTM' } });
    await recheckSame(view, s);
    expect(abbrBox().value).toBe('CSTM');
    // 변경 폼을 닫고 새 항목 폼에 쓴 값도 그대로
    fireEvent.click($('#cf-cancel')!);
    fireEvent.click($('[data-rq="word"].chip')!);
    type('wd-name', '제출');
    await recheckSame(view, s);
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('제출');
  });
});

describe('[TPG6F03-R3-01] openForAccount — 여는 값에서 그것을 연 계정의 것을 뺀다', () => {
  const d = wordDetail(rel0);
  const redo = { id: 'REQ-2026-0001', stepName: '반려', why: '앞 계정이 받은 의견' };
  // 수정 5(TPG6F03-R4-01): 소유자는 여는 값에 적힌 만든 계정(by) — 지금 계정 id를 넘겨 판정한다(소유 여부를 직접 넘기지 않는다)
  const by = 'tmod';
  it('[TPG6F03-R3-01][BH-dictionary-105] 연 계정이면 그대로 — 변경 대상 · 복사 값 · 검색어 · 다시 신청 띠', () => {
    for (const o of [{ kind: 'word' as const, chg: d, nonce: 1, by }, { kind: 'word' as const, copy: d, nonce: 2, by }, { kind: 'term' as const, name: '고객명', nonce: 3, by }, { kind: 'term' as const, redo, nonce: 4, by }]) expect(openForAccount(o, 'tmod')).toBe(o);
  });
  it('[TPG6F03-R3-01][BH-dictionary-105] 다른 계정이면 변경 대상 · 복사 값 · 검색어 · 다시 신청 띠를 뺀 빈 열기(같은 nonce)', () => {
    for (const o of [{ kind: 'word' as const, chg: d, nonce: 1, by }, { kind: 'word' as const, copy: d, nonce: 2, by }, { kind: 'term' as const, name: '고객명', nonce: 3, by }, { kind: 'term' as const, redo, nonce: 4, by }]) expect(openForAccount(o, 'tda')).toEqual({ kind: 'term', nonce: o.nonce, by });
  });
  it('[TPG6F03-R3-01][BH-dictionary-192] 주소가 정한 열기(폼 종류 · 바구니 먼저 보기)는 다른 계정에도 그대로', () => {
    const byReq = { kind: 'domain' as const, nonce: 5, by };
    const byBasket = { kind: 'term' as const, first: true, nonce: 6, by };
    expect(openForAccount(byReq, 'tda')).toBe(byReq);
    expect(openForAccount(byBasket, 'tda')).toBe(byBasket);
  });
});
