// @vitest-environment jsdom
// 표준 사전 변경 내역 화면(SC-16) — 가짜 서버로 응답만 정한다: 목록 · 결과 줄 · 칩 · 주소 · 빈 상태 · 늦은 응답 · 이어 받기 · 상한 · 오류.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DictChange, DictChangePage, Me } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { ME_QUERY_KEY, applyIdentity } from '../src/session/sessionIdentity';

type Reply = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;
const change = (o: Partial<DictChange> = {}): DictChange => ({
  at: '2026-12-01T05:20:00.000Z',
  item: '고객번호',
  itemId: 'W-0001',
  kind: 'word',
  act: 'change',
  origin: 'approved',
  ver: 2,
  fields: [{ field: 'description', label: '설명', before: '', after: '고객 식별 번호' }],
  docId: 'REQ-2026-0001',
  req: 'tmod',
  reqName: '모델러',
  by: 'town',
  byName: '오너',
  pub: null,
  ...o,
});
const page = (items: DictChange[], total = items.length, base = total): DictChangePage => ({ items, total, base, since: null });
const ok = (p: DictChangePage) => ({ status: 200, body: p });

function server(me: Me, answer: (q: URLSearchParams) => Reply = () => ok(page([change()]))) {
  const auth = fakeAuth(me);
  const calls: URLSearchParams[] = [];
  const responder: Responder = (url, init) => {
    if (url.includes('/api/v1/dictionary/changes')) {
      const q = new URL(url, 'http://x').searchParams;
      calls.push(q);
      const r = answer(q);
      if (r === 'network') throw new TypeError('Failed to fetch');
      return r;
    }
    return auth.responder(url, init);
  };
  return { responder, calls, auth };
}

const location = () => screen.getByTestId('location').textContent ?? '';
const rowsText = () => [...document.querySelectorAll('#cb tr')].map((tr) => tr.textContent ?? '');
const listhead = () => document.querySelector('#lh')?.textContent ?? '';
const search = () => screen.getByRole('textbox', { name: '항목, 항목 ID, 신청번호, 처리자 찾기' }) as HTMLInputElement;
const chip = (name: string) => within(screen.getByRole('group', { name: '변경 종류' })).getByRole('button', { name });
const last = (a: URLSearchParams[]) => Object.fromEntries(a[a.length - 1]!.entries());

let ioCallbacks: Array<() => void> = [];
class FakeIO {
  private readonly fire = () => this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    ioCallbacks.push(this.fire);
  }
  disconnect() {
    ioCallbacks = ioCallbacks.filter((f) => f !== this.fire);
  }
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  ioCallbacks = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('[SC-16] 화면 틀 · 목록', () => {
  it('[SC-16][BH-dict-history-017] 제목 · 도구 막대 · 10칸 표 · 기본 30일 요청 · 행 칸', async () => {
    const s = server(meOf('tda'));
    renderApp('/dict-history', s.responder);
    expect(await screen.findByRole('heading', { name: '표준 사전 변경 내역' })).toBeTruthy();
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    expect(last(s.calls)).toEqual({ act: 'all', per: '30', page: '1', limit: '50' });
    expect([...document.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['반영 시각', '항목', '종류', '변경', '반영 구분', '버전', '내용', '신청', '처리', '공표']);
    const cells = [...document.querySelectorAll('#cb tr:first-child td')].map((t) => t.textContent);
    expect(cells).toEqual(['2026-12-01 14:20', '고객번호W-0001', '단어', '변경', '사용자 변경 승인', 'V2', '설명: (빈 값)고객 식별 번호', 'REQ-2026-0001', '오너', '미공표']);
    expect(document.querySelector('#cb .old-v')?.textContent).toBe('(빈 값)');
    expect(screen.getByRole('link', { name: 'REQ-2026-0001' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0001');
    expect((document.querySelector('#per') as HTMLSelectElement).value).toBe('30');
    expect(listhead()).toContain('1건 · 최근 30일 · 최근 순');
    expect(listhead()).toContain('이력은 추가만 되고 지워지지 않습니다');
  });

  it('[SC-16] tview(조회만)도 같은 목록 · [공표] · [영구 삭제 로그] · [내려받기] · 제정 배지는 어느 계정에도 없다(P3)', async () => {
    for (const id of ['tview', 'tda', 'taud']) {
      const s = server(meOf(id));
      renderApp('/dict-history', s.responder);
      await waitFor(() => expect(rowsText()[0], id).toContain('고객번호'));
      for (const name of [/공표 \(/, /영구 삭제 로그/, /내려받기/]) expect(screen.queryByRole('button', { name }), id).toBeNull();
      expect(screen.queryByRole('link', { name: /^공표/ }), id).toBeNull();
      expect(document.querySelector('.page-header .badge'), id).toBeNull();
      cleanup();
    }
  });

  it('[BH-dict-history-022] 기호 값은 글자 그대로(HTML로 해석하지 않음)', async () => {
    const s = server(meOf('tda'), () => ok(page([change({ item: '<img src=x>&"', byName: '<b>처리</b>', fields: [{ field: 'name', label: '이름', before: '<i>a</i>', after: 'b&c' }] })])));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('<img src=x>&"'));
    expect(document.querySelector('#cb img')).toBeNull();
    expect(document.querySelector('#cb i')).toBeNull();
    expect(rowsText()[0]).toContain('<b>처리</b>');
    expect(rowsText()[0]).toContain('이름: <i>a</i>b&c');
  });
});

describe('[SC-16] 검색 · 칩 · 기간 · 주소', () => {
  it('[BH-dict-history-010][BH-dict-history-014][BH-dict-history-016] 검색은 잠깐 멈춘 뒤 trim만 해서 보내고 칩 · ‘{base}건 중 {total}건’ · 주소 q', async () => {
    const s = server(meOf('tda'), (q) => (q.get('q') ? ok(page([change()], 1, 2)) : ok(page([change(), change({ docId: 'REQ-2' })]))));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(2));
    fireEvent.change(search(), { target: { value: ' 고객<&> ' } });
    await waitFor(() => expect(listhead()).toContain('2건 중 1건'));
    expect(last(s.calls).q).toBe('고객<&>');
    expect(screen.getByRole('button', { name: '검색: 고객 필터 지우기' })).toBeTruthy();
    await waitFor(() => expect(location()).toContain(`q=${encodeURIComponent('고객<&>')}`));
  });

  it('[BH-dict-history-011] 종류 칩 — 켜지고 계약 act로 요청 · 주소 a는 한글', async () => {
    const s = server(meOf('tda'));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    fireEvent.click(chip('사용 중지'));
    await waitFor(() => expect(last(s.calls).act).toBe('retire'));
    expect(chip('사용 중지').className).toContain('on');
    expect(chip('사용 중지').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(location()).toContain(`a=${encodeURIComponent('미사용')}`));
    expect(screen.getByRole('button', { name: '종류: 미사용 필터 지우기' })).toBeTruthy();
    fireEvent.click(chip('공표'));
    await waitFor(() => expect(last(s.calls).act).toBe('publish'));
  });

  it('[BH-dict-history-012] 기간 선택 — 7일 · 직전 공표 이후 · 전체(주소 per=all) · 30일은 주소에서 생략', async () => {
    const s = server(meOf('tda'));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    const per = document.querySelector('#per') as HTMLSelectElement;
    expect([...per.options].map((o) => o.textContent)).toEqual(['최근 7일', '최근 30일', '직전 공표 이후', '전체 기간']);
    fireEvent.change(per, { target: { value: 'all' } });
    await waitFor(() => expect(last(s.calls).per).toBe('all'));
    await waitFor(() => expect(location()).toContain('per=all'));
    expect(listhead()).toContain('전체 기간 · 최근 순');
    fireEvent.change(per, { target: { value: '30' } });
    await waitFor(() => expect(last(s.calls).per).toBe('30'));
    await waitFor(() => expect(location()).not.toContain('per='));
  });

  it('[BH-dict-history-016] 주소로 열기 — q · a(한글) · per, ?unpub=1은 직전 공표 이후(주소에서 unpub은 지움)', async () => {
    const s = server(meOf('tda'));
    renderApp(`/dict-history?q=${encodeURIComponent('고객')}&a=${encodeURIComponent('추가')}&per=7`, s.responder);
    await waitFor(() => expect(s.calls.length).toBeGreaterThan(0));
    expect(last(s.calls)).toMatchObject({ q: '고객', act: 'add', per: '7' });
    expect(search().value).toBe('고객');
    expect(chip('추가').className).toContain('on');
    cleanup();
    const s2 = server(meOf('tda'));
    renderApp('/dict-history?unpub=1&a=zzz', s2.responder);
    await waitFor(() => expect(s2.calls.length).toBeGreaterThan(0));
    expect(last(s2.calls)).toMatchObject({ act: 'all', per: 'pub' });
    await waitFor(() => expect(location()).toContain('per=pub'));
    expect(location()).not.toContain('unpub');
  });

  it('[BH-dict-history-015] 칩 × 는 그 조건만 · 모두 지우기는 검색 · 종류 · 기간 30일 · 포커스는 다음 칩, 없으면 검색칸 · Esc는 검색어만', async () => {
    const s = server(meOf('tda'));
    renderApp(`/dict-history?q=x&a=${encodeURIComponent('변경')}&per=all`, s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    fireEvent.click(screen.getByRole('button', { name: '검색: x 필터 지우기' }));
    await waitFor(() => expect(last(s.calls).q).toBeUndefined());
    expect(last(s.calls)).toMatchObject({ act: 'change', per: 'all' });
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('종류: 변경 필터 지우기'));
    fireEvent.change(search(), { target: { value: 'y' } });
    await waitFor(() => expect(last(s.calls).q).toBe('y'));
    // F-634: 곧 사라질 칩에 포커스가 한 번이라도 가면(→ body) 실패 — 마지막 상태만이 아니라 지나간 포커스도 본다
    const went: string[] = [];
    const onIn = (e: FocusEvent) => went.push((e.target as HTMLElement).getAttribute('aria-label') ?? (e.target as HTMLElement).id);
    document.addEventListener('focusin', onIn);
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(last(s.calls)).toEqual({ act: 'all', per: '30', page: '1', limit: '50' }));
    await waitFor(() => expect(document.activeElement).toBe(search()));
    document.removeEventListener('focusin', onIn);
    expect(went).toEqual(['항목, 항목 ID, 신청번호, 처리자 찾기']);
    await waitFor(() => expect(location()).toBe('/dict-history'));
    fireEvent.change(search(), { target: { value: 'z' } });
    await waitFor(() => expect(last(s.calls).q).toBe('z'));
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(search().value).toBe('');
    await waitFor(() => expect(last(s.calls).q).toBeUndefined());
  });

  it('[BH-dict-history-014] 화면 낭독기 건수 — 숨은 status 칸 하나', async () => {
    const s = server(meOf('tda'), () => ok(page([change()], 7)));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(document.querySelector('.sr-only[role="status"]')?.textContent).toBe('7건'), { timeout: 2000 });
  });
});

describe('[SC-16] 빈 상태 · 오류', () => {
  it('[BH-dict-history-019] 조건 있음 + 0건 → 필터에 맞는 변경이 없습니다 + [모두 지우기]', async () => {
    const s = server(meOf('tda'), (q) => (q.get('q') ? ok(page([], 0, 4)) : ok(page([change()]))));
    renderApp('/dict-history?q=none', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('필터에 맞는 변경이 없습니다'));
    fireEvent.click(within(document.querySelector('#cb') as HTMLElement).getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
  });

  it('[BH-dict-history-020] 조건 없음 + 기간 안 0건 → ‘{기간} 변경이 없습니다’ + [전체 기간 보기]', async () => {
    const s = server(meOf('tda'), (q) => (q.get('per') === 'all' ? ok(page([change()])) : ok(page([]))));
    renderApp('/dict-history?per=7', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('최근 7일 변경이 없습니다'));
    fireEvent.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    expect(last(s.calls).per).toBe('all');
  });

  it('[BH-dict-history-018] 전체 기간 + 조건 없음 + 0건 → 아직 변경 내역이 없습니다', async () => {
    const s = server(meOf('tda'), () => ok(page([])));
    renderApp('/dict-history?per=all', s.responder);
    await waitFor(() => expect(rowsText()[0]).toBe('아직 변경 내역이 없습니다사전 신청이 최종 승인되면 항목별로 쌓입니다.'));
  });

  it('첫 요청 실패 → 감사 로그와 같은 문구 + [다시 시도], 다시 시도로 목록', async () => {
    let fail = true;
    const s = server(meOf('tda'), () => (fail ? 'network' : ok(page([change()]))));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(document.querySelector('#cb .er.fail')).toBeTruthy());
    expect(rowsText()[0]).toContain('불러오지 못했습니다');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
  });

  it('검증 오류(400 VALIDATION_FORMAT) — 화면이 깨지지 않고 쪽 상한(field page)은 상한 안내, 그 밖은 일반 실패 + [다시 시도]', async () => {
    const s = server(meOf('tda'), () => ({ status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x', field: 'page' } }));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(document.querySelector('#cb .er.fail')).toBeTruthy());
    expect(rowsText()[0]).toContain('10,000건 뒤는 기간 · 검색으로 좁혀 보세요');
    cleanup();
    const s2 = server(meOf('tda'), () => ({ status: 400, body: { code: 'VALIDATION_FORMAT', message: 'x', field: 'q' } }));
    renderApp('/dict-history', s2.responder);
    await waitFor(() => expect(document.querySelector('#cb .er.fail')).toBeTruthy());
    expect(rowsText()[0]).toContain('불러오지 못했습니다');
    expect(rowsText()[0]).not.toContain('저장하지 않았습니다');
  });
});

describe('[SC-16] 늦은 응답 · 이어 받기(L-7) · 상한', () => {
  it('검색 늦은 응답 — 앞 검색의 늦은 응답이 새 결과를 덮지 않는다', async () => {
    let releaseOld!: () => void;
    const s = server(meOf('tda'), (q) => {
      if (q.get('q') === 'old') return new Promise((r) => (releaseOld = () => r(ok(page([change({ item: '옛결과' })])))));
      if (q.get('q') === 'new') return ok(page([change({ item: '새결과' })]));
      return ok(page([change()]));
    });
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('고객번호'));
    fireEvent.change(search(), { target: { value: 'old' } });
    await waitFor(() => expect(s.calls.some((c) => c.get('q') === 'old')).toBe(true));
    fireEvent.change(search(), { target: { value: 'new' } });
    await waitFor(() => expect(rowsText()[0]).toContain('새결과'));
    await act(async () => releaseOld());
    await new Promise((r) => setTimeout(r, 50));
    expect(rowsText()[0]).toContain('새결과');
    expect(rowsText().join()).not.toContain('옛결과');
  });

  it('끝 감시 행 → 다음 쪽(page+1) · 받은 행 ≥ total이면 더 요청하지 않음', async () => {
    const s = server(meOf('tda'), (q) => (q.get('page') === '1' ? ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-A${i}` })), 51)) : ok(page([change({ docId: 'REQ-B', item: '마지막' })], 51))));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText().length).toBe(51));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    expect(last(s.calls).page).toBe('2');
    expect(s.calls.filter((c) => c.get('page') === '2')).toHaveLength(1);
    expect(document.querySelector('#cb tr[aria-hidden="true"]')).toBeNull();
    expect(listhead()).toContain('51건');
  });

  it('[F-408] 여러 쪽 받은 뒤 신청 상세에 갔다 뒤로 오면 받았던 쪽까지 다시 받고 스크롤 위치를 되살린다(목록 표준 L-3)', async () => {
    const s = server(meOf('tda'), (q) =>
      q.get('page') === '1' ? ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-A${i}` })), 51)) : ok(page([change({ docId: 'REQ-B', item: '마지막' })], 51)),
    );
    const view = renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText().length).toBe(51));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    const sc = document.querySelector('#cb')!.closest('.scroll') as HTMLElement;
    sc.scrollTop = 1234;
    fireEvent.scroll(sc);
    // 다른 화면(신청 상세 자리 — 결재 화면은 따로 주소를 다루므로 단순한 화면으로)으로 갔다가
    expect(screen.getByRole('link', { name: 'REQ-A3' }).getAttribute('href')).toContain('REQ-A3');
    await view.go('/dictionary');
    await waitFor(() => expect(location().startsWith('/dictionary')).toBe(true));
    const n = s.calls.length;
    // 뒤로 오면
    await view.go(-1);
    await waitFor(() => expect(location().startsWith('/dict-history')).toBe(true));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['1', '2']);
    const sc2 = document.querySelector('#cb')!.closest('.scroll') as HTMLElement;
    await waitFor(() => expect(sc2.scrollTop).toBe(1234));
  });

  it('[F-408] 메뉴로 새로 열면(뒤로 가기가 아니면) 첫 쪽 맨 위부터', async () => {
    const s = server(meOf('tda'), (q) =>
      q.get('page') === '1' ? ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-A${i}` })), 51)) : ok(page([change({ docId: 'REQ-B', item: '마지막' })], 51)),
    );
    const view = renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText().length).toBe(51));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    const sc = document.querySelector('#cb')!.closest('.scroll') as HTMLElement;
    sc.scrollTop = 500;
    fireEvent.scroll(sc);
    await view.go('/dictionary');
    const n = s.calls.length;
    await view.go('/dict-history');
    await waitFor(() => expect(rowsText().length).toBe(51));
    await new Promise((r) => setTimeout(r, 50));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['1']);
    expect((document.querySelector('#cb')!.closest('.scroll') as HTMLElement).scrollTop).toBe(0);
  });

  /** 3쪽(50 · 50 · 1건)을 다 받고 스크롤을 내린 상태까지 — 행의 신청 링크는 실제 결재 주소 */
  const threePages = (failP2: () => boolean) => (q: URLSearchParams): Reply => {
    const p = q.get('page');
    if (p === '1') return ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-A${i}` })), 101));
    if (p === '2') return failP2() ? 'network' : ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-B${i}` })), 101));
    return ok(page([change({ docId: 'REQ-C0', item: '마지막' })], 101));
  };
  async function loadAll(view: ReturnType<typeof renderApp>, top: number) {
    await waitFor(() => expect(rowsText().length).toBe(51));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(rowsText().some((t) => t.includes('REQ-B0'))).toBe(true));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    const sc = document.querySelector('#cb')!.closest('.scroll') as HTMLElement;
    sc.scrollTop = top;
    fireEvent.scroll(sc);
    return view;
  }
  const scroller = () => document.querySelector('#cb')!.closest('.scroll') as HTMLElement;

  it('[F-1006][F-408] 실제 신청 링크(→ /approvals?doc=)로 갔다 뒤로 오면 받았던 3쪽까지 다시 받고 위치를 되살린다', async () => {
    const s = server(meOf('tda'), threePages(() => false));
    const view = await loadAll(renderApp('/dict-history', s.responder), 2345);
    const link = screen.getByRole('link', { name: 'REQ-A3' });
    expect(link.getAttribute('href')).toBe('/approvals?doc=REQ-A3');
    fireEvent.click(link);
    await waitFor(() => expect(location()).toBe('/approvals?doc=REQ-A3'));
    await new Promise((r) => setTimeout(r, 100));
    const n = s.calls.length;
    await view.go(-1);
    await new Promise((r) => setTimeout(r, 300));
    await waitFor(() => expect(location().startsWith('/dict-history')).toBe(true));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['1', '2', '3']);
    await waitFor(() => expect(scroller().scrollTop).toBe(2345));
  });

  it('[F-1006] 다른 계정으로 바뀐 뒤 뒤로 오면 되살리지 않는다 — 첫 쪽 · 맨 위', async () => {
    const s = server(meOf('tda'), threePages(() => false));
    const view = await loadAll(renderApp('/dict-history', s.responder), 2345);
    fireEvent.click(screen.getByRole('link', { name: 'REQ-A3' }));
    await waitFor(() => expect(location()).toBe('/approvals?doc=REQ-A3'));
    s.auth.state.me = meOf('tview');
    await act(async () => {
      applyIdentity(view.queryClient, meOf('tview'));
      view.queryClient.setQueryData(ME_QUERY_KEY, meOf('tview'));
    });
    const n = s.calls.length;
    await view.go(-1);
    await waitFor(() => expect(location().startsWith('/dict-history')).toBe(true));
    await waitFor(() => expect(rowsText().length).toBe(51));
    await new Promise((r) => setTimeout(r, 50));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['1']);
    expect(scroller().scrollTop).toBe(0);
  });

  it('[F-1006] 조건이 다른 목록을 거쳐 뒤로 오면 되살리지 않는다 — 첫 쪽 · 맨 위', async () => {
    const s = server(meOf('tda'), threePages(() => false));
    const view = await loadAll(renderApp('/dict-history', s.responder), 2345);
    // 다른 화면 → 다른 조건(검색어)의 변경 내역 → 그 화면에서 떠남 → 처음 목록까지 뒤로
    await view.go('/dictionary');
    await view.go('/dict-history?q=%EA%B3%84%EC%A2%8C');
    await waitFor(() => expect(location()).toBe('/dict-history?q=%EA%B3%84%EC%A2%8C'));
    await waitFor(() => expect(rowsText().length).toBe(51));
    await view.go('/dictionary');
    const n = s.calls.length;
    await view.go(-3);
    await waitFor(() => expect(location()).toBe('/dict-history'));
    await waitFor(() => expect(rowsText().length).toBe(51));
    await new Promise((r) => setTimeout(r, 50));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['1']);
    expect(scroller().scrollTop).toBe(0);
  });

  it('[F-1005][F-408] 되살리는 중 이어 받기가 실패해도 목표를 지우지 않는다 — [다시 시도]가 성공하면 남은 쪽까지 받고 위치를 되살린다', async () => {
    let failP2 = false;
    const s = server(meOf('tda'), threePages(() => failP2));
    const view = await loadAll(renderApp('/dict-history', s.responder), 2345);
    await view.go('/dictionary');
    failP2 = true;
    await view.go(-1);
    await waitFor(() => expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy());
    // 실패한 동안은 받은 1쪽에서 옛 위치로 뛰지 않는다
    expect(scroller().scrollTop).toBe(0);
    failP2 = false;
    const n = s.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText().some((t) => t.includes('마지막'))).toBe(true));
    expect(s.calls.slice(n).map((c) => c.get('page'))).toEqual(['2', '3']);
    await waitFor(() => expect(scroller().scrollTop).toBe(2345));
  });

  it('다음 쪽 실패 → 목록 유지 + 끝에 [다시 시도], 누르면 그 쪽을 다시', async () => {
    let fail = true;
    const s = server(meOf('tda'), (q) => (q.get('page') === '1' ? ok(page(Array.from({ length: 50 }, (_, i) => change({ docId: `REQ-A${i}` })), 60)) : fail ? 'network' : ok(page([change({ item: '다음쪽' })], 60))));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText().length).toBe(51));
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(document.querySelector('#cb .er.fail')).toBeTruthy());
    expect(rowsText().filter((t) => t.includes('고객번호'))).toHaveLength(50);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText().some((t) => t.includes('다음쪽'))).toBe(true));
  });

  it('10,000건 상한 — 200쪽까지 받은 뒤 다음 쪽은 요청하지 않고 목록 끝에 안내', async () => {
    // 쪽마다 1행만 주어(total은 2만) 그리기 비용을 줄인다 — 상한 판정은 쪽 번호 기준((page−1)×50+50 > 10,000)
    const s = server(meOf('tda'), (q) => ok(page([change({ docId: `REQ-${q.get('page')}` })], 20_000)));
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()[0]).toContain('REQ-1'));
    for (let n = 2; n <= 200; n++) {
      await act(async () => ioCallbacks.forEach((f) => f()));
      await waitFor(() => expect(s.calls.length).toBe(n));
    }
    await act(async () => ioCallbacks.forEach((f) => f()));
    await waitFor(() => expect(document.querySelector('#cb .er.cap')?.textContent).toBe('10,000건 뒤는 기간 · 검색으로 좁혀 보세요'));
    expect(Math.max(...s.calls.map((c) => Number(c.get('page'))))).toBe(200);
    expect(document.querySelector('#cb tr[aria-hidden="true"]')).toBeNull();
  }, 30_000);
});
