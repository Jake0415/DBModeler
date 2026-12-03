// @vitest-environment jsdom
// 키보드 초점 — 상단 바 드롭다운(목업 app.js 2625~2627 · 2957~2960 · 3678) · 모델 트리 [«] [»](3477 · 3478 · 3479).
// 수정 1: TP107-01 · UX-3(드롭다운) · UX-2(트리 접기 초점). 단언은 실제 document.activeElement와 aria-expanded를 함께 본다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';

const meResponder = (id: string) => (url: string) => (url.endsWith('/api/v1/auth/me') ? { status: 200, body: meOf(id) } : { status: 404 });
const menuOf = (btn: HTMLElement) => document.getElementById(btn.getAttribute('aria-controls')!)!;
const itemsOf = (btn: HTMLElement) => [...menuOf(btn).querySelectorAll<HTMLElement>('.mi')];
/** 지금 초점이 있는 요소에서 키를 누른다(브라우저처럼 keydown은 초점 요소에서 시작) */
const press = (key: string, init: Record<string, unknown> = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
const focused = () => document.activeElement as HTMLElement | null;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('상단 바 드롭다운 키보드 — TP107-01 · UX-3', () => {
  it('단추를 눌러 열면 첫 항목에 초점이 간다(app.js 2626)', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    btn.focus();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(focused()).toBe(itemsOf(btn)[0]);
    expect(focused()?.textContent).toBe('통합 검색');
  });

  it('닫힌 단추에서 ↓를 누르면 열리고 첫 항목에 초점(app.js 2958)', async () => {
    renderApp('/', meResponder('tadm'));
    const btn = await screen.findByRole('button', { name: '관리' });
    btn.focus();
    press('ArrowDown');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(focused()?.textContent).toBe('설정');
  });

  it('↓ ↑ Home End로 항목을 옮기고, 끝에서 ↓는 처음으로 돈다(app.js 2960)', async () => {
    renderApp('/', meResponder('tadm'));
    const btn = await screen.findByRole('button', { name: '관리' });
    btn.focus();
    press('ArrowDown');
    const seen: Array<string | null | undefined> = [];
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
      press(k);
      seen.push(focused()?.textContent);
    }
    expect(seen).toEqual(['감사 로그', '시스템 상태', '설정', '시스템 상태', '설정', '시스템 상태']);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(itemsOf(btn)).toContain(focused());
  });

  it('Esc는 닫고 단추로 초점을 돌려준다(app.js 2627)', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    btn.focus();
    press('ArrowDown');
    press('ArrowDown');
    expect(focused()?.textContent).toBe('사전 엑셀 일괄');
    press('Escape');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(btn);
  });

  it('초점이 메뉴 밖으로 나가면(Tab · focusout) 닫힌다 — 메뉴 안에서 옮길 때는 열린 채(app.js 2959)', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    btn.focus();
    press('ArrowDown');
    const items = itemsOf(btn);
    // 초점 이동마다 React 갱신을 반영한 뒤(act) 실제 초점과 열림 상태를 함께 본다 (TP107-08)
    act(() => items[1]!.focus());
    expect(focused()).toBe(items[1]);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    act(() => btn.focus()); // Shift+Tab으로 단추로 — 같은 칸 안
    expect(focused()).toBe(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    act(() => items[0]!.focus());
    expect(focused()).toBe(items[0]);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const next = screen.getByRole('link', { name: '모델' });
    act(() => next.focus()); // 마지막 항목에서 Tab → 다음 상단 메뉴 (React 갱신을 단언 전에 반영)
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(next);
  });

  it('흐린(지금만 못 하는) 드롭다운 단추는 ↓로도 열리지 않는다', async () => {
    renderApp('/', meResponder('texp'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    btn.focus();
    press('ArrowDown');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(btn);
  });

  it('사용자 메뉴도 열면 첫 항목(마이페이지)에 초점, Esc는 사용자 단추로(app.js 3678)', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '사용자 메뉴 · 시험 모델러(외주)' });
    btn.focus();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(focused()?.textContent).toBe('마이페이지');
    press('Escape');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(btn);
  });
});

describe('모델 트리 [«] [»] 초점 — UX-2', () => {
  it('[«]를 누르면 [»]로, [»]를 누르면 [«]로 초점이 옮겨 간다(app.js 3477 · 3478)', async () => {
    const { container } = renderApp('/', meResponder('tmod'));
    const fold = await screen.findByRole('button', { name: '왼쪽 칸 접기 (Ctrl+B)' });
    const expand = screen.getByRole('button', { name: '왼쪽 칸 펼치기 (Ctrl+B)' });
    const app = container.querySelector('#app')!;
    fold.focus();
    fireEvent.click(fold);
    expect(app.classList.contains('treemin')).toBe(true);
    expect(focused()).toBe(expand);
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);
    expect(app.classList.contains('treemin')).toBe(false);
    expect(focused()).toBe(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
  });

  it('Ctrl+B는 접기만 바꾸고 초점은 옮기지 않는다(app.js 3479 — 초점 규칙 없음)', async () => {
    const { container } = renderApp('/', meResponder('tmod'));
    await screen.findByRole('navigation', { name: '모델 트리' });
    const brand = screen.getByRole('link', { name: 'NeoDB 홈' });
    brand.focus();
    press('b', { ctrlKey: true });
    expect(container.querySelector('#app')!.classList.contains('treemin')).toBe(true);
    expect(focused()).toBe(brand);
  });
});
