// @vitest-environment jsdom
// 사전 ?redo=<문서 번호> 다시 신청(T-P2-206b — 목업 dictionary.html 824 ~ 835 · CL10-03): 반려 · 회수된 내 문서만 바구니 · 사유를 채우고
// ‘<번호> 보완해서 다시 신청’ 띠. 남의 문서 · 진행 중 문서 · 볼 수 없는 문서는 채우지 않고 안내 토스트. 처리 뒤 주소에서 redo를 지운다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, screen, waitFor } from '@testing-library/react';
import type { ApprovalDetail, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { readBasket, writeBasket, EMPTY_BASKET } from '../src/pages/dictionary/request/basket';
import { readDrafts, writeDrafts } from '../src/pages/dictionary/request/drafts';
import { redoRows } from '../src/pages/dictionary/request/redo';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => localStorage.clear());

const ITEMS: DictSearchItem[] = [searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 })];

function doc(id: string, o: Partial<ApprovalDetail> = {}): ApprovalDetail {
  return {
    id,
    type: 'dict',
    title: '단어 갑 외 1건 등록',
    step: 'rejected',
    req: 'tmod',
    area: null,
    rev: 3,
    myTurn: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    doneAt: '2026-12-07T01:00:00.000Z',
    line: { steps: ['da', 'final'], systemCode: null, policyVer: 1 },
    why: '문서1 신청 사유',
    cc: [],
    history: [
      { act: 'submit', at: '2026-12-07T00:00:00.000Z', step: 'da', who: 'tmod', label: '신청', forId: null, self: false, why: '문서1 신청 사유', items: [] },
      { act: 'reject', at: '2026-12-07T01:00:00.000Z', step: 'da', who: 'tda', label: 'DA 반려', forId: null, self: false, why: '설명 보완', items: [] },
    ],
    actions: { approve: false, reject: false, rejectItems: false, withdraw: false },
    items: [
      { key: 'k1', seq: 1, kind: 'word', op: 'add', itemId: null, itemVer: null, name: '갑', abbr: 'GAP', after: { eng: 'Gap', description: '첫째', synonyms: ['갑갑'] }, dep: [], status: 'pending', rejectWhy: null },
      { key: 'k2', seq: 2, kind: 'word', op: 'add', itemId: null, itemVer: null, name: '을', abbr: 'EUL', after: { isFormat: true }, dep: [], status: 'rejected', rejectWhy: '이름 다시' },
    ],
    ...o,
  } as ApprovalDetail;
}

function server(docs: Record<string, ApprovalDetail | Promise<ApprovalDetail>>) {
  const auth = fakeAuth(meOf('tmod'));
  const d = fakeDict({ responder: auth.responder }, ITEMS, []);
  const r = fakeRequest(d.responder);
  const responder: Responder = (url, init) => {
    const m = /^\/api\/v1\/approvals\/([^/]+)$/.exec(new URL(url, 'http://x').pathname);
    if (m && (init.method ?? 'GET') === 'GET') {
      const x = docs[decodeURIComponent(m[1]!)];
      if (x instanceof Promise) return x.then((body) => ({ status: 200, body }));
      return x ? { status: 200, body: x } : { status: 404, body: { code: 'NOT_FOUND', message: '문서를 찾을 수 없습니다' } };
    }
    return r.responder(url, init);
  };
  return responder;
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent ?? '';
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const basket = () => readBasket(localStorage, 'tmod');

describe('사전 ?redo= 다시 신청', () => {
  it('[S-03][MD-21] 반려된 내 문서 — 바구니 · 신청하기가 열리고 항목 · 사유가 채워지며 ‘<번호> 보완해서 다시 신청’ 띠 · 주소에서 redo를 지움', async () => {
    renderApp('/dictionary?redo=REQ-2026-0050', server({ 'REQ-2026-0050': doc('REQ-2026-0050') }));
    await screen.findByRole('complementary', { name: '바구니 · 신청하기' });
    await waitFor(() => expect(qRows()).toHaveLength(2));
    expect(screen.getByText('REQ-2026-0050 보완해서 다시 신청')).toBeTruthy();
    expect($('#pn-request')!.textContent).toContain('의견: 설명 보완');
    expect($('#pn-request')!.textContent).toContain('새 신청번호');
    expect($<HTMLTextAreaElement>('#rq-why')!.value).toBe('문서1 신청 사유');
    const b = basket();
    expect(b.items.map((x) => [x.name, x.op, x.abbr])).toEqual([
      ['갑', 'add', 'GAP'],
      ['을', 'add', 'EUL'],
    ]);
    expect(b.items[0]!.vals).toEqual({ eng: 'Gap', desc: '첫째', syn: '갑갑' });
    expect(b.items[1]!.vals).toEqual({ fmt: 'Y' });
    expect(new Set(b.items.map((x) => x.key)).size).toBe(2);
    expect(b.id).toBeUndefined();
    await waitFor(() => expect(loc()).not.toContain('redo='));
  });

  it('[S-03][MD-21] 회수된 내 문서도 채운다 · 지금 바구니는 초안으로 보관하고 알림', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'old', kind: 'word', op: 'add', name: '옛것', abbr: 'OLD' }], reason: '옛 사유' }, new Date());
    renderApp('/dictionary?redo=REQ-2026-0051', server({ 'REQ-2026-0051': doc('REQ-2026-0051', { step: 'withdrawn' }) }));
    await waitFor(() => expect(qRows()).toHaveLength(2));
    expect(screen.getByText('REQ-2026-0051 보완해서 다시 신청')).toBeTruthy();
    expect($('#pn-request')!.textContent).toContain('회수됨');
    const dr = readDrafts(localStorage, 'tmod');
    expect(dr).toHaveLength(1);
    expect(dr[0]!.name).toMatch(/^자동 보관 · /);
    expect(dr[0]!.items.map((x) => x.name)).toEqual(['옛것']);
    expect(dr[0]!.reason).toBe('옛 사유');
    expect(toastText()).toContain('보완 신청을 열면서 지금 바구니는 초안으로 보관했습니다');
  });

  it('[S-03][MD-21] 남의 문서는 채우지 않고 안내 토스트 · 바구니 그대로 · 주소에서 redo를 지움', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'old', kind: 'word', op: 'add', name: '옛것', abbr: 'OLD' }], reason: '옛 사유' }, new Date());
    renderApp('/dictionary?redo=REQ-2026-0052', server({ 'REQ-2026-0052': doc('REQ-2026-0052', { req: 'tda' }) }));
    await waitFor(() => expect(toastText()).toContain('REQ-2026-0052는 내가 보완할 수 있는 상태가 아닙니다(반려됨)'));
    await waitFor(() => expect(loc()).not.toContain('redo='));
    expect(basket().items.map((x) => x.name)).toEqual(['옛것']);
    expect(basket().reason).toBe('옛 사유');
    expect(screen.queryByText(/보완해서 다시 신청/)).toBeNull();
    expect(readDrafts(localStorage, 'tmod')).toHaveLength(0);
  });

  it('[S-03][MD-21] 진행 중인 내 문서는 채우지 않고 안내 토스트(DA 승인)', async () => {
    renderApp('/dictionary?redo=REQ-2026-0053', server({ 'REQ-2026-0053': doc('REQ-2026-0053', { step: 'da' }) }));
    await waitFor(() => expect(toastText()).toContain('REQ-2026-0053는 내가 보완할 수 있는 상태가 아닙니다(DA 승인)'));
    expect(basket().items).toHaveLength(0);
  });

  it('[S-03][MD-21] 볼 수 없는 문서(404)는 채우지 않고 안내 토스트', async () => {
    renderApp('/dictionary?redo=REQ-2026-0099', server({}));
    await waitFor(() => expect(toastText()).toContain('REQ-2026-0099 문서를 찾을 수 없거나 볼 권한이 없습니다'));
    await waitFor(() => expect(loc()).not.toContain('redo='));
    expect(basket().items).toHaveLength(0);
  });

  it('[S-03][MD-21] 초안 보관이 실패하면(저장 공간 부족) 바구니 · 사유를 그대로 두고 실패 안내 — 보관 성공 알림 · 띠 없음(TP2206-01)', async () => {
    writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items: [{ key: 'old', kind: 'word', op: 'add', name: '옛것', abbr: 'OLD' }], reason: '옛 사유' }, new Date());
    const set = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('neodb-dict-drafts-')) throw new DOMException('꽉 참', 'QuotaExceededError');
      set.call(this, k, v);
    });
    renderApp('/dictionary?redo=REQ-2026-0051', server({ 'REQ-2026-0051': doc('REQ-2026-0051', { step: 'withdrawn' }) }));
    await waitFor(() => expect(toastText()).toContain('지금 바구니를 초안으로 보관하지 못해 보완 신청을 열지 않았습니다'));
    expect(toastText()).not.toContain('초안으로 보관했습니다');
    expect(basket().items.map((x) => x.name)).toEqual(['옛것']);
    expect(basket().reason).toBe('옛 사유');
    expect(screen.queryByText(/보완해서 다시 신청/)).toBeNull();
    await waitFor(() => expect(loc()).not.toContain('redo='));
  });

  it('[S-03][MD-21] A 조회 중 B의 redo로 가면 늦게 온 A 응답은 버린다 — 바구니 · 띠는 B(TP2206-02)', async () => {
    let doneA!: (d: ApprovalDetail) => void;
    const slowA = new Promise<ApprovalDetail>((res) => (doneA = res));
    const v = renderApp('/dictionary?redo=REQ-A', server({ 'REQ-A': slowA, 'REQ-B': doc('REQ-B', { why: 'B 사유' }) }));
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals/REQ-A'))).toBe(true));
    await v.go('/dictionary?redo=REQ-B');
    await waitFor(() => expect(screen.getByText('REQ-B 보완해서 다시 신청')).toBeTruthy());
    await waitFor(() => expect(loc()).not.toContain('redo='));
    await act(async () => {
      doneA(doc('REQ-A', { why: 'A 사유' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(basket().reason).toBe('B 사유');
    expect(screen.queryByText('REQ-A 보완해서 다시 신청')).toBeNull();
  });

  it('[S-03][MD-21] A 조회 중 B의 redo로 가면 B 처리 전에 온 A 응답이 B의 redo를 지우지 않는다(TP2206-02)', async () => {
    let doneA!: (d: ApprovalDetail) => void;
    let doneB!: (d: ApprovalDetail) => void;
    const slowA = new Promise<ApprovalDetail>((res) => (doneA = res));
    const slowB = new Promise<ApprovalDetail>((res) => (doneB = res));
    const v = renderApp('/dictionary?redo=REQ-A', server({ 'REQ-A': slowA, 'REQ-B': slowB }));
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals/REQ-A'))).toBe(true));
    await v.go('/dictionary?redo=REQ-B');
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals/REQ-B'))).toBe(true));
    await act(async () => {
      doneA(doc('REQ-A', { why: 'A 사유' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(loc()).toContain('redo=REQ-B');
    expect(basket().items).toHaveLength(0);
    await act(async () => {
      doneB(doc('REQ-B', { why: 'B 사유' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    await waitFor(() => expect(basket().reason).toBe('B 사유'));
    await waitFor(() => expect(loc()).not.toContain('redo='));
  });

  it('[S-03][MD-21] 조회 중 화면을 떠나면 늦게 온 응답은 바구니 · 주소를 바꾸지 않는다(TP2206-02)', async () => {
    let doneA!: (d: ApprovalDetail) => void;
    const slowA = new Promise<ApprovalDetail>((res) => (doneA = res));
    const v = renderApp('/dictionary?redo=REQ-A', server({ 'REQ-A': slowA }));
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals/REQ-A'))).toBe(true));
    await v.go('/approvals?tab=mine');
    await waitFor(() => expect(loc()).toBe('/approvals?tab=mine'));
    await act(async () => {
      doneA(doc('REQ-A'));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(basket().items).toHaveLength(0);
    expect(loc()).toBe('/approvals?tab=mine');
  });
});

describe('redo 응답 — 라우터 이동 직후(새 화면 렌더 · effect 정리 전) 경합', () => {
  it('[S-03][MD-21] 라우터가 결재함으로 바뀐 직후 · 정리 전에 A 응답이 와도 바구니 · 주소를 바꾸지 않는다(TP2206-R1-01)', async () => {
    let doneA!: (d: ApprovalDetail) => void;
    const slowA = new Promise<ApprovalDetail>((res) => (doneA = res));
    const v = renderApp('/dictionary?redo=REQ-A', server({ 'REQ-A': slowA }));
    await waitFor(() => expect(v.calls.some((c) => c.url.includes('/approvals/REQ-A'))).toBe(true));
    // act 밖에서 라우터만 바꾼다 — React는 아직 새 주소를 그리지 않았고 이전 effect도 정리 전
    void v.router.navigate('/approvals?tab=mine');
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(v.router.state.location.pathname).toBe('/approvals');
    doneA(doc('REQ-A'));
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(basket().items).toHaveLength(0);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(basket().items).toHaveLength(0);
    expect(v.router.state.location.pathname + v.router.state.location.search).toBe('/approvals?tab=mine');
  });
});

describe('writeDrafts — 저장 성공 여부', () => {
  it('[MD-18] 저장되면 true, 저장 공간이 꽉 차 실패하면 false(TP2206-01)', () => {
    expect(writeDrafts(localStorage, 'tmod', [])).toBe(true);
    const full = {
      setItem: () => {
        throw new DOMException('꽉 참', 'QuotaExceededError');
      },
    } as unknown as Storage;
    expect(writeDrafts(full, 'tmod', [])).toBe(false);
  });
});

describe('redoRows — 문서 항목 → 바구니 행', () => {
  it('[S-03][MD-21] 변경 · 사용 중지 · 신규(도메인 · 용어) 값을 되돌린다', () => {
    const rows = redoRows([
      { key: 'a', seq: 1, kind: 'term', op: 'change', itemId: 'T-1', itemVer: 3, name: '고객번호', abbr: 'CUST_NO', before: { description: '옛 설명' }, after: { description: '새 설명', abbr: 'CNO' }, dep: [], status: 'rejected', rejectWhy: 'x' },
      { key: 'b', seq: 2, kind: 'word', op: 'retire', itemId: 'W-1', itemVer: 2, name: '고객', abbr: 'CUST', after: { why: '안 씀' }, dep: [], status: 'pending', rejectWhy: null },
      { key: 'c', seq: 3, kind: 'domain', op: 'add', itemId: null, itemVer: null, name: '금액N15', abbr: '', after: { dataType: 'NUMERIC', length: 15, scale: 2, allowed: '0~', personal: true, encrypted: true, encryptMethod: '단방향' }, dep: [], status: 'pending', rejectWhy: null },
      { key: 'd', seq: 4, kind: 'term', op: 'add', itemId: null, itemVer: null, name: '고객금액', abbr: 'CUST_AMT', after: { dom: '금액N15', parts: ['고객', '금액'], dupReason: 'x' }, dep: ['금액N15'], status: 'pending', rejectWhy: null },
    ]);
    expect(rows[0]).toMatchObject({ kind: 'term', op: 'change', id: 'T-1', ver: 3, name: '고객번호', abbr: 'CUST_NO', chg: { 설명: ['옛 설명', '새 설명'], 영문약어명: ['', 'CNO'] } });
    expect(rows[1]).toMatchObject({ op: 'retire', id: 'W-1', ver: 2, why: '안 씀' });
    expect(rows[2]!.vals).toEqual({ dataType: 'N', len: '15', scale: '2', allow: '0~', sec: '일반 개인정보 · 암호화(단방향)' });
    expect(rows[3]).toMatchObject({ dom: '금액N15', parts: ['고객', '금액'] });
    expect(rows[3]!.id).toBeUndefined();
  });
});

