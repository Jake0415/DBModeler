// @vitest-environment jsdom
// 표준 사전 바구니 버튼 건수(BH-_shell-027) — 목업 app.js 3539줄: aria-label ‘표준 사전 바구니 N건 — 열어서 신청하기’ · title ‘사전 바구니 N건’, 0건이면 점 없음.
import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { BasketLink } from '../src/shell/TopBar';

afterEach(cleanup);

describe('표준 사전 바구니 건수 — BH-_shell-027', () => {
  it('[BH-_shell-027] 바구니 권한 계정(tmod · tda) 홈 — 0건 문구, 점 없음', async () => {
    for (const id of ['tmod', 'tda']) {
      renderApp('/', fakeAuth(meOf(id)).responder);
      const a = await screen.findByRole('link', { name: '표준 사전 바구니 0건 — 열어서 신청하기' });
      expect(a.id).toBe('btn-basket');
      expect(a.getAttribute('title')).toBe('사전 바구니 0건');
      expect(a.querySelector('.dot')).toBeNull();
      cleanup();
    }
  });

  it('[BH-_shell-027] 건수가 있으면 문구에 건수 · 점에 건수', () => {
    render(createElement(MemoryRouter, null, createElement(BasketLink, { count: 3 })));
    const a = screen.getByRole('link', { name: '표준 사전 바구니 3건 — 열어서 신청하기' });
    expect(a.getAttribute('title')).toBe('사전 바구니 3건');
    expect(a.getAttribute('href')).toBe('/dictionary?basket=1');
    expect(a.querySelector('.dot')?.textContent).toBe('3');
  });
});
