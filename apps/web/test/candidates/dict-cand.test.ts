// @vitest-environment jsdom
// /dictionary?cand= — 후보 큐에서 전환해 여는 바구니 패널(BH-dictionary-200 · T-P3-203)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { cand, candServer } from './server';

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
