// @vitest-environment jsdom
// 영역 창 입력 보관 · 되살림 화면 흐름(F-1203 · D-200 · T-P6-G7D 수정 1 — 리뷰 TP6G7D-01 ~ 04).
// 가짜 catalog 서버(나 · 시스템 · 영역)로 시스템 홈을 열고, 창이 열린 채 세션이 끝나는 여러 경로에서 보관 키 · 되살린 값 · 저장 요청을 본다.
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderApp } from './render';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { meOf } from './fixtures';
import { fakeAuth } from './authServer';
import { AREA_DRAFT_PREFIX, DRAFT_RESTORED, areaDraftKey } from '../src/pages/system/areaDraft';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { clearSessionExpired } from '../src/session/sessionExpiry';

const ERP = sys({ code: 'ERP', name: '통합ERP', schema: 'ERP' });
const areas = () => [area({ id: 'a1', name: '인사관리', description: '인사 · 급여', owner: 'tmod', ownerName: '시험 모델러(외주)', tables: 4, version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } })];
const HOME = '/system?system=ERP';
const EDIT_KEY = areaDraftKey('tmod', 'ERP', { kind: 'edit', areaId: 'a1' });
const loc = () => screen.getByTestId('location').textContent ?? '';
const keys = () => Object.keys(sessionStorage).filter((k) => k.startsWith(AREA_DRAFT_PREFIX));
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  clearSessionExpired();
});
afterEach(() => cleanup());

async function open(who = 'tmod', path = HOME) {
  const f = fakeCatalog(meOf(who), [ERP], areas());
  const view = renderApp(path, f.responder);
  await screen.findByRole('heading', { level: 1, name: '통합ERP' });
  await waitFor(() => expect(document.querySelector('#areas tr')).not.toBeNull());
  return { f, view };
}
async function openEdit() {
  fireEvent.click(document.querySelector('#area-a1 [data-menu-btn]')!);
  fireEvent.click(await screen.findByRole('menuitem', { name: /영역 정보 수정/ }));
  await screen.findByRole('dialog', { name: '영역 정보 수정' });
}
const atLogin = () => waitFor(() => expect(loc().split('?')[0]).toBe('/login'));
/** 같은 계정으로 돌아옴 — 로그인 화면을 거치지 않고 시스템 홈으로(나 확인 → 되살림) */
async function comeBack(view: Awaited<ReturnType<typeof open>>['view']) {
  view.go(HOME);
  await screen.findByRole('heading', { level: 1, name: '통합ERP' });
}

describe('[TP6G7D-01] 정보 창 — 바꾼 칸만 되살리고, 남이 그사이 바꾼 다른 칸은 보존', () => {
  it('이름만 고친 뒤 만료(저장 401) → 남이 설명 · 담당 변경 → 되살려 저장 = 이름만 · 최신 rev, 남의 설명 · 담당 보존', async () => {
    const { f, view } = await open();
    await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    f.queue.updateArea = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }];
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await atLogin();
    expect(keys()).toEqual([EDIT_KEY]);
    expect(JSON.parse(sessionStorage.getItem(EDIT_KEY)!).draft).toEqual({ kind: 'edit', areaId: 'a1', rev: 1, changed: { name: { value: '인사', base: '인사관리' } } });
    Object.assign(f.areas[0]!, { description: '남이 쓴 설명', owner: null, ownerName: null, rev: 2 });
    await comeBack(view);
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    expect(await screen.findByText(DRAFT_RESTORED, { selector: '.toast *' })).toBeTruthy();
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사');
    expect($<HTMLTextAreaElement>('#ae-desc').value).toBe('남이 쓴 설명');
    expect($<HTMLSelectElement>('#ae-owner').value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(2));
    const s = sentOf(f, 'PATCH', '/api/v1/areas/a1')[1]!;
    expect(s.body).toEqual({ name: '인사' });
    expect(s.headers.get('if-match')).toBe('2');
    expect(f.areas[0]).toMatchObject({ name: '인사', description: '남이 쓴 설명', owner: null, rev: 3 });
    await waitFor(() => expect(keys()).toEqual([]));
  });

  it('같은 칸 충돌 — 이름을 남도 그사이 바꿈 → 되살려 저장 = 409 충돌 처리(TP2405-01 문구) · 내 이름 유지 → 다시 저장은 최신 rev', async () => {
    const { f, view } = await open();
    await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    f.queue.updateArea = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }];
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await atLogin();
    Object.assign(f.areas[0]!, { name: '인사부', description: '남이 쓴 설명', rev: 2 });
    await comeBack(view);
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사');
    expect($<HTMLTextAreaElement>('#ae-desc').value).toBe('남이 쓴 설명');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText(/그사이 다른 사람이 먼저 바꿨습니다/, { selector: '.toast *' })).toBeTruthy();
    const first = sentOf(f, 'PATCH', '/api/v1/areas/a1')[1]!;
    expect(first.headers.get('if-match')).toBe('1');
    expect(f.areas[0]).toMatchObject({ name: '인사부', description: '남이 쓴 설명', rev: 2 });
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(3));
    const s = sentOf(f, 'PATCH', '/api/v1/areas/a1')[2]!;
    expect(s.body).toEqual({ name: '인사' });
    expect(s.headers.get('if-match')).toBe('2');
    expect(f.areas[0]).toMatchObject({ name: '인사', description: '남이 쓴 설명', rev: 3 });
  });
});

describe('[TP6G7D-02] 세션 확인(나) 요청만 401 — 셸이 내려가도 창이 지우기 전에 보관', () => {
  it('정보 창을 연 채 나 확인 401 → 로그인 화면 · 보관 키 → 돌아오면 되살림', async () => {
    const { f, view } = await open();
    await openEdit();
    fireEvent.change($('#ae-desc'), { target: { value: '설명 고침' } });
    f.me = null;
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: ME_QUERY_KEY });
    });
    await atLogin();
    expect(keys()).toEqual([EDIT_KEY]);
    expect(sentOf(f, 'PATCH', '/api/v1/areas/a1')).toHaveLength(0);
    f.me = meOf('tmod');
    await comeBack(view);
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    expect($<HTMLTextAreaElement>('#ae-desc').value).toBe('설명 고침');
    expect($<HTMLInputElement>('#ae-name').value).toBe('인사관리');
  });
  it('새 업무 영역 창도 같다', async () => {
    const { f, view } = await open();
    fireEvent.click(document.querySelector('#add-area')!);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    fireEvent.change($('#ma-name'), { target: { value: '산출물' } });
    f.me = null;
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: ME_QUERY_KEY });
    });
    await atLogin();
    expect(keys()).toEqual([areaDraftKey('tmod', 'ERP', { kind: 'new' })]);
    f.me = meOf('tmod');
    await comeBack(view);
    await screen.findByRole('dialog', { name: '새 업무 영역' });
    expect($<HTMLInputElement>('#ma-name').value).toBe('산출물');
  });
});

describe('[TP6G7D-03] 세션 만료가 아닌 /login 이동은 보관하지 않는다', () => {
  it('비밀번호 변경 전용 세션 403(저장) → /login, 보관 키 없음', async () => {
    const { f } = await open();
    await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    f.queue.updateArea = [{ status: 403, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: '임시 비밀번호로 로그인했습니다' } }];
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await atLogin();
    expect(keys()).toEqual([]);
  });
  it('일반 로그인 이동(앱 안에서 /login으로) — 보관 키 없음', async () => {
    const { view } = await open();
    await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    view.go('/login');
    await atLogin();
    expect(keys()).toEqual([]);
  });
  it('만료 뒤 남은 표지가 다음 일반 이동에 새지 않는다 — 나 확인 성공 뒤 /login 이동은 보관 안 함', async () => {
    const { f, view } = await open();
    await openEdit();
    fireEvent.change($('#ae-name'), { target: { value: '인사' } });
    f.queue.updateArea = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await atLogin();
    await comeBack(view);
    await screen.findByRole('dialog', { name: '영역 정보 수정' });
    view.go('/login');
    await atLogin();
    expect(keys()).toEqual([]);
  });
});

describe('[TP6G7D-04] 다른 계정의 보관 값은 로그인 방식과 상관없이 나 확인 성공 지점에서 지운다', () => {
  it('시스템 홈이 아닌 화면(/import)에 도착해도 다른 계정 키를 지우고 내 키는 남긴다', async () => {
    const now = Date.now();
    const other = areaDraftKey('tadm', 'ERP', { kind: 'new' });
    const mine = areaDraftKey('tmod', 'RQMS', { kind: 'new' });
    sessionStorage.setItem(other, JSON.stringify({ at: now, draft: { kind: 'new', name: '앞 계정 입력' } }));
    sessionStorage.setItem(mine, JSON.stringify({ at: now, draft: { kind: 'new', name: '내 입력' } }));
    const f = fakeCatalog(meOf('tmod'), [ERP], areas());
    renderApp('/import', f.responder);
    await waitFor(() => expect(loc().split('?')[0]).toBe('/import'));
    await waitFor(() => expect(keys()).toEqual([mine]));
  });
});

describe('[TP6G7D-RR1-01] 세션 확인(SessionGate) 밖 화면(ERD 인쇄)으로 복귀하는 로그인도 다른 계정 키를 지운다', () => {
  const PRINT = '/print/erd/x1';
  const now = Date.now();
  const other = areaDraftKey('tadm', 'ERP', { kind: 'new' });
  const mine = areaDraftKey('tmod', 'RQMS', { kind: 'new' });
  const put = (...ks: string[]) => {
    for (const k of ks) sessionStorage.setItem(k, JSON.stringify({ at: now, draft: { kind: 'new', name: '입력' } }));
  };
  const pwLogin = async (id: string) => {
    const f = fakeAuth(null);
    f.login.push({ status: 200, body: { ok: true, pwChangeRequired: false }, me: meOf(id) });
    renderApp(`/login?from=${encodeURIComponent(PRINT)}`, f.responder);
    fireEvent.change(await screen.findByLabelText<HTMLInputElement>('ID'), { target: { value: id } });
    fireEvent.change(screen.getByLabelText<HTMLInputElement>('비밀번호'), { target: { value: 'Login!pw1x' } });
    fireEvent.click(screen.getByRole('button', { name: '로그인' }));
    await waitFor(() => expect(loc().split('?')[0]).toBe(PRINT));
    return f;
  };

  it('비밀번호 로그인 → 인쇄 화면 복귀: 다른 계정 키는 지우고 내 키는 남긴다', async () => {
    put(other, mine);
    await pwLogin('tmod');
    await waitFor(() => expect(keys()).toEqual([mine]));
  });

  it('비밀번호 로그인 → 인쇄 화면 복귀: 같은 계정이면 키를 지우지 않는다', async () => {
    put(mine);
    await pwLogin('tmod');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(keys()).toEqual([mine]);
  });

  it('SSO 로그인(서버가 인쇄 주소로 바로 보냄 — 전체 페이지 착지): 나 확인 뒤 다른 계정 키를 지우고 내 키는 남긴다', async () => {
    put(other, mine);
    const f = fakeAuth(meOf('tmod'));
    renderApp(PRINT, f.responder);
    await waitFor(() => expect(keys()).toEqual([mine]));
    expect(f.sent.some((s) => s.url.endsWith('/api/v1/auth/me'))).toBe(true);
  });

  it('SSO 착지 · 같은 계정이면 키를 남기고, 세션이 없으면(401) 지우지도 · 로그인으로 보내지도 않는다', async () => {
    put(mine);
    const same = fakeAuth(meOf('tmod'));
    renderApp(PRINT, same.responder);
    await waitFor(() => expect(same.sent.some((s) => s.url.endsWith('/api/v1/auth/me'))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(keys()).toEqual([mine]);
    cleanup();
    put(other);
    const none = fakeAuth(null);
    renderApp(PRINT, none.responder);
    await waitFor(() => expect(none.sent.some((s) => s.url.endsWith('/api/v1/auth/me'))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(keys().sort()).toEqual([other, mine].sort());
    expect(loc().split('?')[0]).toBe(PRINT);
  });

  it('보관 키가 없으면 인쇄 화면에서 나 확인을 보내지 않는다(인쇄 렌더러 · 일회 토큰 화면)', async () => {
    const f = fakeAuth(null);
    renderApp(PRINT, f.responder);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(f.sent.some((s) => s.url.endsWith('/api/v1/auth/me'))).toBe(false);
  });
});
