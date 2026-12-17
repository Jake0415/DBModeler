// @vitest-environment jsdom
// 사전 변경 내역 — 기준 시각 비교(T-P5-303 · SC-16 W2 · BH-dict-history-013 · 023 ~ 027). 목업 dict-history.html openCmp · assets/w2.js w2Dlg. 응답만 정하는 가짜 서버.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictChangePage, DictCompareResult as CompareRes, PublicationState } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { cmpOf, writeCmp } from '../src/pages/dict-history/compareRules';

const P = {
  start: { v: 'start', at: '1970-01-01T00:00:00.000Z', label: '처음(기록 시작)' },
  d30: { v: 'd30', at: '2026-11-02T15:00:00.000Z', label: '30일 전' },
  pub3: { v: 'pub3', at: '2026-12-02T01:00:00.000100Z', label: '제정 3차 공표' },
  now: { v: 'now', at: '2026-12-03T03:00:00.000Z', label: '지금' },
};
const result = (o: Partial<CompareRes> = {}): CompareRes => ({
  a: P.pub3,
  b: P.now,
  points: [P.start, P.d30, P.pub3, P.now],
  why: '',
  truncated: false,
  total: 2,
  rows: [
    { item: '고객번호', itemId: 'T000101', kind: 'term', res: 'changed', n: 2, det: '정의: 고객 식별 번호 → 고객을 구별하는 번호', last: '2026-12-03T00:00:00Z', docs: ['REQ-0012', 'REQ-0015'] },
    { item: '<새말>', itemId: 'W-0009', kind: 'word', res: 'added_retired', n: 1, det: '', last: '2026-12-02T02:00:00.000123Z', docs: [] },
  ],
  sum: { added: 0, added_retired: 1, changed: 1, retired: 0, archived: 0 },
  summary: '2개 항목 · 추가 0 · 추가 후 사용 중지 1 · 변경 1 · 사용 중지 0 · 삭제 보관 0',
  ...o,
});
const page = (): DictChangePage => ({ items: [], total: 0, base: 0, since: null, publishRows: [], page: 1, focus: null });
const state = (): PublicationState => ({ round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: '시험 DA' }, why: '정기', pending: { targetHash: 'a'.repeat(64), changes: 0, items: 0, adds: 0, chgs: 0, rets: 0 } });

type R = { status: number; body?: unknown } | Response;
function server(id: string, o: { cmp?: (q: URLSearchParams) => R; file?: (body: unknown) => R } = {}) {
  const auth = fakeAuth(meOf(id));
  const cmps: URLSearchParams[] = [];
  const files: unknown[] = [];
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/publication-state') return { status: 200, body: state() };
    if (u.pathname === '/api/v1/dictionary/changes/compare/download') {
      const body = JSON.parse(String(init?.body ?? 'null')) as unknown;
      files.push(body);
      return o.file?.(body) ?? new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('표준사전_시점비교_2건.csv')}` } });
    }
    if (u.pathname === '/api/v1/dictionary/changes/compare') {
      cmps.push(u.searchParams);
      return o.cmp?.(u.searchParams) ?? { status: 200, body: result() };
    }
    if (u.pathname === '/api/v1/dictionary/changes') return { status: 200, body: page() };
    if (u.pathname === '/api/v1/dictionary/purge-log') return { status: 200, body: { items: [], nextCursor: null, total: 0 } };
    return auth.responder(url, init);
  };
  return { responder, cmps, files };
}
const location = () => screen.getByTestId('location').textContent ?? '';
const dlg = () => screen.findByRole('dialog', { name: '기준 시각 비교' });
const sel = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;
const dlBtn = () => screen.getByRole('button', { name: '비교 결과 내려받기' });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', undefined);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('규칙', () => {
  it('[BH-dict-history-026] ?cmp=<A>~<B> 읽기 · 쓰기 — 다른 키는 남기고, 빈 값이면 지운다. 마이크로초 시점도 글자 그대로', () => {
    expect(cmpOf('?cmp=start~now')).toEqual({ a: 'start', b: 'now' });
    expect(cmpOf('?cmp=2026-12-01T00%3A00%3A00.000100%2B09%3A00~now')).toEqual({ a: '2026-12-01T00:00:00.000100+09:00', b: 'now' });
    expect(cmpOf('?cmp=~now')).toEqual({ a: '', b: 'now' });
    expect(cmpOf('?a=변경')).toBeNull();
    expect(cmpOf('?cmp=start')).toEqual({ a: 'start', b: '' });
    expect(new URLSearchParams(writeCmp('?a=변경&pub=3', { a: 'pub3', b: '2026-12-01T00:00:00.000100Z' })).get('cmp')).toBe('pub3~2026-12-01T00:00:00.000100Z');
    expect(writeCmp('?a=변경&cmp=start~now', null)).toBe('?a=%EB%B3%80%EA%B2%BD');
    expect(writeCmp('?cmp=start~now', null)).toBe('');
  });
});

describe('기준 시각 비교', () => {
  it('[BH-dict-history-013] [기준 시각 비교]가 [영구 삭제 로그] · [내려받기] 앞에 보이고, 누르면 창 ‘기준 시각 비교’(시점 A (앞) · 시점 B (뒤))', async () => {
    renderApp('/dict-history', server('tda').responder);
    const open = await screen.findByRole('button', { name: '기준 시각 비교' });
    const order = [...document.querySelectorAll('.page-header .actions > *')].map((e) => e.id);
    expect(order.slice(0, 3)).toEqual(['b-cmp', 'b-purge', 'b-xls']);
    fireEvent.click(open);
    const d = await dlg();
    expect(within(d).getByLabelText('시점 A (앞)').tagName).toBe('SELECT');
    expect(within(d).getByLabelText('시점 B (뒤)').tagName).toBe('SELECT');
  });

  it('[BH-dict-history-013] 조회 역할(tview)도 dict.view만으로 보이고 쓸 수 있다', async () => {
    const s = server('tview');
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    await dlg();
    await waitFor(() => expect(s.cmps.length).toBe(1));
  });

  it('[BH-dict-history-023] 처음 열면 a · b 없이 묻고(서버 기본 A = 현재 공표 · B = 지금), 시점 목록을 시각 순으로 · 기본값 선택', async () => {
    const s = server('tda');
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    await dlg();
    await waitFor(() => expect(sel('시점 A (앞)').value).toBe('pub3'));
    expect([...s.cmps[0]!.keys()]).toEqual([]);
    expect([...sel('시점 A (앞)').options].map((x) => x.textContent)).toEqual(['처음(기록 시작)', '30일 전', '제정 3차 공표', '지금']);
    expect(sel('시점 B (뒤)').value).toBe('now');
    await waitFor(() => expect(new URLSearchParams(location().split('?')[1]).get('cmp')).toBe('pub3~now'));
  });

  it('[BH-dict-history-024] 결과 표 — 요약 줄 · 항목(ID) · 종류 · 결과 · A → B · 변경 수 · 마지막 반영 · 신청 링크, 글자 그대로', async () => {
    renderApp('/dict-history', server('tda').responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')?.textContent).toBe('2개 항목 · 추가 0 · 추가 후 사용 중지 1 · 변경 1 · 사용 중지 0 · 삭제 보관 0 · 제정 3차 공표 → 지금'));
    const th = [...d.querySelectorAll('thead th')].map((x) => x.textContent);
    expect(th).toEqual(['항목', '종류', '결과', 'A → B', '변경 수', '마지막 반영', '신청']);
    const rows = [...d.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows[0]).toEqual(['고객번호T000101', '용어', '변경', '정의: 고객 식별 번호 → 고객을 구별하는 번호', '2', '2026-12-03 09:00', 'REQ-0012 REQ-0015']);
    expect(rows[1]).toEqual(['<새말>W-0009', '단어', '추가 후 사용 중지', '—', '1', '2026-12-02 11:00', '—']);
    const links = [...d.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/approvals?doc=REQ-0012', '/approvals?doc=REQ-0015']);
    expect(dlBtn().getAttribute('aria-disabled')).toBeNull();
  });

  it('[BH-dict-history-024] 시점을 바꾸면 고른 값을 글자 그대로(마이크로초까지) 보내 다시 비교 · 주소도 바뀜. 결과가 없으면 안내 · 내려받기 흐리게', async () => {
    const micro = { v: '2026-12-02T01:00:00.000100Z', at: '2026-12-02T01:00:00.000100Z', label: '2026-12-02 10:00:00.000100' };
    const s = server('tda', {
      cmp: (q) => (q.get('a') === micro.v ? { status: 200, body: result({ a: micro, points: [P.start, micro, P.pub3, P.now], rows: [], total: 0, sum: { added: 0, added_retired: 0, changed: 0, retired: 0, archived: 0 } }) } : { status: 200, body: result({ points: [P.start, micro, P.pub3, P.now] }) }),
    });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(sel('시점 A (앞)').value).toBe('pub3'));
    fireEvent.change(sel('시점 A (앞)'), { target: { value: micro.v } });
    await waitFor(() => expect(within(d).getByText('두 시점 사이에 반영된 변경이 없습니다')).toBeTruthy());
    expect(Object.fromEntries(s.cmps.at(-1)!)).toEqual({ a: micro.v, b: 'now' });
    expect(new URLSearchParams(location().split('?')[1]).get('cmp')).toBe(`${micro.v}~now`);
    expect(dlBtn().getAttribute('aria-disabled')).toBe('true');
    expect(dlBtn().title).toBe('내려받을 변경이 없습니다');
    fireEvent.click(dlBtn());
    expect(within(d).getByRole('status').textContent).toBe('내려받을 변경이 없습니다');
  });

  it('[BH-dict-history-025] A ≥ B — 서버 why를 경고 띠로, 결과 표 없음, 내려받기 흐리게 + 같은 이유(눌러도 내려받지 않음)', async () => {
    const why = '앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요';
    const s = server('tda', { cmp: () => ({ status: 200, body: result({ a: P.now, b: P.start, why, rows: [], total: 0, sum: { added: 0, added_retired: 0, changed: 0, retired: 0, archived: 0 } }) }) });
    renderApp('/dict-history?cmp=now~start', s.responder);
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('.banner.warning')?.textContent).toBe(why));
    expect(d.querySelector('table')).toBeNull();
    expect(dlBtn().getAttribute('aria-disabled')).toBe('true');
    expect(dlBtn().title).toBe(why);
    fireEvent.click(dlBtn());
    expect(within(d).getByRole('status').textContent).toBe(why);
    expect(s.files).toEqual([]);
  });

  it('[BH-dict-history-026] 주소로 열면 같은 비교 창 — 값을 그대로 보내고, Esc로 닫으면 cmp가 빠지고 [기준 시각 비교]로 포커스', async () => {
    const s = server('tda', { cmp: () => ({ status: 200, body: result({ a: P.start, b: P.now }) }) });
    renderApp('/dict-history?a=변경&cmp=start~now', s.responder);
    const d = await dlg();
    await waitFor(() => expect(sel('시점 A (앞)').value).toBe('start'));
    expect(Object.fromEntries(s.cmps[0]!)).toEqual({ a: 'start', b: 'now' });
    expect(d.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(d, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(new URLSearchParams(location().split('?')[1]).get('cmp')).toBeNull();
    expect(new URLSearchParams(location().split('?')[1]).get('a')).toBe('변경');
    expect(document.activeElement?.id).toBe('b-cmp');
  });

  it('[BH-dict-history-026] ?pub=3과 함께 열어도 [닫기]로 닫으면 [기준 시각 비교]로(복귀 대상 고정) · Tab은 창 안에서만', async () => {
    renderApp('/dict-history?pub=3&cmp=start~now', server('tda').responder);
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    const close = within(d).getByRole('button', { name: '닫기' });
    const last = dlBtn();
    last.focus();
    fireEvent.keyDown(d, { key: 'Tab' });
    expect(document.activeElement).toBe(sel('시점 A (앞)'));
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement?.id).toBe('b-cmp');
    expect(new URLSearchParams(location().split('?')[1]).get('pub')).toBe('3');
    expect(new URLSearchParams(location().split('?')[1]).get('cmp')).toBeNull();
  });

  it('[BH-dict-history-026] 400 VALIDATION_FORMAT — 그 칸 오류(aria-invalid · 서버 문구), 다른 칸 값은 남는다', async () => {
    const msg = '비교하지 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요';
    const s = server('tda', { cmp: (q) => (q.get('a') === 'pub99' ? { status: 400, body: { code: 'VALIDATION_FORMAT', message: msg, field: 'a' } } : { status: 200, body: result() }) });
    renderApp('/dict-history?cmp=pub99~now', s.responder);
    const d = await dlg();
    await waitFor(() => expect(sel('시점 A (앞)').getAttribute('aria-invalid')).toBe('true'));
    expect(within(d).getByText(msg).id).toBe(sel('시점 A (앞)').getAttribute('aria-describedby'));
    expect(sel('시점 B (뒤)').getAttribute('aria-invalid')).toBeNull();
    expect(sel('시점 A (앞)').value).toBe('pub99');
    expect(dlBtn().getAttribute('aria-disabled')).toBe('true');
    // 목록을 받아 고칠 수 있게 — 기본값으로 시점 목록을 다시 받는다
    await waitFor(() => expect([...sel('시점 A (앞)').options].map((x) => x.value)).toEqual(['pub99', 'start', 'd30', 'pub3', 'now']));
    fireEvent.change(sel('시점 A (앞)'), { target: { value: 'start' } });
    await waitFor(() => expect(sel('시점 A (앞)').getAttribute('aria-invalid')).toBeNull());
    expect(Object.fromEntries(s.cmps.at(-1)!)).toEqual({ a: 'start', b: 'now' });
  });

  it('[BH-dict-history-026] 403이면 오류 화면(dict.view)으로', async () => {
    renderApp('/dict-history?cmp=start~now', server('tda', { cmp: () => ({ status: 403, body: { code: 'FORBIDDEN', message: '로그인한 사용자만 사전 변경 내역을 볼 수 있습니다' } }) }).responder);
    await waitFor(() => expect(location()).toContain('/error'));
    expect(location()).toContain('code=403');
  });

  it('[BH-dict-history-026] 그 밖 실패 — 창 안에 실패 문구 · [다시 시도]', async () => {
    let n = 0;
    renderApp('/dict-history?cmp=start~now', server('tda', { cmp: () => (++n === 1 ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: result() }) }).responder);
    const d = await dlg();
    const retry = await within(d).findByRole('button', { name: '다시 시도' });
    expect(within(d).getByRole('alert').textContent).toContain('비교하지 못했습니다');
    fireEvent.click(retry);
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
  });

  it('[BH-dict-history-027] [비교 결과 내려받기] — 같은 시점 값으로 POST · 서버 파일 이름 · 토스트(파일 · A → B · 감사)', async () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const s = server('tview');
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    fireEvent.click(dlBtn());
    expect(await screen.findByText('표준사전_시점비교_2건.csv을(를) 내려받았습니다 — 제정 3차 공표 → 지금 · 감사 로그에 기록')).toBeTruthy();
    expect(s.files).toEqual([{ a: 'pub3', b: 'now' }]);
    expect(urls).toHaveBeenCalledTimes(1);
  });

  it('[BH-dict-history-027] 시점을 바꾸고 새 결과가 오기 전엔 내려받기 흐리게 + 이유(눌러도 POST 없음) — 새 결과가 오면 그 A · B로 POST', async () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let release: (r: R) => void = () => {};
    const s = server('tda', {
      cmp: (q) => (q.get('a') === 'd30' ? (new Promise<R>((ok) => (release = ok)) as unknown as R) : { status: 200, body: result() }),
    });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    expect(dlBtn().getAttribute('aria-disabled')).toBeNull();
    fireEvent.change(sel('시점 A (앞)'), { target: { value: 'd30' } });
    await waitFor(() => expect(s.cmps.some((q) => q.get('a') === 'd30')).toBe(true));
    expect(dlBtn().getAttribute('aria-disabled')).toBe('true');
    expect(dlBtn().title).toBe('비교하는 중입니다 — 결과가 나오면 내려받을 수 있습니다');
    fireEvent.click(dlBtn());
    expect(within(d).getByRole('status').textContent).toBe('비교하는 중입니다 — 결과가 나오면 내려받을 수 있습니다');
    expect(s.files).toEqual([]);
    release({ status: 200, body: result({ a: P.d30, total: 3 }) });
    await waitFor(() => expect(dlBtn().getAttribute('aria-disabled')).toBeNull());
    expect(d.querySelector('#cmp-sum')!.textContent).toContain('30일 전 → 지금');
    fireEvent.click(dlBtn());
    expect(await screen.findByText(/30일 전 → 지금 · 감사 로그에 기록/)).toBeTruthy();
    expect(s.files).toEqual([{ a: 'd30', b: 'now' }]);
  });

  it('[BH-dict-history-027] 이전 시점의 조회 응답이 늦게 와도 지금 결과를 덮지 않고, 내려받기는 보이는 결과의 A · B로', async () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let release: (r: R) => void = () => {};
    const s = server('tda', {
      cmp: (q) =>
        q.get('a') === 'd30'
          ? (new Promise<R>((ok) => (release = ok)) as unknown as R)
          : q.get('a') === 'start'
            ? { status: 200, body: result({ a: P.start, total: 1 }) }
            : { status: 200, body: result() },
    });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    fireEvent.change(sel('시점 A (앞)'), { target: { value: 'd30' } });
    await waitFor(() => expect(s.cmps.some((q) => q.get('a') === 'd30')).toBe(true));
    fireEvent.change(sel('시점 A (앞)'), { target: { value: 'start' } });
    await waitFor(() => expect(d.querySelector('#cmp-sum')!.textContent).toContain('1개 항목'));
    await waitFor(() => expect(dlBtn().getAttribute('aria-disabled')).toBeNull());
    release({ status: 200, body: result({ a: P.d30, total: 3 }) });
    await new Promise((r) => setTimeout(r, 30));
    expect(sel('시점 A (앞)').value).toBe('start');
    expect(d.querySelector('#cmp-sum')!.textContent).toContain('1개 항목');
    expect(d.querySelector('#cmp-sum')!.textContent).toContain('처음(기록 시작) → 지금');
    fireEvent.click(dlBtn());
    expect(await screen.findByText(/처음\(기록 시작\) → 지금 · 감사 로그에 기록/)).toBeTruthy();
    expect(s.files).toEqual([{ a: 'start', b: 'now' }]);
  });

  it('[BH-dict-history-027] F-1683 — 조회 중에 내려받기를 눌러 남은 ‘비교하는 중’ 안내는 결과가 오면 지워진다', async () => {
    let release: (r: R) => void = () => {};
    const s = server('tda', {
      cmp: (q) => (q.get('a') === 'd30' ? (new Promise<R>((ok) => (release = ok)) as unknown as R) : { status: 200, body: result() }),
    });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    fireEvent.change(sel('시점 A (앞)'), { target: { value: 'd30' } });
    await waitFor(() => expect(s.cmps.some((q) => q.get('a') === 'd30')).toBe(true));
    fireEvent.click(dlBtn());
    expect(within(d).getByRole('status').textContent).toBe('비교하는 중입니다 — 결과가 나오면 내려받을 수 있습니다');
    release({ status: 200, body: result({ a: P.d30, total: 3 }) });
    await waitFor(() => expect(dlBtn().getAttribute('aria-disabled')).toBeNull());
    await waitFor(() => expect(within(d).getByRole('status').textContent).toBe(''));
    expect(s.files).toEqual([]);
  });

  it('[BH-dict-history-026] F-1681 — 내려받기 400 VALIDATION_FORMAT(field b)은 그 시점 칸 오류로(aria-invalid · 서버 문구), 칸을 고치면 지워진다', async () => {
    const msg = '내려받지 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요';
    const s = server('tda', { file: () => ({ status: 400, body: { code: 'VALIDATION_FORMAT', message: msg, field: 'b' } }) });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    fireEvent.click(dlBtn());
    await waitFor(() => expect(sel('시점 B (뒤)').getAttribute('aria-invalid')).toBe('true'));
    expect(within(d).getByText(msg).id).toBe(sel('시점 B (뒤)').getAttribute('aria-describedby'));
    expect(sel('시점 A (앞)').getAttribute('aria-invalid')).toBeNull();
    expect(within(d).getByRole('status').textContent).toBe('');
    fireEvent.change(sel('시점 B (뒤)'), { target: { value: 'd30' } });
    await waitFor(() => expect(sel('시점 B (뒤)').getAttribute('aria-invalid')).toBeNull());
  });

  it('[BH-dict-history-027] 409 order · empty는 그 이유를, 500 SERVER_AUDIT_FAILED는 감사 실패를 알리고 파일은 없다', async () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    const answers: R[] = [
      { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'order' } } },
      { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'empty' } } },
      { status: 500, body: { code: 'SERVER_AUDIT_FAILED', message: '감사 로그를 남기지 못해 내려받지 않았습니다' } },
    ];
    const s = server('tda', { file: () => answers.shift()! });
    renderApp('/dict-history', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '기준 시각 비교' }));
    const d = await dlg();
    await waitFor(() => expect(d.querySelector('#cmp-sum')).not.toBeNull());
    fireEvent.click(dlBtn());
    await waitFor(() => expect(within(d).getByRole('status').textContent).toBe('앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요'));
    fireEvent.click(dlBtn());
    await waitFor(() => expect(within(d).getByRole('status').textContent).toBe('내려받을 변경이 없습니다'));
    fireEvent.click(dlBtn());
    await waitFor(() => expect(within(d).getByRole('status').textContent).toContain('내려받지 못했습니다'));
    expect(within(d).getByRole('status').textContent).toContain('감사 로그');
    expect(urls).not.toHaveBeenCalled();
    expect(s.files.length).toBe(3);
  });
});
