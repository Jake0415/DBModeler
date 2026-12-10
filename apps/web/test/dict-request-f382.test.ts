// @vitest-environment jsdom
// F-382 — 단어 폼: 담기 때 생긴 필수 입력 오류가 그 뒤 실시간 칸 규칙 문구(#wd-err)를 가리지 않는다. 값을 고치면 필수 입력 오류는 사라진다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, waitFor } from '@testing-library/react';
import { meOf } from './fixtures';
import { fakeRequest } from './dictRequestServer';
import { renderPanel } from './panelHarness';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, writeBasket } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);

describe('[F-382] 단어 폼 오류 문구 우선순위', () => {
  it('[F-382] 영문약어명 없이 담기 → 필수 입력 오류, 값을 넣으면 그 오류는 사라지고 실시간 칸 규칙 문구가 보인다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [], reason: '사유' }, new Date());
    const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }));
    renderPanel('tmod', f.responder, rulesCheckPort(null));
    fireEvent.change(await waitFor(() => $('#wd-name')!), { target: { value: '제출' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect($('#wd-err')!.textContent).toBe('영문약어명을 입력하세요'));
    expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change($('#wd-abbr')!, { target: { value: 'submits' } });
    await waitFor(() => expect($('#wd-err')!.textContent).toMatch(/영문약어명.*검수 기준 v3/));
    expect($('#wd-err')!.textContent).not.toContain('영문약어명을 입력하세요');
    expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBeNull();
    // 규칙에 맞는 값이면 문구가 비고, 지운 필수 오류가 되살아나지 않는다
    fireEvent.change($('#wd-abbr')!, { target: { value: 'SBMT' } });
    await waitFor(() => expect($('#wd-err')!.textContent).toBe(''));
  });

  it('[F-407] 영문약어명 없이 담은 뒤 다른 칸(설명)만 고치면 약어명 필수 문구 · aria-invalid가 남는다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [], reason: '사유' }, new Date());
    const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }));
    renderPanel('tmod', f.responder, rulesCheckPort(null));
    fireEvent.change(await waitFor(() => $('#wd-name')!), { target: { value: '제출' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect($('#wd-err')!.textContent).toBe('영문약어명을 입력하세요'));
    fireEvent.change($('#wd-desc')!, { target: { value: '제출하는 일' } });
    expect(($('#wd-desc') as HTMLTextAreaElement).value).toBe('제출하는 일');
    expect($('#wd-err')!.textContent).toBe('영문약어명을 입력하세요');
    expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBe('true');
    // 그 칸을 고치면 사라진다
    fireEvent.change($('#wd-abbr')!, { target: { value: 'SBMT' } });
    await waitFor(() => expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBeNull());
    expect($('#wd-err')!.textContent).not.toContain('영문약어명을 입력하세요');
  });

  it('[F-1007] 오류 칸을 고치는 순간 오류가 지워진다 — 약어를 채웠다 다시 비워도 지난 필수 문구 · aria-invalid가 돌아오지 않는다(다시 담기 전까지)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [], reason: '사유' }, new Date());
    const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }));
    renderPanel('tmod', f.responder, rulesCheckPort(null));
    fireEvent.change(await waitFor(() => $('#wd-name')!), { target: { value: '제출' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect($('#wd-err')!.textContent).toBe('영문약어명을 입력하세요'));
    fireEvent.change($('#wd-abbr')!, { target: { value: 'SBMT' } });
    await waitFor(() => expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBeNull());
    fireEvent.change($('#wd-abbr')!, { target: { value: '' } });
    expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBeNull();
    expect($('#wd-err')!.textContent).not.toContain('영문약어명을 입력하세요');
    // 다시 담으면 다시 알린다
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect($('#wd-err')!.textContent).toBe('영문약어명을 입력하세요'));
    expect($('#wd-abbr')!.getAttribute('aria-invalid')).toBe('true');
  });
});
