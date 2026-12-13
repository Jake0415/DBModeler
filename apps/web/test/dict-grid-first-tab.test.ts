// @vitest-environment jsdom
// T-P4-003b — 직접 등록을 열면 첫 탭은 도메인분류(목업 dict-grid.html fresh() tab: 'class' · F-1325 · F-1236 둘째)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { freshState } from '../src/pages/dict-grid/grid';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

function open(path = '/dict-grid', id = 'tmod') {
  const d = fakeDict(fakeAuth(meOf(id)), [], []);
  return renderApp(path, fakeRequest(d.responder).responder);
}
const ready = () => screen.findByRole('heading', { level: 1, name: '직접 등록' });
const tabs = () => [...document.querySelectorAll<HTMLElement>('#ktabs [role="tab"]')];
const selected = () => tabs().find((b) => b.getAttribute('aria-selected') === 'true')?.dataset.k;

describe('직접 등록 — 첫 탭', () => {
  it('[F-1325][F-1236] 새 작업 상태의 첫 탭은 도메인분류', () => {
    expect(freshState().tab).toBe('class');
  });

  it('[F-1325][F-1236][BH-dict-grid-007] 처음 열면 1 도메인분류 탭이 골라져 있고 탭 순서는 목업 그대로', async () => {
    open();
    await ready();
    expect(tabs().map((b) => b.dataset.k)).toEqual(['class', 'word', 'domain', 'term', 'entity-term', 'code']);
    expect(selected()).toBe('class');
    // 도메인분류 표 열이 보인다(BH-dict-grid-013)
    expect(screen.getByLabelText('분류명 1행')).toBeTruthy();
  });

  it('[F-1325][F-1236] ?tab= 이 있으면 그 탭 · 고치기 방식은 도메인분류 대신 단어 탭(BH-dict-grid-006)', async () => {
    open('/dict-grid?tab=domain');
    await ready();
    expect(selected()).toBe('domain');
    cleanup();
    localStorage.clear();
    open();
    await ready();
    expect(selected()).toBe('class');
    fireEvent.click(screen.getByRole('button', { name: '기존 항목 고치기' }));
    expect(selected()).toBe('word');
  });

  it('[F-1325][F-1236] ?mode=edit 로 바로 열면 도메인분류가 아니라 단어 탭(목업 989)', async () => {
    open('/dict-grid?mode=edit');
    await ready();
    expect(selected()).toBe('word');
  });

  it('[F-1325][F-1236] 저장본의 탭 값이 깨졌으면 첫 탭(도메인분류)으로', async () => {
    localStorage.clear();
    open();
    await ready();
    fireEvent.click(document.querySelector('#ktabs [data-k="term"]')!);
    expect(selected()).toBe('term');
    const key = Object.keys(localStorage).find((k) => k.includes('grid'))!;
    const s = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...s, tab: 'bogus' }));
    cleanup();
    open();
    await ready();
    expect(selected()).toBe('class');
  });
});
