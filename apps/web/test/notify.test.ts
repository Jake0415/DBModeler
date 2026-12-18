// @vitest-environment jsdom
/**
 * T-P3-703 상단 알림 센터 · SSE 구독 — 실제 App(메모리 라우터) + 가짜 서버 + 가짜 EventSource.
 * 기준: 목업 app.js drawNotif(3703 ~ 3718), 계약 조각 notify.openapi.json eventsSubscribe(x-sse).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Me, Notification, NotificationPage } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { connectEvents, retryDelay, type EventsHandlers } from '../src/notify/stream';
import { ACTIVE_MS, dropWhenActive, whenActive } from '../src/notify/active';
import { hrefTarget, mergeItem } from '../src/notify/rules';
import { notifyKeys } from '../src/notify/useNotify';
import { DICT_LINKS_KEY } from '../src/pages/model/dict/useDictLinks';

class FakeES {
  static all: FakeES[] = [];
  static get live() {
    return FakeES.all.filter((e) => e.readyState !== 2);
  }
  static get last() {
    return FakeES.all[FakeES.all.length - 1]!;
  }
  readyState = 0;
  onerror: (() => void) | null = null;
  private on = new Map<string, Array<(e: { data: string }) => void>>();
  constructor(readonly url: string) {
    FakeES.all.push(this);
  }
  addEventListener(name: string, f: (e: { data: string }) => void) {
    this.on.set(name, [...(this.on.get(name) ?? []), f]);
  }
  close() {
    this.readyState = 2;
  }
  /** 서버가 보낸 이벤트 — 닫힌 연결에는 오지 않는다 */
  emit(name: string, data: unknown) {
    if (this.readyState === 2) return;
    this.readyState = 1;
    act(() => (this.on.get(name) ?? []).forEach((f) => f({ data: typeof data === 'string' ? data : JSON.stringify(data) })));
  }
  /** 200이 아닌 응답 — 브라우저는 CLOSED로 두고 다시 붙지 않는다 */
  fail() {
    this.readyState = 2;
    act(() => this.onerror?.());
  }
}

const note = (id: string, o: Partial<Notification> = {}): Notification => ({ id, kind: 'appr', title: `알림 ${id}`, body: '본문', href: `/approvals?doc=REQ-${id}`, at: '2026-12-11T01:20:00.000Z', readAt: null, ...o });

interface Srv {
  me: Me | null;
  items: Notification[];
  sent: Array<{ url: string; method: string; body: unknown }>;
  failRead?: boolean;
  failList?: number;
  /** 목록 응답을 붙잡는다 — 내용은 물은 때의 것 */
  hold?: Promise<void>;
  /** 목록 응답 내용을 정한 뒤 · 화면에 닿기 전에 부른다(그 사이 SSE가 오는 경우) */
  onList?: () => void;
  /** 한 쪽 줄 수 — 주면 커서(마지막 id)로 나눠 준다 */
  pageSize?: number;
  /** 다음 쪽(커서 있는) 응답만 붙잡는다 — 내용은 물은 때의 것 */
  holdNext?: Promise<void>;
}
function open(path: string, s: Partial<Srv> = {}) {
  const f: Srv = { me: meOf('tda'), items: [], sent: [], ...s };
  const view = renderApp(path, (url, init) => {
    const u = new URL(url, 'http://x');
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    f.sent.push({ url: u.pathname + u.search, method: init.method ?? 'GET', body });
    if (u.pathname === '/api/v1/auth/me') return f.me ? { status: 200, body: f.me } : { status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } };
    if (u.pathname === '/api/v1/auth/logout') {
      f.me = null;
      return { status: 200, body: { ok: true } };
    }
    if (u.pathname === '/api/v1/notifications') {
      if (f.failList) return { status: f.failList, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      const kinds: Record<string, string[]> = { appr: ['appr', 'res'], cand: ['cand'], job: ['job'], cc: ['cc'], sys: ['sys'] };
      const chip = u.searchParams.get('chip') ?? 'all';
      const cursor = u.searchParams.get('cursor');
      const from = f.items.filter((x) => (chip === 'all' || kinds[chip]!.includes(x.kind)) && (!cursor || Number(x.id) < Number(cursor)));
      const items = f.pageSize ? from.slice(0, f.pageSize) : from;
      const nextCursor = f.pageSize && from.length > f.pageSize ? items[items.length - 1]!.id : null;
      const ans = { status: 200, body: { items, nextCursor, unread: f.items.filter((x) => !x.readAt).length } };
      if (cursor && f.holdNext) return f.holdNext.then(() => ans);
      if (f.onList) return Promise.resolve().then(() => (f.onList?.(), ans));
      return f.hold ? f.hold.then(() => ans) : ans;
    }
    if (u.pathname === '/api/v1/notifications/read') {
      if (f.failRead) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      const b = body as { ids?: string[]; upTo?: string };
      f.items = f.items.map((x) => (b.ids?.includes(x.id) || (b.upTo && Number(x.id) <= Number(b.upTo)) ? { ...x, readAt: '2026-12-11T02:00:00.000Z' } : x));
      return { status: 200, body: { unread: f.items.filter((x) => !x.readAt).length } };
    }
    if (u.pathname === '/api/v1/approvals') return { status: 200, body: { items: [], nextCursor: null } };
    return { status: 404 };
  });
  return { f, view, gets: (p: string) => f.sent.filter((x) => x.method === 'GET' && x.url.startsWith(p)).length };
}
const bell = () => screen.findByRole('button', { name: /^알림/ });
const panel = () => screen.getByRole('dialog', { name: '알림' });
const rows = () => [...document.querySelectorAll<HTMLElement>('.npanel .ni')];
const ready = async (unread: number, userId = 'tda') => {
  await bell();
  await waitFor(() => expect(FakeES.live).toHaveLength(1));
  FakeES.last.emit('ready', { userId, unread, resync: false });
};
const where = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  FakeES.all = [];
  vi.stubGlobal('EventSource', FakeES);
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  dropWhenActive();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('종 · 패널', () => {
  it('[BH-_shell-030] 안 읽은 건수 점 · 이름 ‘알림 N건’ — 0건이면 점 없음, 목록 조회 없이 ready의 수로', async () => {
    const { gets } = open('/mypage');
    await ready(3);
    const b = await bell();
    await waitFor(() => expect(b.getAttribute('aria-label')).toBe('알림 3건'));
    expect(b.querySelector('.dot')!.textContent).toBe('3');
    expect(gets('/api/v1/notifications')).toBe(0);
    FakeES.last.emit('read', { unread: 0 });
    await waitFor(() => expect(b.getAttribute('aria-label')).toBe('알림 0건'));
    expect(b.querySelector('.dot')).toBeNull();
  });

  it('[BH-_shell-031] 열기 — 배지 · [모두 읽음] · 칩 · 목록(안 읽음 강조 · 제목 · 내용 · 시각) · 안내, 다시 누르면 닫힘. 글은 글자 그대로', async () => {
    open('/mypage', { items: [note('2', { title: '<b>굵게</b>', body: '<img src=x>' }), note('1', { readAt: '2026-12-11T02:00:00.000Z' })] });
    await ready(1);
    const b = await bell();
    fireEvent.click(b);
    expect(b.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(rows()).toHaveLength(2));
    const p = panel();
    expect(p.textContent).toContain('1 안 읽음');
    expect(p.textContent).toContain('30일 보관 · 메일 알림은 결재선 담당자만');
    expect(within(p).getByRole('button', { name: '모두 읽음' })).toBeTruthy();
    expect([...p.querySelectorAll('.nf .chip')].map((c) => c.textContent)).toEqual(['전체', '결재', '후보', '작업', '참조', '공지']);
    expect(rows().map((r) => r.classList.contains('unread'))).toEqual([true, false]);
    expect(rows()[0]!.querySelector('.t')!.textContent).toBe('<b>굵게</b>');
    expect(p.querySelector('img')).toBeNull();
    expect(rows()[0]!.querySelector('.m')!.textContent).toMatch(/^<img src=x> · \d\d\/\d\d \d\d:\d\d$/);
    fireEvent.click(b);
    expect(screen.queryByRole('dialog', { name: '알림' })).toBeNull();
  });

  it('[BH-_shell-032][BH-_shell-033] 칩 — 결재는 결과 포함, dict · rev는 전체에서만, 없으면 빈 문구', async () => {
    open('/mypage', { items: [note('4', { kind: 'dict' }), note('3', { kind: 'rev' }), note('2', { kind: 'res' }), note('1')] });
    await ready(4);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(4));
    fireEvent.click(within(panel()).getByRole('button', { name: '결재' }));
    await waitFor(() => expect(rows().map((r) => r.querySelector('.t')!.textContent)).toEqual(['알림 2', '알림 1']));
    fireEvent.click(within(panel()).getByRole('button', { name: '공지' }));
    expect(await within(panel()).findByText('이 종류의 알림이 없습니다')).toBeTruthy();
  });

  it('[BH-_shell-034] 항목 클릭 → 그 알림만 읽음 + 이동 + 패널 닫힘', async () => {
    const { f } = open('/mypage', { items: [note('7'), note('6')] });
    await ready(2);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[0]!);
    await waitFor(() => expect(where()).toContain('REQ-7'));
    expect(where()).toMatch(/^\/approvals/);
    expect(f.sent.find((x) => x.url === '/api/v1/notifications/read')!.body).toEqual({ ids: ['7'] });
    expect(screen.queryByRole('dialog', { name: '알림' })).toBeNull();
    await waitFor(async () => expect((await bell()).getAttribute('aria-label')).toBe('알림 1건'));
  });

  it('[BH-_shell-034] 제품 정보 알림 → 제품 정보 창, 없는 화면으로 가는 알림은 이동하지 않고 읽음만', async () => {
    const { f } = open('/mypage', { items: [note('2', { kind: 'sys', href: '/#about' }), note('1', { href: '/nowhere' })] });
    await ready(2);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[1]!);
    await waitFor(() => expect(f.sent.some((x) => x.url === '/api/v1/notifications/read')).toBe(true));
    expect(where()).toBe('/mypage');
    if (!document.querySelector('.npanel.open')) fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(rows()[0]!);
    expect(await screen.findByRole('dialog', { name: /제품 정보|NeoDB/ })).toBeTruthy();
    expect(where()).toBe('/mypage');
  });

  it('[BH-_shell-035] 모두 읽음 — 화면이 본 가장 새 알림까지(all · upTo), 강조 해제 · 점 사라짐', async () => {
    const { f } = open('/mypage', { items: [note('12'), note('9', { kind: 'cc' })] });
    await ready(2);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(within(panel()).getByRole('button', { name: '모두 읽음' }));
    await waitFor(() => expect(document.querySelector('.npanel .ni.unread')).toBeNull());
    expect(f.sent.find((x) => x.url === '/api/v1/notifications/read')!.body).toEqual({ all: true, upTo: '12' });
    expect((await bell()).querySelector('.dot')).toBeNull();
  });

  it('모두 읽음 실패 → 강조 그대로 + 오류 알림', async () => {
    open('/mypage', { items: [note('12')], failRead: true });
    await ready(1);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(within(panel()).getByRole('button', { name: '모두 읽음' }));
    expect(await screen.findByText(/^읽음으로 바꾸지 않았습니다/)).toBeTruthy();
    expect(rows()[0]!.classList.contains('unread')).toBe(true);
  });

  it('목록을 못 읽으면 실패 문구 + [다시 시도]', async () => {
    const { f } = open('/mypage', { items: [note('1')], failList: 500 });
    await ready(1);
    fireEvent.click(await bell());
    const b = await within(panel()).findByRole('button', { name: '다시 시도' });
    f.failList = undefined;
    fireEvent.click(b);
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it('[BH-_shell-036][BH-_shell-037] 알림 설정 → /mypage#notify, Esc(초점은 종으로) · 바깥 누르기로 닫힘', async () => {
    open('/approvals');
    await ready(0);
    fireEvent.click(await bell());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '알림' })).toBeNull();
    expect(document.activeElement).toBe(await bell());
    fireEvent.click(await bell());
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: '알림' })).toBeNull();
    fireEvent.click(await bell());
    fireEvent.click(within(panel()).getByRole('link', { name: '알림 설정' }));
    await waitFor(() => expect(where()).toBe('/mypage'));
    expect(screen.getByTestId('location-hash').textContent).toBe('#notify');
  });
});

describe('SSE 구독', () => {
  it('탭에 하나 — 화면을 옮겨도 그대로, 새 알림은 다시 읽지 않고 맨 위에(같은 id는 한 번)', async () => {
    const { gets, view } = open('/mypage', { items: [note('1')] });
    await ready(1);
    view.go('/approvals');
    await waitFor(() => expect(where()).toContain('/approvals'));
    expect(FakeES.live).toHaveLength(1);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
    const n = gets('/api/v1/notifications');
    for (let i = 0; i < 2; i++) FakeES.last.emit('notification', { item: note('5', { title: '새 것' }), unread: 2 });
    await waitFor(() => expect(rows().map((r) => r.querySelector('.t')!.textContent)).toEqual(['새 것', '알림 1']));
    expect((await bell()).getAttribute('aria-label')).toBe('알림 2건');
    expect(gets('/api/v1/notifications')).toBe(n);
  });

  it('다시 붙어 ready → 패널이 열려 있으면 목록도 다시 읽고 id로 겹침 없음, changed → 떠 있는 결재함만', async () => {
    const { f, gets } = open('/mypage', { items: [note('1')] });
    await ready(1);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
    f.items = [note('2'), note('1')];
    FakeES.last.emit('notification', { item: note('2'), unread: 2 });
    FakeES.last.emit('ready', { userId: 'tda', unread: 2, resync: true });
    await waitFor(() => expect(rows()).toHaveLength(2));
    const a = gets('/api/v1/approvals');
    FakeES.last.emit('changed', { what: 'approvals', id: 'REQ-1' });
    await waitFor(() => expect(gets('/api/v1/approvals')).toBe(a + 1)); // 상단 결재함 숫자 하나 — 열지 않은 상자는 읽지 않음
    FakeES.last.emit('changed', '깨진 글');
    FakeES.last.emit('changed', { what: 'zz', id: 'x' });
    expect(gets('/api/v1/approvals')).toBe(a + 1);
  });

  it('[F-1159] changed 사전(dict) → 표준 연결 판정만 다시 읽는다 — 잇달아 와도 묶어서 한 번, 결재함 · 영역은 건드리지 않음', async () => {
    const { view, gets } = open('/mypage');
    await ready(0);
    const spy = vi.spyOn(view.queryClient, 'invalidateQueries');
    const dictReloads = () => spy.mock.calls.filter(([f]) => JSON.stringify((f as { queryKey?: unknown } | undefined)?.queryKey) === JSON.stringify([DICT_LINKS_KEY])).length;
    const a = gets('/api/v1/approvals');
    for (let i = 0; i < 3; i++) FakeES.last.emit('changed', { what: 'dict', id: '*' });
    await waitFor(() => expect(dictReloads()).toBe(1));
    await new Promise((r) => setTimeout(r, 600));
    expect(dictReloads()).toBe(1);
    expect(gets('/api/v1/approvals')).toBe(a);
    expect(spy.mock.calls.every(([f]) => JSON.stringify((f as { queryKey?: unknown } | undefined)?.queryKey) === JSON.stringify([DICT_LINKS_KEY]))).toBe(true);
    // 묶음이 끝난 뒤 다시 오면 다시 한 번
    FakeES.last.emit('changed', { what: 'dict', id: '*' });
    await waitFor(() => expect(dictReloads()).toBe(2));
  });

  it('다른 사람 앞으로 붙은 연결(ready.userId 다름) → 아무것도 보이지 않고 닫는다(F-721)', async () => {
    open('/mypage');
    await ready(9, 'tmod');
    expect(FakeES.live).toHaveLength(0);
    expect((await bell()).querySelector('.dot')).toBeNull();
  });

  it('bye 세션 끝 → 닫고 세션 확인 → 로그인(회수)', async () => {
    const { f } = open('/mypage');
    await ready(1);
    f.me = null;
    FakeES.last.emit('bye', { code: 'SESSION_REVOKED', reconnect: false });
    expect(FakeES.live).toHaveLength(0);
    await waitFor(() => expect(where()).toContain('/login'));
    expect(where()).toContain('revoked=1');
  });

  it('[BH-_shell-062] bye인데 그사이 다른 사람이 로그인 → 화면은 그대로 두고 앞 사람 알림만 지운다(다시 붙지 않음)', async () => {
    const { f, gets } = open('/mypage', { items: [note('1')] });
    await ready(4);
    await waitFor(() => expect(document.querySelector('#btn-bell .dot')!.textContent).toBe('4'));
    const n = gets('/api/v1/auth/me');
    f.me = meOf('tmodin');
    FakeES.last.emit('bye', { code: 'AUTH_REQUIRED', reconnect: false });
    await waitFor(() => expect(gets('/api/v1/auth/me')).toBe(n + 1));
    await waitFor(() => expect(document.querySelector('#btn-bell .dot')).toBeNull());
    expect(where()).toBe('/mypage');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(meOf('tda').name);
    expect(FakeES.live).toHaveLength(0);
  });

  it('[BH-_shell-062] 다른 탭에서 다른 사람이 들어옴(서버 신호 전) → 바로 끊고 앞 사람 알림을 지운다, 같은 사람이면 그대로', async () => {
    const other = new BroadcastChannel('neodb-cross-tab');
    open('/mypage');
    await ready(4);
    await waitFor(() => expect(document.querySelector('#btn-bell .dot')!.textContent).toBe('4'));
    other.postMessage({ kind: 'actor', id: 'tda' });
    await new Promise((r) => setTimeout(r, 100));
    expect(FakeES.live).toHaveLength(1);
    other.postMessage({ kind: 'actor', id: 'tmodin' });
    await waitFor(() => expect(FakeES.live).toHaveLength(0));
    other.close();
    await waitFor(() => expect(document.querySelector('#btn-bell .dot')).toBeNull());
  });

  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));
  const held = () => {
    let free = () => {};
    const p = new Promise<void>((r) => (free = r));
    return { p, free };
  };

  it('[BH-_shell-062] 열린 패널 — 다른 탭에서 계정이 바뀌면 바로 닫히고, 다시 열어도 새 계정 알림을 묻지도 보이지도 않는다(화면은 그대로)', async () => {
    const other = new BroadcastChannel('neodb-cross-tab');
    const { f, gets } = open('/mypage', { items: [note('1', { title: '앞 사람 알림' })] });
    await ready(1);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
    const n = gets('/api/v1/notifications');
    f.items = [note('2', { title: '새 사람 알림' })];
    other.postMessage({ kind: 'actor', id: 'tmodin' });
    await waitFor(() => expect(document.querySelector('.npanel')).toBeNull());
    other.close();
    fireEvent.click(await bell());
    await settle();
    expect(document.querySelector('.npanel')).toBeNull();
    expect(document.body.textContent).not.toMatch(/(앞|새) 사람 알림/);
    expect(gets('/api/v1/notifications')).toBe(n);
    expect(where()).toBe('/mypage');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(meOf('tda').name);
  });

  it('[BH-_shell-062] 계정이 바뀌기 전에 물은 목록 · 읽음의 늦은 응답은 버린다', async () => {
    const other = new BroadcastChannel('neodb-cross-tab');
    const h = held();
    open('/mypage', { items: [note('2', { title: '새 사람 알림' })], hold: h.p });
    await ready(0);
    fireEvent.click(await bell());
    other.postMessage({ kind: 'actor', id: 'tmodin' });
    await waitFor(() => expect(FakeES.live).toHaveLength(0));
    other.close();
    h.free();
    await settle();
    expect(document.querySelector('#btn-bell .dot')).toBeNull();
    expect(document.querySelector('.npanel')).toBeNull();
    expect(document.body.textContent).not.toContain('새 사람 알림');
  });

  it('bye(세션 끝) → 누구의 세션인지 확인하는 동안 패널을 닫고 묻지 않는다, 같은 사람으로 다시 붙으면 다시 열린다', async () => {
    const { gets } = open('/mypage', { items: [note('1')] });
    await ready(1);
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
    const n = gets('/api/v1/notifications');
    FakeES.last.emit('bye', { code: 'SESSION_REVOKED', reconnect: false });
    await waitFor(() => expect(document.querySelector('.npanel')).toBeNull());
    fireEvent.click(await bell());
    await settle();
    expect(gets('/api/v1/notifications')).toBe(n);
    await ready(1);
    expect(document.querySelector('.npanel')).toBeNull();
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it('첫 목록 조회 중에 SSE 알림이 먼저 옴 → 늦은 응답이 새 알림 · 안 읽음 수를 덮지 않는다', async () => {
    const h = held();
    const { f } = open('/mypage', { items: [note('1')], hold: h.p });
    await ready(1);
    fireEvent.click(await bell());
    await settle();
    f.items = [note('5', { title: '새 것' }), note('1')];
    f.hold = undefined;
    FakeES.last.emit('notification', { item: f.items[0], unread: 2 });
    h.free();
    await waitFor(() => expect(rows().map((r) => r.querySelector('.t')!.textContent)).toEqual(['새 것', '알림 1']));
    await settle();
    expect(rows()).toHaveLength(2);
    expect((await bell()).getAttribute('aria-label')).toBe('알림 2건');
  });

  it('[F-1121][TP3703-R1-02] 첫 목록을 받는 동안 SSE 알림이 5번 잇달아 와도 안 읽음 수는 마지막 SSE 값 · 목록은 다섯 번째 알림까지 모두', async () => {
    const { f, gets } = open('/mypage', { items: [note('1')] });
    await ready(1);
    let n = 1;
    f.onList = () => {
      if (n >= 6) return;
      n++;
      f.items = [note(String(n), { title: `새 ${n}` }), ...f.items];
      FakeES.last.emit('notification', { item: f.items[0], unread: n });
    };
    fireEvent.click(await bell());
    await waitFor(() => expect(rows()).toHaveLength(6));
    await settle();
    expect(rows().map((r) => r.querySelector('.t')!.textContent)).toEqual(['새 6', '새 5', '새 4', '새 3', '새 2', '알림 1']);
    expect((await bell()).getAttribute('aria-label')).toBe('알림 6건');
    expect(gets('/api/v1/notifications')).toBeGreaterThanOrEqual(5);
  });

  it('[F-1121] 다른 탭에서 계정이 바뀐 뒤 종을 여러 번 눌러도 안내 토스트는 하나만 떠 있다', async () => {
    const other = new BroadcastChannel('neodb-cross-tab');
    open('/mypage');
    await ready(0);
    other.postMessage({ kind: 'actor', id: 'tmodin' });
    await waitFor(() => expect(FakeES.live).toHaveLength(0));
    other.close();
    const cross = () => screen.queryAllByRole('alert').filter((x) => x.textContent?.includes('다른 탭에서 사용자가 바뀌었습니다')).length;
    fireEvent.click(await bell());
    await settle();
    const once = cross();
    expect(once).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 3; i++) fireEvent.click(await bell());
    await settle();
    expect(cross()).toBe(once);
  });

  it('[F-1121 · TP6G6B4-02] 계정 전환 안내 토스트는 전환 직후 · 종 첫 클릭 뒤 · 반복 클릭 뒤 모두 정확히 1개', async () => {
    const other = new BroadcastChannel('neodb-cross-tab');
    open('/mypage');
    await ready(0);
    const cross = () => screen.queryAllByRole('alert').filter((x) => x.textContent?.includes('다른 탭에서 사용자가 바뀌었습니다')).length;
    other.postMessage({ kind: 'actor', id: 'tmodin' });
    await waitFor(() => expect(FakeES.live).toHaveLength(0));
    other.close();
    await waitFor(() => expect(cross()).toBe(1));
    fireEvent.click(await bell());
    await settle();
    expect(cross()).toBe(1);
    for (let i = 0; i < 3; i++) fireEvent.click(await bell());
    await settle();
    expect(cross()).toBe(1);
  });

  it('[F-1121 · TP6G6B4-04] 목록 답마다 SSE 알림이 계속 겹쳐도 다시 읽기는 상한에서 멈춘다', async () => {
    const { f, gets } = open('/mypage', { items: [note('1')] });
    await ready(1);
    let n = 1;
    f.onList = () => {
      if (n >= 60) return;
      n++;
      f.items = [note(String(n), { title: `새 ${n}` }), ...f.items];
      FakeES.last.emit('notification', { item: f.items[0], unread: n });
    };
    fireEvent.click(await bell());
    await waitFor(() => expect(rows().length).toBeGreaterThan(1));
    for (let i = 0; i < 5; i++) await settle();
    const after = gets('/api/v1/notifications');
    expect(after).toBeLessThanOrEqual(10);
    for (let i = 0; i < 5; i++) await settle();
    expect(gets('/api/v1/notifications')).toBe(after);
    // SSE로 온 줄은 목록에 반영돼 있다
    expect(rows()[0]!.querySelector('.t')!.textContent).toBe(`새 ${n}`);
  });

  it('[F-1121 · TP6G6B4-RR1-01] 상한에 닿은 목록에서 다음 쪽을 읽는 사이 온 SSE 알림은 응답 전후 모두 정확히 한 번', async () => {
    const { f, gets } = open('/mypage', { items: Array.from({ length: 60 }, (_, i) => note(String(60 - i))), pageSize: 50 });
    await ready(60);
    let n = 60;
    f.onList = () => {
      if (n >= 100) return;
      n++;
      f.items = [note(String(n), { title: `새 ${n}` }), ...f.items];
      FakeES.last.emit('notification', { item: f.items[0], unread: n });
    };
    fireEvent.click(await bell());
    await waitFor(() => expect(rows().length).toBeGreaterThan(1));
    for (let i = 0; i < 5; i++) await settle();
    // 상한에 닿아 더 읽지 않는다
    const capped = gets('/api/v1/notifications');
    expect(capped).toBeLessThanOrEqual(10);
    f.onList = undefined;
    const count = (t: string) => rows().filter((r) => r.querySelector('.t')!.textContent === t).length;
    expect(count(`새 ${n}`)).toBe(1);
    // 다음 쪽 응답을 붙잡고 읽기 시작
    let release!: () => void;
    f.holdNext = new Promise<void>((r) => (release = r));
    fireEvent.scroll(document.querySelector('.npanel .nlist')!);
    await waitFor(() => expect(f.sent.some((x) => x.url.includes('cursor='))).toBe(true));
    // 그 사이 새 알림
    const fresh = String(n + 1);
    f.items = [note(fresh, { title: `새 ${fresh}` }), ...f.items];
    FakeES.last.emit('notification', { item: f.items[0], unread: n + 1 });
    await waitFor(() => expect(count(`새 ${fresh}`)).toBe(1));
    expect(count(`새 ${n}`)).toBe(1);
    // 다음 쪽 응답이 닿은 뒤에도 그대로 한 번 — 다음 쪽 줄도 붙는다
    act(() => release());
    await waitFor(() => expect(count('알림 1')).toBe(1));
    for (let i = 0; i < 3; i++) await settle();
    expect(count(`새 ${fresh}`)).toBe(1);
    expect(count(`새 ${n}`)).toBe(1);
    expect(rows()[0]!.querySelector('.t')!.textContent).toBe(`새 ${fresh}`);
  });

  it('[F-1121][TP6G6B4-RR2-01][BH-_shell-035] 상한에서 다음 쪽과 SSE가 겹쳐도 알림은 한 건이고 응답과 캐시의 읽음 상태를 지킨다', async () => {
    const readAt = '2026-12-11T02:00:00.000Z';
    const { f, view, gets } = open('/mypage', { items: [note('2'), note('1', { readAt })], pageSize: 1 });
    await ready(1);
    f.onList = () => {
      if (gets('/api/v1/notifications') <= 10) FakeES.last.emit('notification', { item: note('2'), unread: 1 });
    };
    fireEvent.click(await bell());
    const key = notifyKeys.list('tda', 'all');
    const pages = () => view.queryClient.getQueryData<{ pages: NotificationPage[] }>(key)!.pages;
    await waitFor(() => {
      expect(gets('/api/v1/notifications')).toBe(10);
      expect(view.queryClient.isFetching({ queryKey: key })).toBe(0);
    });
    f.onList = undefined;
    let release!: () => void;
    f.holdNext = new Promise<void>((r) => (release = r));
    fireEvent.scroll(document.querySelector('.npanel .nlist')!);
    await waitFor(() => expect(f.sent.some((x) => x.url.includes('cursor=2'))).toBe(true));

    // 요청 시작 뒤 첫 쪽은 모두 읽음으로 바뀌고, 다음 쪽의 읽은 알림은 SSE로 늦게 온다.
    fireEvent.click(within(panel()).getByRole('button', { name: '모두 읽음' }));
    await waitFor(() => expect(pages()[0]!.items[0]!.readAt).toBeTruthy());
    const localReadAt = pages()[0]!.items[0]!.readAt;
    FakeES.last.emit('notification', { item: note('1'), unread: 0 });
    await waitFor(() => expect(rows()).toHaveLength(2));
    act(() => release());
    await waitFor(() => expect(pages()).toHaveLength(2));
    const items = pages().flatMap((p) => p.items);
    expect(items.filter((x) => x.id === '1')).toEqual([note('1', { readAt })]);
    expect(items.find((x) => x.id === '2')!.readAt).toBe(localReadAt);
    await waitFor(() => expect(rows().map((r) => r.classList.contains('unread'))).toEqual([false, false]));
  });

  it('TOO_MANY로 밀려난 탭 — 다시 보이기만 해서는 묻지 않고, 그 뒤 실제 입력이 있을 때 한 번', async () => {
    const { gets } = open('/mypage', { items: [note('1')] });
    await ready(0);
    fireEvent.keyDown(document.body, { key: 'a' }); // 조금 전 입력이 있었어도
    FakeES.last.emit('bye', { code: 'TOO_MANY', reconnect: false });
    for (let i = 0; i < 2; i++) fireEvent(document, new Event('visibilitychange'));
    await settle();
    expect(gets('/api/v1/notifications')).toBe(0);
    fireEvent.keyDown(document.body, { key: 'a' });
    await waitFor(async () => expect((await bell()).getAttribute('aria-label')).toBe('알림 1건'));
    fireEvent.keyDown(document.body, { key: 'a' });
    await settle();
    expect(gets('/api/v1/notifications')).toBe(1);
  });

  it('로그아웃하면 끊는다', async () => {
    open('/mypage');
    await ready(1);
    fireEvent.click(screen.getByRole('button', { name: /^사용자 메뉴/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(where()).toContain('/error'));
    await waitFor(() => expect(FakeES.live).toHaveLength(0));
  });
});

describe('connectEvents — 다시 붙기', () => {
  const setup = (verdict: 'retry' | 'stop' = 'retry') => {
    vi.useFakeTimers();
    const h = { event: vi.fn(() => true), check: vi.fn(async () => verdict), tooMany: vi.fn() } satisfies EventsHandlers;
    return { h, stop: connectEvents(h) };
  };
  it('200이 아닌 응답(CLOSED) → 간격을 늘려 스스로 다시 연다, ready면 간격을 처음으로', async () => {
    const { h, stop } = setup();
    expect([0, 1, 2, 9].map(retryDelay)).toEqual([3000, 6000, 12000, 60000]);
    FakeES.last.fail();
    await vi.advanceTimersByTimeAsync(2999);
    expect(FakeES.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeES.all).toHaveLength(2);
    FakeES.last.fail();
    await vi.advanceTimersByTimeAsync(3000);
    expect(FakeES.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(FakeES.all).toHaveLength(3);
    FakeES.last.emit('ready', { userId: 'tda', unread: 0, resync: false });
    FakeES.last.fail();
    await vi.advanceTimersByTimeAsync(3000);
    expect(FakeES.all).toHaveLength(4);
    expect(h.check).toHaveBeenCalledTimes(3);
    stop();
    expect(FakeES.live).toHaveLength(0);
  });
  it('끊김(CONNECTING)은 브라우저에 맡긴다 · 확인이 stop이면 다시 열지 않는다 · 떠난 뒤에는 열지 않는다', async () => {
    const a = setup('stop');
    act(() => FakeES.last.onerror?.());
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeES.all).toHaveLength(1);
    FakeES.last.fail();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeES.all).toHaveLength(1);
    a.stop();
    const b = connectEvents(a.h);
    FakeES.last.fail();
    b();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeES.all).toHaveLength(2);
  });
  it('bye — TOO_MANY는 확인 없이 닫음, SHUTDOWN은 그대로(브라우저가 다시 붙음), 같은 사람의 새 세션이면 다시 연다', async () => {
    const { h } = setup();
    FakeES.last.emit('bye', { code: 'SHUTDOWN', reconnect: true });
    expect(FakeES.live).toHaveLength(1);
    FakeES.last.emit('bye', { code: 'SESSION_REVOKED', reconnect: false });
    expect(FakeES.live).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.check).toHaveBeenCalledTimes(1);
    expect(FakeES.live).toHaveLength(1);
    FakeES.last.emit('bye', { code: 'TOO_MANY', reconnect: false });
    expect(h.tooMany).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeES.live).toHaveLength(0);
  });
});

describe('세션 유휴를 늘리지 않게 — 사람이 쓰고 있을 때만 다시 읽기', () => {
  it('입력이 5분 넘게 없으면 미뤘다가 다음 입력 때 한 번(같은 이름은 하나)', () => {
    vi.useFakeTimers();
    fireEvent.keyDown(document.body, { key: 'a' });
    const fn = vi.fn();
    whenActive('x', fn);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(ACTIVE_MS + 1);
    whenActive('x', fn);
    whenActive('x', fn);
    expect(fn).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document.body);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('순수 함수', () => {
  it('mergeItem — 최신순 · id 겹침 없음(숫자 비교)', () => {
    expect(mergeItem([note('9'), note('3')], note('10')).map((x) => x.id)).toEqual(['10', '9', '3']);
    expect(mergeItem([note('9')], note('9', { title: '새' })).map((x) => x.title)).toEqual(['새']);
  });
  it('hrefTarget — 있는 화면만 이동, 바깥 주소 · 없는 화면은 null, #about은 제품 정보', () => {
    expect(hrefTarget('/approvals?doc=A')).toEqual({ to: '/approvals?doc=A' });
    expect(hrefTarget('/uploads?b=1')).toEqual({ to: '/uploads?b=1' });
    expect(hrefTarget('/#about')).toBe('about');
    expect(hrefTarget('//evil.example')).toBeNull();
    expect(hrefTarget('/nowhere')).toBeNull();
  });
});
