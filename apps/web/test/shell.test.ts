// @vitest-environment jsdom
// 앱 셸 — 세션 확인(authGetMe) · 401 → /login · 권한별 상단 메뉴 · 모델 트리 접기 (목업 home.html · app.js buildShell · drawTree)
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { localToday, useToday } from '../src/context';
import { renderApp } from './render';
import { meOf } from './fixtures';

const meResponder = (id: string) => (url: string) => (url.endsWith('/api/v1/auth/me') ? { status: 200, body: meOf(id) } : { status: 404 });
const mainMenu = () => screen.getByRole('navigation', { name: '주 메뉴' });
const topLabels = () => [...mainMenu().querySelectorAll(':scope > a.tm, :scope > .tmw > button.tm')].map((e) => e.textContent?.trim());

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('세션 확인', () => {
  it('시작할 때 authGetMe(GET /api/v1/auth/me)를 한 번 부르고 사용자 이름을 보인다', async () => {
    const { calls } = renderApp('/', meResponder('tadm'));
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' })).toBeTruthy();
    expect(calls.filter((c) => c.url === '/api/v1/auth/me' && c.method === 'GET')).toHaveLength(1);
  });

  it('401이면 /login 으로 — 온 곳(from)을 붙이고 로그인 자리를 보인다', async () => {
    renderApp('/approvals', () => ({ status: 401, body: { code: 'AUTH_REQUIRED', message: '로그인이 필요합니다' } }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/login?from=%2Fapprovals'));
    expect(screen.getByRole('heading', { name: '로그인' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: '주 메뉴' })).toBeNull();
  });

  it('세션이 만료된 401이면 expired=1 도 붙인다', async () => {
    renderApp('/', () => ({ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' } }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/login?from=%2F&expired=1'));
  });

  it('403 · 서버 오류는 오류 화면으로(500은 돌아갈 주소 from — T-P1-08)', async () => {
    renderApp('/', () => ({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/error?code=403'));
    cleanup();
    renderApp('/', () => ({ status: 500, body: 'oops' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/error?code=500&from=%2F'));
    expect(await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' })).toBeTruthy();
  });
});

describe('상단 바 — 권한별 메뉴', () => {
  it('Admin: 표준 사전 · 모델 · 결재함 · 관리, 관리▾를 열면 설정 · 감사 로그 · 시스템 상태', async () => {
    renderApp('/', meResponder('tadm'));
    await screen.findByRole('navigation', { name: '주 메뉴' });
    expect(topLabels()).toEqual(['표준 사전', '모델', '결재함', '관리']);
    const btn = screen.getByRole('button', { name: '관리' });
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(btn.getAttribute('aria-controls')!)!;
    expect([...menu.querySelectorAll('a.mi')].map((a) => a.textContent)).toEqual(['설정', '감사 로그', '시스템 상태']);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('모델러(외주): 관리 · 감사 로그가 없고, 사전 바구니가 보인다', async () => {
    renderApp('/', meResponder('tmod'));
    await screen.findByRole('navigation', { name: '주 메뉴' });
    expect(topLabels()).toEqual(['표준 사전', '모델', '결재함']);
    expect(screen.getByRole('link', { name: /표준 사전 바구니/ })).toBeTruthy();
  });

  it('DA · 기관 담당자 · 감리: 관리 대신 감사 로그 링크, 감리 · 기관 담당자는 바구니 없음', async () => {
    for (const id of ['tda', 'town', 'taud']) {
      renderApp('/', meResponder(id));
      await screen.findByRole('navigation', { name: '주 메뉴' });
      expect(topLabels()).toEqual(['표준 사전', '모델', '결재함', '감사 로그']);
      expect(!!screen.queryByRole('link', { name: /표준 사전 바구니/ })).toBe(id === 'tda');
      cleanup();
    }
  });

  it('표준 사전▾ 메뉴 순서는 목업 DICT_TABS와 같다', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    fireEvent.click(btn);
    const menu = document.getElementById(btn.getAttribute('aria-controls')!)!;
    const seq = [...menu.children].map((e) => (e.classList.contains('sep') ? '|' : e.textContent));
    expect(seq).toEqual(['통합 검색', '사전 엑셀 일괄', '업로드 이력', '|', '직접 등록', '|', '후보 큐', '변경 내역', '|', '도메인 그룹 · 분류', '데이터 타입 · 축약명', '공통표준 · 행정표준코드', '검수 기준']);
  });

  it('기한이 지난 계정: 숨기지 않고 흐리게 + aria-disabled + 이유', async () => {
    renderApp('/', meResponder('texp'));
    await screen.findByRole('navigation', { name: '주 메뉴' });
    const model = within(mainMenu()).getByText('모델');
    expect(model.getAttribute('aria-disabled')).toBe('true');
    expect(model.getAttribute('href')).toBeNull();
    const reasonId = model.getAttribute('aria-describedby')!;
    expect(document.getElementById(reasonId)?.textContent).toBe('사용 기한(2026-12-02)이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요');
    expect(model.getAttribute('title')).toContain('사용 기한(2026-12-02)');
  });

  it('지금 화면의 메뉴는 켜짐(on) + aria-current', async () => {
    renderApp('/dict-history', meResponder('tmod'));
    const dict = await screen.findByRole('button', { name: '표준 사전' });
    expect(dict.classList.contains('on')).toBe(true);
    expect(dict.getAttribute('aria-current')).toBe('true');
    expect(await screen.findByRole('heading', { level: 1, name: '표준 사전 변경 내역' })).toBeTruthy();
  });
});

describe('왼쪽 모델 트리 — 홈 · 시스템 · 모델 화면에만, 접기', () => {
  it('홈에는 모델 트리가 있고 상단 메뉴 화면(결재함)에는 없다', async () => {
    renderApp('/', meResponder('tmod'));
    expect(await screen.findByRole('navigation', { name: '모델 트리' })).toBeTruthy();
    cleanup();
    renderApp('/approvals', meResponder('tmod'));
    await screen.findByRole('navigation', { name: '주 메뉴' });
    expect(screen.queryByRole('navigation', { name: '모델 트리' })).toBeNull();
  });

  it('트리 아래 고정 링크 순서: 시스템 전체 ERD · 모델 엑셀 가져오기 · DDL 가져오기', async () => {
    renderApp('/', meResponder('tmod'));
    const tree = await screen.findByRole('navigation', { name: '모델 트리' });
    expect([...tree.querySelectorAll('.tfull a.tl')].map((a) => a.textContent)).toEqual(['시스템 전체 ERD', '모델 엑셀 가져오기', 'DDL 가져오기']);
  });

  it('[«] 접기 → 56px 아이콘 칸, [»] 펼치기 — 사용자별로 기억', async () => {
    const { container } = renderApp('/', meResponder('tmod'));
    const fold = await screen.findByRole('button', { name: '왼쪽 칸 접기 (Ctrl+B)' });
    const app = container.querySelector('#app')!;
    expect(app.classList.contains('treemin')).toBe(false);
    fireEvent.click(fold);
    expect(app.classList.contains('treemin')).toBe(true);
    expect(localStorage.getItem('neodb-tree-min-tmod')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: '왼쪽 칸 펼치기 (Ctrl+B)' }));
    expect(app.classList.contains('treemin')).toBe(false);
    expect(localStorage.getItem('neodb-tree-min-tmod')).toBe('0');
  });

  it('Ctrl+B로 접고 펼친다 — 입력 칸에서는 무시', async () => {
    const { container } = renderApp('/', meResponder('tmod'));
    await screen.findByRole('navigation', { name: '모델 트리' });
    const app = container.querySelector('#app')!;
    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    expect(app.classList.contains('treemin')).toBe(true);
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'b', ctrlKey: true });
    expect(app.classList.contains('treemin')).toBe(true);
    input.remove();
  });

  it('저장된 접기 상태로 시작한다', async () => {
    localStorage.setItem('neodb-tree-min-tmod', '1');
    const { container } = renderApp('/', meResponder('tmod'));
    await screen.findByRole('navigation', { name: '모델 트리' });
    expect(container.querySelector('#app')!.classList.contains('treemin')).toBe(true);
  });
});

describe('사용자 메뉴', () => {
  it('열면 이름 · 역할, [로그아웃]은 authLogout 뒤 로그아웃 안내(/error?code=logout — app.js 3676줄)', async () => {
    const { calls } = renderApp('/', (url, init) => {
      if (url.endsWith('/auth/logout') && init.method === 'POST') return { status: 200, body: { ok: true } };
      return meResponder('tmulti')(url);
    });
    const btn = await screen.findByRole('button', { name: '사용자 메뉴 · 시험 겸임(모델러+DA)' });
    fireEvent.click(btn);
    const menu = screen.getByRole('menu', { name: '사용자 메뉴' });
    expect(within(menu).getByText('모델러')).toBeTruthy();
    expect(within(menu).getByText('DA')).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/error?code=logout'));
    expect(calls.some((c) => c.url === '/api/v1/auth/logout' && c.method === 'POST')).toBe(true);
  });
});

describe('메뉴 닫기 · 오늘 날짜', () => {
  it('메뉴 바깥을 누르면 닫힌다', async () => {
    renderApp('/', meResponder('tmod'));
    const btn = await screen.findByRole('button', { name: '표준 사전' });
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.mouseDown(document.body);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('오늘 날짜를 주지 않으면 브라우저 시간대의 오늘(YYYY-MM-DD)로 판정한다(결재 머문 일만 KST — TP4107-R05)', async () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    let seen = '';
    const Probe = () => {
      seen = useToday();
      return null;
    };
    render(createElement(AppProviders, { api: createApiClient(), queryClient: new QueryClient(), children: createElement(Probe) }));
    expect(seen).toBe(localToday());
  });
});
