// @vitest-environment jsdom
// T-P3-G6F5 수정 5 — G6F5-R4-01: 바구니 [고치기]로 용어 행을 불러오면 분석은 새로 하되, 행에서 불러온 도메인을 지킨다
// (목업 dictionary.html 674줄 `analyse(); if (it.dom) setTmDom(it.dom)` — 분석이 끝나도 추천값 domGuess로 덮지 않는다).
// 사용자가 이름을 직접 바꾸면 추천은 그대로(목업 656줄 입력 → analyse → setTmDom(domGuess)).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import type { CheckDictEntry } from '@neodb/domain';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { meOf } from './fixtures';
import { fakeRequest } from './dictRequestServer';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const DICT: CheckDictEntry[] = [
  { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active' },
  { id: 'W-2', kind: 'word', name: '일자', abbr: 'DT', ver: 1, status: 'active' },
  { id: 'W-3', kind: 'word', name: '코드', abbr: 'CD', ver: 1, status: 'active' },
  ...['연월일C8', '명V100', '코드C2', '금액N15'].map((n, i): CheckDictEntry => ({ id: `D-${i + 1}`, kind: 'domain', name: n, abbr: '', ver: 1, status: 'active' })),
];
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const abbr = () => $<HTMLInputElement>('#tm-abbr')!.value;
const dom = () => $<HTMLSelectElement>('#tm-dom')!.value;
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const name = (v: string) => fireEvent.change($('#tm-name')!, { target: { value: v } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mount() {
  const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } }));
  renderPanel('tmod', f.responder, rulesCheckPort({ dict: DICT }), { toasts: true });
  fireEvent.click($('button.chip[data-rq="term"]')!);
}

/** 이름을 입력해 분석(추천 도메인)을 받은 뒤 도메인을 직접 골라 담는다 */
async function put(n: string, a: string, guess: string, pick: string) {
  name(n);
  await waitFor(() => expect(abbr()).toBe(a));
  expect(dom()).toBe(guess);
  fireEvent.change($('#tm-dom')!, { target: { value: pick } });
  fireEvent.click($('#add-term')!);
  await waitFor(() => expect(qRows().some((tr) => tr.textContent?.includes(n))).toBe(true));
}
const editOf = (n: string) => qRows().find((tr) => tr.textContent?.includes(n))!.querySelector<HTMLElement>('[data-edit]')!;

describe('바구니 [고치기] — 불러온 도메인 보존(G6F5-R4-01)', () => {
  it('[G6F5-R4-01][BH-dictionary-180] 폼과 같은 이름의 행을 불러와도 분석이 끝난 뒤 행의 도메인이 그대로다', async () => {
    mount();
    await put('고객일자', 'CUST_DT', '연월일C8', '명V100');
    // 폼에 같은 이름을 다시 써서 분석해 둔다(추천 연월일C8)
    name('고객일자');
    await waitFor(() => expect(abbr()).toBe('CUST_DT'));
    expect(dom()).toBe('연월일C8');
    fireEvent.click(editOf('고객일자'));
    await waitFor(() => expect(qRows()).toHaveLength(0));
    expect(dom()).toBe('명V100');
    // 분석이 끝난 뒤(0.5초)에도 덮지 않는다
    await waitFor(() => expect(abbr()).toBe('CUST_DT'));
    await pause(700);
    expect(dom()).toBe('명V100');
    // 그대로 다시 담으면 불러온 도메인으로 담긴다
    fireEvent.click($('#add-term')!);
    await waitFor(() => expect(qRows()).toHaveLength(1));
    expect(qRows()[0]!.textContent).toContain('명V100');
  });
  it('[G6F5-R4-01][BH-dictionary-180] 다른 이름의 행을 불러와도 행의 도메인을 지키고, 그 뒤 이름을 직접 바꾸면 다시 추천한다', async () => {
    mount();
    await put('고객일자', 'CUST_DT', '연월일C8', '금액N15');
    // 폼에는 다른 이름(추천 코드C2)
    name('고객코드');
    await waitFor(() => expect(abbr()).toBe('CUST_CD'));
    expect(dom()).toBe('코드C2');
    fireEvent.click(editOf('고객일자'));
    await waitFor(() => expect($<HTMLInputElement>('#tm-name')!.value).toBe('고객일자'));
    await waitFor(() => expect(abbr()).toBe('CUST_DT'));
    await pause(700);
    expect(dom()).toBe('금액N15');
    // 사용자가 이름을 직접 바꾸면 추천 동작은 그대로(목업 656줄)
    name('고객코드');
    await waitFor(() => expect(abbr()).toBe('CUST_CD'));
    expect(dom()).toBe('코드C2');
  });
});
