// @vitest-environment jsdom
// T-P4-003b — 직접 등록을 열면 첫 탭은 도메인분류(목업 dict-grid.html fresh() tab: 'class' · F-1325 · F-1236 둘째)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { editTabOf, freshState, type EditRow } from '../src/pages/dict-grid/grid';
import { EMPTY_BASKET, writeBasket } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

function open(path = '/dict-grid', id = 'tmod') {
  const d = fakeDict(fakeAuth(meOf(id)), [], []);
  return renderApp(path, fakeRequest(d.responder).responder);
}
const ready = () => screen.findByRole('heading', { level: 1, name: '직접 등록' });
const tabs = () => [...document.querySelectorAll<HTMLElement>('#ktabs [role="tab"]')];
const qkv = () => (document.querySelector('#qk') as HTMLSelectElement).value;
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

// T-P4-003c — 첫 탭 규칙 함수 하나(F-1325 · F-1343): 고치기 표(고치기 방식 · 바구니 변경 보기)에서 도메인분류 탭이면 옮길 탭
describe('[F-1343][F-1325] 첫 탭 규칙 — editTabOf', () => {
  const er = (k: 'word' | 'domain' | 'term') => ({ rid: 'r', id: 'x', k, oname: '' }) as unknown as EditRow;
  it('도메인분류가 아니면 그대로', () => {
    expect(editTabOf('term', [er('domain')], true)).toBe('term');
    expect(editTabOf('word', [], false)).toBe('word');
  });
  it('처음 열 때(주소 탭 적용 뒤 · 목업 988 ~ 989)는 첫 고칠 행의 종류, 없으면 단어', () => {
    expect(editTabOf('class', [er('domain'), er('word')], true)).toBe('domain');
    expect(editTabOf('class', [], true)).toBe('word');
  });
  it('사용자가 방식 · 보기를 바꿀 때(목업 864 · 922)는 단어', () => {
    expect(editTabOf('class', [er('domain')], false)).toBe('word');
  });
});

describe('[F-1343] 도메인 변경 행만 담긴 바구니를 주소로 열기', () => {
  const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
  function openBk(path: string) {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k1', kind: 'domain', op: 'change', id: 'D-1', ver: 2, name: '금액N15', chg: { 설명: ['a', '바꾼 설명'] } }] }, new Date());
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 })], [DOM]);
    return renderApp(path, fakeRequest(d.responder).responder);
  }
  it('[F-1343] ?mode=basket&tab=class 면 변경 보기의 첫 변경 행 종류(도메인) 탭 — 변경 행이 보인다', async () => {
    openBk('/dict-grid?mode=basket&tab=class');
    await ready();
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    await waitFor(() => expect(selected()).toBe('domain'));
    expect(screen.getByDisplayValue('금액N15')).toBeTruthy();
    // 찾기 종류도 그 탭(목업 990)
    expect(qkv()).toBe('domain');
  });
  it('[F-1343] 주소 탭이 없으면 목업 864대로 단어 탭 — 찾기 종류도 단어(목업 990)', async () => {
    openBk('/dict-grid?mode=basket');
    await ready();
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    await waitFor(() => expect(selected()).toBe('word'));
    expect(qkv()).toBe('word');
  });
  it('[F-1343] 변경 행을 읽는 사이 ← → 로 탭을 옮겨도 바구니 표가 열리고 고른 탭 · 찾기 종류가 남는다(목업 930 · 986)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k1', kind: 'domain', op: 'change', id: 'D-1', ver: 2, name: '금액N15', chg: { 설명: ['a', '바꾼 설명'] } }] }, new Date());
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 })], [DOM]);
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const inner = fakeRequest(d.responder).responder;
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/domain/D-1' ? held.then(() => inner(url, init)) : inner(url, init);
    renderApp('/dict-grid?mode=basket&tab=class', responder);
    await ready();
    expect(selected()).toBe('class');
    fireEvent.keyDown(document.querySelector('#ktabs')!, { key: 'ArrowRight' });
    await waitFor(() => expect(selected()).toBe('word'));
    release();
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    expect(selected()).toBe('word');
    expect(qkv()).toBe('word');
    fireEvent.click(tabs().find((b) => b.dataset.k === 'domain')!);
    expect(await screen.findByDisplayValue('금액N15')).toBeTruthy();
  });
  it('[F-1343] 주소 탭이 도메인분류가 아니면 그 탭(목업 987)', async () => {
    openBk('/dict-grid?mode=basket&tab=term');
    await ready();
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    await waitFor(() => expect(selected()).toBe('term'));
  });
});

describe('[F-1343] ?ids= 로 고칠 행을 열기 — 읽기가 끝난 뒤 첫 탭 규칙(목업 979 · 989)', () => {
  it('[F-1343] 새 상태에서 ?ids=<도메인>&tab=class 면 읽은 뒤 도메인 탭 · 찾기 종류 도메인 — 불러온 행이 보인다', async () => {
    const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 })], [DOM]);
    renderApp('/dict-grid?ids=D-1&tab=class', fakeRequest(d.responder).responder);
    await ready();
    await waitFor(() => expect(selected()).toBe('domain'));
    expect(qkv()).toBe('domain');
    expect(await screen.findByDisplayValue('금액N15')).toBeTruthy();
  });
  it('[F-1343] ?ids=<도메인>&mode=new&tab=class 면 응답 뒤에도 도메인분류 탭(목업 985 · 988 — 신규 작성은 주소 탭 그대로)', async () => {
    const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 })], [DOM]);
    const inner = fakeRequest(d.responder).responder;
    let answered = false;
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/domain/D-1'
        ? Promise.resolve(inner(url, init)).then((r) => ((answered = true), r))
        : inner(url, init);
    renderApp('/dict-grid?ids=D-1&mode=new&tab=class', responder);
    await ready();
    expect(selected()).toBe('class');
    await waitFor(() => expect(answered).toBe(true));
    // 응답을 받은 뒤 상태 반영까지 기다린다 — 고칠 목록에 들어가 [기존 항목 고치기]로 옮기면 그 행이 보인다
    await new Promise((r) => setTimeout(r, 50));
    expect(selected()).toBe('class');
    expect(screen.getByLabelText('분류명 1행')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '기존 항목 고치기' }));
    fireEvent.click(tabs().find((b) => b.dataset.k === 'domain')!);
    expect(await screen.findByDisplayValue('금액N15')).toBeTruthy();
  });
  it('[F-1343] 고치기(?ids=<도메인>&tab=class)는 그대로 도메인 탭 · 찾기 종류 도메인(TP4003c-04 회귀 없음)', async () => {
    const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 })], [DOM]);
    renderApp('/dict-grid?ids=D-1&mode=edit&tab=class', fakeRequest(d.responder).responder);
    await ready();
    await waitFor(() => expect(selected()).toBe('domain'));
    expect(qkv()).toBe('domain');
  });
});
