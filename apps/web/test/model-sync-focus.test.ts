// @vitest-environment jsdom
// [BH-model-501] [변경 보기] — 모델 검증 패널의 ‘논리 · 물리 동기화’ 묶음 제목에 초점. 패널 항목은 늦게 그려질 수 있다(G6 1회차 실패 — 50ms 한 번만 찾음)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusSyncSummary } from '../src/pages/model/phys/SyncBanner';

const panel = (): HTMLElement => {
  const pn = document.createElement('div');
  pn.id = 'pn-check';
  document.body.appendChild(pn);
  return pn;
};
const addSync = (pn: HTMLElement): HTMLElement => {
  const d = document.createElement('details');
  d.dataset.g = 'sync';
  const s = document.createElement('summary');
  s.textContent = '논리 · 물리 동기화';
  d.appendChild(s);
  pn.appendChild(d);
  return s;
};

describe('focusSyncSummary', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('[BH-model-501] 묶음이 이미 있으면 열고 제목에 초점', () => {
    const s = addSync(panel());
    focusSyncSummary();
    vi.advanceTimersByTime(60);
    expect(document.activeElement).toBe(s);
    expect((s.parentElement as HTMLDetailsElement).open).toBe(true);
  });

  it('[BH-model-501] 패널 항목이 늦게(1초 뒤) 그려져도 그때 제목에 초점', () => {
    const pn = panel();
    focusSyncSummary();
    vi.advanceTimersByTime(1000);
    const s = addSync(pn);
    vi.advanceTimersByTime(200);
    expect(document.activeElement).toBe(s);
    expect((s.parentElement as HTMLDetailsElement).open).toBe(true);
  });

  it('기다리는 사이 사용자가 패널 밖으로 초점을 옮겼으면 빼앗지 않음', () => {
    const pn = panel();
    const other = document.createElement('input');
    document.body.appendChild(other);
    focusSyncSummary();
    vi.advanceTimersByTime(100);
    other.focus();
    addSync(pn);
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(other);
  });

  it('[F-1265] 기다리는 사이 사용자가 패널 안 다른 항목을 눌렀으면 빼앗지 않음', () => {
    const pn = panel();
    const item = document.createElement('button');
    pn.appendChild(item);
    focusSyncSummary();
    vi.advanceTimersByTime(100);
    item.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    item.focus();
    addSync(pn);
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(item);
  });

  it('[F-1265] 기다리는 사이 띠의 [물리에 반영]으로 키보드 이동했으면 빼앗지 않음 · 끝나도 fallback으로 옮기지 않음', () => {
    const ban = document.createElement('div');
    ban.id = 'ban-sync';
    const go = document.createElement('button');
    go.id = 'sync-go';
    ban.appendChild(go);
    document.body.appendChild(ban);
    const fb = document.createElement('button');
    document.body.appendChild(fb);
    const pn = panel();
    focusSyncSummary(() => fb);
    vi.advanceTimersByTime(100);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    go.focus();
    vi.advanceTimersByTime(10_000);
    expect(document.activeElement).toBe(go);
    addSync(pn);
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(go);
  });

  it('[F-1265] 초점을 준 뒤에는 사용자 입력을 더 지켜보지 않음(듣기 해제)', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    addSync(panel());
    focusSyncSummary();
    vi.advanceTimersByTime(60);
    expect(remove.mock.calls.map((c) => c[0]).sort()).toEqual(['keydown', 'pointerdown']);
    remove.mockRestore();
  });

  it('끝내 묶음이 없으면 대신 고른 곳(fallback)에 초점', () => {
    const b = document.createElement('button');
    document.body.appendChild(b);
    focusSyncSummary(() => b);
    vi.advanceTimersByTime(10_000);
    expect(document.activeElement).toBe(b);
  });
});
