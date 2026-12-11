// @vitest-environment jsdom
// 표준 맞추기 → 용어 자동분석 진입(BH-standardize-005 · 055 · 056) — T-P3-603
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { fakeStd, row, ROWS } from '../standardize/stdServer';
import type { StdAlignRow } from '../../src/pages/standardize/port';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const loc = () => new URL(screen.getByTestId('location').textContent!, 'http://x');
beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

async function open(q = '?area=a1', who = 'tmodin', rows: StdAlignRow[] = ROWS) {
  renderApp(`/standardize${q}`, fakeStd(meOf(who), { rows }).responder);
  await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBeGreaterThan(0));
}

describe('표준 맞추기 → 용어 자동분석', () => {
  it('[BH-standardize-005] 머리의 링크 — 모델 맥락(e · a)도 함께 · 옆 안내', async () => {
    await open();
    expect($('#to-wiz').textContent).toBe('용어 자동분석');
    expect($('#to-wiz').getAttribute('href')).toBe('/term-wizard?area=a1&from=standardize');
    expect($('#to-wiz').parentElement!.textContent).toContain('미등록 단어 · 용어가 많을 때 한 번에 만듭니다');
    cleanup();
    await open('?area=a1&e=E1&a=at3');
    expect($('#to-wiz').getAttribute('href')).toBe('/term-wizard?area=a1&from=standardize&e=E1&a=at3');
  });
  it('[BH-standardize-055] 사전에 없는 행 n건 — 지금 보이는 그 상태 행을 종류와 함께 넘긴다', async () => {
    await open();
    expect($('#nodict').textContent).toBe('사전에 없는 단어 · 용어 2건 —용어 자동분석으로 한 번에');
    fireEvent.click($('#to-wiz2'));
    await waitFor(() => expect(loc().pathname).toBe('/term-wizard'));
    expect(loc().searchParams.get('rows')).toBe('E:E2|A:E1.at3');
  });
  it('[BH-standardize-055] 고른 행이 있으면 그것만', async () => {
    await open();
    fireEvent.click($('#rows tr[data-id="at3"] input[type=checkbox]'));
    fireEvent.click($('#to-wiz2'));
    await waitFor(() => expect(loc().searchParams.get('rows')).toBe('A:E1.at3'));
  });
  it('[BH-standardize-055] 지금 필터에 넘길 행이 없으면 넓히지 않고 알린다', async () => {
    await open('?area=a1&f=apply');
    fireEvent.click($('#to-wiz2'));
    await waitFor(() => expect($('#toasts').textContent).toContain('넘길 행이 없습니다 — 지금 필터에 보이는 행 중 사전에 없는 단어 · 용어(조합 가능 · 미등록 단어)가 없습니다. [할 일] 칩으로 바꾸거나 행을 고르세요'));
    expect(loc().pathname).toBe('/standardize');
  });
  it('[BH-standardize-055] 조회 전용이면 숨김', async () => {
    await open('?area=a1', 'tview');
    expect($('#nodict')).toBeNull();
  });
  it('[BH-standardize-056] 신청 · 후보 등록을 10건 이상 고르면 요약 줄에 [그쪽으로]', async () => {
    const many = Array.from({ length: 10 }, (_, i) => row({ itemId: `u${i}`, name: `빙글${i}`, st: 'unreg', code: 'W-UNREG', s: 'unreg', actions: ['cand_register'] }));
    await open('?area=a1', 'tmodin', many);
    for (const r of many.slice(1)) fireEvent.click($(`#rows tr[data-id="${r.itemId}"] input[type=checkbox]`));
    expect($('[data-to-wiz]')).toBeNull();
    fireEvent.click($('#rows tr[data-id="u0"] input[type=checkbox]'));
    await waitFor(() => expect($('#sd-prev').textContent).toContain('많을 때는 용어 자동분석이 단어 분해 · 새 단어 지정까지 한 번에 합니다 — 그쪽으로'));
    fireEvent.click($('[data-to-wiz]'));
    await waitFor(() => expect(loc().searchParams.get('rows')!.split('|')).toHaveLength(10));
  });
});
