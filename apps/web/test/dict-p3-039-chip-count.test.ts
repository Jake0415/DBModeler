// @vitest-environment jsdom
// T-P3-039 사전 종류 칩 건수 — 목업 dictionary.html 299: 칩 건수는 필터 전 전체(원본 폐기 포함, F-1068 · BH-dictionary-036).
// 칩 건수 요청(limit 1, src 없음)은 disc=1, 기관 사전 건수(src=org)와 목록 요청은 사용자 조건 그대로.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, waitFor } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';

configure({ asyncUtilTimeout: 4000 });

const ITEMS: DictSearchItem[] = [
  searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }),
  searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST' }),
];

const rows = () => document.querySelectorAll('#rows tr[data-id]').length;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('종류 칩 건수 = 원본 폐기 포함 전체(F-1068 · BH-dictionary-036)', () => {
  it('칩 건수 요청 5건(전체 · 단어 · 용어 · 도메인 · 코드)은 모두 disc=1 · 기관 사전 건수는 disc 없음', async () => {
    const f = fakeDict(fakeAuth(meOf('tmod')), ITEMS, []);
    renderApp('/dictionary?all=1', f.responder);
    await waitFor(() => expect(rows()).toBeGreaterThan(0));
    const counts = f.searches.filter((q) => q.get('limit') === '1');
    const chip = counts.filter((q) => !q.has('src'));
    expect(chip.map((q) => q.get('kind') ?? '').sort()).toEqual(['', 'code', 'domain', 'term', 'word']);
    for (const q of chip) expect(q.get('disc')).toBe('1');
    const org = counts.filter((q) => q.get('src') === 'org');
    expect(org.length).toBeGreaterThan(0);
    for (const q of org) expect(q.has('disc')).toBe(false);
  });
  it('목록 요청은 사용자 조건을 따른다 — 원본 폐기 조건이 없으면 disc 없음, 있으면 disc=1', async () => {
    const f = fakeDict(fakeAuth(meOf('tmod')), ITEMS, []);
    renderApp('/dictionary?all=1', f.responder);
    await waitFor(() => expect(rows()).toBeGreaterThan(0));
    const list = f.searches.filter((q) => q.get('limit') !== '1');
    expect(list.length).toBeGreaterThan(0);
    for (const q of list) expect(q.has('disc')).toBe(false);
    cleanup();
    const g = fakeDict(fakeAuth(meOf('tmod')), ITEMS, []);
    renderApp('/dictionary?disc=1', g.responder);
    await waitFor(() => expect(g.searches.some((q) => q.get('limit') !== '1')).toBe(true));
    expect(g.searches.filter((q) => q.get('limit') !== '1').at(-1)!.get('disc')).toBe('1');
  });
});
