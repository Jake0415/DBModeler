// @vitest-environment jsdom
// F-314: 탭 왕복 뒤 표 끝 감시 다시 걸기(L-7 이어 받기)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';

configure({ asyncUtilTimeout: 4000 });

/** 감시 대상 요소를 기억하는 가짜 IntersectionObserver — 문서에 붙어 있는 대상만 ‘보임’을 알린다(실제 브라우저처럼) */
let observers: FakeIO[] = [];
class FakeIO {
  targets: Element[] = [];
  constructor(private cb: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe(el: Element) {
    this.targets.push(el);
  }
  unobserve(el: Element) {
    this.targets = this.targets.filter((t) => t !== el);
  }
  disconnect() {
    this.targets = [];
    observers = observers.filter((o) => o !== this);
  }
  fire() {
    const live = this.targets.filter((t) => t.isConnected);
    if (live.length) this.cb(live.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry), this as unknown as IntersectionObserver);
  }
}
/** 화면에서 표 끝 행까지 내린 것 — 걸려 있는 감시 모두에 알린다 */
const scrollToEnd = () => act(() => [...observers].forEach((o) => o.fire()));
const codeRows = () => document.querySelectorAll('#rows tr[data-id]');

beforeEach(() => {
  observers = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('공통표준 코드 목록 이어 받기', () => {
  it('[F-314][L-7] 같은 검색어로 적재 이력 탭을 다녀온 뒤 코드 표 끝까지 내리면 page=2를 받아 250행이 된다', async () => {
    const items = Array.from({ length: 250 }, (_, i) => searchItem({ id: `C-${i}`, kind: 'code', src: 'common', name: `이투이코드${i}` }));
    const s = fakeDict(fakeAuth(meOf('tda')), items, []);
    renderApp('/std-common?q=이투이코드', s.responder);
    await waitFor(() => expect(codeRows()).toHaveLength(200));
    fireEvent.click(screen.getByRole('tab', { name: /^적재 이력/ }));
    await waitFor(() => expect(screen.getByRole('tab', { name: /^적재 이력/ }).getAttribute('aria-selected')).toBe('true'));
    fireEvent.click(screen.getByRole('tab', { name: /^행정표준코드/ }));
    await waitFor(() => expect(codeRows()).toHaveLength(200));
    const before = s.searches.filter((q) => q.get('limit') === '200').length;
    scrollToEnd();
    await waitFor(() => expect(codeRows()).toHaveLength(250));
    const next = s.searches.filter((q) => q.get('limit') === '200').slice(before);
    expect(next.map((q) => q.get('page'))).toEqual(['2']);
    // 다 받으면 더 감시하지 않는다(다음 쪽 없음)
    expect(observers.flatMap((o) => o.targets)).toHaveLength(0);
  });
});
