// @vitest-environment jsdom
// T-P4-FEG7 — P4 G6 전 FE 보강 묶음(F-1472 · F-1473 · F-1475 · F-1483).
// - F-1472(204 재리뷰 1 R03): 내 작업 — audit.view 없는 계정은 같은 계정 캐시가 남아 있어도 감사 행 · 잘림 안내(설정·관리)를 그리지 않는다(PERMS canNow).
// - F-1473(204 재리뷰 3 R302): 내 작업 — 오프라인에서 후보 [다시 시도] → 쿼리가 대기(paused)여도 후보 자리에 읽는 중 표시를 남긴다.
// - F-1475(105b 재리뷰 3 R303): 설정 › 시스템 — 시스템 컬럼 저장이 실제 409(낡은 rev)면 낡은 캐시와 비교해 마지막 입력을 지우지 않는다(최신 서버 값을 다시 읽어 비교).
// - F-1483(AUDF 리뷰 1 TP4AUDF-02): 감사 로그 — 감시 콜백이 렌더 전에 두 번 · 해제 뒤 늦게 와도 같은 커서는 한 번만 요청한다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import type { AuditEventPage, AuditListItem } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { auditItem, meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { fakeMy } from './myServer';
import { fakeAuth } from './authServer';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';

/** IntersectionObserver 대역 — 시험이 감시 콜백을 직접 부른다(해제된 감시의 콜백도 부를 수 있게 따로 보관) */
let ioFires: Array<() => void> = [];
class FakeIO {
  private readonly fire = () => this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  constructor(private cb: IntersectionObserverCallback) {}
  observe() {
    ioFires.push(this.fire);
  }
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  ioFires = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
  localStorage.clear();
});

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];

// ───────── 내 작업(F-1472 · F-1473) ─────────
const person = (id: string) => ({ id, name: id });
const cand = (id: string, by: string, at: string) => ({ id, rev: 1, kind: 'word', name: `후보${id}`, abbr: 'X', state: 'open', placeCount: 1, createdAt: at, createdBy: person(by), doc: null, similar: null });
const place = (by: string, ent: string, at: string) => ({ areaId: 'a1', areaName: '인사', at, attrId: null, attrName: null, by: person(by), entId: `${ent}-id`, entName: ent, systemName: 'ERP', ver: 1 });
const ev = (id: string, by: string, at: string) => ({ id, act: '분류어 추가', actor: person(by), at, category: 'admin', changed: [], for: null, ip: null, kind: 'set', result: 'ok', sysCode: null, target: `대상${id}`, why: '' });

function workServer(o: { candsFail?: () => boolean; calls?: string[] }): Responder {
  return (u) => {
    const url = new URL(u, 'http://x');
    const p = url.pathname;
    if (p === '/api/v1/approvals') return { status: 200, body: { items: [], nextCursor: null } };
    if (p === '/api/v1/dict-batches') return { status: 200, body: { items: [], nextCursor: null } };
    if (p === '/api/v1/candidates') {
      o.calls?.push('cands');
      if (o.candsFail?.()) return { status: 500, body: { error: { code: 'INTERNAL', message: '서버 오류' } } };
      return { status: 200, body: { items: [cand('c1', 'tda', '2026-12-01T03:00:00Z')], nextCursor: null, total: 1, counts: {} } };
    }
    if (p === '/api/v1/candidates/c1') return { status: 200, body: { ...cand('c1', 'tda', '2026-12-01T03:00:00Z'), places: [place('tda', '사원', '2026-12-01T03:00:00Z')], requesters: [], why: '', closed: null, openRequest: null } };
    if (p === '/api/v1/audit/events') {
      o.calls?.push('audit');
      return { status: 200, body: { items: [], nextCursor: null, counts: { inPeriod: 0, matched: 0, older: 0 } } };
    }
    return undefined as never;
  };
}
function openWork(who: string, extra: Responder) {
  const me = meOf(who);
  const my = fakeMy(me, fakeIam(me, []).responder);
  return { me, view: renderApp('/mypage#work', (u, i) => extra(u, i) ?? my.responder(u, i)) };
}

describe('내 작업 — 감사 행 · 잘림 안내는 audit.view로만(F-1472)', () => {
  it('[F-1472][TP4204-R03][BH-mypage-035] audit.view 없는 계정 — 같은 계정 감사 캐시(내 기록 · 잘림)가 남아 있어도 설정·관리 행 · 안내가 없다', async () => {
    const calls: string[] = [];
    const { me, view } = openWork('tmodin', workServer({ calls }));
    await waitFor(() => expect($('#work-body')!.textContent).toBe('아직 작업이 없습니다'));
    // 권한 판정은 PERMS — 이 계정은 audit.view가 없어 감사 목록을 부르지 않는다
    expect(calls).not.toContain('audit');
    // 같은 계정이 예전에 audit.view로 읽은 캐시가 남은 경우(권한 회수 뒤 등)
    act(() => {
      view.queryClient.setQueryData(['my', me.id, 'work', 'audit'], { items: [ev('e1', me.id, '2026-12-05T05:00:00Z')], more: true });
    });
    await new Promise((r) => setTimeout(r, 20));
    expect($('#work-body')!.textContent).not.toContain('설정·관리');
    expect($('#work-body')!.textContent).toBe('아직 작업이 없습니다');
    expect($('#work-more')).toBeNull();
  });
});

describe('내 작업 — 오프라인 후보 다시 시도(F-1473)', () => {
  it('[F-1473][TP4204-R302][BH-mypage-035] 후보 읽기 실패 → 오프라인에서 [다시 시도] — 대기 중에도 후보 자리에 읽는 중 표시, 연결되면 후보 행', async () => {
    let fail = true;
    const calls: string[] = [];
    openWork('tda', workServer({ calls, candsFail: () => fail }));
    const err = await waitFor(() => {
      const el = $('#work-cand-error');
      if (!el) throw new Error('오류 안내 없음');
      return el;
    });
    act(() => onlineManager.setOnline(false));
    fail = false;
    fireEvent.click(err.querySelector('button')!);
    // 대기(paused) — 요청은 나가지 않았지만 오류 · 로딩 표시가 모두 사라지지 않는다
    await waitFor(() => expect($('#work-cand-error')).toBeNull());
    expect($('#work-cand-loading')?.textContent).toBe('후보 등록 기록을 불러오는 중…');
    expect($('#work-cand-loading')?.getAttribute('role')).toBe('status');
    expect(calls.filter((c) => c === 'cands')).toHaveLength(1);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect($$('#work-body tr').map((r) => r.textContent)).toEqual([expect.stringContaining("단어 '후보c1' · 사원")]));
    expect($('#work-cand-loading')).toBeNull();
    expect($('#work-cand-error')).toBeNull();
  });
});

// ───────── 설정 › 시스템 컬럼(F-1475) ─────────
const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사', rev: 3 });

describe('설정 › 시스템 컬럼 — 실제 409에서 마지막 입력 보존(F-1475)', () => {
  it('[F-1475][TP4105b-R303][BH-settings-050] 다른 관리자 저장 뒤(캐시 낡음) 저장 → 응답 전 낡은 캐시 값으로 되돌림 → 409: 마지막 입력이 남고 최신 서버 값을 다시 읽는다', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
    let release: () => void = () => {};
    let hold: Promise<void> | null = null;
    renderApp('/settings?sys=ERP#sys', async (url, init) => {
      const r = await f.responder(url, init);
      if (hold && (init.method ?? 'GET') === 'PUT' && new URL(url, 'http://x').pathname === '/api/v1/system-columns') {
        const h = hold;
        hold = null;
        await h;
      }
      return r;
    });
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
    const msg = () => document.querySelector('#sb-msg')?.textContent ?? '';
    const puts = () => sentOf(f, 'PUT', '/api/v1/system-columns');
    await waitFor(() => expect(hide().checked).toBe(true));
    // 다른 관리자가 끔으로 저장 — 이 화면의 캐시는 옛 값(켬, rev 1)
    f.cols = { ...f.cols, hideInLogical: false, rev: f.cols.rev + 1 };
    fireEvent.click(hide()); // 켬 → 끔
    await waitFor(() => expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템'));
    hold = new Promise<void>((r) => (release = r));
    const gets = sentOf(f, 'GET', '/api/v1/system-columns').length;
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]!.headers.get('if-match')).toBe('1');
    fireEvent.click(hide()); // 응답 전 끔 → 켬(낡은 캐시 값과 같다, 서버 값은 끔)
    await waitFor(() => expect(hide().checked).toBe(true));
    release();
    // 409 — 마지막 입력(켬)을 지우지 않고 최신 서버 값을 다시 읽는다. 서버 값(끔)과 달라 초안으로 남는다
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/system-columns').length).toBeGreaterThan(gets));
    await waitFor(() => expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템'));
    expect(hide().checked).toBe(true);
    const ev0 = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev0);
    expect(ev0.defaultPrevented).toBe(true);
    // 다시 저장하면 마지막 입력(켬)이 최신 rev로 나간다
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(puts()).toHaveLength(2));
    expect(puts()[1]!.body).toEqual({ hideInLogical: true });
    expect(puts()[1]!.headers.get('if-match')).toBe('2');
    await waitFor(() => expect(msg()).not.toContain('저장하지 않은 변경'));
    expect(f.cols).toMatchObject({ hideInLogical: true, rev: 3 });
  });

  it('[F-1475][TP4105b-R303][BH-settings-050] 409 뒤 다시 읽은 서버 값이 마지막 입력과 같으면 그때 초안을 정리한다', async () => {
    const f = fakeCatalog(meOf('tadm'), [ERP], [area({ id: 'a1', name: '인사관리' })]);
    renderApp('/settings?sys=ERP#sys', f.responder);
    await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
    const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
    const msg = () => document.querySelector('#sb-msg')?.textContent ?? '';
    await waitFor(() => expect(hide().checked).toBe(true));
    // 다른 관리자가 같은 값(끔)으로 저장 — 이 화면의 캐시는 켬 · rev 1
    f.cols = { ...f.cols, hideInLogical: false, rev: f.cols.rev + 1 };
    fireEvent.click(hide());
    await waitFor(() => expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템'));
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(1));
    await waitFor(() => expect(msg()).not.toContain('저장하지 않은 변경'));
    expect(hide().checked).toBe(false);
  });
});

// ───────── 감사 로그 무한 스크롤(F-1483) ─────────
const page = (items: AuditListItem[], nextCursor: string | null = null): AuditEventPage => ({ items, counts: { inPeriod: 4, matched: 4, older: 0 }, nextCursor });

describe('감사 로그 — 같은 커서는 한 번만(F-1483)', () => {
  it('[F-1483][TP4AUDF-02][L-7] 감시 콜백이 렌더 전에 두 번 · 해제 뒤 늦게 와도 다음 쪽 요청은 커서마다 한 번', async () => {
    const auth = fakeAuth(meOf('tda'));
    const audit: URLSearchParams[] = [];
    let releaseNext: () => void = () => {};
    const responder: Responder = async (url, init) => {
      if (!url.includes('/api/v1/audit/events')) return auth.responder(url, init);
      const q = new URL(url, 'http://x').searchParams;
      audit.push(q);
      const c = q.get('cursor');
      if (c === 'c2') {
        await new Promise<void>((r) => (releaseNext = r));
        return { status: 200, body: page([auditItem({ id: 'b', act: '두번째' })], 'c3') };
      }
      if (c === 'c3') return { status: 200, body: page([auditItem({ id: 'c', act: '세번째' })]) };
      return { status: 200, body: page([auditItem({ id: 'a', act: '첫번째' })], 'c2') };
    };
    renderApp('/audit', responder);
    await screen.findByText('첫번째');
    expect(ioFires.length).toBeGreaterThan(0);
    const fire1 = ioFires.at(-1)!;
    // 렌더(isFetchingNextPage 반영) 전에 같은 감시 콜백이 두 번
    act(() => {
      fire1();
      fire1();
    });
    await waitFor(() => expect(audit.filter((q) => q.get('cursor') === 'c2')).toHaveLength(1));
    // 요청 중 · 해제된 감시의 늦은 콜백도 같은 커서를 다시 부르지 않는다
    act(() => fire1());
    await new Promise((r) => setTimeout(r, 20));
    expect(audit.filter((q) => q.get('cursor') === 'c2')).toHaveLength(1);
    await act(async () => releaseNext());
    await screen.findByText('두번째');
    act(() => fire1()); // 앞 쪽의 해제된 감시 — 늦게 와도 무효
    await new Promise((r) => setTimeout(r, 20));
    expect(audit.filter((q) => q.get('cursor') === 'c3')).toHaveLength(0);
    // 새로 건 감시는 다음 커서를 한 번 받는다
    const fire2 = ioFires.at(-1)!;
    expect(fire2).not.toBe(fire1);
    act(() => {
      fire2();
      fire2();
    });
    await screen.findByText('세번째');
    expect(audit.filter((q) => q.get('cursor') === 'c3')).toHaveLength(1);
    expect(audit.filter((q) => q.get('cursor') === 'c2')).toHaveLength(1);
  });
});
