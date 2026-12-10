// @vitest-environment jsdom
// T-P2-103d 사전 목록 가상화(03-test-plan §3-1 · 23 §6 #3 — 그리는 행 약 40개) — 창 계산 단위 + 1만 행 화면.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictSearchItem } from '@neodb/api-client';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, scrollRowsTo, searchItem } from './dictServer';
import { scrollFor, segments, windowRange } from '../src/pages/dictionary/virtual';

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

function setup(path = '/dictionary?all=1', id = 'tview') {
  const f = fakeDict(fakeAuth(meOf(id)), MANY, []);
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
    setup('/dictionary?all=1&sel=term/T-150');
    await waitFor(() => expect(document.querySelector('#rows tr[data-id="term/T-150"]')).not.toBeNull());
    expect(dataRows().length).toBeLessThanOrEqual(60);
  });
});

describe('수정 1(TP2103d-01 ~ 04)', () => {
  it('[TP2103d-01] segments — 포커스 행(pin)이 창 밖이면 그 자리에 고정 행 + 사이 여유 칸', () => {
    expect(segments(100, 50, 60, 3)).toEqual([{ pad: 3, cls: 'vpad-t' }, { row: 3 }, { pad: 46, cls: 'vpad-m' }, ...Array.from({ length: 10 }, (_, j) => ({ row: 50 + j })), { pad: 40, cls: 'vpad-b' }]);
    expect(segments(100, 0, 2, 99)).toEqual([{ row: 0 }, { row: 1 }, { pad: 97, cls: 'vpad-m' }, { row: 99 }]);
    expect(segments(5, 0, 5, 2)).toEqual([0, 1, 2, 3, 4].map((row) => ({ row })));
  });

  const scrollTo = (px: number) => {
    const sc = scroller();
    Object.defineProperty(sc, 'scrollTop', { configurable: true, value: px });
    fireEvent.scroll(sc);
  };
  it('[TP2103d-01] 포커스된 행은 스크롤로 창 밖에 나가도 DOM에 남아 포커스를 지키고, ↓로 이어서 이동', async () => {
    setup();
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    const r0 = document.querySelector<HTMLElement>('#rows tr[data-id="term/T-0"]')!;
    r0.focus();
    scrollTo(150 * 36);
    await waitFor(() => expect(dataRows().map(idxOf)).toContain(150));
    expect(document.querySelector('#rows tr[data-id="term/T-0"]')).not.toBeNull();
    expect((document.activeElement as HTMLElement).dataset.id).toBe('term/T-0');
    expect(dataRows().length).toBeLessThanOrEqual(61);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe('term/T-1'));
  });
  it('[TP2103d-01] 포커스된 체크 칸도 창 밖에 나가도 DOM에 남는다', async () => {
    setup('/dictionary?all=1', 'tda'); // 체크 칸은 신청 권한이 있을 때만
    await waitFor(() => expect(document.querySelector('[data-ck="term/T-1"]')).not.toBeNull());
    const ck = document.querySelector<HTMLInputElement>('[data-ck="term/T-1"]')!;
    ck.focus();
    scrollTo(150 * 36);
    await waitFor(() => expect(dataRows().map(idxOf)).toContain(150));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-ck="term/T-1"]')));
    expect(document.activeElement).not.toBe(document.body);
  });
  it('[TP2103d-02] 행 높이(밀도 --row)가 바뀌면 크기 감시로 다시 재고, 구간이 같아도 여유 칸 높이에 반영', async () => {
    const ros: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: () => void) {}
        observe() {
          ros.push(this.cb);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    setup();
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    const pad = () => parseFloat(document.querySelector<HTMLElement>('#rows tr.vpad-b td')!.style.height);
    const rest = 200 - dataRows().length;
    expect(pad()).toBe(rest * 36);
    const spy = vi.spyOn(HTMLTableRowElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 44, width: 0, top: 0, left: 0, right: 0, bottom: 44, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    expect(ros.length).toBeGreaterThan(0);
    act(() => ros.forEach((f) => f()));
    await waitFor(() => expect(pad()).toBe((200 - dataRows().length) * 44));
    spy.mockRestore();
  });
  it('[TP2103d-03] ?sel 대상이 두 번째 쪽에서 처음 들어와도 찾은 그때 보이도록 스크롤', async () => {
    const f = setup('/dictionary?all=1&sel=term/T-250');
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    expect(document.querySelector('#rows tr[data-id="term/T-250"]')).toBeNull();
    await waitFor(() => expect(ioCallbacks.length).toBeGreaterThan(0));
    act(() => ioCallbacks.forEach((fire) => fire()));
    await waitFor(() => expect(f.searches.filter((q) => q.get('cursor') === '200').length).toBe(1));
    await waitFor(() => expect(document.querySelector('#rows tr[data-id="term/T-250"]')).not.toBeNull());
    expect(dataRows().length).toBeLessThanOrEqual(60);
  });
  it('[F-429][TP2103d-01] 표 몸통 안 결과 행 밖 요소(이어 받기 [다시 시도])로 포커스를 옮기면 이전 행 고정을 푼다', async () => {
    const f = setup();
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    f.queue.search = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    await waitFor(() => expect(ioCallbacks.length).toBeGreaterThan(0));
    act(() => ioCallbacks.forEach((fire) => fire()));
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail button')).not.toBeNull());
    const retry = document.querySelector<HTMLButtonElement>('#rows tr.er.fail button')!;
    const r0 = document.querySelector<HTMLElement>('#rows tr[data-id="term/T-0"]')!;
    r0.focus();
    expect(document.activeElement).toBe(r0);
    retry.focus();
    expect(document.activeElement).toBe(retry);
    scrollRowsTo(150 * 36);
    await waitFor(() => expect(dataRows().map(idxOf)).toContain(150));
    // 고정이 풀려 창 밖의 첫 행은 그리지 않는다
    expect(document.querySelector('#rows tr[data-id="term/T-0"]')).toBeNull();
  });
  it('[F-430] 끝까지 내린 뒤 새 검색을 하면 결과 상자를 맨 위로 — 새 결과의 첫 행부터 그린다', async () => {
    const f = setup();
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    scrollRowsTo(190 * 36);
    await waitFor(() => expect(dataRows().map(idxOf)).toContain(190));
    const n = f.searches.length;
    const box = screen.getByRole('textbox', { name: '사전 검색' });
    fireEvent.change(box, { target: { value: '용어0001' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(f.searches.length).toBeGreaterThan(n));
    await waitFor(() => expect(scroller().scrollTop).toBe(0));
    await waitFor(() => expect(dataRows()[0]?.dataset.id).toBe('term/T-10'));
  });
  it('[TP2103d-04] 이어 받기가 실패해도 받은 행으로 검색칸 ↓ · Enter가 동작', async () => {
    const f = setup();
    await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
    f.queue.search = [{ status: 400, body: { code: 'VALIDATION_MALFORMED', message: '검색하지 않았습니다. 목록 위치(cursor)를 읽을 수 없습니다. 처음 쪽부터 다시 검색하세요', field: 'cursor' } }];
    await waitFor(() => expect(ioCallbacks.length).toBeGreaterThan(0));
    act(() => ioCallbacks.forEach((fire) => fire()));
    await waitFor(() => expect(document.querySelector('#rows tr.er.fail')).not.toBeNull());
    const box = screen.getByRole('textbox', { name: '사전 검색' });
    box.focus();
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.id).toBe('term/T-0'));
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/sel=term(%2F|\/)T-0/));
  });
});

it('[SC-10] 스크롤 상자는 스크롤 앵커를 끈다 — 행이 붙을 때 브라우저가 끝 감시 행을 화면에 붙잡아 이어 받기가 저절로 끝없이 일어나지 않게', async () => {
  setup();
  await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
  expect(scroller().style.overflowAnchor).toBe('none');
});

it('[TP2103d-02] 행 높이는 --row(밀도) 기준 — 내용 때문에 더 높은 행이 창 첫 행이어도 추정이 흔들리지 않는다', async () => {
  const ros: Array<() => void> = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: () => void) {}
      observe() {
        ros.push(this.cb);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  setup();
  await waitFor(() => expect(dataRows().length).toBeGreaterThan(0));
  const spy = vi.spyOn(HTMLTableRowElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 41, width: 0, top: 0, left: 0, right: 0, bottom: 41, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
  document.documentElement.style.setProperty('--row', '32px');
  act(() => ros.forEach((f) => f()));
  const pad = () => parseFloat(document.querySelector<HTMLElement>('#rows tr.vpad-b td')!.style.height);
  await waitFor(() => expect(pad()).toBe((200 - dataRows().length) * 32));
  document.documentElement.style.removeProperty('--row');
  spy.mockRestore();
});
