// @vitest-environment jsdom
// 감사 로그 화면(SC-58) — 경로 가드(F-190) · 목록 · 건수 줄 · 필터 · 주소 · 빈 결과 · 오류 갈래 · 감리 띠. 가짜 서버로 응답만 정한다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { focusManager, onlineManager } from '@tanstack/react-query';
import type { AuditEventPage, AuditListItem, Me } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { auditItem as item, meOf } from './fixtures';
import { AUDIT_NEED, AUDIT_WHAT } from '../src/pages/audit/filters';
import { forbiddenPath } from '../src/session/authRedirect';
import { ME_QUERY_KEY } from '../src/session/SessionGate';

type Reply = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>;
const page = (items: AuditListItem[], counts = { inPeriod: items.length, matched: items.length, older: 0 }, nextCursor: string | null = null): AuditEventPage => ({ items, counts, nextCursor });
const ok = (p: AuditEventPage) => ({ status: 200, body: p });

/** 인증 가짜 서버 + 감사 목록 — answer가 질의(URLSearchParams)마다 응답을 정한다 */
type FileReply = Response | { status: number; body?: unknown };
function server(me: Me, answer: (q: URLSearchParams) => Reply = () => ok(page([item()])), o: { file?: () => FileReply | Promise<FileReply>; systems?: Array<{ code: string; name: string }> } = {}) {
  const auth = fakeAuth(me);
  const audit: URLSearchParams[] = [];
  const files: URLSearchParams[] = [];
  const responder: Responder = (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    if (path === '/api/v1/audit/events/export') {
      files.push(new URL(url, 'http://x').searchParams);
      const name = encodeURIComponent('감사로그_최근30일_1건.csv');
      return o.file?.() ?? new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${name}` } });
    }
    if (o.systems && path === '/api/v1/systems') return { status: 200, body: { items: o.systems, nextCursor: null } };
    if (url.includes('/api/v1/audit/events')) {
      const q = new URL(url, 'http://x').searchParams;
      audit.push(q);
      const r = answer(q);
      if (r === 'network') throw new TypeError('Failed to fetch');
      return r;
    }
    return auth.responder(url, init);
  };
  return { responder, audit, auth, files };
}

const location = () => screen.getByTestId('location').textContent;
const rowsText = () => [...document.querySelectorAll('#ab tr')].map((tr) => tr.textContent);
const listhead = () => document.querySelector('#alh')?.textContent ?? '';
const search = () => screen.getByRole('textbox', { name: '사용자, 대상, 내용, 사유 찾기' }) as HTMLInputElement;
const chip = (name: string) => within(screen.getByRole('group', { name: '종류' })).getByRole('button', { name });
const findEl = (sel: string) =>
  waitFor(() => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const last = (a: URLSearchParams[]) => Object.fromEntries(a[a.length - 1]!.entries());

/** IntersectionObserver 대역 — 시험이 감시 행에 닿게 한다 */
let ioCallbacks: Array<() => void> = [];
/** true면 감시 행이 화면 안 — 실제 IntersectionObserver처럼 observe 직후 한 번 알린다 */
let visible = false;
class FakeIO {
  private readonly fire = () => this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    ioCallbacks.push(this.fire);
    if (visible) queueMicrotask(() => ioCallbacks.includes(this.fire) && this.fire());
  }
  // 끊긴 감시는 더 부르지 않는다(실제 IntersectionObserver와 같게)
  disconnect() {
    ioCallbacks = ioCallbacks.filter((f) => f !== this.fire);
  }
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  ioCallbacks = [];
  visible = false;
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('경로 진입 가드(F-190) — 권한 없으면 화면 · 목록 요청 없이 403', () => {
  it('[BH-audit-001][R-15][F-190] tview · tmod · tbiz가 /audit를 열면 /error?code=403(need · what — 목업 45줄 글자), 목록 요청 0건', async () => {
    for (const id of ['tview', 'tmod', 'tbiz']) {
      const s = server(meOf(id));
      renderApp('/audit?f=role', s.responder);
      await waitFor(() => expect(location(), id).toBe(forbiddenPath(AUDIT_NEED, AUDIT_WHAT)));
      expect(await screen.findByText(AUDIT_NEED)).toBeTruthy();
      expect(document.querySelector('.err')?.textContent).toContain('감사 로그는');
      expect(screen.queryByRole('heading', { name: '감사 로그' })).toBeNull();
      expect(s.audit, id).toHaveLength(0);
      cleanup();
    }
  });

  it('[BH-audit-001][R-15] tda · tadm · town · taud · tmulti는 화면 — 제목 · 보존 배지 · 표 머리 7칸 · 목록 요청', async () => {
    for (const id of ['tda', 'tadm', 'town', 'taud', 'tmulti']) {
      const s = server(meOf(id));
      renderApp('/audit', s.responder);
      expect(await screen.findByRole('heading', { name: '감사 로그' }), id).toBeTruthy();
      await waitFor(() => expect(s.audit.length, id).toBeGreaterThan(0));
      expect(screen.getByText('보존 5년').getAttribute('title')).toBe('수정·삭제 불가 · 5년 보관');
      expect([...document.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP']);
      expect(document.title).toBe('감사 로그 · NeoDB');
      cleanup();
    }
  });

  it('[BH-audit-002] 화면에 고치기 · 지우기 조작이 없다 — 머리는 [내려받기 (N건)](목업 23줄 · F-195 내보내기 API) · [화면 안내]뿐', async () => {
    renderApp('/audit', server(meOf('tda')).responder);
    await screen.findByText('시험 DA');
    // 셸 밖 이 화면의 버튼 = 종류 칩뿐(머리 · 표에 조작 없음, 칩 ‘영구 삭제’는 거르기)
    const names = (sel: string) => [...document.querySelectorAll(`${sel} button`)].map((b) => b.textContent);
    // 머리의 단추는 내려받기 · 화면 안내뿐(목업 app.js 2832줄 — 감사 로그는 머리 끝에 [화면 안내], BH-_shell-053) — 고치기 · 지우기 조작 없음
    await waitFor(() => expect(names('.page-header')).toEqual(['내려받기 (1건)', '화면 안내']));
    expect(names('#ab')).toEqual([]);
    expect(names('.toolbar')).toEqual(['전체', '자기 승인', '영구 삭제', '결재', '역할·권한', '설정']);
  });
});

describe('목록 · 건수 줄 · 감리 띠', () => {
  it('[BH-audit-004][BH-audit-015] 행 = 일시(한국 시간) · 사용자 · 배지 · 대상 · 내용 · 사유 · IP, 건수 줄 = ‘N건 · 최근 30일 · 최근 순’ + 오른쪽 안내', async () => {
    const s = server(meOf('tda'), () => ok(page([item({ id: 'x1', at: '2026-12-02T15:04:05.1Z', act: '역할 변경', changed: ['roles'], why: '인사 이동', ip: null })], { inPeriod: 12, matched: 12, older: 3 })));
    renderApp('/audit', s.responder);
    await screen.findByText('역할 변경');
    const tds = [...document.querySelectorAll('#ab tr td')].map((t) => t.textContent);
    expect(tds).toEqual(['2026-12-03 00:04', '시험 DA', '역할 변경', 'tda', 'roles', '인사 이동', '—']);
    expect(document.querySelector('#ab .badge')?.className).toBe('badge b-warning');
    expect(document.querySelector('#ab td')?.className).toContain('mono');
    expect(listhead()).toContain('12건 · 최근 30일 · 최근 순');
    expect(listhead()).toContain('결재 이력 · 공표 · 설정 · 역할 · 영구 삭제를 한 곳에서');
    expect(document.querySelector('#alh')?.getAttribute('aria-live')).toBeNull();
    expect(last(s.audit)).toEqual({ period: '30', limit: '50' });
  });

  it('[BH-audit-021] 이름 · 대상 · 사유의 기호는 글자 그대로 — 요소로 바뀌지 않는다, 대상 링크는 REQ- 만', async () => {
    const odd = `<b>&"'`;
    const s = server(meOf('tda'), () => ok(page([item({ id: 'o', actor: { id: 'x', name: odd }, target: odd, why: odd }), item({ id: 'r', target: 'REQ-2026-0016' })])));
    renderApp('/audit', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(2));
    expect(document.querySelector('#ab b')).toBeNull();
    expect(screen.getAllByText(odd).length).toBe(3);
    const links = [...document.querySelectorAll('#ab a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/approvals?doc=REQ-2026-0016']);
  });

  it('[BH-audit-003][R-15] 감리(taud)는 감리 보기 띠 — 조회 범위 = 시스템 이름(목업 sysNames), 목록을 못 읽으면 코드', async () => {
    renderApp('/audit', server(meOf('taud')).responder);
    await screen.findByRole('heading', { name: '감사 로그' });
    const b = document.querySelector('.banner.info');
    expect(b?.textContent).toBe('감리 보기 — 조회 범위(ERP)의 끝난 결재 · 사전 반영 · 공표 · 영구 삭제 기록만 보입니다. 기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.');
    cleanup();
    renderApp('/audit', server(meOf('taud'), undefined, { systems: [{ code: 'ERP', name: '통합ERP' }] }).responder);
    await waitFor(() => expect(document.querySelector('.banner.info')?.textContent).toContain('조회 범위(통합ERP)의 끝난 결재'));
  });

  it('[BH-audit-003][R-12] 띠의 범위는 서버 응답 scope를 따른다 — 응답이 기관 전체(systems null)면 ‘전체’, 응답이 all이면 띠 없음', async () => {
    renderApp('/audit', server(meOf('taud'), () => ok({ ...page([item()]), scope: { kind: 'auditor', systems: null } })).responder);
    await waitFor(() => expect(document.querySelector('.banner.info')?.textContent).toContain('조회 범위(전체)의'));
    cleanup();
    renderApp('/audit', server(meOf('taud'), () => ok({ ...page([item()]), scope: { kind: 'all', systems: null } })).responder);
    await screen.findByText('시험 DA');
    expect(document.querySelector('.banner.info')).toBeNull();
  });

  it('[BH-audit-003] 겸임(tmulti) · DA는 띠 없음', async () => {
    for (const id of ['tmulti', 'tda']) {
      renderApp('/audit', server(meOf(id)).responder);
      await screen.findByRole('heading', { name: '감사 로그' });
      expect(document.querySelector('.banner.info'), id).toBeNull();
      cleanup();
    }
  });

  it('[L-7] 표 끝 감시 행에 닿으면 다음 커서 페이지를 이어 붙인다(같은 id는 한 번)', async () => {
    const counts = { inPeriod: 3, matched: 3, older: 0 };
    const s = server(meOf('tda'), (q) => (q.get('cursor') === 'c2' ? ok(page([item({ id: 'b', act: '두번째' }), item({ id: 'c', act: '세번째' })], counts)) : ok(page([item({ id: 'a', act: '첫번째' }), item({ id: 'b', act: '두번째' })], counts, 'c2'))));
    renderApp('/audit', s.responder);
    await screen.findByText('첫번째');
    expect(ioCallbacks.length).toBeGreaterThan(0);
    act(() => ioCallbacks.at(-1)!());
    await screen.findByText('세번째');
    expect(rowsText()).toHaveLength(3);
    expect(last(s.audit).cursor).toBe('c2');
  });

  it('[F-1455][L-7] 표 끝이 보이는 채 기간을 바꾸면 — 새 결과가 온 뒤 감시를 다시 걸어(보이면 바로) 새 조건의 다음 쪽을 받는다', async () => {
    const two = (p: string) => [item({ id: `${p}1`, act: `${p} 첫째` }), item({ id: `${p}2`, act: `${p} 둘째` })];
    const counts = { inPeriod: 3, matched: 3, older: 0 };
    const s = server(meOf('tda'), (q) => {
      const p = q.get('period');
      if (q.get('cursor')) return ok(page([item({ id: `${p}3`, act: `${p} 셋째` })], counts));
      return ok(page(two(p!), counts, `c${p}`));
    });
    renderApp('/audit', s.responder);
    await screen.findByText('30 첫째');
    // 사용자가 표 끝까지 내려 감시 행이 화면 안 — 지금부터 실제 IntersectionObserver처럼 observe 직후 알린다
    visible = true;
    fireEvent.change(screen.getByRole('combobox', { name: '기간' }), { target: { value: '365' } });
    // 새 기간의 첫 쪽(행 수 2로 같다) 뒤 — 감시 행이 그대로 보여도 다음 쪽을 이어 받는다
    await screen.findByText('365 셋째');
    expect(last(s.audit)).toMatchObject({ period: '365', cursor: 'c365' });
    expect(rowsText()).toHaveLength(3);
    // 앞 조건의 다음 쪽은 새 조건 결과에 섞이지 않는다
    expect(s.audit.filter((q) => q.get('cursor') === 'c30')).toHaveLength(0);
  });
});

describe('필터 조작 · 주소 상태', () => {
  it('[BH-audit-010] 검색은 입력 뒤 150ms에 요청(앞뒤 공백 제거) · 주소 q · 필터 칩 · ‘기간 안 N건 중 M건’', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const s = server(meOf('tda'), (q) => ok(page([item()], q.get('q') ? { inPeriod: 9, matched: 1, older: 0 } : { inPeriod: 9, matched: 9, older: 0 })));
    renderApp('/audit?as=lee', s.responder);
    await screen.findByText('시험 DA');
    const n0 = s.audit.length;
    fireEvent.change(search(), { target: { value: ' 시험 ' } });
    act(() => vi.advanceTimersByTime(100));
    expect(s.audit.length).toBe(n0);
    act(() => vi.advanceTimersByTime(60));
    await waitFor(() => expect(last(s.audit).q).toBe('시험'));
    await waitFor(() => expect(listhead()).toContain('9건 중 1건'));
    await waitFor(() => expect(location()).toBe('/audit?as=lee&q=%EC%8B%9C%ED%97%98'));
    expect(screen.getByRole('button', { name: '검색: 시험 필터 지우기' })).toBeTruthy();
  });

  it('[BH-audit-011] 검색 칸 Esc → 검색어 지우고 다시(값이 있을 때만, 전파 막음)', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit?q=abc', s.responder);
    await screen.findByText('시험 DA');
    expect(search().value).toBe('abc');
    expect(last(s.audit).q).toBe('abc');
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(outer).not.toHaveBeenCalled();
    expect(search().value).toBe('');
    await waitFor(() => expect(last(s.audit).q).toBeUndefined());
    await waitFor(() => expect(location()).toBe('/audit'));
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer);
  });

  it('[BH-audit-012] 칩 → 그 종류(전체 = 비움) · 칩 켜짐 · 주소 f', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit', s.responder);
    await screen.findByText('시험 DA');
    expect(chip('전체').className).toContain('on');
    fireEvent.click(chip('역할·권한'));
    await waitFor(() => expect(last(s.audit).kind).toBe('role'));
    expect(chip('역할·권한').className).toContain('on');
    expect(chip('역할·권한').getAttribute('aria-pressed')).toBe('true');
    expect(chip('전체').className).not.toContain('on');
    expect(location()).toBe('/audit?f=role');
    expect(listhead()).toContain('종류: 역할·권한');
    fireEvent.click(chip('전체'));
    await waitFor(() => expect(last(s.audit).kind).toBeUndefined());
    await waitFor(() => expect(location()).toBe('/audit'));
  });

  it('[BH-audit-013] 더보기에서 사전 반영 → 그 종류 · 칩 모두 꺼짐, 칩을 누르면 더보기는 ‘더보기…’로', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit', s.responder);
    await screen.findByText('시험 DA');
    const more = screen.getByRole('combobox', { name: '종류 더보기' }) as HTMLSelectElement;
    fireEvent.change(more, { target: { value: 'dict' } });
    await waitFor(() => expect(last(s.audit).kind).toBe('dict'));
    expect(document.querySelectorAll('#ak .chip.on')).toHaveLength(0);
    fireEvent.click(chip('설정'));
    await waitFor(() => expect(last(s.audit).kind).toBe('set'));
    expect(more.value).toBe('');
  });

  it('[BH-audit-014] 기간 변경 → period 365 · all, 주소 per, 건수 줄 기간 이름', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit', s.responder);
    await screen.findByText('시험 DA');
    const per = screen.getByRole('combobox', { name: '기간' });
    fireEvent.change(per, { target: { value: '365' } });
    await waitFor(() => expect(last(s.audit).period).toBe('365'));
    await waitFor(() => expect(location()).toBe('/audit?per=365'));
    await waitFor(() => expect(listhead()).toContain('최근 1년'));
    fireEvent.change(per, { target: { value: '0' } });
    await waitFor(() => expect(last(s.audit).period).toBe('all'));
    await waitFor(() => expect(location()).toBe('/audit?per=0'));
  });

  it('[BH-audit-016] q · f · per 주소로 열면 그대로 — 모르는 f · per는 기본(API에 넘기지 않음)', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit?q=%3Cb%3E&f=dict&per=365', s.responder);
    await screen.findByText('시험 DA');
    expect(last(s.audit)).toEqual({ period: '365', kind: 'dict', q: '<b>', limit: '50' });
    expect((screen.getByRole('combobox', { name: '종류 더보기' }) as HTMLSelectElement).value).toBe('dict');
    expect((screen.getByRole('combobox', { name: '기간' }) as HTMLSelectElement).value).toBe('365');
    cleanup();
    const s2 = server(meOf('tda'));
    renderApp('/audit?f=__proto__&per=7&x=1', s2.responder);
    await screen.findByText('시험 DA');
    expect(last(s2.audit)).toEqual({ period: '30', limit: '50' });
    expect(chip('전체').className).toContain('on');
  });

  it('[BH-audit-012] 필터 칩 × → 그 필터만, [모두 지우기] → 검색 · 종류 · 기간 30일, 지운 뒤 포커스 = 남은 칩 또는 검색 칸', async () => {
    const s = server(meOf('tda'));
    renderApp('/audit?q=abc&f=role&per=365', s.responder);
    await screen.findByText('시험 DA');
    fireEvent.click(screen.getByRole('button', { name: '종류: 역할·권한 필터 지우기' }));
    await waitFor(() => expect(location()).toBe('/audit?q=abc&per=365'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '검색: abc 필터 지우기' })));
    fireEvent.click(chip('설정'));
    await waitFor(() => expect(location()).toBe('/audit?q=abc&f=set&per=365'));
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(location()).toBe('/audit'));
    expect(last(s.audit)).toEqual({ period: '30', limit: '50' });
    expect(document.activeElement).toBe(search());
  });

  it('[L-5] 숨은 status 칸에 건수를 500ms 뒤 한 번, 같은 수면 다시 알리지 않음', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderApp('/audit', server(meOf('tda'), () => ok(page([item()], { inPeriod: 4, matched: 4, older: 0 }))).responder);
    await screen.findByText('시험 DA');
    const live = document.querySelector('[role="status"].sr-only')!;
    act(() => vi.advanceTimersByTime(520));
    expect(live.textContent).toBe('4건');
  });

  it('[L-6] 다시 거를 때는 기존 행을 둔 채 건수 줄에 ‘불러오는 중’, 늦게 온 이전 응답은 버린다', async () => {
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    const s = server(meOf('tda'), (q) => (q.get('kind') === 'role' ? new Promise((r) => (release = r)) : ok(page([item({ act: '처음 행' })]))));
    renderApp('/audit', s.responder);
    await screen.findByText('처음 행');
    fireEvent.click(chip('역할·권한'));
    await waitFor(() => expect(listhead()).toContain('불러오는 중'));
    expect(screen.getByText('처음 행')).toBeTruthy();
    fireEvent.click(chip('설정'));
    await waitFor(() => expect(last(s.audit).kind).toBe('set'));
    await waitFor(() => expect(listhead()).not.toContain('불러오는 중'));
    act(() => release(ok(page([item({ act: '늦은 응답' })]))));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('늦은 응답')).toBeNull();
  });
});

describe('빈 결과 세 가지 · 불러오기 실패', () => {
  it('[BH-audit-017] 기록 없음(기간 안 + 오래된 = 0) → er first — 필터가 있어도', async () => {
    renderApp('/audit?f=role', server(meOf('tda'), () => ok(page([], { inPeriod: 0, matched: 0, older: 0 }))).responder);
    const tr = await findEl('#ab tr.er.first');
    expect(tr.textContent).toBe('아직 감사 기록이 없습니다결재 · 공표 · 설정 · 역할 변경 · 영구 삭제가 일어나면 시간순으로 쌓입니다.');
  });

  it('[BH-audit-018] 필터 때문에 0건 → er none + [모두 지우기]', async () => {
    const s = server(meOf('tda'), (q) => ok(q.get('kind') ? page([], { inPeriod: 5, matched: 0, older: 0 }) : page([item()])));
    renderApp('/audit?f=set', s.responder);
    const tr = await findEl('#ab tr.er.none');
    expect(tr.textContent).toContain('필터에 맞는 기록이 없습니다');
    fireEvent.click(within(tr).getByRole('button', { name: '모두 지우기' }));
    await screen.findByText('시험 DA');
    await waitFor(() => expect(location()).toBe('/audit'));
  });

  it('[BH-audit-019] 기간 때문에 0건 → ‘최근 30일 기록이 없습니다’ + 오래된 수 + [전체 기간 보기] → per 0', async () => {
    const s = server(meOf('tda'), (q) => ok(q.get('period') === 'all' ? page([item()]) : page([], { inPeriod: 0, matched: 0, older: 7 })));
    renderApp('/audit', s.responder);
    const tr = await findEl('#ab tr.er.none');
    expect(tr.textContent).toBe('최근 30일 기록이 없습니다더 오래된 기록 7건이 있습니다. 전체 기간 보기');
    fireEvent.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    await screen.findByText('시험 DA');
    await waitFor(() => expect(location()).toBe('/audit?per=0'));
  });

  it('[L-6] 400(VALIDATION_MALFORMED) → er fail 서버 문구 · 필터 유지 · [다시 시도]', async () => {
    let n = 0;
    const s = server(meOf('tda'), () => (n++ === 0 ? { status: 400, body: { code: 'VALIDATION_MALFORMED', message: 'q는 100자까지입니다', detail: { path: '/srv/app/x.ts' } } } : ok(page([item()]))));
    renderApp('/audit?q=long', s.responder);
    const tr = await findEl('#ab tr.er.fail');
    expect(tr.textContent).toContain('불러오지 못했습니다');
    expect(tr.textContent).toContain('요청 내용이 올바르지 않습니다');
    expect(tr.textContent).not.toContain('/srv/app');
    expect(search().value).toBe('long');
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await screen.findByText('시험 DA');
    expect(last(s.audit).q).toBe('long');
  });

  it('[L-6] 네트워크 실패 · 500 → er fail(일시적 오류 문구)', async () => {
    for (const r of ['network', { status: 500, body: { code: 'SERVER_INTERNAL', message: 'boom' } }] as const) {
      renderApp('/audit', server(meOf('tda'), () => r).responder);
      const tr = await findEl('#ab tr.er.fail');
      expect(tr.textContent).toContain('일시적인 오류입니다');
      cleanup();
    }
  });
});

describe('화면 중 세션 · 권한 실패 — SessionGate와 같은 갈래', () => {
  const cases: Array<[string, { status: number; body: unknown }, string]> = [
    ['401 domain SESSION_EXPIRED', { status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole&expired=1'],
    ['401 소문자 unauthenticated', { status: 401, body: { code: 'unauthenticated', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole'],
    ['403 임시 비밀번호', { status: 403, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole'],
    ['403 FORBIDDEN', { status: 403, body: { code: 'FORBIDDEN', message: 'x' } }, forbiddenPath(AUDIT_NEED, AUDIT_WHAT)],
    ['403 소문자 forbidden', { status: 403, body: { code: 'forbidden', message: 'x' } }, forbiddenPath(AUDIT_NEED, AUDIT_WHAT)],
  ];
  for (const [name, reply, to] of cases)
    it(`[BH-audit-001] ${name} → ${to}`, async () => {
      renderApp('/audit?f=role', server(meOf('tda'), () => reply).responder);
      await waitFor(() => expect(location()).toBe(to));
    });
});

describe('수정 1 — 계정 전환 · 이어 받기 실패 · 건수 줄', () => {
  type Pending = (v: { status: number; body?: unknown }) => void;
  /** 세션의 나(auth.state.me)에 따라 다른 행 — 바뀐 뒤 응답은 release로 늦춘다 */
  function switching(from: string, to: string) {
    let release: Pending = () => {};
    const s = server(meOf(from), () => (s.auth.state.me?.id === meOf(to).id ? new Promise((r) => (release = r)) : ok(page([item({ id: 'old', act: '이전 계정 행' })]))));
    return { s, release: (p: AuditEventPage) => act(() => release(ok(p))) };
  }

  for (const [from, to, why] of [
    ['tda', 'taud', '전체 → 감리'],
    ['tda', 'tadm', '사용자 A → B(같은 전체 범위)'],
  ] as const)
    it(`[TP110-01][R-15][BH-audit-003] 다른 탭에서 세션이 바뀌어 새 Me(${why})를 받으면 전환 중 · 뒤 이전 계정 행을 그리지 않는다`, async () => {
      const { s, release } = switching(from, to);
      const app = renderApp('/audit', s.responder);
      await screen.findByText('이전 계정 행');
      const before = s.audit.length;
      s.auth.state.me = meOf(to);
      await act(() => app.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
      // 새 계정으로 다시 요청 — 그 응답이 오기 전에도 이전 행이 없다
      await waitFor(() => expect(s.audit.length).toBeGreaterThan(before));
      expect(screen.queryByText('이전 계정 행')).toBeNull();
      expect(document.querySelectorAll('#ab tr.skel-row').length).toBeGreaterThan(0);
      if (to === 'taud') expect(document.querySelector('.banner.info')?.textContent).toContain('감리 보기');
      release(page([item({ id: 'new', act: '새 계정 행' })]));
      await screen.findByText('새 계정 행');
      expect(screen.queryByText('이전 계정 행')).toBeNull();
      expect(rowsText()).toHaveLength(1);
    });

  const counts = { inPeriod: 60, matched: 60, older: 0 };
  /** 첫 페이지는 커서 c2를 주고, 커서 요청은 next가 정한다 */
  const paged = (next: () => Reply) => server(meOf('tda'), (q) => (q.get('cursor') === 'c2' ? next() : ok(page([item({ id: 'a', act: '첫번째' })], counts, 'c2'))));

  const nextCases: Array<[string, { status: number; body: unknown }, string]> = [
    ['401 SESSION_EXPIRED', { status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole&expired=1'],
    ['401 소문자 unauthenticated', { status: 401, body: { code: 'unauthenticated', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole'],
    ['403 임시 비밀번호', { status: 403, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' } }, '/login?from=%2Faudit%3Ff%3Drole'],
    ['403 FORBIDDEN', { status: 403, body: { code: 'FORBIDDEN', message: 'x' } }, forbiddenPath(AUDIT_NEED, AUDIT_WHAT)],
  ];
  for (const [name, reply, to] of nextCases)
    it(`[TP110-02][BH-audit-001] 다음 페이지(커서) 요청 ${name} → ${to} — 기존 행 · 다시 시도를 남기지 않는다`, async () => {
      const s = paged(() => reply);
      renderApp('/audit?f=role', s.responder);
      await screen.findByText('첫번째');
      act(() => ioCallbacks.at(-1)!());
      await waitFor(() => expect(location()).toBe(to));
      expect(screen.queryByText('첫번째')).toBeNull();
      expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    });

  it('[TP110-03][L-7] 다음 페이지 실패 뒤 감시 행에 다시 닿아도 요청 수 그대로 — [다시 시도]로만 이어 받는다', async () => {
    let fail = true;
    const s = paged(() => (fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'boom' } } : ok(page([item({ id: 'b', act: '두번째' })], counts))));
    renderApp('/audit', s.responder);
    await screen.findByText('첫번째');
    act(() => ioCallbacks.at(-1)!());
    const tr = await findEl('#ab tr.er.fail');
    expect(tr.textContent).toContain('일시적인 오류입니다');
    const n = s.audit.length;
    for (let i = 0; i < 3; i++) {
      for (const cb of [...ioCallbacks]) act(() => cb());
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(s.audit.length).toBe(n);
    fail = false;
    fireEvent.click(within(tr).getByRole('button', { name: '다시 시도' }));
    await screen.findByText('두번째');
    expect(s.audit.length).toBe(n + 1);
    expect(last(s.audit).cursor).toBe('c2');
    expect(document.querySelector('#ab tr.er.fail')).toBeNull();
  });

  it('[TP110-04][L-6] 첫 요청 실패 → 건수 줄에 ‘불러오는 중’ · 건수 없음(기간 · 순서 · 필터 칩은 남김), 요청 중에만 ‘불러오는 중’', async () => {
    let release: Pending = () => {};
    let n = 0;
    const s = server(meOf('tda'), () => (n++ === 0 ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'boom' } } : new Promise((r) => (release = r))));
    renderApp('/audit?q=abc', s.responder);
    await findEl('#ab tr.er.fail');
    expect(listhead()).not.toContain('불러오는 중');
    expect(listhead()).not.toMatch(/\d+건/);
    expect(listhead()).toContain('최근 30일 · 최근 순');
    expect(listhead()).toContain('검색: abc');
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(listhead()).toContain('불러오는 중'));
    act(() => release(ok(page([item()], { inPeriod: 4, matched: 1, older: 0 }))));
    await waitFor(() => expect(listhead()).toContain('4건 중 1건'));
  });
});

describe('수정 1 — 화면을 떠났다 오면 이전 감사 행을 캐시에서 그리지 않는다(실제 서버 확인에서 찾음)', () => {
  it('[TP110-01][R-15] 다른 탭 로그인으로 쿠키만 바뀌고 Me는 그대로일 때 — 홈 갔다 돌아오면 새 응답 전까지 이전 행 없이 뼈대', async () => {
    let release: (v: { status: number; body?: unknown }) => void = () => {};
    let n = 0;
    const s = server(meOf('tda'), () => (n++ === 0 ? ok(page([item({ id: 'old', act: '이전 계정 행' })])) : new Promise((r) => (release = r))));
    const app = renderApp('/audit', s.responder);
    await screen.findByText('이전 계정 행');
    app.go('/');
    await waitFor(() => expect(location()).toBe('/'));
    app.go('/audit');
    await waitFor(() => expect(s.audit.length).toBe(2));
    expect(screen.queryByText('이전 계정 행')).toBeNull();
    expect(document.querySelectorAll('#ab tr.skel-row').length).toBeGreaterThan(0);
    act(() => release(ok(page([], { inPeriod: 0, matched: 0, older: 0 }))));
    await findEl('#ab tr.er.first');
  });
});

describe('수정 2 — 요청 중에 떠났다 와도 이전 행 0 · 오류가 보이는 동안 자동 요청 0', () => {
  type Pending = (v: { status: number; body?: unknown }) => void;
  afterEach(() => {
    onlineManager.setOnline(true);
    focusManager.setFocused(undefined);
  });

  /** 지금부터 어느 프레임에라도 글이 그려지면 기록한다 */
  function watch(text: string) {
    const seen = { any: document.body.textContent?.includes(text) ?? false };
    const mo = new MutationObserver(() => {
      if (document.body.textContent?.includes(text)) seen.any = true;
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return { seen, stop: () => mo.disconnect() };
  }

  it('[TP110-01][R-15][BH-audit-003] 다음 페이지 요청이 끝나지 않은 채 떠남 → 다른 탭 로그인(쿠키만 바뀜, Me 그대로) → 돌아옴: 첫 렌더 · 그 뒤 어느 프레임에도 이전 계정 행 0', async () => {
    let oldNext: Pending = () => {};
    let fresh: Pending = () => {};
    let switched = false;
    const s = server(meOf('tda'), (q) => {
      if (q.get('cursor') === 'c2') return new Promise((r) => (oldNext = r));
      if (!switched) return ok(page([item({ id: 'old', act: '이전 계정 행' })], { inPeriod: 60, matched: 60, older: 0 }, 'c2'));
      return new Promise((r) => (fresh = r));
    });
    const app = renderApp('/audit', s.responder);
    await screen.findByText('이전 계정 행');
    act(() => ioCallbacks.at(-1)!());
    await waitFor(() => expect(last(s.audit).cursor).toBe('c2'));
    app.go('/');
    await waitFor(() => expect(location()).toBe('/'));
    switched = true; // 다른 탭 로그인 — 쿠키만 바뀌고 이 탭의 Me는 그대로
    const w = watch('이전 계정');
    app.go('/audit');
    expect(screen.queryByText('이전 계정 행')).toBeNull();
    await waitFor(() => expect(s.audit.length).toBe(3));
    expect(last(s.audit).cursor).toBeUndefined();
    act(() => oldNext(ok(page([item({ id: 'old2', act: '이전 계정 다음 행' })], { inPeriod: 60, matched: 60, older: 0 }))));
    await new Promise((r) => setTimeout(r, 20));
    act(() => fresh(ok(page([item({ id: 'new', act: '새 계정 행' })]))));
    await screen.findByText('새 계정 행');
    w.stop();
    expect(w.seen.any).toBe(false);
    expect(rowsText()).toHaveLength(1);
  });

  it('[TP110-01][R-15] 첫 요청이 끝나지 않은 채 떠남 → 다른 탭 로그인 → 돌아옴: 늦게 온 이전 응답을 어느 프레임에도 그리지 않는다', async () => {
    const pend: Pending[] = [];
    const s = server(meOf('tda'), () => new Promise((r) => pend.push(r)));
    const app = renderApp('/audit', s.responder);
    await waitFor(() => expect(s.audit.length).toBe(1));
    app.go('/');
    await waitFor(() => expect(location()).toBe('/'));
    const w = watch('이전 계정');
    app.go('/audit');
    expect(screen.queryByText('이전 계정 행')).toBeNull();
    act(() => pend[0]!(ok(page([item({ id: 'old', act: '이전 계정 행' })]))));
    await waitFor(() => expect(s.audit.length).toBe(2));
    await new Promise((r) => setTimeout(r, 20));
    act(() => pend[1]!(ok(page([item({ id: 'new', act: '새 계정 행' })]))));
    await screen.findByText('새 계정 행');
    w.stop();
    expect(w.seen.any).toBe(false);
    expect(rowsText()).toHaveLength(1);
  });

  /** 연결 끊김 → 복구 · 창 포커스를 흉내 낸 뒤 요청 수 */
  async function wakeUps() {
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 30));
  }

  it('[TP110-03][L-7] 첫 요청 실패가 보이는 동안 연결 복구 · 창 포커스 → 요청 수 그대로, [다시 시도]로만 다시 받는다', async () => {
    let fail = true;
    const s = server(meOf('tda'), () => (fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'boom' } } : ok(page([item({ act: '다시 받은 행' })]))));
    renderApp('/audit', s.responder);
    const tr = await findEl('#ab tr.er.fail');
    const n = s.audit.length;
    fail = false;
    await wakeUps();
    expect(s.audit.length).toBe(n);
    expect(document.querySelector('#ab tr.er.fail')).not.toBeNull();
    fireEvent.click(within(tr).getByRole('button', { name: '다시 시도' }));
    await screen.findByText('다시 받은 행');
    expect(s.audit.length).toBe(n + 1);
  });

  it('[TP110-03][L-7] 다음 페이지 실패가 보이는 동안 연결 복구 · 창 포커스 → 요청 수 그대로, [다시 시도]로만 이어 받는다', async () => {
    let fail = true;
    const counts = { inPeriod: 60, matched: 60, older: 0 };
    const s = server(meOf('tda'), (q) => (q.get('cursor') === 'c2' ? (fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'boom' } } : ok(page([item({ id: 'b', act: '두번째' })], counts))) : ok(page([item({ id: 'a', act: '첫번째' })], counts, 'c2'))));
    renderApp('/audit', s.responder);
    await screen.findByText('첫번째');
    act(() => ioCallbacks.at(-1)!());
    const tr = await findEl('#ab tr.er.fail');
    const n = s.audit.length;
    fail = false;
    await wakeUps();
    expect(s.audit.length).toBe(n);
    fireEvent.click(within(tr).getByRole('button', { name: '다시 시도' }));
    await screen.findByText('두번째');
    expect(s.audit.length).toBe(n + 1);
    expect(last(s.audit).cursor).toBe('c2');
  });
});

describe('T-P4-206 — [내려받기 (N건)] · 내보내기 범위 표기 · 결재 · 공표 · 영구 삭제 행', () => {
  const stubSave = () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    return urls;
  };

  it('[BH-audit-020] 이름에 지금 거른 건수(응답 counts.matched), 누르면 지금 조건 그대로 내보내기 API · 알림 글(기간 · 종류 · 검색 · 파일 첫 줄)', async () => {
    const urls = stubSave();
    const s = server(meOf('tda'), () => ok(page([item()], { inPeriod: 9, matched: 4, older: 0 })), {
      file: () => new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('감사로그_최근1년_4건.csv')}` } }),
    });
    renderApp('/audit?q=고객&f=role&per=365', s.responder);
    const b = await screen.findByRole('button', { name: '내려받기 (4건)' });
    fireEvent.click(b);
    expect(await screen.findByText('감사 로그 4건을 엑셀로 내려받았습니다 — 필터: 최근 1년 · 종류 역할·권한 · 검색 ‘고객’ (파일 첫 줄에 기록)')).toBeTruthy();
    expect(Object.fromEntries(s.files[0]!)).toEqual({ period: '365', kind: 'role', q: '고객' });
    expect(urls).toHaveBeenCalledTimes(1);
  });

  it('[BH-audit-020][BH-audit-003][R-12] 감리가 내려받으면 알림 필터에 서버 파일 첫 줄과 같은 감리 범위 표기', async () => {
    stubSave();
    const s = server(meOf('taud'), () => ok({ ...page([item()]), scope: { kind: 'auditor', systems: ['ERP'] } }));
    renderApp('/audit', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    expect(await screen.findByText('감사 로그 1건을 엑셀로 내려받았습니다 — 필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서) (파일 첫 줄에 기록)')).toBeTruthy();
    expect(Object.fromEntries(s.files[0]!)).toEqual({ period: '30' });
  });

  it('[BH-audit-020] 실패하면 파일 없이 알림(문구 표), 403은 서버 문구', async () => {
    const urls = stubSave();
    renderApp('/audit', server(meOf('tda'), undefined, { file: () => ({ status: 500, body: { code: 'SERVER_AUDIT_FAILED', message: 'x' } }) }).responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    expect((await screen.findByRole('alert')).textContent).toContain('내려받지 못했습니다');
    cleanup();
    renderApp('/audit', server(meOf('tda'), undefined, { file: () => ({ status: 403, body: { code: 'FORBIDDEN', message: '감사 로그를 볼 권한이 없습니다' } }) }).responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    expect((await screen.findByRole('alert')).textContent).toContain('감사 로그를 볼 권한이 없습니다');
    expect(urls).not.toHaveBeenCalled();
  });

  /** 내려받기 응답을 release까지 늦춘다 — 받는 동안 계정 · 범위 · 조건이 바뀌는 경우 */
  const lateFile = () => {
    let release: () => void = () => {};
    let signal: AbortSignal | null | undefined;
    const file = () =>
      new Promise<FileReply>((r) => {
        release = () => r(new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('감사로그_최근30일_1건.csv')}` } }));
      });
    return { file, release: () => act(async () => release()), signal: () => signal, keep: (s: AbortSignal | null | undefined) => (signal = s) };
  };
  const doneText = /엑셀로 내려받았습니다/;

  it('[TP4206-01][R-15][R-12] 전체 권한으로 요청한 CSV가 감리 계정으로 바뀐 뒤 도착하면 저장하지 않는다 — 요청은 취소', async () => {
    const urls = stubSave();
    const late = lateFile();
    const s = server(meOf('tda'), () => (s.auth.state.me?.id === meOf('taud').id ? ok({ ...page([item({ id: 'n', act: '감리 행' })]), scope: { kind: 'auditor', systems: ['ERP'] } }) : ok(page([item()]))), { file: late.file });
    const responder: Responder = (url, init) => {
      if (url.includes('/audit/events/export')) late.keep(init.signal);
      return s.responder(url, init);
    };
    const app = renderApp('/audit', responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    await waitFor(() => expect(s.files).toHaveLength(1));
    s.auth.state.me = meOf('taud');
    await act(() => app.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }));
    await screen.findByText('감리 행');
    expect(late.signal()?.aborted).toBe(true);
    await late.release();
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(urls).not.toHaveBeenCalled();
    expect(screen.queryByText(doneText)).toBeNull();
    // 새 계정 범위로 다시 누를 수 있다
    expect((screen.getByRole('button', { name: '내려받기 (1건)' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('[TP4206-01][R-12] 받는 동안 조건(종류)이 바뀌면 늦은 응답은 저장 전에 버린다 — 요청은 취소', async () => {
    const urls = stubSave();
    const late = lateFile();
    const s = server(meOf('tda'), undefined, { file: late.file });
    const responder: Responder = (url, init) => {
      if (url.includes('/audit/events/export')) late.keep(init.signal);
      return s.responder(url, init);
    };
    renderApp('/audit', responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    await waitFor(() => expect(s.files).toHaveLength(1));
    fireEvent.click(chip('역할·권한'));
    await waitFor(() => expect(last(s.audit).kind).toBe('role'));
    expect(late.signal()?.aborted).toBe(true);
    await late.release();
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(urls).not.toHaveBeenCalled();
    expect(screen.queryByText(doneText)).toBeNull();
  });

  it('[TP4206-01][R-15] 받는 동안 화면을 떠나면 요청을 취소하고 늦은 응답은 저장하지 않는다', async () => {
    const urls = stubSave();
    const late = lateFile();
    const s = server(meOf('tda'), undefined, { file: late.file });
    const responder: Responder = (url, init) => {
      if (url.includes('/audit/events/export')) late.keep(init.signal);
      return s.responder(url, init);
    };
    renderApp('/audit', responder);
    fireEvent.click(await screen.findByRole('button', { name: '내려받기 (1건)' }));
    await waitFor(() => expect(s.files).toHaveLength(1));
    cleanup();
    expect(late.signal()?.aborted).toBe(true);
    await late.release();
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect(urls).not.toHaveBeenCalled();
  });

  it('[BH-audit-005][BH-audit-006][BH-audit-008] 결재 행 대상 = 문서 번호 링크 · 내용 = 제목, 공표 행 = 변경 내역 링크 · 제정차수 +1, 영구 삭제 = ‘ID 이름’', async () => {
    const s = server(meOf('tda'), () =>
      ok(page([
        item({ id: 'd', act: 'DA 승인', kind: 'appr', target: '고객 추가(REQ-2026-0031)' }),
        item({ id: 'p', act: '사전 공표', kind: 'dict', target: '제정 3차 공표', why: '정기' }),
        item({ id: 'x', act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', why: '중복' }),
      ])),
    );
    renderApp('/audit', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(3));
    const cells = (i: number) => [...document.querySelectorAll(`#ab tr:nth-child(${i}) td`)].map((t) => t.textContent);
    expect(cells(1).slice(2, 5)).toEqual(['DA 승인', 'REQ-2026-0031', '고객 추가']);
    expect(cells(2).slice(2, 6)).toEqual(['공표', '제정 3차 공표', '기관 사전 제정차수 +1', '정기']);
    expect(cells(3).slice(2, 4)).toEqual(['영구 삭제', 'W-1 고객']);
    const a = [...document.querySelectorAll('#ab a')];
    expect(a.map((x) => x.getAttribute('href'))).toEqual(['/approvals?doc=REQ-2026-0031', '/dict-history?pub=3#pub-3']);
    expect(a[1]?.getAttribute('title')).toBe('변경 내역에서 제정 3차 보기');
    expect(document.querySelector('#ab tr:nth-child(3) .badge')?.className).toBe('badge b-danger');
    expect(document.querySelector('#ab tr:nth-child(3) td:nth-child(4) .mono')?.textContent).toBe('W-1');
  });

  it('[BH-audit-005][BH-audit-008] 완료 결재 꼬리 ‘ · 확정본’ · ‘ · 사전 반영’(굵게), 영구 삭제 내용 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’(결재함 링크 · 없으면 ‘—’)', async () => {
    const s = server(meOf('tda'), () =>
      ok(page([
        item({ id: 'm', act: '최종 승인', kind: 'appr', target: '주문 모델(REQ-2026-0040)', doc: { id: 'REQ-2026-0040', step: 'done', type: 'model' }, docCompletes: true }),
        item({ id: 'd', act: 'DA 승인', kind: 'appr', target: '고객 <b>추가</b>(REQ-2026-0031)', doc: { id: 'REQ-2026-0031', step: 'done', type: 'dict' }, docCompletes: true }),
        item({ id: 'x', act: '영구 삭제', kind: 'purge', target: '고객 (W-1)', purge: { docId: 'REQ-2026-0009', itemKind: 'word', itemKindName: '단어' } }),
        item({ id: 'y', act: '영구 삭제', kind: 'purge', target: '주소 (D-2)', purge: { docId: null, itemKind: 'domain', itemKindName: '도메인' } }),
      ])),
    );
    renderApp('/audit', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(4));
    const td5 = (i: number) => document.querySelector<HTMLElement>(`#ab tr:nth-child(${i}) td:nth-child(5)`)!;
    expect(td5(1).textContent).toBe('주문 모델 · 확정본');
    expect(td5(1).querySelector('b')?.textContent).toBe('확정본');
    expect(td5(2).textContent).toBe('고객 <b>추가</b> · 사전 반영');
    expect([...td5(2).querySelectorAll('b')].map((b) => b.textContent)).toEqual(['사전 반영']);
    expect(td5(3).textContent).toBe('단어 항목 영구 삭제 · 근거 REQ-2026-0009');
    const ref = td5(3).querySelector('a');
    expect(ref?.getAttribute('href')).toBe('/approvals?doc=REQ-2026-0009');
    expect(ref?.className).toBe('mono');
    expect(td5(4).textContent).toBe('도메인 항목 영구 삭제 · 근거 —');
    expect(td5(4).querySelector('a')).toBeNull();
  });
});
