// @vitest-environment jsdom
// 모델 화면의 단어 후보(T-P3-203) — 후보 대기 수 · 단어 승인 대기 띠 · 예외 창 · 승인 반영 · 사전 패널/자동완성 등록.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Candidate } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { cand } from './candidates/server';

beforeAll(() => installFlowFakes());
let restore: (() => void) | null = null;
afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
  localStorage.clear();
});
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent ?? '');
const here = (attrId: string, attrName: string) => [{ ver: 3, entId: 'e-cust', entName: '고객', attrId, attrName }];

async function open(list: Candidate[], o: { who?: string; post?: Array<{ status: number; body: unknown }> } = {}) {
  const seed = sampleSnapshot();
  seed.entities[0]!.attrs[1]!.s = 'unreg';
  restore = useMemoryPort({ seed }).restore;
  const f = fakeCatalog(meOf(o.who ?? 'tmod'), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } })]);
  const st = { list, posts: [] as Array<{ items: Array<{ name: string; places: unknown[] }> }> };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/dictionary/search') return { status: 200, body: { items: [], mode: 'contains', nextCursor: null, total: 0 } };
    if (u.pathname !== '/api/v1/candidates') return f.responder(url, init);
    if (init.method === 'POST') {
      const b = JSON.parse(String(init.body)) as (typeof st.posts)[number];
      st.posts.push(b);
      const canned = o.post?.shift();
      if (canned) return canned;
      const c = cand({ id: `n${st.posts.length}`, name: b.items[0]!.name, placeCount: b.items[0]!.places.length });
      st.list = [...st.list, c];
      return { status: 200, body: { items: [{ candidate: c, created: true, reopened: false, added: 1 }] } };
    }
    const n = (s: string) => st.list.filter((x) => x.state === s).length;
    return { status: 200, body: { items: st.list, nextCursor: null, total: st.list.length, counts: { all: st.list.length, open: n('open'), converting: n('converting'), done: n('done'), rejected: n('rejected'), guided: n('guided') } } };
  };
  renderApp('/model?area=a1', responder);
  await waitFor(() => expect($('[id="n-e-cust"]')).toBeTruthy());
  return st;
}

describe('단어 후보', () => {
  it('[BH-model-067][BH-model-125][BH-model-126] 후보 대기 수 · 띠 · 속성 이름 → 예외 창 → 기록하면 띠가 사라진다', async () => {
    await open([cand({ name: '고객', here: here('a-cnm', '고객명') }), cand({ id: 'x2', name: '객명', state: 'converting', doc: { id: 'REQ-1', visible: true }, here: [{ ...here('a-cnm', '고객명')[0]!, ver: 2 }] })]);
    await waitFor(() => expect($('#c-cand').textContent).toBe('1'));
    expect(screen.getByRole('link', { name: /후보 대기/ }).getAttribute('href')).toBe('/candidates');
    expect($('#ban-left-t').textContent).toBe('단어 승인 대기 1 — 단어 ‘고객’ 후보 대기: 고객.고객명승인되면 표준이 됩니다. 기다리지 않고 확정 신청하려면 속성을 눌러 건마다 사유를 남기고 예외로 유지하세요.');
    fireEvent.click(within($('#ban-left')).getByRole('button', { name: '고객.고객명' }));
    const dlg = screen.getByRole('dialog', { name: '표준 예외로 유지' });
    expect(dlg.textContent).toContain('고객.고객명');
    fireEvent.change(within(dlg).getByLabelText('사유 *'), { target: { value: '관용' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '예외 기록' }));
    await waitFor(() => expect($('#ban-left')).toBeNull());
    expect(toasts().some((t) => t.includes('예외로 기록했습니다'))).toBe(true);
  });
  it('조회 전용에는 띠가 없다 · 수는 보인다', async () => {
    await open([cand({ name: '고객', here: here('a-cnm', '고객명') })], { who: 'tda' });
    await waitFor(() => expect($('#c-cand').textContent).toBe('1'));
    expect($('#ban-left')).toBeNull();
  });
  it('[BH-model-017] 승인된 후보 — 속성을 조합 가능으로 바꾸고 한 번 알린다', async () => {
    // ‘고객말’은 같은 속성이 발생 위치지만 이름에 들어 있지 않아 바꾸지도 알리지도 않는다
    await open([cand({ name: '고객', state: 'done', here: here('a-cnm', '고객명') }), cand({ id: 'x2', name: '고객말', state: 'done', here: here('a-cnm', '고객명') })]);
    await waitFor(() => expect(toasts()).toContain('후보 ‘고객’ 승인 — 속성 1건을 표준 맞추기에서 다시 판정하세요'));
    expect($('#ban-left')).toBeNull();
    expect(toasts().filter((t) => t.includes('승인 —'))).toHaveLength(1);
  });
  it('[BH-model-080] 사전 패널 [후보 등록] — 고른 엔터티의 미등록 속성이 발생 위치, 수 갱신, 실패하면 [다시 시도]', async () => {
    const st = await open([], { post: [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }] });
    fireEvent.click($('[id="n-e-cust"]'));
    fireEvent.click($('#lt-d'));
    fireEvent.change(await waitFor(() => { expect($('#dict-q')).toBeTruthy(); return $('#dict-q'); }), { target: { value: '수령자' } });
    fireEvent.click($('#dict-cand'));
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(toasts()).toContain('‘수령자’을 단어 후보로 등록했습니다 — 발생 위치 1곳 · DA가 후보 큐에서 처리합니다'));
    expect(st.posts[1]).toEqual({ items: [{ kind: 'word', name: '수령자', places: [{ areaId: 'a1', ver: 3, entId: 'e-cust', entName: '고객', attrId: 'a-cnm', attrName: '고객명' }] }] });
    await waitFor(() => expect($('#c-cand').textContent).toBe('1'));
    fireEvent.click(screen.getByRole('button', { name: '후보 큐 열기' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('/candidates'));
  });
  it('[BH-model-170] 자동완성 ‘단어 후보 등록’ — 속성은 입력대로 남고 그 속성이 발생 위치', async () => {
    const st = await open([]);
    fireEvent.click($('[id="n-e-ord"]'));
    fireEvent.keyDown($('#cv'), { key: 'Enter' });
    const inp = await screen.findByRole('combobox', { name: '속성 이름' });
    fireEvent.change(inp, { target: { value: '수령자명' } });
    fireEvent.mouseDown(await screen.findByText('단어 후보 등록 — ‘수령자명’'));
    await waitFor(() => expect(toasts()).toContain('‘수령자명’을 단어 후보로 등록했습니다 — ‘주문.수령자명’은 승인될 때까지 대기(미준수로 집계)'));
    expect(st.posts[0]!.items[0]).toMatchObject({ name: '수령자명', places: [{ entId: 'e-ord', entName: '주문', attrName: '수령자명' }] });
    expect($('[id="n-e-ord"]').textContent).toContain('수령자명');
    expect(toasts().some((t) => t.startsWith('용어 없이 입력'))).toBe(false);
  });
});
