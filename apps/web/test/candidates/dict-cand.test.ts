// @vitest-environment jsdom
// /dictionary?cand= — 후보 큐에서 전환해 여는 바구니 패널(BH-dictionary-200 · T-P3-203)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeDict } from '../dictServer';
import { fakeRequest } from '../dictRequestServer';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { cand, candServer } from './server';

configure({ asyncUtilTimeout: 4000 });
beforeEach(() => localStorage.clear());
afterEach(cleanup);
const $ = (s: string) => document.querySelector(s) as HTMLInputElement;
const open = (id: string, who = 'tda', fail?: { status: number; body: unknown }) => {
  const s = candServer(meOf(who), [cand({ id: 'w', abbr: 'RCP', placeCount: 4 }), cand({ id: 't', kind: 'term', name: '납기일자' }), cand({ id: 'x', state: 'rejected' })]);
  if (fail) s.st.getFail.push(fail);
  renderApp(`/dictionary?cand=${id}`, s.responder);
};

describe('[BH-dictionary-200] ?cand=', () => {
  it('단어 후보 — 단어 폼 · 띠 · 사유 기본값', async () => {
    open('w');
    await waitFor(() => expect($('#wd-name')?.value).toBe('수령자'));
    expect($('#wd-abbr').value).toBe('RCP');
    expect($('#cand-band').textContent).toBe('후보 ‘수령자’를 단어 신청으로 전환 — 발생 위치 4곳. 값을 확인하고 [바구니에 담기] 후 신청하면 후보가 이 신청에 연결됩니다.');
    expect($('#rq-why').value).toBe('후보 큐 4곳 발생 — 수령자');
  });
  it('용어 후보 · 모델러 — 용어 폼, 연결 안내 없음', async () => {
    open('t', 'tmod');
    await waitFor(() => expect($('#tm-name')?.value).toBe('납기일자'));
    expect($('#cand-band').textContent).not.toContain('연결');
  });
  it('이미 쓴 신청 사유는 덮지 않는다', async () => {
    localStorage.setItem('neodb-basket-tda', JSON.stringify({ items: [], reason: '쓰던 사유', dupWhy: '', at: '' }));
    open('w');
    await waitFor(() => expect($('#wd-name')?.value).toBe('수령자'));
    expect(JSON.parse(localStorage.getItem('neodb-basket-tda')!)).toMatchObject({ reason: '쓰던 사유' });
  });
  // 신청 본문의 candLinks — 실제 화면에서 제출해 보낸 본문을 본다
  const submitPage = async (who: string) => {
    const s = candServer(meOf(who), [cand({ id: 'w', abbr: 'RCP', placeCount: 4 }), cand({ id: 'w2', name: '납기', abbr: 'DLV' })]);
    const r = fakeRequest(fakeDict({ responder: s.responder, me: meOf(who) }).responder);
    const view = renderApp('/dictionary?cand=w', r.responder);
    await waitFor(() => expect($('#wd-name')?.value).toBe('수령자'));
    return { s, r, view };
  };
  const add = async (n: number) => {
    fireEvent.click($('#add-word'));
    await waitFor(() => expect(document.querySelectorAll('#q-body tr[data-key]')).toHaveLength(n));
  };
  const go = () => fireEvent.click($('#rq-go'));
  it('모델러의 제출에는 candLinks가 없다', async () => {
    const { r } = await submitPage('tmod');
    await add(1);
    go();
    await waitFor(() => expect(r.sent).toHaveLength(1));
    expect(r.sent[0]!.body.items).toMatchObject([{ name: '수령자' }]);
    expect(r.sent[0]!.body).not.toHaveProperty('candLinks');
  });
  it('DA — 이름 그대로면 연결하고, 이름을 바꾸면 candLinks가 없다', async () => {
    const a = await submitPage('tda');
    await add(1);
    go();
    await waitFor(() => expect(a.r.sent).toHaveLength(1));
    expect(a.r.sent[0]!.body.candLinks).toEqual([{ candId: 'w', itemKey: a.r.sent[0]!.body.items[0]!.key }]);
    cleanup();
    localStorage.clear();
    const b = await submitPage('tda');
    fireEvent.change($('#wd-name'), { target: { value: '수취인' } });
    await add(1);
    go();
    await waitFor(() => expect(b.r.sent).toHaveLength(1));
    expect(b.r.sent[0]!.body.items).toMatchObject([{ name: '수취인' }]);
    expect(b.r.sent[0]!.body).not.toHaveProperty('candLinks');
  });
  it('연결 409 — 거절된 후보의 연결만 빼고 다시 신청한다', async () => {
    const a = await submitPage('tda');
    await add(1);
    const first = JSON.parse(localStorage.getItem('neodb-basket-tda')!) as { items: Array<Record<string, unknown>> };
    cleanup();
    localStorage.setItem('neodb-basket-tda', JSON.stringify({ ...first, items: [...first.items, { ...first.items[0], key: 'k-2', name: '납기', abbr: 'DLV', cand: { id: 'w2', name: '납기', kind: 'word' } }] }));
    const r = fakeRequest(fakeDict({ responder: a.s.responder, me: meOf('tda') }).responder);
    r.queue.push({ status: 409, body: { code: 'CONFLICT_STATE', message: 'm', detail: { reason: 'cand', candId: 'w' } } });
    renderApp('/dictionary?basket=1', r.responder);
    await waitFor(() => expect(document.querySelectorAll('#q-body tr[data-key]')).toHaveLength(2));
    go();
    expect(await screen.findByText(/후보가 그사이 처리돼 연결할 수 없습니다/)).toBeTruthy();
    expect(r.sent[0]!.body.candLinks!.map((x) => x.candId)).toEqual(['w', 'w2']);
    await waitFor(() => expect($('#rq-go').getAttribute('aria-disabled')).toBeNull());
    go();
    await waitFor(() => expect(r.sent).toHaveLength(2));
    expect(r.sent[1]!.body.candLinks).toEqual([{ candId: 'w2', itemKey: 'k-2' }]);
    expect(r.sent[1]!.body.items).toEqual(r.sent[0]!.body.items);
    expect(r.sent[1]!.key).not.toBe(r.sent[0]!.key);
  });
  it('후보 연결이 100건을 넘으면 신청을 막고 나누라고 알린다', async () => {
    const r = fakeRequest(fakeDict({ responder: candServer(meOf('tda'), []).responder, me: meOf('tda') }).responder);
    localStorage.setItem('neodb-basket-tda', JSON.stringify({ items: Array.from({ length: 101 }, (_, i) => ({ key: `k${i}`, kind: 'word', op: 'add', name: `말${i}`, abbr: `A${i}`, cand: { id: `c${i}`, name: `말${i}`, kind: 'word' } })), reason: '사유', dupWhy: '', at: '' }));
    renderApp('/dictionary?basket=1', r.responder);
    await waitFor(() => expect($('#rq-go')?.title).toBe('후보 연결은 한 번에 100건까지입니다(지금 101건) — 바구니를 나눠 신청하세요'));
    expect($('#rq-go').getAttribute('aria-disabled')).toBe('true');
    go();
    expect(r.sent).toHaveLength(0);
  });
  it('처리된 후보 · 없는 후보 · 읽기 실패 — 열지 않고 알린다', async () => {
    open('x');
    expect(await screen.findByText('후보 ‘수령자’ — 이미 처리됐습니다(반려)')).toBeTruthy();
    cleanup();
    open('zz');
    expect(await screen.findByText('후보를 찾을 수 없습니다')).toBeTruthy();
    cleanup();
    open('w', 'tda', { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } });
    expect(await screen.findByText(/^후보를 불러오지 못했습니다/)).toBeTruthy();
    expect($('#cand-band')).toBeNull();
  });
});
