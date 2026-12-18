// @vitest-environment jsdom
// 오류 · 안내(SC-57) — 목업 error.html. 주소 값(need · what · from)은 글자로만(FC-01), 돌아갈 곳은 같은 출처의 앱 경로만(F-148).
// 로그아웃 · 세션 만료는 셸 없이(app.js 3510줄), 나머지는 세션이 있으면 셸 안.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { onlineManager } from '@tanstack/react-query';

const location = () => screen.getByTestId('location').textContent;
const box = () => document.querySelector<HTMLElement>('.err')!;
const para = () => box().querySelector('p')!;
const acts = () => within(box().querySelector<HTMLElement>('.acts')!);
const hasShell = () => !!screen.queryByRole('button', { name: /사용자 메뉴/ });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('403 · 권한 없음', () => {
  it('[SC-57][BH-error-002] need · what · 지금 역할(Me.roleNames)을 글자로, 브라우저 제목, 세션이 있으면 셸 안', async () => {
    renderApp(`/error?code=403&need=Admin&what=${encodeURIComponent('설정')}`, fakeAuth(meOf('tmod')).responder);
    expect(await screen.findByRole('heading', { level: 1, name: '이 화면을 볼 권한이 없습니다' })).toBeTruthy();
    expect(box().querySelector('.code')!.textContent).toBe('403 · 권한 없음');
    expect(para().textContent).toBe('설정은 Admin 역할이 필요합니다. 지금 역할: 모델러.');
    expect(para().querySelector('b')!.textContent).toBe('Admin');
    expect(document.title).toBe('403 · 권한 없음 · NeoDB');
    await waitFor(() => expect(hasShell()).toBe(true));
  });

  it('[BH-error-002] 역할이 없으면 ‘조회만’, what이 없으면 ‘이 화면은’', async () => {
    renderApp('/error?code=403&need=DA', fakeAuth(meOf('tview')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    await waitFor(() => expect(para().textContent).toBe('이 화면은 DA 역할이 필요합니다. 지금 역할: 조회만.'));
  });

  it('[BH-error-003] [역할 변경 요청]은 URL API로 만든 /mypage?req=&what=#profile + 툴팁', async () => {
    renderApp(`/error?code=403&need=Admin&what=${encodeURIComponent('설정 & 감사')}`, fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    const req = acts().getByRole('link', { name: '역할 변경 요청' });
    const u = new URL(req.getAttribute('href')!, 'http://x');
    expect(u.pathname).toBe('/mypage');
    expect(u.searchParams.get('req')).toBe('Admin');
    expect(u.searchParams.get('what')).toBe('설정 & 감사');
    expect(u.hash).toBe('#profile');
    expect(req.getAttribute('title')).toBe('Admin에게 Admin 역할을 요청합니다');
    expect(req.className).toBe('btn primary');
  });

  it('[BH-error-021][BH-error-022] ?scope= — 역할 문구 · [역할 변경 요청] 없이 범위 문구 + [담당 시스템 추가 요청](/mypage?req=sys&sys=<코드>, 툴팁)', async () => {
    renderApp(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위')}&what=${encodeURIComponent('공급망 산출물')}&scope=SCM`, fakeAuth(meOf('taud')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    expect(box().querySelector('.code')!.textContent).toBe('403 · 권한 없음');
    expect(para().textContent).toMatch(/^공급망 산출물은 내 조회 범위 밖이라 볼 수 없습니다\. 조회 범위: 내 담당 시스템\(.+\)\.$/);
    expect(para().textContent).not.toContain('역할');
    expect(acts().queryByRole('link', { name: '역할 변경 요청' })).toBeNull();
    const req = acts().getByRole('link', { name: '담당 시스템 추가 요청' });
    const u = new URL(req.getAttribute('href')!, 'http://x');
    expect([u.pathname, u.searchParams.get('req'), u.searchParams.get('sys')]).toEqual(['/mypage', 'sys', 'SCM']);
    expect(req.getAttribute('title')).toMatch(/^담당 시스템에 .+ 추가를 요청합니다$/);
    expect(req.className).toBe('btn primary');
    fireEvent.click(req);
    await waitFor(() => expect(location()).toBe('/mypage?req=sys&sys=SCM'));
  });

  it('[F-1769][BH-error-021][BH-ddl-001][BH-outputs-001] 빈 &scope=(영역으로 연 범위 밖 — 코드 없음): 같은 범위 문구 + [마이페이지](/mypage#profile) · [홈으로], 역할 문구 · 요청 단추 없음(목업 error.html 48 ~ 50)', async () => {
    for (const what of ['DDL', '산출물']) {
      renderApp(`/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위')}&what=${encodeURIComponent(what)}&scope=`, fakeAuth(meOf('taud')).responder);
      await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
      expect(box().querySelector('.code')!.textContent).toBe('403 · 권한 없음');
      expect(para().textContent).toMatch(new RegExp(`^${what}(은|는) 내 조회 범위 밖이라 볼 수 없습니다\\. 조회 범위: 내 담당 시스템\\(.+\\)\\.$`));
      expect(para().textContent).not.toContain('역할');
      expect(acts().queryByRole('link', { name: '역할 변경 요청' })).toBeNull();
      expect(acts().queryByRole('link', { name: '담당 시스템 추가 요청' })).toBeNull();
      const links = acts().getAllByRole('link');
      expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.className])).toEqual([
        ['마이페이지', '/mypage#profile', 'btn primary'],
        ['홈으로', '/', 'btn'],
      ]);
      cleanup();
    }
    renderApp(`/error?code=403&what=DDL&scope=`, fakeAuth(meOf('taud')).responder);
    fireEvent.click(await screen.findByRole('link', { name: '마이페이지' }));
    await waitFor(() => expect([location(), screen.getByTestId('location-hash').textContent]).toEqual(['/mypage', '#profile']));
  });

  it('[BH-error-004] [홈으로] → /', async () => {
    renderApp('/error?code=403&need=Admin', fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    fireEvent.click(acts().getByRole('link', { name: '홈으로' }));
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('[BH-error-002] FC-01 — need · what에 마크업이 있어도 글자로만(요소가 생기지 않음)', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    renderApp(`/error?code=403&need=${encodeURIComponent(evil)}&what=${encodeURIComponent(evil)}`, fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    expect(box().querySelector('img')).toBeNull();
    expect(para().textContent).toContain(evil);
  });

  it('need가 없으면 ‘Admin’을 지어내지 않는다 — 이유 줄 없이 지금 역할만, 요청 링크에는 req를 붙이지 않음', async () => {
    renderApp('/error?code=403', fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    await waitFor(() => expect(para().textContent).toBe('지금 역할: 모델러.'));
    const u = new URL(acts().getByRole('link', { name: '역할 변경 요청' }).getAttribute('href')!, 'http://x');
    expect(u.searchParams.has('req')).toBe(false);
  });

  it('세션이 없으면 셸 없이 — 지금 역할 문장도 없다', async () => {
    renderApp('/error?code=403&need=Admin&what=설정', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    await waitFor(() => expect(para().textContent).toBe('설정은 Admin 역할이 필요합니다.'));
    expect(hasShell()).toBe(false);
    expect(document.querySelector('#app')!.className).toBe('bare');
  });
});

describe('404 · 찾을 수 없음', () => {
  it('[BH-error-006] code=404 · 모르는 code · code 없음은 모두 404', async () => {
    for (const path of ['/error?code=404', '/error?code=zzz', '/error']) {
      renderApp(path, fakeAuth(meOf('tmod')).responder);
      expect(await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeTruthy();
      expect(box().querySelector('.code')!.textContent).toBe('404 · 찾을 수 없음');
      expect(para().textContent).toBe('삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 검색으로 찾거나 홈에서 다시 시작하세요.');
      cleanup();
    }
  });

  it('[BH-error-006] what이 있으면 앞에 굵게 ‘{what}은/는’(목업 josa — 한글이 아닌 끝 글자는 ‘는’) — 글자로만', async () => {
    renderApp(`/error?code=404&what=${encodeURIComponent('REQ-2026-0016')}`, fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' });
    expect(para().querySelector('b')!.textContent).toBe('REQ-2026-0016');
    expect(para().textContent).toBe('REQ-2026-0016는 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 검색으로 찾거나 홈에서 다시 시작하세요.');
  });

  it('[BH-error-007][BH-error-008] [홈으로] · 셸이 없으면(세션 없음) [검색으로 찾기]는 홈으로', async () => {
    renderApp('/error?code=404', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' });
    expect(acts().getByRole('link', { name: '홈으로' }).className).toBe('btn primary');
    fireEvent.click(acts().getByRole('button', { name: '검색으로 찾기' }));
    await waitFor(() => expect(['/', '/login']).toContain(location()!.split('?')[0]));
  });

  it('[BH-error-009] [이전 화면]은 뒤로 가기', async () => {
    renderApp('/error?code=404', fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' });
    expect(acts().getByRole('button', { name: '이전 화면' }).className).toBe('btn ghost');
  });

  it('[F-1404][TP4G4F3-02] 낡은 계정 정보(권한 회수 뒤)로 들어오면 — 본문은 바로, 권한 메뉴가 있는 셸은 계정 다시 읽기가 끝난 뒤에', async () => {
    const f = fakeAuth(meOf('tadm'));
    let hold: Promise<void> | null = null;
    let release = () => {};
    const view = renderApp('/error?code=404', (url, init) => (hold && url.endsWith('/api/v1/auth/me') ? hold.then(() => f.responder(url, init)) : f.responder(url, init)));
    await waitFor(() => expect(screen.queryByRole('button', { name: '관리' })).not.toBeNull());
    // 다른 화면으로 나갔다가(계정 캐시는 남음) 그사이 권한이 바뀜(Admin → 모델러) — 화면은 계정 정보를 낡음으로만 표시하고 오류 화면으로(OutputsPage FORBIDDEN_SCOPE와 같은 방식)
    view.go('/print/erd/x');
    await waitFor(() => expect(location()).toBe('/print/erd/x'));
    f.state.me = meOf('tmod');
    hold = new Promise<void>((r) => (release = r));
    await view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
    view.go('/error?code=404');
    await waitFor(() => expect(location()).toBe('/error?code=404'));
    // 다시 읽는 동안: 본문은 보이고, 낡은 권한(Admin)의 메뉴 · 셸은 그리지 않는다
    expect(await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('button', { name: '관리' })).toBeNull();
    expect(hasShell()).toBe(false);
    release();
    // 다시 읽은 뒤: 새 권한(모델러)의 셸 — ‘관리’ 없음
    await waitFor(() => expect(hasShell()).toBe(true));
    expect(screen.queryByRole('button', { name: '관리' })).toBeNull();
    expect(screen.getByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeTruthy();
  });
  it('[F-1456][BH-error-008] 404에서 계정을 다시 읽는 동안 [검색으로 찾기]는 비활성(홈으로 가지 않음) — 끝나면 전체 검색을 연다(목업 error.html 56줄)', async () => {
    const f = fakeAuth(meOf('tda'));
    let hold: Promise<void> | null = null;
    let release = () => {};
    const view = renderApp('/error?code=404&what=REQ-2026-0001', (url, init) => (hold && url.endsWith('/api/v1/auth/me') ? hold.then(() => f.responder(url, init)) : f.responder(url, init)));
    await waitFor(() => expect(hasShell()).toBe(true));
    view.go('/print/erd/x');
    await waitFor(() => expect(location()).toBe('/print/erd/x'));
    hold = new Promise<void>((r) => (release = r));
    await view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
    view.go('/error?code=404&what=REQ-2026-0001');
    await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' });
    const btn = () => acts().getByRole('button', { name: '검색으로 찾기' }) as HTMLButtonElement;
    expect(btn().disabled).toBe(true);
    fireEvent.click(btn());
    await new Promise((r) => setTimeout(r, 30));
    expect(location()).toBe('/error?code=404&what=REQ-2026-0001');
    release();
    await waitFor(() => expect(hasShell()).toBe(true));
    await waitFor(() => expect(btn().disabled).toBe(false));
    fireEvent.click(btn());
    const dlg = await screen.findByRole('dialog', { name: '전체 검색' });
    expect((within(dlg).getByRole('searchbox', { name: '검색어' }) as HTMLInputElement).value).toBe('REQ-2026-0001');
    expect(location()).toBe('/error?code=404&what=REQ-2026-0001');
  });

  it('[F-1404][TP4FEG6-01] 오프라인이라 계정 다시 읽기가 대기(paused)여도 — 낡은 권한의 메뉴 · 셸을 그리지 않고, 연결되어 다시 읽은 뒤에 새 계정 셸', async () => {
    const f = fakeAuth(meOf('tadm'));
    const view = renderApp('/error?code=404', f.responder);
    await waitFor(() => expect(screen.queryByRole('button', { name: '관리' })).not.toBeNull());
    view.go('/print/erd/x');
    await waitFor(() => expect(location()).toBe('/print/erd/x'));
    f.state.me = meOf('tmod');
    onlineManager.setOnline(false);
    try {
      await view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
      view.go('/error?code=404');
      await waitFor(() => expect(location()).toBe('/error?code=404'));
      expect(await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeTruthy();
      await new Promise((r) => setTimeout(r, 30));
      expect(view.queryClient.getQueryState(ME_QUERY_KEY)!.fetchStatus).toBe('paused');
      expect(screen.queryByRole('button', { name: '관리' })).toBeNull();
      expect(hasShell()).toBe(false);
    } finally {
      onlineManager.setOnline(true);
    }
    await waitFor(() => expect(hasShell()).toBe(true));
    expect(screen.queryByRole('button', { name: '관리' })).toBeNull();
  });
  it('[F-1404] 범위 밖 403(?scope=)도 다시 읽는 동안은 낡은 ‘내 담당 시스템’ 문구 · 셸 없이, 끝나면 새 계정으로', async () => {
    const f = fakeAuth(meOf('tadm'));
    let hold: Promise<void> | null = null;
    let release = () => {};
    const view = renderApp('/error?code=404', (url, init) => (hold && url.endsWith('/api/v1/auth/me') ? hold.then(() => f.responder(url, init)) : f.responder(url, init)));
    await waitFor(() => expect(hasShell()).toBe(true));
    view.go('/print/erd/x');
    await waitFor(() => expect(location()).toBe('/print/erd/x'));
    f.state.me = meOf('tmod');
    hold = new Promise<void>((r) => (release = r));
    await view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
    view.go(`/error?code=403&what=${encodeURIComponent('공급망 산출물')}&scope=SCM`);
    await screen.findByRole('heading', { name: '이 화면을 볼 권한이 없습니다' });
    expect(para().textContent).toBe('공급망 산출물은 내 조회 범위 밖이라 볼 수 없습니다.');
    expect(acts().getByRole('link', { name: '담당 시스템 추가 요청' })).toBeTruthy();
    expect(hasShell()).toBe(false);
    release();
    await waitFor(() => expect(hasShell()).toBe(true));
    expect(para().textContent).toMatch(/^공급망 산출물은 내 조회 범위 밖이라 볼 수 없습니다\. 조회 범위: 내 담당 시스템\(.+\)\.$/);
  });
  it('셸 안의 없는 경로는 404 안내로 바뀐다', async () => {
    renderApp('/nope', fakeAuth(meOf('tmod')).responder);
    await waitFor(() => expect(location()).toBe('/error?code=404'));
    expect(await screen.findByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeTruthy();
  });
});

describe('500 · 일시적인 오류', () => {
  it('[BH-error-010] 같은 출처의 from이 있으면 [다시 시도] = 그 화면, [홈으로]도 보인다', async () => {
    renderApp(`/error?code=500&from=${encodeURIComponent('/model?area=rq')}`, fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
    expect(box().querySelector('.code')!.textContent).toBe('500 · 일시적인 오류');
    expect(para().textContent).toBe(
      '잠시 후 다시 시도하세요. [다시 시도]를 누르면 이전 화면(/model)으로 돌아갑니다. 저장하지 않은 입력은 남아 있지 않을 수 있으니 돌아가서 확인하세요.',
    );
    expect(acts().getByRole('link', { name: '다시 시도' }).getAttribute('href')).toBe('/model?area=rq');
    expect(acts().getByRole('link', { name: '홈으로' })).toBeTruthy();
  });

  it('[BH-error-011] 돌아갈 곳을 모르면 ‘[다시 시도]는 홈으로 돌아갑니다.’ · [홈으로] 없음', async () => {
    renderApp('/error?code=500', fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
    expect(para().textContent).toBe('잠시 후 다시 시도하세요. [다시 시도]는 홈으로 돌아갑니다. 저장하지 않은 입력은 남아 있지 않을 수 있으니 돌아가서 확인하세요.');
    expect(acts().getByRole('link', { name: '다시 시도' }).getAttribute('href')).toBe('/');
    expect(acts().queryByRole('link', { name: '홈으로' })).toBeNull();
  });

  it('[BH-error-012] 다른 사이트 · 오류 화면 자신이 from이면 쓰지 않는다(홈으로)', async () => {
    for (const from of ['https://evil.example/x', '//evil.example', '/error?code=500', 'javascript:alert(1)']) {
      renderApp(`/error?code=500&from=${encodeURIComponent(from)}`, fakeAuth(meOf('tmod')).responder);
      await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
      expect(acts().getByRole('link', { name: '다시 시도' }).getAttribute('href')).toBe('/');
      cleanup();
    }
  });

  it('[BH-error-012] 이동에 쓰는 최종 주소로 검사 — 정규화 · 인코딩 · 대소문자 · 끝 / 로 비껴가는 from도 [다시 시도] = 홈 · [홈으로] 없음(TP108-02)', async () => {
    const froms = ['/.//evil.example', '/..//evil.example', '/%2F%2Fevil.example', '/%5Cevil', '/\\evil', '/LOGIN', '/Error?code=500', '/error/', '/login//', '/%6Cogin', '/./login', '//login'];
    for (const from of froms) {
      renderApp(`/error?code=500&from=${encodeURIComponent(from)}`, fakeAuth(meOf('tmod')).responder);
      await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
      expect(acts().getByRole('link', { name: '다시 시도' }).getAttribute('href'), from).toBe('/');
      expect(acts().queryByRole('link', { name: '홈으로' }), from).toBeNull();
      expect(para().textContent, from).toContain('[다시 시도]는 홈으로 돌아갑니다.');
      cleanup();
    }
  });

  it('[BH-error-010][MS-error-7] 주소 rid(서버가 준 요청 ID)가 있으면 ‘오류 ID: <값>’ 줄 · [오류 ID 복사]', async () => {
    renderApp('/error?code=500&rid=E-20261206-0A1B2C3D', fakeAuth(meOf('tmod')).responder);
    await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
    expect(para().querySelector('.mono.caption')!.textContent).toBe('오류 ID: E-20261206-0A1B2C3D');
    expect(para().textContent).toBe('잠시 후 다시 시도하세요. [다시 시도]는 홈으로 돌아갑니다. 저장하지 않은 입력은 남아 있지 않을 수 있으니 돌아가서 확인하세요.오류 ID: E-20261206-0A1B2C3D');
    const names = [...box().querySelectorAll('.acts a, .acts button')].map((e) => e.textContent);
    expect(names).toEqual(['다시 시도', '오류 ID 복사']);
  });

  it('[BH-error-013][MS-error-7] [오류 ID 복사] → 클립보드에 그 ID · 토스트 문구(목업 58줄)', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: writeText } }));
    try {
      renderApp('/error?code=500&rid=E-20261206-0A1B2C3D', fakeAuth(meOf('tmod')).responder);
      await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
      fireEvent.click(acts().getByRole('button', { name: '오류 ID 복사' }));
      expect(writeText).toHaveBeenCalledWith('E-20261206-0A1B2C3D');
      expect(await screen.findByText('오류 ID E-20261206-0A1B2C3D를 복사했습니다 — 문의할 때 붙여 넣으세요')).toBeTruthy();
    } finally { vi.unstubAllGlobals(); }
  });

  it('[BH-error-013] 클립보드를 쓸 수 없으면 ‘오류 ID를 복사하세요’ 입력 창에 ID(목업 대체 동작)', async () => {
    const prompt = vi.fn(() => null);
    vi.stubGlobal('prompt', prompt);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: () => Promise.reject(new Error('denied')) } }));
    try {
      renderApp('/error?code=500&rid=E-20261206-0A1B2C3D', fakeAuth(null).responder);
      await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
      fireEvent.click(acts().getByRole('button', { name: '오류 ID 복사' }));
      await waitFor(() => expect(prompt).toHaveBeenCalledWith('오류 ID를 복사하세요', 'E-20261206-0A1B2C3D'));
    } finally { vi.unstubAllGlobals(); }
  });

  it('[BH-error-013] 세션 없는 화면(셸 없음)에서도 복사 토스트가 보인다', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: writeText } }));
    try {
      renderApp('/error?code=500&rid=E-20261206-0A1B2C3D', fakeAuth(null).responder);
      await screen.findByRole('heading', { name: '요청을 처리하지 못했습니다' });
      fireEvent.click(acts().getByRole('button', { name: '오류 ID 복사' }));
      expect(await screen.findByText('오류 ID E-20261206-0A1B2C3D를 복사했습니다 — 문의할 때 붙여 넣으세요')).toBeTruthy();
    } finally { vi.unstubAllGlobals(); }
  });

  it('[BH-error-013] rid가 없거나(직접 열기) 꼴이 아니면 오류 ID 줄 · [오류 ID 복사]를 그리지 않는다(값을 지어내지 않음)', async () => {
    for (const url of ['/error?code=500', '/error?code=500&rid=' + encodeURIComponent('<b>x</b>'), '/error?code=500&rid=' + 'a'.repeat(65), '/error?code=404&rid=E-20261206-0A1B2C3D']) {
      renderApp(url, fakeAuth(meOf('tmod')).responder);
      await screen.findByRole('heading', { level: 1 });
      expect(document.querySelector('.err')!.textContent, url).not.toContain('오류 ID');
      expect(screen.queryByRole('button', { name: '오류 ID 복사' }), url).toBeNull();
      cleanup();
    }
  });
});

describe('점검 · 로그아웃 · 세션 만료', () => {
  it('[BH-error-014][BH-error-015] 점검 — 문구와 [다시 시도](새로 읽기)', async () => {
    renderApp('/error?code=maint', fakeAuth(null).responder);
    expect(await screen.findByRole('heading', { name: '서비스 점검 중입니다' })).toBeTruthy();
    expect(para().textContent).toBe(
      '지금은 NeoDB에 연결할 수 없습니다. 점검이 끝나면 다시 쓸 수 있습니다. 작성 중이던 ERD는 마지막으로 저장된 상태까지 보관되어 있습니다. 예정 종료 시각은 공지를 확인하세요.',
    );
    expect(acts().getByRole('button', { name: '다시 시도' }).className).toBe('btn');
    expect(document.title).toBe('점검 중 · NeoDB');
  });

  it('[BH-error-017] 로그아웃 — 셸 없이 안내 · [다시 로그인] → /login, 세션 확인 요청을 보내지 않음', async () => {
    const view = renderApp('/error?code=logout', fakeAuth(meOf('tmod')).responder);
    expect(await screen.findByRole('heading', { name: '로그아웃되었습니다' })).toBeTruthy();
    expect(para().textContent).toBe('공동 편집 중이던 업무 영역의 접속자 목록에서도 빠졌습니다.');
    expect(hasShell()).toBe(false);
    expect(view.calls.filter((c) => c.url.endsWith('/auth/me'))).toHaveLength(0);
    fireEvent.click(acts().getByRole('link', { name: '다시 로그인' }));
    await waitFor(() => expect(location()).toBe('/login'));
  });

  it('[BH-error-019][BH-error-020] 세션 만료 — 셸 없이, [다시 로그인하고 이어서 작업] = /login?expired=1&from=<원래 화면>', async () => {
    renderApp(`/error?code=expired&from=${encodeURIComponent('/model?area=rq')}`, fakeAuth(meOf('tmod')).responder);
    expect(await screen.findByRole('heading', { name: '30분 동안 입력이 없어 세션이 만료됐습니다' })).toBeTruthy();
    expect(hasShell()).toBe(false);
    expect(acts().getByRole('link', { name: '다시 로그인하고 이어서 작업' }).getAttribute('href')).toBe('/login?expired=1&from=%2Fmodel%3Farea%3Drq');
  });

  it('[BH-error-020] 세션 만료의 바깥 from은 버리고 홈(/)으로', async () => {
    renderApp(`/error?code=expired&from=${encodeURIComponent('https://evil.example')}`, fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '30분 동안 입력이 없어 세션이 만료됐습니다' });
    expect(acts().getByRole('link', { name: '다시 로그인하고 이어서 작업' }).getAttribute('href')).toBe('/login?expired=1&from=%2F');
  });

  it('[BH-error-020] 세션 만료도 같은 검사 — 정규화하면 바깥 주소가 되는 from(/.//evil.example)은 홈(/)으로(TP108-02)', async () => {
    renderApp(`/error?code=expired&from=${encodeURIComponent('/.//evil.example')}`, fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '30분 동안 입력이 없어 세션이 만료됐습니다' });
    expect(acts().getByRole('link', { name: '다시 로그인하고 이어서 작업' }).getAttribute('href')).toBe('/login?expired=1&from=%2F');
  });
});

describe('브라우저 제목', () => {
  it('오류 화면을 떠나면 들어오기 전 제목으로 되돌린다', async () => {
    document.title = 'NeoDB';
    renderApp('/error?code=logout', fakeAuth(null).responder);
    await screen.findByRole('heading', { name: '로그아웃되었습니다' });
    expect(document.title).toBe('로그아웃 · NeoDB');
    cleanup();
    expect(document.title).toBe('NeoDB');
  });
});
