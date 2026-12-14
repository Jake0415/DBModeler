// @vitest-environment jsdom
// T-P2-406r 화면 — 복구 사본 보관 · 이동 가로채기 · 복구 띠 · 보관본 비교 · 지운 항목 · 가져오기 취소 · 작업본 기록 · 권한(9계정 꼴).
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import * as Y from 'yjs';
import { addEntity, deleteEntity, fromSnapshot, liveItems, type Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { fakeImports, histEntry } from './modelImportServer';
import type { MemoryPortOptions } from '../src/pages/model/collabPort';
import { createRecoverStore, installRecoverStore, memoryKv, recoveryKey, type RecoverStore } from '../src/pages/model/recover/store';
import { installCheckpointPort, memoryCheckpointPort, type Checkpoint, type CheckpointPort, type RestoreReq } from '../src/pages/model/history/checkpointPort';
import { WorkPanel } from '../src/pages/model/panel/WorkPanel';
import { apiCheckpointPort } from '../src/pages/model/history/apiCheckpointPort';
import type { ApiClient, ApiResult } from '@neodb/api-client';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const loc = () => screen.getByTestId('location').textContent;
const toasts = () => $$('#toasts .toast .tx').map((t) => t.textContent ?? '');
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = (state: 'edit' | 'review' = 'edit') => area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state, baseVer: 2, rev: 1 } as never });
const clone = (s: Snapshot): Snapshot => JSON.parse(JSON.stringify(s)) as Snapshot;
const DAY = 864e5;

type Opts = { spy?: Array<{ url: string; method: string; body: unknown }>; port?: MemoryPortOptions; state?: 'edit' | 'review'; kvFail?: boolean; imports?: (f: ReturnType<typeof fakeImports>) => void; seedStore?: (st: RecoverStore) => Promise<void> };
async function open(path: string, who = 'tmod', o: Opts = {}) {
  const kv = memoryKv();
  const store = createRecoverStore(kv, { loadId: 'T' });
  restores.push(installRecoverStore(store));
  await o.seedStore?.(store);
  const mp = useMemoryPort({ seed: sampleSnapshot(), ...o.port });
  restores.push(mp.restore);
  const cat = fakeCatalog(meOf(who), [ERP], [A1(o.state)]);
  const imp = fakeImports(cat.responder);
  o.imports?.(imp);
  const spy = o.spy;
  const view = renderApp(path, spy ? (u, i) => (spy.push({ url: u, method: i.method ?? 'GET', body: typeof i.body === 'string' ? JSON.parse(i.body) : undefined }), imp.responder(u, i)) : imp.responder);
  await waitFor(() => expect($('#world .react-flow__node') ?? $('#cv-start')).toBeTruthy());
  await act(async () => {
    await store.ready();
  });
  return { view, control: mp.control, kv, store, imp, doc: () => mp.control.session!.doc };
}
const edit = (doc: Y.Doc, desc: string) => act(() => doc.transact(() => (doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', desc)));
const more = () => fireEvent.click(screen.getByRole('button', { name: '더 보기' }));


describe('복구 사본 보관 · 이동 가로채기', () => {
  it('[BH-model-503][ERD-C] 끊김 중 편집 2건 → 이동 = 보관 · 묻지 않고 이동 · 다음 화면 토스트 n=2', async () => {
    const { control, view, store, doc } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    edit(doc(), '둘');
    await waitFor(() => expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 연결 끊김'));
    expect($('#ban-off')!.textContent).toContain('이 브라우저에 복구 사본으로 보관합니다');
    await view.go('/mypage');
    await waitFor(() => expect(loc()).toBe('/mypage'));
    await waitFor(() => expect(toasts()).toContain('서버에 저장되지 않은 편집 2건을 이 브라우저에 보관했습니다 — 보관 위치: 마이페이지 › 복구 사본(인사관리 · v3)'));
    const L = await store.list('tmod', 'a1');
    expect(L).toHaveLength(1);
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('둘');
    expect(L[0]!.base.entities.find((e) => e.id === 'e-cust')!.desc).toBe('고객 기본');
  });

  it('[BH-model-129][T-P2-706f] 끊긴 직후(편집 전) 띠 = 목업 107줄 문구(복구 사본으로 보관합니다) · [다시 연결]', async () => {
    const { control } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    const t = $('#ban-off')!.textContent ?? '';
    expect(t).toContain(
      '연결 끊김 — 서버에 저장되지 않은 편집은 이 브라우저에 복구 사본으로 보관합니다(마이페이지 › 복구 사본). 다시 연결되면 서버본이 그대로일 때 바로 저장하고, 그 사이 바뀌었으면 비교해서 고르게 합니다.',
    );
    expect(t).not.toContain('이 화면에만 있습니다');
    expect(within($('#ban-off')!).getByRole('button', { name: '다시 연결' })).toBeTruthy();
  });

  it('[BH-model-503][T-P2-706f] 이동 뒤 토스트 [복구 사본 보기] → 마이페이지 › 복구 사본(/mypage#recovery)', async () => {
    const { control, view, doc } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await waitFor(() => expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 연결 끊김'));
    await view.go('/');
    await waitFor(() => expect(loc()).toBe('/'));
    await waitFor(() => expect(toasts()).toContain('서버에 저장되지 않은 편집 1건을 이 브라우저에 보관했습니다 — 보관 위치: 마이페이지 › 복구 사본(인사관리 · v3)'));
    const b = within($('#toasts')!).getByRole('button', { name: '복구 사본 보기' });
    // 키보드 — 초점을 두고 Enter(네이티브 <button>은 Enter가 click을 낸다. jsdom은 그 기본 동작이 없어 click으로 이어 준다)
    act(() => b.focus());
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.click(b);
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect(screen.getByTestId('location-hash').textContent).toBe('#recovery');
    expect(within($('#toasts')!).queryByRole('button', { name: '복구 사본 보기' })).toBeNull();
    // TP2706f-04: 마이페이지 › 복구 사본 탭이 선택되고 그 패널(사본 목록)이 보인다
    await waitFor(() => expect(screen.getByRole('tab', { name: /^복구 사본/ }).getAttribute('aria-selected')).toBe('true'));
    const panel = screen.getByRole('tabpanel');
    expect(panel.hidden).toBe(false);
    await waitFor(() => expect(within(panel).getByText(/인사관리/)).toBeTruthy());
  });

  it('[BH-model-129][TP2706f-01] 끊긴 채 편집 · 브라우저 보관이 아직 진행 중 = 목업 기본 문구 그대로(‘이 화면에만’ 아님)', async () => {
    const { control, kv, doc } = await open('/model?area=a1');
    const put = kv.put.bind(kv);
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    kv.put = async (k: string, v: unknown) => {
      await gate;
      return put(k, v);
    };
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 연결 끊김');
    expect($('#ban-off')!.textContent).toContain('이 브라우저에 복구 사본으로 보관합니다(마이페이지 › 복구 사본)');
    expect($('#ban-off')!.textContent).not.toContain('이 화면에만 있습니다');
    await act(async () => release());
    await waitFor(() => expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 연결 끊김'));
    expect($('#ban-off')!.textContent).toContain('이 브라우저에 복구 사본으로 보관합니다');
  });

  it('[BH-model-129][TP2706f-01] 끊긴 채 편집 · 브라우저 보관 실패로 확인 = 예외 문구 ‘이 화면에만 있습니다’', async () => {
    const { control, kv, doc } = await open('/model?area=a1');
    kv.fail = true;
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await waitFor(() => expect($('#ban-off')!.textContent).toContain('서버에 저장되지 않은 편집은 이 화면에만 있습니다'));
    expect($('#ban-off')!.textContent).not.toContain('복구 사본으로 보관합니다');
  });

  it('[BH-model-504] 보관도 실패 → 이동 안 함 · 확인 창 · [머무르기] 초점 복귀 · [다시 시도] 안내 · [버리고 이동]', async () => {
    const { control, view, kv, doc } = await open('/model?area=a1');
    kv.fail = true;
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await view.go('/mypage');
    await waitFor(() => expect(screen.getByRole('alertdialog')).toBeTruthy());
    expect(loc()).toBe('/model?area=a1');
    expect($('#lv-t')!.textContent).toBe('저장 안 된 편집을 두고 이동');
    expect($('#lv-d')!.textContent).toBe('마이페이지(으)로 가려고 합니다. 서버에 저장하지 못했고 이 브라우저에도 보관하지 못했습니다(연결 끊김). 지금 떠나면 이 화면의 편집 1건이 사라집니다.');
    expect(document.activeElement).toBe($('#lv-stay'));
    // 초점은 창 안에서만
    fireEvent.keyDown($('#lv-stay')!, { key: 'Tab' });
    expect(document.activeElement).toBe($('#lv-go'));
    fireEvent.click($('#lv-retry')!);
    await waitFor(() => expect($('#lv-msg')!.textContent).toBe('다시 해 봤지만 서버 저장도 브라우저 보관도 되지 않았습니다'));
    fireEvent.keyDown($('#lv-stay')!, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(loc()).toBe('/model?area=a1');
    // 다시 이동 → [버리고 이동]
    await view.go('/mypage');
    await waitFor(() => expect($('#lv-go')).toBeTruthy());
    fireEvent.click($('#lv-go')!);
    await waitFor(() => expect(loc()).toBe('/mypage'));
  });

  it('[BH-model-504] [버리고 이동] — 감사 한 번(POST /audit/client-events model.discard_leave · 영역 · 버전 · 건수 · 이유), 감사가 실패해도 이동한다(F-642)', async () => {
    const spy: Array<{ url: string; method: string; body: unknown }> = [];
    const { control, view, kv, doc } = await open('/model?area=a1', 'tmod', { spy });
    kv.fail = true;
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    edit(doc(), '둘');
    await view.go('/mypage');
    await waitFor(() => expect($('#lv-go')).toBeTruthy());
    fireEvent.click($('#lv-go')!);
    // 가짜 서버에 감사 경로가 없어 404 — 그래도 이동한다
    await waitFor(() => expect(loc()).toBe('/mypage'));
    const sent = spy.filter((s) => s.method === 'POST' && s.url.endsWith('/api/v1/audit/client-events'));
    expect(sent.length).toBe(1);
    expect(sent[0]!.body).toEqual({ event: 'model.discard_leave', areaId: 'a1', ver: 3, unsaved: 2, keepWhy: '연결 끊김' });
  });
  it('[BH-model-504] [머무르기] · [다시 시도]는 감사를 남기지 않는다', async () => {
    const spy: Array<{ url: string; method: string; body: unknown }> = [];
    const { control, view, kv, doc } = await open('/model?area=a1', 'tmod', { spy });
    kv.fail = true;
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await view.go('/mypage');
    await waitFor(() => expect($('#lv-stay')).toBeTruthy());
    fireEvent.click($('#lv-stay')!);
    expect(spy.some((s) => s.url.includes('/audit/client-events'))).toBe(false);
  });

  it('[BH-model-503] 서버 저장이 확인된 편집뿐이면 묻지 않고 그대로 이동(보관본 없음)', async () => {
    const { view, store, doc } = await open('/model?area=a1');
    edit(doc(), '저장됨');
    await view.go('/mypage');
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect(await store.list('tmod')).toEqual([]);
    expect(toasts().some((t) => t.includes('보관했습니다'))).toBe(false);
  });

  it('[BH-model-130][ERD-C] 재연결 뒤 ACK = 보관본 지움 · 1738 꼬리', async () => {
    const { control, store, doc } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await waitFor(async () => expect(await store.list('tmod')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    await waitFor(() => expect(toasts()).toContain('다시 연결했습니다 — 끊긴 동안의 내 편집 1건을 서버에 저장했습니다 · 이 탭의 브라우저 보관본은 지웠습니다'));
    expect(await store.list('tmod')).toEqual([]);
    expect($('#savest')!.textContent).toMatch(/^저장됨\(서버\)/);
  });

  it('[F-031] 편집하지 않은 채 끊겨도 빈 보관본을 만들지 않는다', async () => {
    const { control, store } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await store.list('tmod')).toEqual([]);
    expect($('#savest')!.textContent).not.toContain('보관됨');
  });

  it('[BH-model-034][ERD-C] 권한 회수 중 미저장 편집 = 보관됨 · 잠금 토스트의 보관 갈래', async () => {
    const { control, store, doc } = await open('/model?area=a1');
    act(() => control.setConn('offline'));
    edit(doc(), '잠김 전');
    await waitFor(() => expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 연결 끊김'));
    act(() => control.lock('revoked'));
    await waitFor(() => expect(toasts()).toContain('편집 권한이 회수되어 이 탭의 편집은 서버에 저장하지 않았습니다 — 이 브라우저에 복구 사본으로 보관했습니다(마이페이지 › 복구 사본)'));
    expect($('#savest')!.textContent).toBe('브라우저에 보관됨 · 권한 변경');
    expect(await store.list('tmod')).toHaveLength(1);
  });
});

describe('복구 띠 · 보관본 비교', () => {
  const base = sampleSnapshot();
  const mine = () => {
    const c = clone(base);
    c.entities[0]!.desc = '보관본 설명';
    return c;
  };
  const seed = (copy: Snapshot, o: { at?: number; why?: string; ver?: number; touched?: string[] } = {}) => async (st: RecoverStore) => {
    const s = createRecoverStore(kvOf(st), { loadId: 'OTHER', now: () => o.at ?? Date.now() });
    await s.save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: o.ver ?? 3, why: o.why ?? '연결 끊김', base, copy, update: new Uint8Array([1]), touched: o.touched });
  };
  // 시험 저장소는 같은 메모리 어댑터를 쓴다 — open이 만든 저장소의 어댑터로 다른 탭의 사본을 넣는다
  const kvs = new WeakMap<RecoverStore, ReturnType<typeof memoryKv>>();
  const kvOf = (st: RecoverStore) => kvs.get(st)!;
  async function openWith(path: string, copy: Snapshot | null, o: Opts & { at?: number; serverSeed?: Snapshot; touched?: string[] } = {}) {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    kvs.set(store, kv);
    if (copy) await seed(copy, { at: o.at, touched: o.touched })(store);
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: o.serverSeed ?? sampleSnapshot(), ...o.port });
    restores.push(mp.restore);
    const cat = fakeCatalog(meOf('tmod'), [ERP], [A1(o.state)]);
    const view = renderApp(path, cat.responder);
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    return { view, store, control: mp.control, doc: () => mp.control.session!.doc };
  }

  it('[BH-model-505][Q-S2][BH-model-524] 서버본 그대로(ok) = 띠 문구 · [적용] 바로 · 저장 뒤 보관본 삭제 · 머리 ‘보관본 있음’', async () => {
    const { store, doc } = await openWith('/model?area=a1', mine());
    await waitFor(() => expect($('#ban-rec')).toBeTruthy());
    expect($('#ban-rec-t')!.textContent).toMatch(/^서버에 저장되지 않은 편집이 이 브라우저에 있습니다\(\d+\/\d+ \d\d:\d\d · 바뀐 항목 1개 · 연결 끊김\) — \[적용\]하면 그 편집으로 이어집니다$/);
    expect($('#savest')!.textContent).toMatch(/ · 보관본 있음$/);
    expect(['#rec-cmp', '#rec-apply', '#rec-del', '#rec-view'].every((s) => $(s))).toBe(true);
    fireEvent.click($('#rec-apply')!);
    await waitFor(() => expect(toasts()).toContain('보관본에서 1개 항목을 옮겨 서버에 저장했습니다 — 보관본은 지웠습니다'));
    expect(liveItems(doc()).entities.find((e) => e.id === 'e-cust')!.desc).toBe('보관본 설명');
    expect(await store.list('tmod')).toEqual([]);
    await waitFor(() => expect($('#ban-rec')).toBeNull());
  });

  it('[MS-model-4][BH-model-434][TPG6F09-02] 예시 화면(?state=resolved) = 복구 띠 · [버리기] 없음 · 보관본 그대로(목업 recOthers DEMO → [])', async () => {
    const { store } = await openWith('/model?area=a1&state=resolved', mine());
    await act(async () => {
      await store.ready();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect($('#ban-rec')).toBeNull();
    expect($('#rec-del')).toBeNull();
    expect($('#savest')!.textContent).not.toMatch(/보관본 있음/);
    expect(await store.list('tmod', 'a1')).toHaveLength(1);
  });

  it('[BH-model-505][Q-S3][BH-model-506][BH-model-524] 서버본이 바뀜(changed) = [적용] 없음 · 비교 창 행 수 = 띠 숫자 · 양쪽 다 바뀜 기본 해제 · 고른 것만 적용', async () => {
    const copy = mine();
    copy.entities[2]!.name = '상품(내 것)';
    const server = clone(base);
    server.entities[2]!.name = '상품(동료)';
    const { store, doc } = await openWith('/model?area=a1', copy, { serverSeed: server });
    await waitFor(() => expect($('#ban-rec')).toBeTruthy());
    expect($('#ban-rec-t')!.textContent).toContain('바뀐 항목 2개');
    expect($('#ban-rec-t')!.textContent).toContain('그 사이 서버본이 바뀌어 바로 적용하지 않습니다 — [비교]에서 항목을 골라 적용하세요');
    expect($('#rec-apply')).toBeNull();
    fireEvent.click($('#rec-cmp')!);
    expect($('#rc-t')!.textContent).toMatch(/^보관본 비교 — .* · v3 보관본 ↔ 지금 서버본 v3$/);
    expect($$('#rc-rows tbody tr')).toHaveLength(2);
    const both = $('tr[data-key="E:e-prod"]')!;
    expect(both.textContent).toContain('양쪽 다 바뀜');
    expect(both.textContent).toContain('서버: 상품(동료)');
    expect(both.querySelector<HTMLInputElement>('input')!.checked).toBe(false);
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(true);
    let n = 0;
    doc().on('update', () => (n += 1));
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(toasts()).toContain('보관본에서 1개 항목을 옮겨 서버에 저장했습니다 — 남은 1개 항목은 보관본에 그대로 있습니다'));
    expect(n).toBe(1);
    const s = liveItems(doc());
    expect(s.entities.find((e) => e.id === 'e-cust')!.desc).toBe('보관본 설명');
    expect(s.entities.find((e) => e.id === 'e-prod')!.name).toBe('상품(동료)');
    expect((await store.list('tmod'))[0]!.n).toBe(1);
  });

  it('[BH-model-524][BH-model-506] 새 엔터티 행을 빼면 딸린 속성 행도 빠지고 이유가 창에 보인다', async () => {
    const copy = clone(base);
    copy.entities.push({ id: 'e-new', name: '배송', phys: 'DLV', desc: '', ref: null, imp: null, attrs: [{ id: 'a-dno', name: '배송번호', phys: 'DLV_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null }] });
    await openWith('/model?area=a1', copy);
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    fireEvent.click($('tr[data-key="E:e-new"] input')!);
    expect($('tr[data-key="A:e-new:a-dno"] input')!.matches(':checked')).toBe(false);
    expect($('#rc-msg')!.textContent).toBe('‘배송’에 딸림 — 함께 남김');
    fireEvent.click($('#rc-ok')!);
    expect($('#rc-msg')!.textContent).toBe('옮길 항목을 고르세요');
  });

  it('[F-859][BH-model-507] ?recover=1 · 서버본 바뀜 = 복구 띠가 맨 위(접히지 않음) · 초점 [비교](#rec-cmp) — [적용] 없음 · 창은 열지 않음', async () => {
    const copy = mine();
    copy.entities[2]!.name = '상품(내 것)';
    const server = clone(base);
    server.entities[2]!.name = '상품(동료)';
    await openWith('/model?area=a1&recover=1', copy, { serverSeed: server });
    await waitFor(() => expect(document.activeElement).toBe($('#rec-cmp')));
    expect($('#rec-apply')).toBeNull();
    expect($('#cv-banner > .banner')).toBe($('#ban-rec')); // 띠 묶음 맨 위
    expect($('#ban-rec')!.classList.contains('fold')).toBe(false);
    expect($('#rc-t')).toBeNull();
  });
  it('[F-859][BH-model-507] ?recover=1 · 서버본 그대로 = 초점 [적용](#rec-apply) · ?recover 없으면 초점을 옮기지 않는다', async () => {
    await openWith('/model?area=a1&recover=1', mine());
    await waitFor(() => expect(document.activeElement).toBe($('#rec-apply')));
  });
  it('[F-859][BH-model-507] ?recover 없이 열면 띠만 — 초점은 띠로 가지 않는다(대조)', async () => {
    await openWith('/model?area=a1', mine());
    await waitFor(() => expect($('#rec-apply')).toBeTruthy());
    expect(document.activeElement && $('#ban-rec')!.contains(document.activeElement)).toBe(false);
  });

  it('[BH-model-505][BH-model-507] 잠긴 버전(결재 중) = [적용] 없음 · ?recover=1이면 비교 창 바로 · 비교만', async () => {
    const { store } = await openWith('/model?area=a1&recover=1', mine(), { state: 'review' });
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('#ban-rec-t')!.textContent).toContain('v3은 결재 중이거나 잠겨 적용할 수 없습니다 — 지금 버전(v3)과 비교해 항목별로 옮길 수 있습니다');
    expect($('#rec-apply')).toBeNull();
    expect($('#rc-ok')).toBeNull();
    expect($$('#rc-rows input')).toHaveLength(0);
    expect(await store.list('tmod')).toHaveLength(1);
  });

  it('[BH-model-511][Q-S2] 열 때 만료(30일 지남) 보관본 정리 — 띠 없음', async () => {
    const { store } = await openWith('/model?area=a1', mine(), { at: Date.now() - 31 * DAY });
    await waitFor(async () => expect(await store.list('tmod')).toEqual([]));
    expect($('#ban-rec')).toBeNull();
  });

  it('[BH-model-505] [버리기] = 지웠을 때만 ‘버렸습니다’ + [되살리기]', async () => {
    const { store } = await openWith('/model?area=a1', mine());
    await waitFor(() => expect($('#rec-del')).toBeTruthy());
    fireEvent.click($('#rec-del')!);
    await waitFor(() => expect(toasts().some((t) => /^브라우저에 보관한 편집\(.* · 바뀐 항목 1개\)을 버렸습니다$/.test(t))).toBe(true));
    expect(await store.list('tmod')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '되살리기' }));
    await waitFor(async () => expect(await store.list('tmod')).toHaveLength(1));
  });

  it('[TP2406r2-R1-04][BH-model-505] 순변경 0 사본(잡은 항목만) [버리기] → [되살리기] = 잡은 항목까지 되살아나 다시 비교에 나온다', async () => {
    const server = clone(base);
    server.entities[0]!.desc = '서버 C'; // 내 마지막 되돌림(기준값)은 서버에 못 감
    const key = `E:${base.entities[0]!.id}`;
    const { store } = await openWith('/model?area=a1', clone(base), { serverSeed: server, touched: [key] });
    await waitFor(() => expect($('#ban-rec-t')!.textContent).toContain('바뀐 항목 1개'));
    fireEvent.click($('#rec-del')!);
    await waitFor(async () => expect(await store.list('tmod')).toEqual([]));
    fireEvent.click(screen.getByRole('button', { name: '되살리기' }));
    await waitFor(async () => expect(await store.list('tmod')).toHaveLength(1));
    expect((await store.list('tmod'))[0]!.touched).toEqual([key]);
    await waitFor(() => expect($('#ban-rec-t')!.textContent).toContain('바뀐 항목 1개'));
  });

  it('[BH-model-505] 다른 사용자의 보관본은 보이지 않는다', async () => {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    await createRecoverStore(kv, { loadId: 'U2' }).save({ user: 'tbiz', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: mine(), update: new Uint8Array() });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: sampleSnapshot() });
    restores.push(mp.restore);
    renderApp('/model?area=a1', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect($('#ban-rec')).toBeNull();
    expect(kv.data.has(recoveryKey('tbiz', 'a1', 3, 'U2'))).toBe(true);
  });
});

describe('지운 항목', () => {
  const trashed = (doc: Y.Doc) => {
    deleteEntity(doc, 'e-prod', { by: 'tmod', at: '2026-12-08T01:00:00.000Z', grp: 'g1' });
    deleteEntity(doc, 'e-cust', { by: 'u-x', at: '2026-12-08T02:00:00.000Z', grp: 'g2' });
  };
  it('[BH-model-514][BH-model-515][F-035][W-2] 더 보기 › 지운 항목 = 묶음 2개 · [되살리기] = 같은 id · 캔버스 즉시 갱신 · 끝이 지워진 관계는 이유 토스트', async () => {
    const { doc } = await open('/model?area=a1');
    act(() => {
      const d = doc();
      d.transact(() => trashed(d));
      deleteEntity(d, 'e-ord', { by: 'tmod', grp: 'g3' });
    });
    more();
    expect($('#mi-trash-n')!.textContent).toBe('3묶음');
    fireEvent.click($('#mi-trash')!);
    expect($('#pn-work')).toBeTruthy();
    const rows = $$('#wk-trash .wk-row');
    expect(rows.map((r) => r.querySelector('b')!.textContent)).toEqual(['엔터티 삭제 · 주문', '엔터티 삭제 · 고객', '엔터티 삭제 · 상품']);
    expect(rows[1]!.textContent).toContain('엔터티 1 · 관계 1');
    expect(rows[1]!.textContent).toContain('다른 사용자');
    expect(rows[2]!.textContent, '나도 이름으로(목업 uName)').toContain('시험 모델러(외주)');
    expect($('#n-e-cust')).toBeNull();
    fireEvent.click(rows[1]!.querySelector('[data-wtr]')!);
    await waitFor(() => expect($('#n-e-cust')).toBeTruthy());
    expect(toasts()).toContain('엔터티 삭제 · 고객 — 1개 항목을 같은 id로 되살렸습니다 · 1개는 되살리지 못했습니다(끝 엔터티가 지워진 관계)');
    // 되살리기 토스트 [실행 취소](목업 model.html 2477 undoAction) — 누르면 다시 지운 상태
    const undo = $$('#toasts .toast').find((t) => (t.textContent ?? '').includes('같은 id로 되살렸습니다'))!.querySelector<HTMLButtonElement>('button')!;
    expect(undo.textContent).toBe('실행 취소');
    fireEvent.click(undo);
    await waitFor(() => expect($('#n-e-cust')).toBeNull());
    fireEvent.click($$('#wk-trash .wk-row').find((r) => r.querySelector('b')!.textContent === '엔터티 삭제 · 고객')!.querySelector('[data-wtr]')!);
    await waitFor(() => expect($('#n-e-cust')).toBeTruthy());
    // 끝이 지워진 관계는 그 묶음에 남는다(되살리지 못한 것)
    expect($$('#wk-trash .wk-row').map((r) => r.querySelector('b')!.textContent)).toEqual(['엔터티 삭제 · 주문', '관계 삭제 · 주문하다', '엔터티 삭제 · 상품']);
    // T-P3-015a(BH-model-514): 편집 역할이면 묶음마다 [완전히 지우기…]
    expect($$('#wk-trash .wk-row').every((r) => r.querySelector('[data-wtp]')?.textContent === '완전히 지우기…')).toBe(true);
  });

  it('[BH-model-514] 없으면 ‘지운 항목이 없습니다’ · ?trash로 바로 열림', async () => {
    await open('/model?area=a1&trash=1');
    expect($('#pn-work')).toBeTruthy();
    expect($('#wk-trash')!.textContent).toContain('지운 항목이 없습니다');
  });

  it('[BH-model-523][F-025][model.view] 결재 중 = 흐리게 + 이유 · 역할 없음(tview) = 버튼 숨김 · 목록은 보임', async () => {
    const r1 = await open('/model?area=a1&trash=1', 'tmod', { state: 'review' });
    act(() => r1.doc().transact(() => deleteEntity(r1.doc(), 'e-prod', { by: 'tmod', grp: 'g1' })));
    expect($('#wk-why')!.textContent).toBe('결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요 — 목록과 비교는 볼 수 있습니다.');
    const b = $('[data-wtr]')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(b);
    expect(toasts()).toContain('결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요');
    expect($('#n-e-prod')).toBeNull();
    cleanup();
    const r2 = await open('/model?area=a1&trash=1', 'tview');
    act(() => r2.doc().transact(() => deleteEntity(r2.doc(), 'e-prod', { by: 'tmod', grp: 'g1' })));
    expect($$('#wk-trash .wk-row')).toHaveLength(1);
    expect($('[data-wtr]')).toBeNull();
    expect($('#wk-whybox')!.textContent).toBe('');
    more();
    expect($('#mi-trash')).toBeNull();
    expect($('#mi-impundo')).toBeNull();
  });
});

describe('가져오기 취소', () => {
  // 계약에 버전이 오면(현재 버전 묶음) — ver 칸이 있는 이력만 취소 대상(TP2406r-08)
  const verEntry = (o: Parameters<typeof histEntry>[0] = {}) => ({ ...histEntry(o), ver: 3 }) as ReturnType<typeof histEntry>;
  it('[BH-model-517][BH-model-518][W-1] 띠 · dryRun 목록(가져온 뒤 고침 기본 남김 · 지움 · 다시 가져옴 못 고름) · 두 번 눌러 실행', async () => {
    const { imp } = await open('/model?area=a1', 'tmod', {
      imports: (f) => {
        f.history = [verEntry({ id: 'imp-1', tables: 3, fileName: '인사.xlsx' })];
        f.undoPlan = { areaDeleted: false, changeBatchId: null, dryRun: true, relations: 1, remove: 2, seq: 7, edited: [
          { at: '2026-12-08T02:00:00.000Z', by: 'u2', byName: '박설계', itemId: 'e-x', name: '사원', removed: false },
          { at: '2026-12-08T02:00:00.000Z', by: 'u2', byName: '박설계', itemId: 'e-y', name: '부서', removed: true },
        ] };
        // TPFC1-01: 함께 지울 항목을 고르면 서버가 지울 것 · 관계를 다시 센다(계획 seq도 새로)
        // 실제 서버 형태(R1-01): 이번 계획에 든 항목(alsoRemove)은 edited.removed = true로 온다
        f.undoPlanFor = (also) =>
          also.includes('e-x') ? { ...f.undoPlan, remove: 3, relations: 2, seq: 8, edited: f.undoPlan.edited.map((x) => (x.itemId === 'e-x' ? { ...x, removed: true } : x)) } : f.undoPlan;
      },
    });
    await waitFor(() => expect($('#ban-imp')).toBeTruthy());
    expect($('#ban-imp-t')!.textContent).toMatch(/^모델 엑셀 가져오기 · .* — 엔터티 3개가 남아 있습니다\(인사\.xlsx\)\. 잘못 가져왔으면 이 가져오기가 만든 것만 되돌릴 수 있습니다 — 이 버전 확정 전까지, 다른 편집을 한 뒤에도\.$/);
    fireEvent.click($('#imp-undo')!);
    await waitFor(() => expect($('#iu-sum')).toBeTruthy());
    // 항목 7 — 26 §8-1 ‘확인’ · 목업 import-excel.html 733: 가져온 뒤 고친 항목 = edited 중 남김(지워진 것 · 고른 것 제외)
    expect($('#iu-sum')!.textContent).toBe('지울 것 2 · 가져온 뒤 고친 항목 1(남김) · 함께 지워지는 관계 1');
    expect($('[data-iu="e-x"]')!.matches(':checked')).toBe(false);
    expect($('[data-iu="e-y"]')!.matches(':disabled')).toBe(true);
    fireEvent.click($('[data-iu="e-x"]')!);
    // TPFC1-01: 고른 것(alsoRemove)으로 dryRun을 다시 불러 세 수치를 서버 응답대로
    await waitFor(() => expect($('#iu-sum')!.textContent).toBe('지울 것 3 · 가져온 뒤 고친 항목 0(남김) · 함께 지워지는 관계 2'));
    expect(imp.sent.filter((s) => s.op === 'undo').map((s) => s.body)).toEqual([{ dryRun: true }, { dryRun: true, alsoRemove: ['e-x'] }]);
    // R1-01: 사용자가 고른 항목은 서버가 removed로 돌려줘도 잠그지 않는다 — 해제하면 다시 셈
    expect($('[data-iu="e-x"]')!.matches(':checked')).toBe(true);
    expect($('[data-iu="e-x"]')!.matches(':disabled')).toBe(false);
    expect($('[data-iu="e-y"]')!.matches(':disabled')).toBe(true);
    fireEvent.click($('[data-iu="e-x"]')!);
    await waitFor(() => expect($('#iu-sum')!.textContent).toBe('지울 것 2 · 가져온 뒤 고친 항목 1(남김) · 함께 지워지는 관계 1'));
    expect($('[data-iu="e-x"]')!.matches(':checked')).toBe(false);
    expect(imp.sent.filter((s) => s.op === 'undo').map((s) => s.body)[2]).toEqual({ dryRun: true });
    fireEvent.click($('[data-iu="e-x"]')!);
    await waitFor(() => expect($('#iu-sum')!.textContent).toBe('지울 것 3 · 가져온 뒤 고친 항목 0(남김) · 함께 지워지는 관계 2'));
    fireEvent.click($('#iu-ok')!);
    expect($('#iu-ok')!.textContent).toBe('한 번 더 눌러 가져오기 취소');
    expect(imp.sent.filter((s) => s.op === 'undo')).toHaveLength(4);
    fireEvent.click($('#iu-ok')!);
    await waitFor(() => expect(toasts()).toContain('가져오기 취소 — 엔터티 3개 · 관계 2개를 지운 항목으로 보냈습니다 · 지운 항목에서 같은 id로 되살릴 수 있습니다'));
    const run = imp.sent.filter((s) => s.op === 'undo')[4]!;
    expect(run.body).toEqual({ dryRun: false, seq: 8, alsoRemove: ['e-x'] });
    expect(run.ifMatch).toBe('5');
    expect($('#iu-t')).toBeNull();
  });

  it('[TPFC1-R1-02] 고른 뒤 다시 세기(dryRun)가 실패하면 고르기를 마지막으로 센 상태로 되돌리고 이유 — 실행은 보이는 선택 · 그 계획으로만', async () => {
    const { imp } = await open('/model?area=a1', 'tmod', {
      imports: (f) => {
        f.history = [verEntry({ id: 'imp-1', tables: 3 })];
        f.undoPlan = { areaDeleted: false, changeBatchId: null, dryRun: true, relations: 1, remove: 2, seq: 7, edited: [{ at: '2026-12-08T02:00:00.000Z', by: 'u2', byName: '박설계', itemId: 'e-x', name: '사원', removed: false }] };
        f.undoPlanFor = (also) => (also.includes('e-x') ? { ...f.undoPlan, remove: 3, relations: 2, seq: 8 } : f.undoPlan);
      },
    });
    await waitFor(() => expect($('#imp-undo')).toBeTruthy());
    fireEvent.click($('#imp-undo')!);
    await waitFor(() => expect($('#iu-sum')).toBeTruthy());
    imp.queue.undo = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } }];
    fireEvent.click($('[data-iu="e-x"]')!);
    await waitFor(() => expect($('#iu-msg')!.textContent).toBe('고른 항목으로 다시 세지 못해 선택을 마지막으로 센 상태로 되돌렸습니다 — 다시 고르세요'));
    expect($('[data-iu="e-x"]')!.matches(':checked')).toBe(false);
    expect($('#iu-sum')!.textContent).toBe('지울 것 2 · 가져온 뒤 고친 항목 1(남김) · 함께 지워지는 관계 1');
    fireEvent.click($('#iu-ok')!);
    fireEvent.click($('#iu-ok')!);
    await waitFor(() => expect(imp.sent.filter((s) => s.op === 'undo' && !(s.body as { dryRun: boolean }).dryRun)).toHaveLength(1));
    // 보이는 선택(없음)과 그 계획(seq 7)으로만 — 실패한 선택(e-x)은 보내지 않음
    expect(imp.sent.filter((s) => s.op === 'undo').at(-1)!.body).toEqual({ dryRun: false, seq: 7 });
  });

  it('[BH-model-518][W-1] 403(서버 재검사) = 토스트 이유 · 창 닫힘 · [닫기] 띠 안내', async () => {
    await open('/model?area=a1', 'tmod', {
      imports: (f) => {
        f.history = [verEntry()];
        f.queue.undo = [{ status: 403, body: { code: 'FORBIDDEN_ROLE', message: '권한이 없습니다. 이 작업을 할 수 없습니다. 관리자에게 문의하세요' } }];
      },
    });
    await waitFor(() => expect($('#imp-undo')).toBeTruthy());
    fireEvent.click($('#imp-undo')!);
    await waitFor(() => expect(toasts()).toContain('권한 · 결재 상태가 바뀌어 되돌릴 수 없습니다(편집 권한 회수 · 확정 신청 · 잠금) — 모델에서 직접 고치세요.'));
    expect($('#iu-t')).toBeNull();
    fireEvent.click($('#imp-hide')!);
    expect($('#ban-imp')).toBeNull();
    expect(toasts()).toContain('안내를 닫았습니다 — 더 보기 › 가져오기 취소에서 언제든 할 수 있습니다');
  });

  it('[BH-model-517][BH-model-523] 결재 중 = 띠 없음 · 더 보기 가져오기 취소 흐리게 + 이유', async () => {
    await open('/model?area=a1', 'tmod', { state: 'review', imports: (f) => (f.history = [verEntry()]) });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect($('#ban-imp')).toBeNull();
    more();
    await waitFor(() => expect($('#mi-impundo-t')!.textContent).toMatch(/^가져오기 취소\(.* · 2개\)…$/));
    expect($('#mi-impundo')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#mi-impundo-why')!.textContent).toBe(', 사용할 수 없음: 결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요');
  });

  it('[F-590][BH-model-517] 이력 행 ver = 지금 버전인 가져오기만 — 다른 버전 · 버전 모름(null) · 취소함은 띠 · 메뉴 · 패널에 없음', async () => {
    await open('/model?area=a1&trash=1', 'tmod', {
      imports: (f) =>
        (f.history = [
          histEntry({ id: 'imp-old', ver: 2, undoableHere: false }),
          histEntry({ id: 'imp-null', ver: null, undoableHere: false }),
          histEntry({ id: 'imp-undone', ver: 3, status: 'undone', undoable: false, undoableHere: false }),
        ]),
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect($('#ban-imp')).toBeNull();
    more();
    const mi = $('#mi-impundo');
    expect(mi === null || mi.getAttribute('aria-disabled') === 'true').toBe(true);
    expect($('[data-wiu]')).toBeNull();
  });

  it('[F-590] 편집 중 버전이어도 서버가 이 버전에서 취소할 수 없다고 하면(undoableHere false) 띠를 그리지 않음 · 고치면 그림', async () => {
    await open('/model?area=a1', 'tmod', { imports: (f) => (f.history = [histEntry({ id: 'imp-1', ver: 3, undoableHere: false })]) });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect($('#ban-imp')).toBeNull();
    cleanup();
    await open('/model?area=a1', 'tmod', { imports: (f) => (f.history = [histEntry({ id: 'imp-1', ver: 3, undoableHere: true })]) });
    await waitFor(() => expect($('#ban-imp')).toBeTruthy());
  });
});

describe('작업본 기록(포트 · 가짜 서버)', () => {
  it('[BH-model-519] 실제 포트가 없으면 작업본 기록 메뉴 · 탭을 숨긴다(계약 없음)', async () => {
    await open('/model?area=a1&trash=1');
    expect($('#wk-tab-cps')).toBeNull();
    more();
    expect($('#mi-work')).toBeNull();
    expect($('#mi-trash')).toBeTruthy();
  });

  it('[BH-model-519][BH-model-520][BH-model-521][BH-model-522][W-4][W-5] 시점 목록 · 비교 행 · 고른 항목 되돌리기 · 전체 되돌리기 두 번 확인', async () => {
    const cp = sampleSnapshot();
    const port = memoryCheckpointPort([
      { id: 'c1', kind: 'before_import', at: '2026-12-08T01:00:00.000Z', by: 'tmod', byName: '시험 모델러', label: '엑셀 가져오기 직전', doc: cp },
      { id: 'c0', kind: 'confirmed', at: null, by: null, byName: null, label: 'v2 확정본', doc: cp },
    ]);
    restores.push(installCheckpointPort(port));
    const { doc } = await open('/model?area=a1');
    act(() => {
      const d = doc();
      deleteEntity(d, 'e-prod', { by: 'tmod', grp: 'gx' });
      d.transact(() => (d.getMap('entities').get('e-cust') as Y.Map<unknown>).set('name', '고객(지금)'));
    });
    more();
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect($$('#wk-cps .wk-row:not(.wk-w2)')).toHaveLength(2));
    const rows = $$('#wk-cps .wk-row:not(.wk-w2)');
    expect(rows[0]!.textContent).toContain('가져오기 직전');
    expect(rows[0]!.textContent).toContain('엔터티 3 · 속성 5 · 관계 1');
    expect(rows[1]!.textContent).toContain('v2 확정본');
    expect($('#wk-name')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(rows[0]!.querySelector('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('#rc-t')!.textContent).toBe('시점 비교 — ‘엑셀 가져오기 직전’ ↔ 지금 작업본 v3');
    expect($('tr[data-key="E:e-prod"]')!.textContent).toContain('되살아남');
    expect($('tr[data-key="E:e-cust"]')!.textContent).toContain('값 되돌림');
    // 고른 항목만
    fireEvent.click($('tr[data-key="E:e-cust"] input')!);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(toasts().some((t) => t.startsWith('시점으로 되돌리기 — 1개 항목을 ‘엑셀 가져오기 직전’ 시점 값으로 고쳤습니다'))).toBe(true));
    expect(liveItems(doc()).entities.map((e) => e.id)).toContain('e-prod');
    expect(liveItems(doc()).entities.find((e) => e.id === 'e-cust')!.name).toBe('고객(지금)');
    // 전체 되돌리기 — 두 번 확인
    fireEvent.click($$('#wk-cps [data-wcp]')[0]!);
    await waitFor(() => expect($('#cp-all')).toBeTruthy());
    fireEvent.click($('#cp-all')!);
    fireEvent.click(screen.getByRole('button', { name: '계속' }));
    expect(screen.getByText('한 번 더 확인')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '전체 되돌리기' }));
    await waitFor(() => expect(toasts().some((t) => t.startsWith('전체 되돌리기 — 1개 항목을'))).toBe(true));
    expect(liveItems(doc()).entities.find((e) => e.id === 'e-cust')!.name).toBe('고객');
    expect(port.restored.map((r) => r.all)).toEqual([false, true]);
  });

  it('[BH-model-520] 같으면 ‘지금 작업본이 그 시점과 같습니다’ · 역할 없음(tview)은 비교만', async () => {
    restores.push(installCheckpointPort(memoryCheckpointPort([{ id: 'c1', kind: 'daily_first', at: '2026-12-08T01:00:00.000Z', by: 'tmod', byName: '김', label: '하루 첫 저장', doc: sampleSnapshot() }])));
    await open('/model?area=a1', 'tview');
    more();
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    expect($('#wk-name')).toBeNull();
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect(screen.getByText('지금 작업본이 그 시점과 같습니다 — 되돌릴 것이 없습니다.')).toBeTruthy();
    expect($('#rc-ok')).toBeNull();
    expect($('#cp-all')).toBeNull();
  });
});

describe('작업본 기록(실제 포트 — 406kb API 어댑터 · T-P2-406r2)', () => {
  type Res = ApiResult<unknown>;
  const ok = (data: unknown): Res => ({ ok: true, status: 200, data, etag: null });
  const fail = (status: number, code: string): Res => ({ ok: false, status, error: { code, message: code } as never });
  /** 생성 클라이언트 흉내 — 같은 operation이 여러 번이면 차례로(마지막 것 반복) */
  function api(table: Record<string, Res | Res[]>) {
    const calls: Array<{ id: string; args: { body?: unknown; headers?: Record<string, string> } }> = [];
    const n: Record<string, number> = {};
    const client = {
      call: async (id: string, args: never) => {
        calls.push({ id, args });
        const r = table[id];
        if (!r) throw new Error(`예상하지 못한 호출 ${id}`);
        const i = (n[id] = (n[id] ?? 0) + 1);
        return Array.isArray(r) ? r[Math.min(i, r.length) - 1] : r;
      },
    } as unknown as ApiClient;
    return { client, calls };
  }
  const cp = sampleSnapshot();
  const list = ok({
    items: [{ id: '9-before_import', seq: 9, kind: 'before_import', label: '엑셀 가져오기 직전', at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '시험 모델러', stats: { entities: 3, attrs: 5, relations: 1 } }],
    nextCursor: null,
    confirmed: { id: 'confirmed', at: '2026-12-01T00:00:00.000Z', baseVer: 2, stats: null },
    versionState: 'edit',
  });
  const detail = ok({ id: '9-before_import', kind: 'before_import', label: '엑셀 가져오기 직전', at: '2026-12-08T01:00:00.000Z', by: 'u1', byName: '시험 모델러', schemaVer: 1, seq: 9, snapshot: cp, stats: null });
  const changes = ok({ fromSeq: 9, toSeq: 42, items: [{ itemKey: 'e-cust', lastAt: '2026-12-08T02:00:00.000Z', lastSeq: 41, users: [{ id: 'u-other', name: '박동료' }] }] });
  const restored = ok({ applied: 1, changeBatchId: 'b1', replayed: false, seqFrom: 43, seqTo: 43 });
  /** e-prod 지움 · e-cust 이름 바꿈(남이 바꿈) 뒤 작업본 기록 › 첫 시점 비교 창 */
  async function openCmp(table: Record<string, Res | Res[]>, o: Opts = {}) {
    const A = api({ modelCheckpointsList: list, modelCheckpointGet: detail, modelCheckpointChanges: changes, ...table });
    restores.push(installCheckpointPort(apiCheckpointPort(A.client)));
    const { doc } = await open('/model?area=a1', 'tmod', o);
    act(() => {
      const d = doc();
      deleteEntity(d, 'e-prod', { by: 'tmod', grp: 'gx' });
      d.transact(() => (d.getMap('entities').get('e-cust') as Y.Map<unknown>).set('name', '고객(지금)'));
    });
    more();
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect($$('#wk-cps .wk-row:not(.wk-w2)')).toHaveLength(2));
    fireEvent.click($$('#wk-cps [data-wcp]')[0]!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    return { A, doc };
  }

  it('[BH-model-519][BH-model-520][BH-model-521] 실제 API — 목록(끝에 확정본) · 남이 바꿈 기본 해제 · 고른 항목 되돌리기는 서버가(pick · baseSeq · 멱등 키) · 로컬 문서를 흉내 내 바꾸지 않는다', async () => {
    const { A, doc } = await openCmp({ modelCheckpointRestore: restored });
    const rows = $$('#wk-cps .wk-row:not(.wk-w2)');
    expect(rows[0]!.textContent).toContain('엔터티 3 · 속성 5 · 관계 1');
    expect(rows[1]!.textContent).toContain('v2 확정본');
    expect(rows[1]!.textContent).toContain('마지막 확정본으로');
    expect($('tr[data-key="E:e-cust"]')!.textContent).toContain('남이 바꿈 · 박동료');
    expect($<HTMLInputElement>('tr[data-key="E:e-cust"] input')!.checked).toBe(false);
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(true);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(toasts().some((t) => t.startsWith('시점으로 되돌리기 — 1개 항목을 ‘엑셀 가져오기 직전’ 시점 값으로 고쳤습니다'))).toBe(true));
    const call = A.calls.find((c) => c.id === 'modelCheckpointRestore')!;
    expect(call.args.body).toEqual({ mode: 'pick', keys: ['E:e-prod'], baseSeq: 0 }); // min(toSeq 42, ACK 순번 없음 0) — D-065
    expect(call.args.headers!['Idempotency-Key']).toBeTruthy();
    expect(liveItems(doc()).entities.map((e) => e.id)).not.toContain('e-prod'); // 서버가 바꾸고 공동 편집 갱신으로 온다
    expect($('#rc-t')).toBeNull();
  });

  it('[BH-model-521][BH-model-523] 409 저장본 바뀜 → 다시 읽어 비교해 보여 주고 멈춤 · 409 결재 중 → 목업 문구가 창에 남는다', async () => {
    const { A } = await openCmp({ modelCheckpointRestore: [fail(409, 'RESTORE_PLAN_CHANGED'), fail(409, 'LOCK_HELD')] });
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('다른 사람 편집을 아직 받지 못했을 수 있습니다 — 잠시 뒤 다시 하세요'));
    expect(A.calls.filter((c) => c.id === 'modelCheckpointGet')).toHaveLength(2); // 다시 읽음
    expect($('#rc-t')).toBeTruthy();
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요'));
  });

  it('[TP2406r2-04][BH-model-521] 409 저장본 바뀜 뒤 다시 비교해도 그대로인 행의 수동 해제는 유지된다 — 다음 요청에도 빠진다', async () => {
    const { A, doc } = await openCmp({ modelCheckpointRestore: [fail(409, 'RESTORE_PLAN_CHANGED'), restored] });
    act(() => {
      const d = doc();
      d.transact(() => (d.getMap('entities').get('e-ord') as Y.Map<unknown>).set('desc', '주문(지금)'));
    });
    // 지금 창은 e-ord 편집 전 행 — 다시 열어 e-ord 행까지 보이게 한다
    fireEvent.click($('#rc-no')!);
    fireEvent.click($$('#wk-cps [data-wcp]')[0]!);
    await waitFor(() => expect($('tr[data-key="E:e-ord"]')).toBeTruthy());
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(true);
    fireEvent.click($('tr[data-key="E:e-prod"] input')!); // 수동 해제
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(false);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('다른 사람 편집을 아직 받지 못했을 수 있습니다 — 잠시 뒤 다시 하세요'));
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(false); // 그대로인 행 — 해제 유지
    expect($<HTMLInputElement>('tr[data-key="E:e-ord"] input')!.checked).toBe(true);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(A.calls.filter((c) => c.id === 'modelCheckpointRestore')).toHaveLength(2));
    const second = A.calls.filter((c) => c.id === 'modelCheckpointRestore')[1]!.args.body as { keys: string[] };
    expect(second.keys).toContain('E:e-ord');
    expect(second.keys).not.toContain('E:e-prod');
  });

  it('[TP2406r2-R1-03][BH-model-521] 재비교 — 같은 칸이라도 보이는 값이 B → C로 바뀐 행은 수동 해제를 잇지 않고 다시 기본 선택', async () => {
    const { doc } = await openCmp({ modelCheckpointRestore: fail(409, 'RESTORE_PLAN_CHANGED') });
    const setOrd = (v: string) =>
      act(() => {
        const d = doc();
        d.transact(() => (d.getMap('entities').get('e-ord') as Y.Map<unknown>).set('desc', v));
      });
    setOrd('B');
    fireEvent.click($('#rc-no')!);
    fireEvent.click($$('#wk-cps [data-wcp]')[0]!);
    await waitFor(() => expect($('tr[data-key="E:e-ord"]')).toBeTruthy());
    fireEvent.click($('tr[data-key="E:e-ord"] input')!); // 수동 해제(값 B를 보고)
    setOrd('C'); // 확인하는 사이 값이 C로
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('다른 사람 편집을 아직 받지 못했을 수 있습니다 — 잠시 뒤 다시 하세요'));
    expect($<HTMLInputElement>('tr[data-key="E:e-ord"] input')!.checked).toBe(true); // 값이 바뀐 행 — 다시 기본
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(true); // 그대로인 행 — 이전 선택 그대로
  });

  it('[TP2406r2-R1-03][BH-model-522] 전체 되돌리기 409 재비교에도 이전 체크 상태를 넘긴다 — 그대로인 행의 수동 해제 유지', async () => {
    await openCmp({ modelCheckpointRestore: fail(409, 'RESTORE_PLAN_CHANGED') });
    fireEvent.click($('tr[data-key="E:e-prod"] input')!);
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(false);
    fireEvent.click($('#cp-all')!);
    fireEvent.click(screen.getByRole('button', { name: '계속' }));
    fireEvent.click(screen.getByRole('button', { name: '전체 되돌리기' }));
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('다른 사람 편집을 아직 받지 못했을 수 있습니다 — 잠시 뒤 다시 하세요'));
    expect($<HTMLInputElement>('tr[data-key="E:e-prod"] input')!.checked).toBe(false);
  });

  /** WorkPanel 단독 — 시점 c1(toSeq 42) · e-prod 지움 */
  function panelOf(o: { why?: string | null; two?: boolean } = {}) {
    const cpDoc = sampleSnapshot();
    const reqs: RestoreReq[] = [];
    const toastsSeen: string[] = [];
    /** 시점 조회 응답 — toSeq = /changes가 읽은 순번 · changes = 그 이력 · gate = 응답을 늦춤 · gets = 조회 횟수 */
    const srv: { toSeq: number; changes: Map<string, { id: string; name: string | null }[]>; gate: Promise<void> | null; gets: number } = { toSeq: 42, changes: new Map(), gate: null, gets: 0 };
    const port: CheckpointPort = {
      list: async () => [
        { id: 'c1', kind: 'daily_first', kindLabel: '하루 첫 저장', label: '하루 첫 저장', at: null, by: null, byName: null, n: null },
        ...(o.two ? [{ id: 'c2', kind: 'daily_first' as const, kindLabel: '하루 첫 저장', label: '둘째 시점', at: null, by: null, byName: null, n: null }] : []),
      ],
      get: async (_a, _v, id) => {
        srv.gets += 1;
        const label = id === 'c2' ? '둘째 시점' : '하루 첫 저장';
        const res: Checkpoint = { id, kind: 'daily_first', kindLabel: '하루 첫 저장', label, at: null, by: null, byName: null, n: null, doc: cpDoc, baseSeq: srv.toSeq, changes: new Map(srv.changes) };
        // gate는 걸린 뒤 첫 조회 하나만 늦춘다
        const g = srv.gate;
        srv.gate = null;
        if (g) await g;
        return res;
      },
      restore: async (r) => (reqs.push(r), { ok: true, n: 1 }),
    };
    const d = fromSnapshot(cpDoc);
    deleteEntity(d, 'e-prod', { by: 'tmod', grp: 'gx' });
    const props = (appliedSeq: number | null) => ({
      tab: 'cps' as const, setTab: () => {}, onClose: () => {}, doc: d, rev: 0, me: 'tmod', area: 'a1', ver: 3, appliedSeq, act: true, why: o.why ?? null, canRun: () => true,
      names: () => undefined, imports: [], onUndoImport: () => {}, canUndo: () => false, cps: port, reload: 0, toast: (t: string) => void toastsSeen.push(t),
    });
    return { reqs, props, toastsSeen, srv, d };
  }
  const SYNCING = '동기화 중이라 되돌릴 수 없습니다';

  it('[F-624][TP2406r2-R1-02][BH-model-522] baseSeq = 비교를 만들 때의 collab 반영 순번(HTTP toSeq 42 아님) — 비교 때 40 → 확인 중 42로 커져도 요청 baseSeq 40', async () => {
    const { reqs, props } = panelOf();
    const v = render(createElement(WorkPanel, props(40)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('#rc-ok')!.getAttribute('aria-disabled')).toBeNull();
    v.rerender(createElement(WorkPanel, props(42))); // 확인하는 사이 동료 편집 반영(seq 알림 42)
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(reqs).toHaveLength(1));
    expect(reqs[0]!.baseSeq).toBe(40);
  });

  it('[F-624][BH-model-523] 반영 순번 null(첫 동기화 알림 전)이면 되돌리기 흐리게 + aria-disabled + 이유 · 서버를 부르지 않음 → 알림이 오면 그때 순번으로 다시 비교해 되돌릴 수 있다', async () => {
    const { reqs, props, toastsSeen, srv } = panelOf();
    const v = render(createElement(WorkPanel, props(null)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    const okBtn = $('#rc-ok')!;
    expect(okBtn.className).toContain('disabled');
    expect(okBtn.getAttribute('aria-disabled')).toBe('true');
    expect($('#rc-why')!.textContent).toBe(SYNCING);
    expect($('#cp-all')!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(okBtn);
    fireEvent.click($('#cp-all')!);
    expect(toastsSeen).toContain(SYNCING);
    expect(screen.queryByRole('button', { name: '계속' })).toBeNull();
    expect(reqs).toHaveLength(0);
    srv.toSeq = 45; // 다시 조회하면 이력도 45까지
    v.rerender(createElement(WorkPanel, props(45))); // 첫 seq 알림
    await waitFor(() => expect($('#rc-ok')!.getAttribute('aria-disabled')).toBeNull());
    expect($('#rc-why')?.textContent ?? '').not.toBe(SYNCING);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(reqs).toHaveLength(1));
    expect(reqs[0]!.baseSeq).toBe(45);
  });

  it('[TP2406r3-01][BH-model-520] 첫 seq 알림으로 비교를 켤 때 그 순번까지의 이력을 다시 받는다 — /changes 뒤 동료가 추가한 엔터티는 ‘남이 바꿈’ · 기본 해제', async () => {
    const { reqs, props, srv, d } = panelOf();
    const v = render(createElement(WorkPanel, props(null)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect(srv.gets).toBe(1);
    // /changes(toSeq 42) 뒤 동료가 43에서 엔터티 추가 → 브라우저 Y.Doc에 반영 · 첫 알림 43
    addEntity(d, { id: 'e-peer', name: '동료엔터티' });
    srv.toSeq = 43;
    srv.changes = new Map([['e-peer', [{ id: 'u-other', name: '박동료' }]]]);
    v.rerender(createElement(WorkPanel, props(43)));
    await waitFor(() => expect($('tr[data-key="E:e-peer"]')?.textContent ?? '').toContain('남이 바꿈 · 박동료'));
    expect(srv.gets).toBe(2);
    expect($<HTMLInputElement>('tr[data-key="E:e-peer"] input')!.checked).toBe(false);
    expect($('#rc-ok')!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(reqs).toHaveLength(1));
    expect(reqs[0]!.baseSeq).toBe(43);
    expect(reqs[0]!.keys).not.toContain('E:e-peer');
  });

  it('[TP2406r3-01] 이력(toSeq)이 반영 순번보다 뒤처지면 비교를 켜지 않는다 — 흐리게 + 동기화 중', async () => {
    const { reqs, props, srv } = panelOf();
    srv.toSeq = 41;
    render(createElement(WorkPanel, props(43)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('#rc-ok')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#rc-why')!.textContent).toBe(SYNCING);
    fireEvent.click($('#rc-ok')!);
    expect(reqs).toHaveLength(0);
  });

  it('[TP2406r3-02] 시점 조회가 끝난 뒤의 반영 순번을 묶는다 — 조회 중 40 → 42로 오르면 요청 baseSeq 42', async () => {
    const { reqs, props, srv } = panelOf();
    let open!: () => void;
    srv.gate = new Promise<void>((r) => (open = r));
    const v = render(createElement(WorkPanel, props(40)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect(srv.gets).toBe(1));
    v.rerender(createElement(WorkPanel, props(42))); // 조회 응답 전 알림 42
    await act(async () => open());
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(reqs).toHaveLength(1));
    expect(reqs[0]!.baseSeq).toBe(42);
  });

  it('[TP2406r3-03] 묶인 비교라도 지금 세션 반영 순번이 null(새 provider 첫 알림 전)이면 흐리게 · 요청 안 함 → 알림 뒤 묶인 순번 그대로', async () => {
    const { reqs, props, toastsSeen } = panelOf();
    const v = render(createElement(WorkPanel, props(40)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    v.rerender(createElement(WorkPanel, props(null)));
    await waitFor(() => expect($('#rc-ok')!.getAttribute('aria-disabled')).toBe('true'));
    expect($('#rc-why')!.textContent).toBe(SYNCING);
    fireEvent.click($('#cp-all')!);
    expect(toastsSeen).toContain(SYNCING);
    fireEvent.click($('#rc-ok')!);
    expect(reqs).toHaveLength(0);
    v.rerender(createElement(WorkPanel, props(41)));
    await waitFor(() => expect($('#rc-ok')!.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(reqs).toHaveLength(1));
    expect(reqs[0]!.baseSeq).toBe(40);
  });

  /** 순번 null로 c1 비교를 연 뒤, 이력을 43까지 다시 받는 자동 재조회를 걸어 두고(응답 늦춤) 놓아 줄 함수를 돌려준다 */
  async function lateRefetch(o: { two?: boolean } = {}) {
    const t = panelOf(o);
    const v = render(createElement(WorkPanel, t.props(null)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($$('[data-wcp]')[0]!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    let release!: () => void;
    t.srv.gate = new Promise<void>((r) => (release = r));
    t.srv.toSeq = 43;
    v.rerender(createElement(WorkPanel, t.props(43)));
    await waitFor(() => expect(t.srv.gets).toBe(2));
    return { ...t, v, release };
  }

  it('[TP2406r3-R1-01] 자동 재조회 응답이 오기 전에 닫으면 — 늦은 응답이 창을 다시 열지 않는다', async () => {
    const { release } = await lateRefetch();
    fireEvent.click($('#rc-no')!);
    expect($('#rc-t')).toBeNull();
    await act(async () => release());
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect($('#rc-t')).toBeNull();
  });

  it('[TP2406r3-R1-01] 자동 재조회 응답이 오기 전에 다른 시점을 열면 — 늦은 응답이 그 비교를 덮어쓰지 않는다', async () => {
    const { release } = await lateRefetch({ two: true });
    fireEvent.click($$('[data-wcp]')[1]!);
    await waitFor(() => expect($('#rc-t')!.textContent).toContain('둘째 시점'));
    await act(async () => release());
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect($('#rc-t')!.textContent).toContain('둘째 시점');
  });

  it('[TP2406r3-R1-02] 전체 되돌리기 최종 확인이 열린 채 세션 순번이 null이 되면 확인 버튼도 흐리게 + aria-disabled + 이유 · 요청 안 함', async () => {
    const { reqs, props, toastsSeen } = panelOf();
    const v = render(createElement(WorkPanel, props(42)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    fireEvent.click($('#cp-all')!);
    fireEvent.click(screen.getByRole('button', { name: '계속' }));
    v.rerender(createElement(WorkPanel, props(null)));
    const okBtn = screen.getByRole('button', { name: '전체 되돌리기' });
    expect(okBtn.className).toContain('disabled');
    expect(okBtn.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(okBtn.getAttribute('aria-describedby') ?? '')?.textContent).toBe(SYNCING);
    fireEvent.click(okBtn);
    expect(toastsSeen).toContain(SYNCING);
    expect(reqs).toHaveLength(0);
  });

  it('[F-624][BH-model-523] 흐리게 이유가 둘이면 결재 중 · 확정본 이유가 먼저', async () => {
    const why = '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요';
    const { props } = panelOf({ why });
    render(createElement(WorkPanel, props(null)));
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('#rc-why')!.textContent).toBe(why);
  });

  it('[F-624] 화면 — 세션 반영 순번이 없으면(memoryPort appliedSeq null) 시점 비교의 되돌리기가 흐리게 + 동기화 이유', async () => {
    const { A } = await openCmp({ modelCheckpointRestore: restored }, { port: { appliedSeq: null } });
    expect($('#rc-ok')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#rc-why')!.textContent).toBe(SYNCING);
    fireEvent.click($('#rc-ok')!);
    expect(A.calls.some((c) => c.id === 'modelCheckpointRestore')).toBe(false);
  });

  it('[BH-model-522] 전체 되돌리기 두 번 확인 → mode all · 403이면 목업 권한 문구 토스트', async () => {
    const { A } = await openCmp({ modelCheckpointRestore: fail(403, 'FORBIDDEN') });
    fireEvent.click($('#cp-all')!);
    fireEvent.click(screen.getByRole('button', { name: '계속' }));
    fireEvent.click(screen.getByRole('button', { name: '전체 되돌리기' }));
    await waitFor(() => expect(toasts()).toContain('이 영역을 편집할 권한이 없습니다(모델러 · 담당 시스템) — 권한이 바뀌었으면 새로고침하세요'));
    expect(A.calls.find((c) => c.id === 'modelCheckpointRestore')!.args.body).toEqual({ mode: 'all', keys: [], baseSeq: 0 });
  });

  it('[BH-model-519][BH-model-520] 목록 403 → 목업 문구 토스트 · 빈 목록 / 시점 404 → ‘그 시점을 찾지 못했습니다’', async () => {
    restores.push(installCheckpointPort(apiCheckpointPort(api({ modelCheckpointsList: fail(403, 'FORBIDDEN') }).client)));
    await open('/model?area=a1');
    more();
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect(toasts()).toContain('이 영역을 볼 권한이 없습니다 — 권한이 바뀌었으면 새로고침하세요'));
    expect(screen.getByText(/아직 남은 시점이 없습니다/)).toBeTruthy();
    cleanup();
    restores.forEach((r) => r());
    restores = [];
    restores.push(installCheckpointPort(apiCheckpointPort(api({ modelCheckpointsList: list, modelCheckpointGet: fail(404, 'NOT_FOUND'), modelCheckpointChanges: changes }).client)));
    await open('/model?area=a1');
    more();
    fireEvent.click($('#mi-work')!);
    await waitFor(() => expect($('[data-wcp]')).toBeTruthy());
    fireEvent.click($('[data-wcp]')!);
    await waitFor(() => expect(toasts()).toContain('그 시점을 찾지 못했습니다 — 보관 기간이 지났거나 지워졌습니다'));
    expect($('#rc-t')).toBeNull();
  });

  it('[BH-model-523] 결재 중이면 비교는 보되 되돌리기 버튼은 흐리게 + aria-disabled + 이유 · 서버를 부르지 않는다', async () => {
    const { A } = await openCmp({ modelCheckpointRestore: restored }, { state: 'review' });
    const why = '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요';
    expect($('#wk-why')!.textContent).toContain(why);
    const okBtn = $('#rc-ok')!;
    expect(okBtn.className).toContain('disabled');
    expect(okBtn.getAttribute('aria-disabled')).toBe('true');
    expect($('#rc-why')!.textContent).toBe(why);
    expect($('#cp-all')!.getAttribute('aria-disabled')).toBe('true');
    expect($('tr[data-key="E:e-prod"] input')).toBeNull(); // 고를 수 없음
    fireEvent.click(okBtn);
    expect($('#rc-msg')!.textContent).toBe(why);
    fireEvent.click($('#cp-all')!);
    await waitFor(() => expect(toasts()).toContain(why));
    expect(screen.queryByText('한 번 더 확인')).toBeNull();
    expect(A.calls.some((c) => c.id === 'modelCheckpointRestore')).toBe(false);
  });
});

describe('마이페이지 › 복구 사본', () => {
  const base = sampleSnapshot();
  const copyOf = (desc: string) => {
    const c = clone(base);
    c.entities[0]!.desc = desc;
    return c;
  };
  async function openMy(o: { old?: boolean } = {}) {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    await createRecoverStore(kv, { loadId: 'A' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: copyOf('하나'), update: new Uint8Array() });
    if (o.old) await createRecoverStore(kv, { loadId: 'B', now: () => Date.now() - 31 * DAY }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '서버 저장 실패', base, copy: copyOf('둘'), update: new Uint8Array() });
    await createRecoverStore(kv, { loadId: 'C' }).save({ user: 'tbiz', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: copyOf('남의 것'), update: new Uint8Array() });
    restores.push(installRecoverStore(store));
    const view = renderApp('/mypage#recovery', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await waitFor(() => expect($$('#rc-body tr')).toHaveLength(1));
    return { view, store, kv };
  }

  it('[BH-mypage-065][BH-mypage-066][Q-S2][BH-model-507] 내 사본만 · 만료 정리 안내 · [모델에서 열기] = ?recover=1&rkey=', async () => {
    const { store } = await openMy({ old: true });
    await waitFor(() => expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['프로필', '내 신청', '내 작업', '복구 사본 1', '알림 설정', '보안', '환경']));
    const row = $$('#rc-body tr')[0]!;
    expect(row.textContent).toContain('인사관리');
    expect(row.textContent).toContain('v3');
    expect(row.textContent).toContain('1건');
    expect(row.textContent).toContain('보관 중');
    expect($('#rc-purged')!.textContent).toBe('만료된 복구 사본 1개(30일 지남 · 그 버전 확정)를 정리했습니다.');
    const key = (await store.list('tmod'))[0]!.key;
    expect(key.startsWith('dbm-recover:tmod:a1:v3:A')).toBe(true);
    expect(screen.getByRole('link', { name: '인사관리 v3 모델에서 열기' }).getAttribute('href')).toBe(`/model?area=a1&recover=1&rkey=${encodeURIComponent(key)}`);
    expect(screen.getByText('이 브라우저에만 있습니다. 다른 PC · 브라우저에서는 보이지 않습니다. 30일 또는 그 버전이 확정될 때까지 보관합니다.')).toBeTruthy();
  });

  it('[BH-mypage-067][BH-mypage-068] [지우기] = 확인 창 → 지움 · 토스트 · 빈 목록 문구 · 실패 토스트', async () => {
    const { kv } = await openMy();
    fireEvent.click($('[data-rcdel]')!);
    expect(screen.getByText('복구 사본 지우기')).toBeTruthy();
    kv.fail = true;
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect(toasts().some((t) => t.startsWith('복구 사본을 지우지 못했습니다.'))).toBe(true));
    kv.fail = false;
    fireEvent.click($('[data-rcdel]')!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect(toasts()).toContain('복구 사본을 지웠습니다'));
    await waitFor(() => expect($('#rc-body')!.textContent).toBe('이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다'));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['프로필', '내 신청', '내 작업', '복구 사본', '알림 설정', '보안', '환경']);
  });

  // T-P4-204 — 목업 mypage.html 327 ~ 353줄(같은 버전 사본 i/n · 바뀐 항목 · 지우기 이름 · 다음 [지우기]로 초점 · 창 초점에 다시 읽기)
  async function openTwo() {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    await createRecoverStore(kv, { loadId: 'A', now: () => Date.now() - 2 * 3600_000 }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: copyOf('하나'), update: new Uint8Array() });
    await createRecoverStore(kv, { loadId: 'B' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '서버 저장 실패', base, copy: copyOf('둘'), update: new Uint8Array() });
    restores.push(installRecoverStore(store));
    renderApp('/mypage#recovery', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await waitFor(() => expect($$('#rc-body tr')).toHaveLength(2));
    return { store, kv };
  }

  it('[BH-mypage-066][BH-mypage-071] 같은 영역 · 버전 사본 둘 — 최신 순 · ‘같은 버전 사본 i/n’ · 바뀐 항목 종류별 · [모델에서 열기]는 고른 사본의 키', async () => {
    const { store } = await openTwo();
    const L = await store.list('tmod');
    const keyB = L.find((c) => c.key.endsWith(':B'))!.key;
    const keyA = L.find((c) => c.key.endsWith(':A'))!.key;
    const rows = $$('#rc-body tr');
    expect(rows[0]!.textContent).toContain('같은 버전 사본 1/2');
    expect(rows[1]!.textContent).toContain('같은 버전 사본 2/2');
    expect(rows[0]!.textContent).toContain('서버 저장 실패');
    expect(rows[0]!.querySelector('.rc-brk')!.textContent).toBe('바뀐 항목: 엔터티 1');
    const links = $$('#rc-body a').map((a) => a.getAttribute('href'));
    expect(links).toEqual([`/model?area=a1&recover=1&rkey=${encodeURIComponent(keyB)}`, `/model?area=a1&recover=1&rkey=${encodeURIComponent(keyA)}`]);
    const t0 = rows[0]!.querySelectorAll('td')[2]!.textContent!.slice(0, 16);
    expect(within(rows[0]!).getByRole('button', { name: `인사관리 v3 ${t0} 복구 사본 지우기` })).toBeTruthy();
  });

  it('[BH-mypage-069][BH-mypage-073] 지우면 다음 [지우기]로 초점 · 못 지우면 행을 남기고 실패 토스트', async () => {
    const { kv } = await openTwo();
    kv.fail = true;
    fireEvent.click($$('[data-rcdel]')[0]!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect(toasts().some((t) => t.startsWith('복구 사본을 지우지 못했습니다.') && t.endsWith('새로고침한 뒤 다시 하세요'))).toBe(true));
    expect($$('#rc-body tr')).toHaveLength(2);
    kv.fail = false;
    fireEvent.click($$('[data-rcdel]')[0]!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect($$('#rc-body tr')).toHaveLength(1));
    await waitFor(() => expect(document.activeElement).toBe($('[data-rcdel]')));
    fireEvent.click($('[data-rcdel]')!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect($$('#rc-body tr.er')).toHaveLength(1));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tab', { name: /^복구 사본/ })));
  });

  it('[BH-mypage-070] 다른 탭에서 사본이 생긴 뒤 이 창에 초점이 오면 목록을 다시 읽는다', async () => {
    const { kv } = await openMy();
    await createRecoverStore(kv, { loadId: 'Z' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy: copyOf('셋'), update: new Uint8Array() });
    expect($$('#rc-body tr')).toHaveLength(1);
    fireEvent.focus(window);
    await waitFor(() => expect($$('#rc-body tr')).toHaveLength(2));
  });
});

describe('수정 1 — 저장 증명 전에는 지우지도 놓지도 보관됐다고 말하지도 않는다', () => {
  const base = sampleSnapshot();
  const mine = () => {
    const c = clone(base);
    c.entities[0]!.desc = '보관본 설명';
    return c;
  };
  async function openCopy(path: string, copy: Snapshot | null, o: { port?: MemoryPortOptions; areas?: ReturnType<typeof area>[] } = {}) {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    if (copy) await createRecoverStore(kv, { loadId: 'OTHER' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]) });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: sampleSnapshot(), ...o.port });
    restores.push(mp.restore);
    const view = renderApp(path, fakeCatalog(meOf('tmod'), [ERP], o.areas ?? [A1()]).responder);
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    await act(async () => {
      await store.ready();
    });
    return { view, store, kv, control: mp.control, doc: () => mp.control.session!.doc };
  }

  it('[TP2406r-01][BH-model-503] ACK 대기 중 다른 영역으로 이동 = 가로채서 보관한 뒤 이동', async () => {
    // F-620: 이동할 영역 a2를 카탈로그에 둔다 — 없으면 /model?area=a2가 영역 고르기 화면이 되어 곧 a1로 다시 옮겨 가,
    // 부하에서 waitFor가 a2 주소를 한 번도 못 보고 실패했다(잠깐만 있는 상태를 기다리던 시험)
    const A2 = area({ id: 'a2', name: '급여관리', systemCode: 'ERP', version: { ver: 1, state: 'edit', baseVer: null, rev: 1 } as never });
    const { view, store, doc } = await openCopy('/model?area=a1', null, { port: { ackDelay: 100000 }, areas: [A1(), A2] });
    edit(doc(), 'ACK 대기');
    expect($('#savest')!.textContent).toBe('저장 중');
    await view.go('/model?area=a2');
    await waitFor(() => expect(loc()).toBe('/model?area=a2'));
    await waitFor(async () => expect(await store.list('tmod', 'a1')).toHaveLength(1));
    const L = await store.list('tmod', 'a1');
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('ACK 대기');
    // 이동한 화면이 그대로 a2다(영역 고르기로 다시 옮겨 가지 않음)
    await waitFor(() => expect($('h1.crumb')?.textContent).toBe('급여관리'));
    expect(loc()).toBe('/model?area=a2');
  });

  it('[F-654][BH-model-503] ACK 대기 중 이동 — 복구 사본 쓰기가 끝나기 전에는 원래 영역(a1)에 머물고, 쓰기가 끝나야 a2로 간다', async () => {
    const A2 = area({ id: 'a2', name: '급여관리', systemCode: 'ERP', version: { ver: 1, state: 'edit', baseVer: null, rev: 1 } as never });
    const kv = memoryKv();
    // 사본 쓰기(put)를 시험이 풀 때까지 붙잡는다
    let gate: Promise<void> | null = null;
    let release!: () => void;
    const put = kv.put.bind(kv);
    kv.put = async (k: string, v: unknown) => {
      if (gate) await gate;
      return put(k, v);
    };
    const store = createRecoverStore(kv, { loadId: 'T' });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: sampleSnapshot(), ackDelay: 100000 });
    restores.push(mp.restore);
    const view = renderApp('/model?area=a1', fakeCatalog(meOf('tmod'), [ERP], [A1(), A2]).responder);
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    await act(async () => {
      await store.ready();
    });
    gate = new Promise<void>((r) => (release = r));
    edit(mp.control.session!.doc, 'ACK 대기');
    expect($('#savest')!.textContent).toBe('저장 중');
    await view.go('/model?area=a2');
    // 쓰기 대기 중 — 주소 · 화면 모두 a1 그대로(저장 전 이동 회귀를 잡는다)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(loc()).toBe('/model?area=a1');
    expect($('h1.crumb')?.textContent).toBe('인사관리');
    expect(await store.list('tmod', 'a1')).toHaveLength(0);
    await act(async () => release());
    await waitFor(() => expect(loc()).toBe('/model?area=a2'));
    const L = await store.list('tmod', 'a1');
    expect(L).toHaveLength(1);
    expect(L[0]!.copy.entities.find((e) => e.id === 'e-cust')!.desc).toBe('ACK 대기');
    await waitFor(() => expect($('h1.crumb')?.textContent).toBe('급여관리'));
  });

  it('[TP2406r-01][BH-model-503] 뒤로 가기도 가로챈다', async () => {
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: sampleSnapshot(), ackDelay: 100000 });
    restores.push(mp.restore);
    const view = renderApp('/mypage', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await view.go('/model?area=a1');
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    await act(async () => {
      await store.ready();
    });
    edit(mp.control.session!.doc, '뒤로 전');
    await view.go(-1);
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect(await store.list('tmod', 'a1')).toHaveLength(1);
  });

  it('[TP2406r-03][Q-S2] 적용이 서버 저장에 실패하고 새 보관까지 실패해도 원래 사본은 남는다', async () => {
    const { store, kv, control } = await openCopy('/model?area=a1', mine());
    await waitFor(() => expect($('#rec-apply')).toBeTruthy());
    act(() => control.failNextSave());
    // 쓰기만 실패시키고(새 보관 실패) 삭제 호출은 기록한다 — 원래 사본을 지우려는 시도 자체가 없어야 한다(F-591 · R1-05)
    const dels: string[] = [];
    const del = kv.del.bind(kv);
    kv.del = async (k) => {
      dels.push(k);
      return del(k);
    };
    kv.put = async () => {
      throw new Error('quota');
    };
    fireEvent.click($('#rec-apply')!);
    await waitFor(() => expect(toasts()).toContain('보관본에서 1개 항목을 옮겼지만 아직 서버에 저장하지 못했습니다 — 보관본은 그대로 둡니다'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(dels.filter((k) => k.endsWith(':OTHER'))).toEqual([]);
    const L = await store.list('tmod');
    expect(L.filter((c) => c.key.endsWith(':OTHER'))).toHaveLength(1);
  });

  it('[TP2406r-06][Q-S3] 띠가 뜬 뒤 동료가 같은 항목을 바꾸면 [적용]은 바로 덮지 않고 비교 창을 연다', async () => {
    const { control, doc } = await openCopy('/model?area=a1', mine());
    await waitFor(() => expect($('#rec-apply')).toBeTruthy());
    act(() => control.remote((d) => (d.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', '동료 설명')));
    fireEvent.click($('#rec-apply')!);
    await waitFor(() => expect($('#rc-t')).toBeTruthy());
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(false);
    expect(liveItems(doc()).entities.find((e) => e.id === 'e-cust')!.desc).toBe('동료 설명');
  });

  it('[TP2406r-06][BH-model-506] 비교 창이 열린 사이 새로 충돌한 행은 선택을 풀고 다시 확인받는다', async () => {
    const { control, doc } = await openCopy('/model?area=a1', mine());
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(true);
    act(() => control.remote((d) => (d.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', '동료 설명')));
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('그사이 서버에서 바뀐 항목 1개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요'));
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(false);
    expect($('tr[data-key="E:e-cust"]')!.textContent).toContain('양쪽 다 바뀜');
    expect(liveItems(doc()).entities.find((e) => e.id === 'e-cust')!.desc).toBe('동료 설명');
  });

  it('[TP2406r-R1-03][BH-model-506] 재대조 뒤에도 사용자 선택은 그대로 · 바뀐 행만 풀고 안내의 n = 실제 해제 수', async () => {
    const copy = mine();
    copy.entities[2]!.name = '상품(내 것)';
    copy.memos[0]!.text = '메모(내 것)';
    const { control } = await openCopy('/model?area=a1', copy);
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    fireEvent.click($('tr[data-key="E:e-cust"] input')!); // 사용자가 해제
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(false);
    act(() => control.remote((d) => (d.getMap('entities').get('e-prod') as Y.Map<unknown>).set('name', '상품(동료)')));
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('그사이 서버에서 바뀐 항목 1개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요'));
    expect($('tr[data-key="E:e-cust"] input')!.matches(':checked')).toBe(false);
    expect($('tr[data-key="E:e-prod"] input')!.matches(':checked')).toBe(false);
    expect($('tr[data-key="M:m-1"] input')!.matches(':checked')).toBe(true);
  });

  it('[TP2406r-R2-02][BH-model-506] 관계만 지우기로 고른 뒤 다른 행이 바뀌어 재대조해도 창은 그 선택(lone)을 그대로 · n = 실제 해제 수', async () => {
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-ord');
    copy.relations = [];
    copy.memos[0]!.text = '메모(내 것)';
    const { control, doc } = await openCopy('/model?area=a1', copy);
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    const box = (k: string) => $(`tr[data-key="${k}"] input`) as HTMLInputElement;
    fireEvent.click(box('E:e-ord')); // 엔터티는 남기고
    fireEvent.click(box('R:r-co')); // 관계만 지움(직접 고름)
    expect([box('E:e-ord').checked, box('R:r-co').checked, box('M:m-1').checked]).toEqual([false, true, true]);
    act(() => control.remote((d) => (d.getMap('memos').get('m-1') as Y.Map<unknown>).set('text', '메모(동료)')));
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('그사이 서버에서 바뀐 항목 1개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요'));
    expect([box('E:e-ord').checked, box('R:r-co').checked, box('M:m-1').checked]).toEqual([false, true, false]);
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect(liveItems(doc()).relations.map((r) => r.id)).not.toContain('r-co'));
    expect(liveItems(doc()).entities.map((e) => e.id)).toContain('e-ord');
    expect(liveItems(doc()).memos[0]!.text).toBe('메모(동료)');
  });

  it('[TP2406r-R2-03][BH-model-506] 양끝 엔터티 삭제 + 관계를 고른 뒤 동료가 관계를 고치면 묶음이 풀리고 n ≥ 1 · 다시 고르기 전 적용에 그 관계 없음', async () => {
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-cust' && e.id !== 'e-ord');
    copy.relations = [];
    copy.memos[0]!.text = '메모(내 것)';
    const { control, doc } = await openCopy('/model?area=a1', copy);
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    const box = (k: string) => $(`tr[data-key="${k}"] input`) as HTMLInputElement;
    expect([box('E:e-cust').checked, box('E:e-ord').checked, box('R:r-co').checked]).toEqual([true, true, true]);
    act(() => control.remote((d) => (d.getMap('relations').get('r-co') as Y.Map<unknown>).set('name', '주문하다(동료)')));
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('그사이 서버에서 바뀐 항목 3개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요'));
    expect([box('E:e-cust').checked, box('E:e-ord').checked, box('R:r-co').checked, box('M:m-1').checked]).toEqual([false, false, false, true]);
    fireEvent.click($('#rc-ok')!); // 다시 고르지 않고 적용
    await waitFor(() => expect(liveItems(doc()).memos[0]!.text).toBe('메모(내 것)'));
    const live = liveItems(doc());
    expect(live.relations.find((r) => r.id === 'r-co')!.name).toBe('주문하다(동료)');
    expect(live.entities.map((e) => e.id)).toEqual(expect.arrayContaining(['e-cust', 'e-ord']));
  });

  it('[TP2406r-R1-04][BH-model-506] 삭제 영향 표시가 붙은 엔터티를 고른 뒤 동료가 관계를 더하면 선택을 풀고 안내', async () => {
    const copy = clone(base);
    copy.entities = copy.entities.filter((e) => e.id !== 'e-prod');
    const server = clone(base);
    server.relations.push({ id: 'r-new', from: 'e-cust', to: 'e-prod', kind: 'nonid', name: '구매하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] });
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    await createRecoverStore(kv, { loadId: 'OTHER' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array([1]) });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: server });
    restores.push(mp.restore);
    renderApp('/model?area=a1', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await waitFor(() => expect($('#rec-cmp')).toBeTruthy());
    fireEvent.click($('#rec-cmp')!);
    const row = () => $('tr[data-key="E:e-prod"]')!;
    expect(row().textContent).toContain('구매하다');
    fireEvent.click(row().querySelector('input')!); // 사용자가 확인하고 고름
    expect(row().querySelector<HTMLInputElement>('input')!.checked).toBe(true);
    act(() =>
      mp.control.remote((d) => {
        const r = new Y.Map<unknown>();
        Object.entries({ id: 'r-new2', from: 'e-ord', to: 'e-prod', kind: 'nonid', name: '담다', card: '0n', opt: 'must', onDelete: 'none', imp: null }).forEach(([k, v]) => r.set(k, v));
        r.set('fk', new Y.Map());
        d.getMap('relations').set('r-new2', r);
      }),
    );
    fireEvent.click($('#rc-ok')!);
    await waitFor(() => expect($('#rc-msg')!.textContent).toBe('그사이 서버에서 바뀐 항목 1개의 선택을 풀었습니다 — 다시 확인한 뒤 누르세요'));
    expect(row().querySelector<HTMLInputElement>('input')!.checked).toBe(false);
    expect(row().textContent).toContain('담다');
    expect(liveItems(mp.control.session!.doc).entities.map((e) => e.id)).toContain('e-prod');
  });

  it('[TP2406r-R1-02][BH-model-511] v4 사본의 변경값이 v3 서버본과 같아도 v3 탭은 지우지 않는다', async () => {
    const copy = mine();
    const server = clone(base);
    server.entities[0]!.desc = '보관본 설명'; // 우연히 같은 값
    const kv = memoryKv();
    const store = createRecoverStore(kv, { loadId: 'T' });
    await createRecoverStore(kv, { loadId: 'V4' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 4, why: '연결 끊김', base, copy, update: new Uint8Array([1]) });
    restores.push(installRecoverStore(store));
    const mp = useMemoryPort({ seed: server });
    restores.push(mp.restore);
    renderApp('/model?area=a1', fakeCatalog(meOf('tmod'), [ERP], [A1()]).responder);
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect((await store.list('tmod')).map((c) => c.ver)).toEqual([4]);
  });

  it('[TP2406r-05] 보관 쓰기 실패 = 저장 안 됨 그대로 · 실패 안내', async () => {
    const { kv, control, doc } = await openCopy('/model?area=a1', null);
    kv.fail = true;
    act(() => control.setConn('offline'));
    edit(doc(), '하나');
    await waitFor(() => expect(toasts()).toContain('이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다(저장 안 됨 · 브라우저 보관도 실패)'));
    expect($('#savest')!.textContent).toBe('저장 안 됨 · 연결 끊김');
    expect($('#ban-off')!.textContent).toContain('이 화면에만 있습니다');
  });

  it('[TP2406r-08][BH-model-517] 다른 버전 이력만 있으면 가져오기 취소 띠 · 메뉴 · 패널 버튼 · 목록 모두 없음', async () => {
    await open('/model?area=a1&trash=1', 'tmod', { imports: (f) => (f.history = [histEntry()]) });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect($('#ban-imp')).toBeNull();
    fireEvent.click($('#wk-tab-imp')!);
    await waitFor(() => expect($('#wk-imp')!.textContent).toContain('이 버전에서 한 가져오기가 없습니다'));
    expect($('#wk-n-imp')!.textContent).toBe('0');
    expect($('[data-wiu]')).toBeNull();
    more();
    expect($('#mi-impundo')).toBeNull();
  });

  it('[TPFC1-03][BH-model-517] 작업본 기록 ‘가져오기’ = 지금 버전 이력만(다른 버전 · ver null 제외) · 취소 완료는 ‘취소함’ · 탭 숫자 = 취소할 수 있는 것', async () => {
    await open('/model?area=a1&trash=1', 'tmod', {
      imports: (f) =>
        (f.history = [
          histEntry({ id: 'i-now', ver: 3, fileName: '지금.xlsx', appliedAt: '2026-12-08T03:00:00.000Z' }),
          histEntry({ id: 'i-undone', ver: 3, fileName: '취소한.xlsx', status: 'undone', undoable: false, undoableHere: false, appliedAt: '2026-12-08T02:00:00.000Z' }),
          histEntry({ id: 'i-old', ver: 2, fileName: '옛버전.xlsx', undoableHere: false }),
          histEntry({ id: 'i-null', ver: null, fileName: '버전모름.xlsx', undoableHere: false }),
        ]),
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    fireEvent.click($('#wk-tab-imp')!);
    await waitFor(() => expect($('#wk-imp')!.textContent).toContain('지금.xlsx'));
    const rows = $$('#wk-imp .wk-row');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('지금.xlsx'), expect.stringContaining('취소한.xlsx')]);
    expect(rows[1]!.querySelector('.badge')!.textContent).toBe('취소함');
    expect(rows[0]!.querySelector('.badge')).toBeNull();
    expect($('#wk-n-imp')!.textContent).toBe('1');
    expect($$('[data-wiu]').map((b) => b.getAttribute('data-wiu'))).toEqual(['i-now']);
  });
});
