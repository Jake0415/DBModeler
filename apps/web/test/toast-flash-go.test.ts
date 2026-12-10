// @vitest-environment jsdom
/**
 * 이동 뒤 토스트의 이동 단추(T-P2-706f 수정 1 — TP2706f-02 · BH-model-503 · 목업 assets/app.js 3728 ~ 3735).
 * 이동 단추가 있는 토스트 = 12초 표시 + [닫기] 단추 · 초점이 안에 있는 동안 자동 닫기 멈춤. 단추 없는 토스트는 4초 그대로.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { RouterProvider, createMemoryRouter, useLocation } from 'react-router';
import { FlashFromNav, ToastProvider, Toasts, flashState, useToast } from '../src/shell/Toast';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Where() {
  const l = useLocation();
  return createElement('output', { 'data-testid': 'where' }, l.pathname + l.hash);
}
function Shell() {
  return createElement(ToastProvider, null, createElement(FlashFromNav), createElement(Where), createElement(Toasts));
}
function mount(state: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/', element: createElement(Shell) },
      { path: '/mypage', element: createElement(Shell) },
    ],
    { initialEntries: [{ pathname: '/', state }] },
  );
  return render(createElement(RouterProvider, { router }));
}
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('이동 뒤 토스트 · 이동 단추(TP2706f-02)', () => {
  it('[BH-model-503][TP2706f-02] 이동 단추 토스트 = [닫기] 단추 · 4초 뒤에도 남고 12초에 닫힘', () => {
    vi.useFakeTimers();
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/mypage#recovery' }));
    expect($('#toasts .toast .tx')!.textContent).toBe('보관했습니다');
    expect($('#toasts .toast .tclose')).toBeTruthy();
    tick(4500);
    expect($('#toasts .toast')).toBeTruthy();
    tick(7600);
    expect($('#toasts .toast')).toBeNull();
  });

  it('[BH-model-503][TP2706f-02] [닫기]를 누르면 바로 닫힌다', () => {
    vi.useFakeTimers();
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/mypage#recovery' }));
    fireEvent.click($('#toasts .toast .tclose')!);
    expect($('#toasts .toast')).toBeNull();
  });

  it('[BH-model-503][TP2706f-02] 초점이 토스트 안에 있는 동안 자동 닫기를 멈추고, 나가면 다시 센다', () => {
    vi.useFakeTimers();
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/mypage#recovery' }));
    const b = [...document.querySelectorAll<HTMLButtonElement>('#toasts .toast button')].find((x) => x.textContent === '복구 사본 보기')!;
    tick(1000);
    act(() => b.focus());
    tick(30000);
    expect($('#toasts .toast')).toBeTruthy();
    act(() => b.blur());
    // 남은 11초를 이어서 센다(4초 토스트였다면 이미 닫혔다)
    tick(10000);
    expect($('#toasts .toast')).toBeTruthy();
    tick(1500);
    expect($('#toasts .toast')).toBeNull();
  });

  it('[F-645][TP2706f-03] 이동 주소가 같은 출처 앱 경로가 아니면 이동 단추를 그리지 않는다(목업 app.js 3929)', () => {
    const bad = ['https://evil.example/x', '//evil.example/x', 'javascript:alert(1)', '/\\evil.example', '/\t/evil.example', ' /mypage', 'mypage', 'data:text/html,x', ''];
    for (const to of bad) {
      const { unmount } = mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to }));
      expect($('#toasts .toast .tx')!.textContent, to).toBe('보관했습니다');
      expect([...document.querySelectorAll('#toasts .toast button')].some((b) => b.textContent === '복구 사본 보기'), to).toBe(false);
      unmount();
    }
  });

  it('[F-645] 같은 출처 앱 경로는 정규화한 주소로 이동한다', () => {
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/x/../mypage#recovery' }));
    const b = [...document.querySelectorAll<HTMLButtonElement>('#toasts .toast button')].find((x) => x.textContent === '복구 사본 보기')!;
    fireEvent.click(b);
    expect(document.querySelector('[data-testid="where"]')!.textContent).toBe('/mypage#recovery');
  });

  it('[TP2706f-02] 이동 단추 없는 토스트는 그대로 4초 · [닫기] 없음', () => {
    vi.useFakeTimers();
    mount(flashState('저장했습니다', 'success'));
    expect($('#toasts .toast .tclose')).toBeNull();
    tick(4100);
    expect($('#toasts .toast')).toBeNull();
  });
});

describe('단추 있는 토스트(F-646 — 목업 app.js 3728 · 3733)', () => {
  function Undo() {
    const show = useToast();
    return createElement('button', { id: 'go', onClick: () => show('삭제했습니다', 'success', [{ label: '실행 취소', fn: () => void show('되돌렸습니다', 'info') }]) });
  }
  const mountUndo = () => render(createElement(ToastProvider, null, createElement(Undo), createElement(Toasts)));
  const undoBtn = () => [...document.querySelectorAll<HTMLButtonElement>('#toasts .toast button')].find((x) => x.textContent === '실행 취소');

  it('[F-646] [실행 취소] 토스트 = 12초 + [닫기] — 4초 뒤에도 남고 12초에 닫힘', () => {
    vi.useFakeTimers();
    mountUndo();
    fireEvent.click($('#go')!);
    expect(undoBtn()).toBeTruthy();
    expect($('#toasts .toast .tclose')).toBeTruthy();
    tick(4500);
    expect($('#toasts .toast')).toBeTruthy();
    tick(7600);
    expect($('#toasts .toast')).toBeNull();
  });

  it('[F-646] 초점 · 포인터가 안에 있는 동안 멈추고, [닫기]는 바로 닫는다', () => {
    vi.useFakeTimers();
    mountUndo();
    fireEvent.click($('#go')!);
    const t = $('#toasts .toast')!;
    act(() => undoBtn()!.focus());
    tick(30000);
    expect($('#toasts .toast')).toBeTruthy();
    act(() => undoBtn()!.blur());
    fireEvent.mouseEnter(t);
    tick(30000);
    expect($('#toasts .toast')).toBeTruthy();
    fireEvent.click($('#toasts .toast .tclose')!);
    expect($('#toasts .toast')).toBeNull();
  });
});

describe('[외 n건 보기] 전체 목록 토스트(F-617)', () => {
  it('[F-617] 이동 뒤 토스트에서 연 전체 목록 토스트도 도착 화면을 떠나면 닫힌다', async () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: createElement(Shell) },
        { path: '/mypage', element: createElement(Shell) },
      ],
      { initialEntries: [{ pathname: '/', state: flashState('적용 3건 · 재검토로 남김 5건', 'info', { label: '외 2건 보기', text: '전체 목록: 가 · 나 · 다 · 라 · 마' }) }] },
    );
    render(createElement(RouterProvider, { router }));
    const more = [...document.querySelectorAll<HTMLButtonElement>('#toasts .toast button')].find((x) => x.textContent === '외 2건 보기')!;
    fireEvent.click(more);
    expect([...document.querySelectorAll('#toasts .toast .tx')].map((x) => x.textContent)).toContain('전체 목록: 가 · 나 · 다 · 라 · 마');
    await act(async () => void (await router.navigate('/mypage')));
    expect([...document.querySelectorAll('#toasts .toast .tx')].map((x) => x.textContent)).toEqual([]);
  });
});
