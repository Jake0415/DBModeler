// @vitest-environment jsdom
// T-P2-G6F03 수정 5(재리뷰 4 · TPG6F03-R4-01 · D-056): 앞 계정이 만든 ‘패널 여는 값’(다시 신청 띠 · 변경 대상 · 복사 값)이 새 계정 화면에 나오는 두 길.
//  1) 늦은 다시 신청 응답 — 앞 계정에서 시작한 ?redo= 조회가 계정이 바뀐 뒤 끝남
//  2) 상위 화면에 남은 여는 값 — 신청 권한이 없는 계정을 거치며 패널이 내려갔다가 다음 신청 가능 계정에서 다시 열림
// 소유 여부를 직접 넘기지 않고 상위(DictionaryPage)까지 올려 확인한다(재리뷰 4 R4-02).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ApprovalDetail, DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { fakeRequest } from './dictRequestServer';
import { ME_QUERY_KEY } from '../src/session/sessionIdentity';
import { openForAccount, type PanelOpen } from '../src/pages/dictionary/request/RequestPanel';
import { readBasket } from '../src/pages/dictionary/request/basket';

configure({ asyncUtilTimeout: 4000 });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => localStorage.clear());

const REDO = 'REQ-2026-0001';
const OPINION = '앞 계정이 받은 의견';
const WHY = '앞 계정의 신청 사유';
const BANNER = '보완해서 다시 신청';
const rel0 = { items: [], total: 0 };
const ITEMS: DictSearchItem[] = [searchItem({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 2 })];
const wordDetail = (): DictItemDetail => detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST', ver: 2, relations: { words: rel0, terms: rel0, domain: null, codes: rel0 } });

/** 앞 계정(tmod)이 신청해 반려된 문서 */
const doc = (): ApprovalDetail =>
  ({
    id: REDO,
    type: 'dict',
    title: '단어 갑 등록',
    step: 'rejected',
    req: 'tmod',
    area: null,
    rev: 3,
    myTurn: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    doneAt: '2026-12-07T01:00:00.000Z',
    line: { steps: ['da', 'final'], systemCode: null, policyVer: 1 },
    why: WHY,
    cc: [],
    history: [
      { act: 'submit', at: '2026-12-07T00:00:00.000Z', step: 'da', who: 'tmod', label: '신청', forId: null, self: false, why: WHY, items: [] },
      { act: 'reject', at: '2026-12-07T01:00:00.000Z', step: 'da', who: 'tda', label: 'DA 반려', forId: null, self: false, why: OPINION, items: [] },
    ],
    actions: { approve: false, reject: false, rejectItems: false, withdraw: false },
    items: [{ key: 'k1', seq: 1, kind: 'word', op: 'add', itemId: null, itemVer: null, name: '갑', abbr: 'GAP', after: { eng: 'Gap', description: '첫째' }, dep: [], status: 'pending', rejectWhy: null }],
  }) as ApprovalDetail;

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const qRows = () => [...document.querySelectorAll('#q-body tr[data-key]')];
const settle = () => new Promise((r) => setTimeout(r, 80));
/** 신청 패널의 모든 입력 칸 값 */
const formValues = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('#pn-request input, #pn-request textarea')].map((x) => x.value);
const panelText = () => $('#pn-request')?.textContent ?? '';

/** 가짜 서버 — 다시 신청 문서(approvalsGet)는 주는 값(Promise면 풀릴 때까지 답하지 않는다)으로 */
function server(redoDoc?: ApprovalDetail | Promise<ApprovalDetail>) {
  const auth = fakeAuth(meOf('tmod'));
  const d = fakeDict({ responder: auth.responder }, ITEMS, [wordDetail()]);
  const r = fakeRequest(d.responder);
  const responder: Responder = (url, init) => {
    const m = /^\/api\/v1\/approvals\/([^/]+)$/.exec(new URL(url, 'http://x').pathname);
    if (m && (init.method ?? 'GET') === 'GET') {
      if (redoDoc instanceof Promise) return redoDoc.then((body) => ({ status: 200, body }));
      return redoDoc ? { status: 200, body: redoDoc } : { status: 404, body: { code: 'NOT_FOUND', message: '문서를 찾을 수 없습니다' } };
    }
    return r.responder(url, init);
  };
  return { auth, responder };
}
type View = ReturnType<typeof renderApp>;
type Srv = ReturnType<typeof server>;

/** 같은 주소에서 다른 계정으로(다른 탭에서 로그인한 뒤 /auth/me를 다시 물음 · D-056) — 새 계정이 실제로 표시될 때까지 기다린다 */
async function switchTo(view: View, s: Srv, to: string) {
  s.auth.state.me = meOf(to);
  await act(() => view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
  await waitFor(() => expect($(`[aria-label="사용자 메뉴 · ${meOf(to).name}"]`)).not.toBeNull());
}
/** 같은 계정으로 /auth/me를 다시 확인 — 정체가 그대로다 */
async function recheckSame(view: View, s: Srv) {
  const meAsks = () => s.auth.sent.filter((x) => x.url.endsWith('/api/v1/auth/me')).length;
  const before = meAsks();
  await act(() => view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
  await waitFor(() => expect(meAsks()).toBeGreaterThan(before));
  await settle();
}

/**
 * 화면에 ‘한 번이라도’ 그려졌는지 — 끝 상태만 보지 않고 DOM이 바뀔 때마다 더해진 글 · 바뀐 글 · 그때의 패널(글 · 입력 값 · 다시 신청 띠)을 본다.
 * seen()이 비어 있으면 지켜본 동안 그 글이 한 번도 그려지지 않은 것.
 */
function watch(...vals: string[]) {
  const seen = new Set<string>();
  const look = (t: string | null | undefined) => {
    for (const v of vals) if (t?.includes(v)) seen.add(v);
  };
  /** 신청 패널 한 덩어리(화면에서 이미 빠진 것도) — 글 · 입력 값 · 다시 신청 띠 */
  const lookPanel = (p: Element | null | undefined) => {
    if (!p) return;
    look(p.textContent);
    p.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((x) => look(x.value));
    if (p.querySelector('#rq-redo')) seen.add('#rq-redo');
  };
  const inPanel = (n: Node | null) => (n instanceof Element ? n : (n?.parentElement ?? null))?.closest('#pn-request') ?? null;
  const take = (recs: MutationRecord[]) => {
    for (const r of recs) {
      // 더해진 것: 패널 자체(또는 패널을 품은 것)면 그 패널을, 패널 안에 더해진 것이면 그 글을 본다 — 표(검색 결과)의 글은 보지 않는다
      r.addedNodes.forEach((n) => {
        if (n instanceof Element) lookPanel(n.id === 'pn-request' ? n : n.querySelector('#pn-request'));
        if (inPanel(r.target)) {
          look(n.textContent);
          if (n instanceof Element && (n.id === 'rq-redo' || n.querySelector('#rq-redo'))) seen.add('#rq-redo');
        }
      });
      if (r.type === 'characterData' && inPanel(r.target)) look(r.target.textContent);
    }
    lookPanel($('#pn-request'));
  };
  const mo = new MutationObserver(take);
  mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  // 입력 값은 DOM 변경 기록에 남지 않는다 — 값을 넣는 그 순간마다 본다(F-715 ⑦ · TPG6F03-R5-01: 넣었다가 지운 값도 놓치지 않는다).
  // 패널 안 칸이거나 아직 화면에 붙기 전(패널을 만드는 중)인 칸만
  const restore: Array<() => void> = [];
  for (const proto of [HTMLInputElement.prototype, HTMLTextAreaElement.prototype]) {
    const d = Object.getOwnPropertyDescriptor(proto, 'value')!;
    Object.defineProperty(proto, 'value', {
      ...d,
      set(this: HTMLInputElement, v: string) {
        d.set!.call(this, v);
        if (!this.isConnected || inPanel(this)) look(String(v));
      },
    });
    restore.push(() => Object.defineProperty(proto, 'value', d));
  }
  return {
    seen: () => {
      take(mo.takeRecords());
      return [...seen];
    },
    stop: () => {
      mo.disconnect();
      restore.forEach((f) => f());
    },
  };
}

describe('[F-715] 관찰기(watch) — 입력 값을 넣는 순간마다 본다(TPG6F03-R5-01)', () => {
  it('[F-715][TPG6F03-R5-01] 패널 칸에 값을 넣었다가 관찰기 콜백 전에 지워도 본 것으로 남는다 — 패널 밖 칸은 보지 않는다', () => {
    const pn = document.createElement('div');
    pn.id = 'pn-request';
    const inp = document.createElement('input');
    const out = document.createElement('input');
    pn.append(inp);
    document.body.append(pn, out);
    const w = watch('잠깐값', '밖값');
    inp.value = '잠깐값';
    inp.value = '';
    out.value = '밖값';
    out.value = '';
    expect(w.seen()).toEqual(['잠깐값']);
    w.stop();
    // 멈춘 뒤에는 원래 값 넣기 그대로
    inp.value = '뒤';
    expect(inp.value).toBe('뒤');
    pn.remove();
    out.remove();
  });
});

describe('[TPG6F03-R4-01] 늦은 다시 신청 응답 — 앞 계정에서 시작한 조회가 계정이 바뀐 뒤 끝나면 버린다(D-056)', () => {
  it('[TPG6F03-R4-01][MD-21] A가 다시 신청 → 응답 전에 B로 바뀜 → 응답 도착: B 화면에 A의 문서 번호 · 반려 의견 · 띠가 한 번도 그려지지 않고 어느 바구니도 바뀌지 않는다', async () => {
    let done!: (d: ApprovalDetail) => void;
    const s = server(new Promise<ApprovalDetail>((res) => (done = res)));
    const view = renderApp(`/dictionary?redo=${REDO}`, s.responder);
    await waitFor(() => expect(view.calls.some((c) => c.url.includes(`/approvals/${REDO}`))).toBe(true));
    await switchTo(view, s, 'tda');
    const w = watch(`${REDO} ${BANNER}`, BANNER, OPINION, WHY);
    await act(async () => {
      done(doc());
      await settle();
    });
    await settle();
    expect(w.seen()).toEqual([]);
    w.stop();
    expect($('#rq-redo')).toBeNull();
    expect($('#pn-request')).toBeNull();
    // 앞 계정의 바구니도 그 응답으로 바꾸지 않는다(버린 응답은 아무것도 쓰지 않는다) · 새 계정 바구니 0건
    expect(readBasket(localStorage, 'tmod').items).toHaveLength(0);
    expect(readBasket(localStorage, 'tmod').reason ?? '').toBe('');
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
  });

  it('[TPG6F03-R4-01][MD-21] 회귀 막이 — 같은 계정으로 /auth/me를 다시 확인한 뒤 온 응답은 그대로 반영한다(띠 · 바구니 · 사유)', async () => {
    let done!: (d: ApprovalDetail) => void;
    const s = server(new Promise<ApprovalDetail>((res) => (done = res)));
    const view = renderApp(`/dictionary?redo=${REDO}`, s.responder);
    await waitFor(() => expect(view.calls.some((c) => c.url.includes(`/approvals/${REDO}`))).toBe(true));
    await recheckSame(view, s);
    await act(async () => {
      done(doc());
      await settle();
    });
    await waitFor(() => expect(screen.getByText(`${REDO} ${BANNER}`)).toBeTruthy());
    expect(panelText()).toContain(`의견: ${OPINION}`);
    expect($<HTMLTextAreaElement>('#rq-why')!.value).toBe(WHY);
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.name)).toEqual(['갑']);
  });
});

describe('[TPG6F03-R4-01] 상위 화면에 남은 여는 값 — 신청 권한이 없는 계정을 거쳐도 다음 계정에 앞 계정의 값으로 열리지 않는다(D-056)', () => {
  /** A(tmod) → 사전 조회만 가능한 계정(tview · 패널이 내려감) → 신청 가능한 계정 */
  async function viaViewer(view: View, s: Srv, to: string, ...vals: string[]) {
    await switchTo(view, s, 'tview');
    await waitFor(() => expect($('#pn-request')).toBeNull());
    const w = watch(...vals);
    await switchTo(view, s, to);
    await settle();
    return w;
  }

  it('[TPG6F03-R4-01][BH-dictionary-105] A가 [변경 담기]로 변경 폼을 연 채 → 조회 전용 계정 → B: 변경 폼이 A의 대상으로 열리지 않는다(한 번도)', async () => {
    const s = server();
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    const w = await viaViewer(view, s, 'tda', '바구니에 반영');
    expect(w.seen()).toEqual([]);
    w.stop();
    expect($('#chg-body')).toBeNull();
    expect($('#cf-ok')).toBeNull();
    expect(readBasket(localStorage, 'tda').items).toHaveLength(0);
  });

  it('[TPG6F03-R4-01][BH-dictionary-105] A가 [복사]로 새 항목 폼을 채운 채 → 조회 전용 계정 → B: 복사 값이 입력 칸에 한 번도 들어오지 않는다', async () => {
    const s = server();
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    await screen.findByRole('button', { name: '변경 담기' });
    fireEvent.click($('#copy-new')!);
    await waitFor(() => expect($<HTMLInputElement>('#wd-name')?.value).toBe('고객'));
    expect($<HTMLInputElement>('#wd-abbr')!.value).toBe('CUST');
    const w = await viaViewer(view, s, 'tda', '고객', 'CUST');
    expect(w.seen()).toEqual([]);
    w.stop();
    expect(formValues()).not.toContain('고객');
    expect(formValues()).not.toContain('CUST');
  });

  it('[TPG6F03-R4-01][MD-21] A의 다시 신청 띠가 뜬 채 → 조회 전용 계정 → B: A의 문서 번호 · 반려 의견 · 띠가 한 번도 그려지지 않는다', async () => {
    const s = server(doc());
    const view = renderApp(`/dictionary?redo=${REDO}`, s.responder);
    await waitFor(() => expect(screen.getByText(`${REDO} ${BANNER}`)).toBeTruthy());
    await waitFor(() => expect(qRows()).toHaveLength(1));
    const w = await viaViewer(view, s, 'tda', BANNER, OPINION, WHY);
    expect(w.seen()).toEqual([]);
    w.stop();
    expect($('#rq-redo')).toBeNull();
    expect(qRows()).toHaveLength(0);
    // 앞 계정의 바구니(그 문서의 항목)는 그대로 남아 있다 — 돌아오면 자기 것을 다시 본다
    expect(readBasket(localStorage, 'tmod').items.map((x) => x.name)).toEqual(['갑']);
  });

  it('[TPG6F03-R4-01][BH-dictionary-105] 회귀 막이 — 조회 전용 계정을 거쳐 A로 돌아오면 A가 연 변경 폼이 A의 값으로 다시 열린다', async () => {
    const s = server();
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    await switchTo(view, s, 'tview');
    await waitFor(() => expect($('#pn-request')).toBeNull());
    await switchTo(view, s, 'tmod');
    await screen.findByText('바구니에 반영');
    expect($('#chg-body')).not.toBeNull();
  });
});

describe('[TPG6F03-R4-01] 회귀 막이 — 같은 계정의 정상 열기는 값이 그대로 들어오고, 같은 계정으로 다시 확인해도 입력하던 값이 남는다', () => {
  it('[TPG6F03-R4-01][MD-21] [다시 신청] — 띠 · 반려 의견 · 사유 · 바구니 항목', async () => {
    renderApp(`/dictionary?redo=${REDO}`, server(doc()).responder);
    await waitFor(() => expect(screen.getByText(`${REDO} ${BANNER}`)).toBeTruthy());
    expect(panelText()).toContain(`의견: ${OPINION}`);
    expect($<HTMLTextAreaElement>('#rq-why')!.value).toBe(WHY);
    await waitFor(() => expect(qRows()).toHaveLength(1));
  });

  it('[TPG6F03-R4-01][BH-dictionary-105] [변경 담기] · [복사] — 변경 폼이 그 대상으로 열리고 복사 값이 입력 칸에 들어온다 · /auth/me 재확인 뒤에도 입력하던 값이 남는다', async () => {
    const s = server();
    const view = renderApp('/dictionary?sel=word%2FW-1', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '변경 담기' }));
    await screen.findByText('바구니에 반영');
    const abbr = () => screen.getByLabelText('영문약어명', { selector: '#chg-body *' }) as HTMLInputElement;
    expect(abbr().value).toBe('CUST');
    fireEvent.change(abbr(), { target: { value: 'CSTM' } });
    await recheckSame(view, s);
    expect(abbr().value).toBe('CSTM');
    // 닫고 [복사] — 상세에서 복사 값으로 새 항목 폼
    fireEvent.click($('#cf-cancel')!);
    fireEvent.click($('#pn-request [aria-label^="바구니 닫기"]')!);
    await waitFor(() => expect($('#copy-new')).not.toBeNull());
    fireEvent.click($('#copy-new')!);
    await waitFor(() => expect($<HTMLInputElement>('#wd-name')?.value).toBe('고객'));
    fireEvent.change($('#wd-name')!, { target: { value: '고객사' } });
    await recheckSame(view, s);
    expect($<HTMLInputElement>('#wd-name')!.value).toBe('고객사');
    expect($<HTMLInputElement>('#wd-abbr')!.value).toBe('CUST');
  });
});

describe('[TPG6F03-R4-01] openForAccount — 여는 값에 적힌 ‘만든 계정’으로 소유자를 판정한다(렌더 때의 계정이 아니라)', () => {
  const d = wordDetail();
  const redo = { id: REDO, stepName: '반려', why: OPINION };
  const owned = (): PanelOpen[] => [
    { kind: 'word', chg: d, nonce: 1, by: 'tmod' },
    { kind: 'word', copy: d, nonce: 2, by: 'tmod' },
    { kind: 'term', name: '고객명', nonce: 3, by: 'tmod' },
    { kind: 'term', redo, nonce: 4, by: 'tmod' },
  ];
  it('[TPG6F03-R4-01][BH-dictionary-105] 만든 계정이 지금 계정이면 그대로 — 변경 대상 · 복사 값 · 검색어 · 다시 신청 띠', () => {
    for (const o of owned()) expect(openForAccount(o, 'tmod')).toBe(o);
  });
  it('[TPG6F03-R4-01][BH-dictionary-105] 만든 계정이 지금 계정이 아니면 그 값들을 뺀 빈 열기(같은 nonce · 만든 계정은 그대로 적어 둔다)', () => {
    for (const o of owned()) expect(openForAccount(o, 'tda')).toEqual({ kind: 'term', nonce: o.nonce, by: 'tmod' });
  });
  it('[TPG6F03-R4-01][BH-dictionary-192] 주소가 정한 열기(폼 종류 · 바구니 먼저 보기)는 다른 계정에도 그대로', () => {
    const byReq: PanelOpen = { kind: 'domain', nonce: 5, by: 'tmod' };
    const byBasket: PanelOpen = { kind: 'term', first: true, nonce: 6, by: 'tmod' };
    expect(openForAccount(byReq, 'tda')).toBe(byReq);
    expect(openForAccount(byBasket, 'tda')).toBe(byBasket);
  });
});
