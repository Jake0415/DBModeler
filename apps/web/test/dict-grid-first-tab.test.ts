// @vitest-environment jsdom
// T-P4-003b — 직접 등록을 열면 첫 탭은 도메인분류(목업 dict-grid.html fresh() tab: 'class' · F-1325 · F-1236 둘째)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { editRowOf, editTabOf, freshState, type EditRow } from '../src/pages/dict-grid/grid';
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
/** 저장본(자동 저장)의 고칠 행 id — 상태 반영이 끝났는지 본다 */
const storedEditIds = (uid = 'tmod'): string[] => {
  const s = JSON.parse(localStorage.getItem(`neodb-grid-${uid}`) ?? 'null') as { edit?: { id: string }[] } | null;
  return (s?.edit ?? []).map((e) => e.id);
};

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
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/domain/D-1' ? held.then(() => inner(url, init)) : inner(url, init);
    renderApp('/dict-grid?ids=D-1&mode=new&tab=class', responder);
    await ready();
    expect(selected()).toBe('class');
    // 지연 응답을 act 안에서 풀고(TP4003c-R13), 고칠 행이 상태(저장본)에 들어간 뒤 탭을 본다 — 고칠 행과 첫 탭은 한 번에 반영된다
    await act(async () => release());
    await waitFor(() => expect(storedEditIds()).toContain('D-1'));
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

// T-P4-003c 수정 3 — 초기 읽기(?ids= · 바구니)가 모두 끝난 뒤 첫 탭을 한 번만 정한다: 응답 순서가 바뀌어도 같은 탭(TP4003c-R12)
describe('[TP4003c-R12][F-1343] ?ids= 와 바구니 표를 함께 열기 — 응답 순서 두 가지', () => {
  const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
  const TERM = detailOf('term', { id: 'T-1', name: '고객번호', ver: 1 });
  type Src = 'ids' | 'basket';
  /** ?ids=T-1 상세 · 바구니 변경 행(D-1) 상세를 붙잡아 두고 first → 나머지 차례로 푼다(앞 응답이 처리된 뒤 다음을 푼다) */
  async function openBoth(path: string, first: Src) {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k1', kind: 'domain', op: 'change', id: 'D-1', ver: 2, name: '금액N15', chg: { 설명: ['a', '바꾼 설명'] } }] }, new Date());
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 }), searchItem({ id: 'T-1', kind: 'term', name: '고객번호', ver: 1 })], [DOM, TERM]);
    const inner = fakeRequest(d.responder).responder;
    const rel: Record<Src, () => void> = { ids: () => {}, basket: () => {} };
    const held: Record<Src, Promise<void>> = { ids: new Promise((r) => (rel.ids = r)), basket: new Promise((r) => (rel.basket = r)) };
    const answered = new Set<Src>();
    const PATH: Record<string, Src> = { '/api/v1/dictionary/term/T-1': 'ids', '/api/v1/dictionary/domain/D-1': 'basket' };
    const responder: Responder = (url, init) => {
      const src = PATH[new URL(url, 'http://x').pathname];
      return src ? held[src].then(() => inner(url, init)).then((r) => (answered.add(src), r)) : inner(url, init);
    };
    renderApp(path, responder);
    await ready();
    expect(selected()).toBe('class');
    const second: Src = first === 'ids' ? 'basket' : 'ids';
    await act(async () => rel[first]());
    await waitFor(() => expect(answered.has(first)).toBe(true));
    await act(async () => rel[second]());
    await waitFor(() => expect(answered.has(second)).toBe(true));
    // 둘 다 반영된 뒤(바구니 표 · 저장본의 고칠 행)
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    await waitFor(() => expect(storedEditIds()).toContain('T-1'));
  }
  for (const first of ['ids', 'basket'] as const) {
    it(`[TP4003c-R12] ?ids=T-1&mode=basket&tab=class — ${first} 응답 먼저: 변경 보기의 첫 변경 행 종류(도메인) 탭 · 찾기 종류 · 변경 행이 보인다(목업 989 · 990)`, async () => {
      await openBoth('/dict-grid?ids=T-1&mode=basket&tab=class', first);
      expect(selected()).toBe('domain');
      expect(qkv()).toBe('domain');
      expect(screen.getByDisplayValue('금액N15')).toBeTruthy();
    });
    it(`[F-1343] ?ids=T-1&mode=basket(주소 tab 없음) — ${first} 응답 먼저: ?ids= 첫 행 종류(용어) 탭 · 찾기 종류(목업 981 · 990)`, async () => {
      await openBoth('/dict-grid?ids=T-1&mode=basket', first);
      expect(selected()).toBe('term');
      expect(qkv()).toBe('term');
    });
  }
});

// T-P4-003c 수정 4 — 읽는 사이 사용자가 고른 탭에도 바구니 변경 보기 진입 보정을 한다(TP4003c-R14 · 목업 864 · 989)
describe('[TP4003c-R14][F-1343] 단어 변경 행 바구니를 주소로 열고 상세 응답 전에 도메인분류 탭을 고르기', () => {
  it('[TP4003c-R14] ?mode=basket&tab=word — 응답 전 도메인분류를 골라도 변경 보기의 첫 변경 행 종류(단어) 탭 · 찾기 종류 단어 · 변경 행이 보인다', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'k1', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', chg: { 설명: ['a', '바꾼 설명'] } }] }, new Date());
    const WORD = detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 });
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'W-1', kind: 'word', name: '고객', ver: 2 })], [WORD]);
    const inner = fakeRequest(d.responder).responder;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let answered = false;
    const responder: Responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/dictionary/word/W-1' ? held.then(() => inner(url, init)).then((r) => ((answered = true), r)) : inner(url, init);
    renderApp('/dict-grid?mode=basket&tab=word', responder);
    await ready();
    // 응답 전에 도메인분류 탭을 고른다(사용자 동작)
    fireEvent.click(tabs().find((b) => b.dataset.k === 'class')!);
    await waitFor(() => expect(selected()).toBe('class'));
    await act(async () => release());
    await waitFor(() => expect(answered).toBe(true));
    await waitFor(() => expect(document.querySelector('#crumb')!.textContent).toBe('기관 사전 · 바구니 표 편집'));
    await waitFor(() => expect(selected()).toBe('word'));
    expect(qkv()).toBe('word');
    // 분류 안내가 아니라 변경 표(변경 행)가 보인다
    expect(screen.queryByText(/도메인분류는 이 화면에서 고치지 않습니다/)).toBeNull();
    expect(screen.getByDisplayValue('고객')).toBeTruthy();
  });
});

// T-P4-003c 수정 4 — 저장본에 이미 있는 행을 가리키는 ?ids= 는 새로 넣은 행이 아니다(TP4003c-R15 · 목업 958 · 982)
describe('[TP4003c-R15][F-1343] ?ids= 가 저장본의 고칠 행만 가리키면 마지막 저장 행 종류', () => {
  it('[TP4003c-R15] 저장본 고칠 행 [도메인 D-1, 단어 W-1] · ?ids=D-1 → 중복은 건너뛰고 마지막 저장 행(단어) 탭 · 찾기 종류 단어', async () => {
    const DOM = detailOf('domain', { id: 'D-1', name: '금액N15', ver: 2 });
    const WORD = detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2 });
    localStorage.setItem('neodb-grid-tmod', JSON.stringify({ ...freshState(), mode: 'edit', tab: 'domain', edit: [editRowOf(DOM), editRowOf(WORD)] }));
    const d = fakeDict(fakeAuth(meOf('tmod')), [searchItem({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 2 }), searchItem({ id: 'W-1', kind: 'word', name: '고객', ver: 2 })], [DOM, WORD]);
    let answered = false;
    const inner = fakeRequest(d.responder).responder;
    const responder: Responder = (url, init) => {
      const p = inner(url, init);
      return new URL(url, 'http://x').pathname === '/api/v1/dictionary/domain/D-1' ? Promise.resolve(p).then((r) => ((answered = true), r)) : p;
    };
    renderApp('/dict-grid?ids=D-1', responder);
    await ready();
    await waitFor(() => expect(answered).toBe(true));
    await waitFor(() => expect(selected()).toBe('word'));
    expect(qkv()).toBe('word');
    // 같은 행을 두 번 넣지 않는다
    expect(storedEditIds()).toEqual(['D-1', 'W-1']);
  });
});
