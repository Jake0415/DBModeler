// @vitest-environment jsdom
// T-P2-103d 사전 목록 가상화(03-test-plan §3-1 · 23 §6 #3 — 그리는 행 약 40개) — 창 계산 단위 + 1만 행 화면.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';
import { scrollFor, windowRange } from '../src/pages/dictionary/virtual';

configure({ asyncUtilTimeout: 8000 });

describe('windowRange · scrollFor', () => {
  it('보이는 행 + 위아래 여유분만 — 화면 높이를 모르면(0) 기본 높이로', () => {
    expect(windowRange(10_000, 36, 0, 720, 8)).toEqual({ start: 0, end: 28 });
    expect(windowRange(10_000, 36, 3600, 720, 8)).toEqual({ start: 92, end: 128 });
    expect(windowRange(10_000, 36, 360_000, 720, 8)).toEqual({ start: 9992, end: 10_000 });
    expect(windowRange(10, 36, -50, 720, 8)).toEqual({ start: 0, end: 10 });
    expect(windowRange(0, 36, 0, 720, 8)).toEqual({ start: 0, end: 0 });
    const r = windowRange(10_000, 36, 0, 0, 8);
    expect(r.end - r.start).toBeGreaterThan(20);
    expect(r.end - r.start).toBeLessThanOrEqual(60);
  });
  it('행이 화면 밖이면 보이게 할 scrollTop, 이미 보이면 null(머리 행 높이만큼 가림)', () => {
    // 표 몸통 시작 100, 화면 500, 머리 36
    expect(scrollFor(0, 36, 100, 0, 500, 36)).toBeNull();
    expect(scrollFor(50, 36, 100, 0, 500, 36)).toBe(100 + 51 * 36 - 500);
    expect(scrollFor(2, 36, 100, 1000, 500, 36)).toBe(100 + 72 - 36);
    expect(scrollFor(5, 36, 100, 0, 0, 36)).toBeNull();
  });
});

let ioCallbacks: Array<() => void> = [];
class FakeIO {
  private readonly fire = () => this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    ioCallbacks.push(this.fire);
  }
  disconnect() {
    ioCallbacks = ioCallbacks.filter((f) => f !== this.fire);
  }
  unobserve() {}
}
beforeEach(() => {
  localStorage.clear();
  ioCallbacks = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const N = 10_000;
const MANY: DictSearchItem[] = Array.from({ length: N }, (_, i) => searchItem({ id: `T-${i}`, kind: 'term', name: `용어${String(i).padStart(5, '0')}`, abbr: `T${i}` }));
const dataRows = () => [...document.querySelectorAll<HTMLTableRowElement>('#rows tr[data-id]')];
const idxOf = (tr: HTMLElement) => Number(tr.getAttribute('aria-rowindex')) - 2;
const scroller = () => document.querySelector('#rows')!.closest('.scroll') as HTMLElement;

function setup(path = '/dictionary') {
  const f = fakeDict(fakeAuth(meOf('tda')), MANY, []);
  renderApp(path, f.responder);
  return f;
}
/** 이어 받기를 끝까지 — 감시 행이 사라질 때까지 표 끝 닿음을 흉내 */
async function loadAll(f: ReturnType<typeof setup>) {
  await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
  for (let k = 0; k < 60; k++) {
    const n = f.searches.filter((q) => q.get('limit') === '200').length;
    if (n >= N / 200 && !document.querySelector('#rows tr.more')) break;
    await waitFor(() => expect(ioCallbacks.length).toBeGreaterThan(0));
    act(() => ioCallbacks.forEach((fire) => fire()));
    await waitFor(() => expect(f.searches.filter((q) => q.get('limit') === '200').length).toBeGreaterThan(n));
  }
  await waitFor(() => expect(document.querySelector('#rows tr.more')).toBeNull());
}

describe('[SC-10] 사전 목록 가상화 — 1만 행', () => {
  it('1만 행을 받아도 DOM 결과 행은 60개 이하 · grid 접근성(aria-rowcount 전체 · aria-rowindex)', async () => {
    const f = setup();
    await loadAll(f);
    expect(dataRows().length).toBeGreaterThan(10);
    expect(dataRows().length).toBeLessThanOrEqual(60);
    const table = document.querySelector('#rows')!.closest('table')!;
    expect(table.getAttribute('aria-rowcount')).toBe(String(N + 1));
    expect(dataRows()[0]!.getAttribute('aria-rowindex')).toBe('2');
    // 아래 여유 칸이 나머지 행 높이를 차지한다(스크롤 막대 길이 = 전체)
    const pad = document.querySelector<HTMLElement>('#rows tr.vpad-b td');
    expect(pad).not.toBeNull();
    expect(parseFloat(pad!.style.height)).toBeGreaterThan((N - 60) * 30);
  }, 60_000);

  it('스크롤하면 바뀐 구간을 그린다', async () => {
    const f = setup();
    await loadAll(f);
    const sc = scroller();
    Object.defineProperty(sc, 'scrollTop', { configurable: true, value: 5000 * 36 });
    fireEvent.scroll(sc);
    await waitFor(() => expect(dataRows().map(idxOf)).toContain(5000));
    expect(dataRows().length).toBeLessThanOrEqual(60);
    expect(document.querySelector('#rows tr[data-id="term/T-0"]')).toBeNull();
    expect(document.querySelector<HTMLElement>('#rows tr.vpad-t td')).not.toBeNull();
  }, 60_000);

  it('키보드 End로 끝까지 가면 마지막 행이 DOM에 있고 포커스 · ↑ · Home', async () => {
    const f = setup();
    await loadAll(f);
    dataRows()[0]!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe(`term/T-${N - 1}`));
    expect(dataRows().length).toBeLessThanOrEqual(60);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe(`term/T-${N - 2}`));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe('term/T-0'));
    // ↓를 창 끝 너머까지 눌러도 다음 행이 그려지며 따라간다
    for (let i = 0; i < 70; i++) fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe('term/T-70'));
    expect(dataRows().length).toBeLessThanOrEqual(60);
  }, 60_000);

  it('?sel로 연 항목은 첫 창 밖이어도 그려진다(보이도록 스크롤)', async () => {
    setup('/dictionary?sel=term/T-150');
    await waitFor(() => expect(document.querySelector('#rows tr[data-id="term/T-150"]')).not.toBeNull());
    expect(dataRows().length).toBeLessThanOrEqual(60);
  });
});
