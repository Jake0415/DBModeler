// @vitest-environment jsdom
/**
 * T-P3-705 셸 화면 부품 — 사용자 메뉴 · 단축키 창 · 제품 정보 창 · 전체 검색 창 · 전역 단축키 · 화면 안내 · 사전 탭 줄 · 돌아가기 배너 · 다른 탭 알림 · 결재함 숫자.
 * 실제 App(메모리 라우터) + 가짜 서버. 행 단언은 e2e/behaviors/shell-p3.spec.ts가 실제 브라우저로 본다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { meOf, TODAY } from './fixtures';
import { isStateWrite, onCrossTab, postCrossTab, watchStateFetch } from '../src/shell/crossTab';
import { appHref } from '../src/shell/PageGuide';
import { QueryClient } from '@tanstack/react-query';
import type { Me } from '@neodb/api-client';
import { identityOf } from '../src/session/sessionIdentity';
import { createAppApi, currentActor, watchActorFetch } from '../src/session/actor';

const CROSS_ACTOR = '다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다';

const doc = (id: string, step: string, myTurn: boolean, createdAt = `${TODAY}T01:00:00Z`) => ({ id, type: 'dict', step, title: id, req: 'tmodin', reqName: '시험 모델러', line: [], area: null, createdAt, doneAt: null, rev: 1, myTurn, n: 1 });

function server(id: string, extra: Responder = () => ({ status: 404 })): Responder {
  return (url, init) => {
    if (url.endsWith('/api/v1/auth/me')) return { status: 200, body: meOf(id) };
    if (url.includes('/api/v1/approvals?') && url.includes('box=queue')) return { status: 200, body: { items: [doc('REQ-1', 'da', true), doc('REQ-2', 'da', true, '2026-11-20T01:00:00Z'), doc('REQ-3', 'da', false)], nextCursor: null } };
    if (url.includes('/api/v1/approvals?') && url.includes('box=mine')) return { status: 200, body: { items: [doc('REQ-4', 'da', false), doc('REQ-5', 'final', false), doc('REQ-6', 'rejected', false), doc('REQ-7', 'done', false)], nextCursor: null } };
    if (url.endsWith('/api/v1/dictionary/common-editions')) return { status: 200, body: { items: [{ ver: '2025.11', round: 8, current: true, baseDate: '2025-11-01', codes: 1, domains: 1, entityTerms: 0, loadedAt: '2025-11-03', sourceHash: 'x', terms: 1, words: 1 }] } };
    return extra(url, init);
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const userBtn = () => screen.findByRole('button', { name: /^사용자 메뉴 · / });

describe('상단 바 · 사용자 메뉴', () => {
  it('[BH-_shell-008][BH-_shell-009] 결재함 = 내 차례 건수 · 기한 넘김 점 · 읽기 이름', async () => {
    renderApp('/', server('tda'));
    const a = await waitFor(() => {
      const el = document.getElementById('tm-appr');
      expect(el?.getAttribute('aria-label')).toBe('결재함 내 차례 2건, 기한 넘김 있음');
      return el!;
    });
    expect(a.querySelector('.tcount')!.textContent).toBe('2');
    expect(a.querySelector('.tlate')!.getAttribute('title')).toBe('기한을 넘긴 결재가 있습니다');
  });

  it.each<[string, { org?: string; mail?: string }, string | null]>([
    ['둘 다', { org: '데이터정책팀', mail: 'tda@test.local' }, '데이터정책팀 · tda@test.local'],
    ['소속이 빔', { org: '', mail: 'tda@test.local' }, 'tda@test.local'],
    ['칸이 없음(옛 서버)', {}, null],
  ])('[BH-_shell-039] 사용자 메뉴 머리 — ‘{소속} · {메일}’ · %s', async (_n, extra, want) => {
    const base = server('tda');
    renderApp('/', (url, init) => (url.endsWith('/api/v1/auth/me') ? { status: 200, body: { ...meOf('tda'), ...extra } } : base(url, init)));
    fireEvent.click(await userBtn());
    const who = screen.getByRole('menu', { name: '사용자 메뉴' }).querySelector('.who')!;
    expect(who.querySelector('b')!.textContent).toBe('시험 DA');
    expect(who.querySelector('.caption')?.textContent ?? null).toBe(want);
  });

  it('[BH-_shell-040][BH-_shell-041][BH-_shell-042][BH-_shell-045][BH-_shell-050] 사용자 메뉴 — 내 신청 건수 · 테마 · 제품 정보(본 버전 기록) · 버전 줄', async () => {
    renderApp('/', server('tmodin'));
    const b = await userBtn();
    expect(b.querySelector('.newdot')).toBeTruthy();
    fireEvent.click(b);
    const m = screen.getByRole('menu', { name: '사용자 메뉴' });
    await waitFor(() => expect(within(m).getByRole('menuitem', { name: /^내 신청/ }).textContent).toBe('내 신청 진행 중 2 · 보완 필요 1'));
    expect(m.querySelector('.ver')!.textContent).toMatch(/^NeoDB \S+ · build \S+$/);
    fireEvent.click(within(m).getByRole('button', { name: '다크' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(within(m).getByRole('button', { name: '다크' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(m).getByRole('menuitem', { name: /^제품 정보/ }).querySelector('.badge')!.textContent).toBe('새 기능');
    fireEvent.click(within(m).getByRole('menuitem', { name: /^제품 정보/ }));
    const dlg = await screen.findByRole('dialog', { name: '제품 정보' });
    await waitFor(() => expect(within(dlg).getByText(/^공통표준 8차\(2025\.11\)$/)).toBeTruthy());
    fireEvent.click(within(dlg).getByRole('button', { name: '버전 정보 복사' }));
    expect(await screen.findByText('버전 정보를 복사했습니다')).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('link', { name: '전문 보기' }));
    expect(await screen.findByText('라이선스 전문을 엽니다')).toBeTruthy();
    fireEvent.keyDown(dlg, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '제품 정보' })).toBeNull());
    expect(b.querySelector('.newdot')).toBeNull();
  });

  it('[BH-_shell-043][BH-_shell-044][BH-_shell-052] 단축키 · 도움말 — 단축키 창의 한 글자 단축키 체크는 저장 키 하나', async () => {
    renderApp('/', server('tda'));
    fireEvent.click(await userBtn());
    fireEvent.click(screen.getByRole('menuitem', { name: '도움말' }));
    expect(await screen.findByText('도움말 문서를 새 탭으로 엽니다')).toBeTruthy();
    fireEvent.click(await userBtn());
    fireEvent.click(screen.getByRole('menuitem', { name: /^단축키/ }));
    const dlg = await screen.findByRole('dialog', { name: '단축키' });
    const cb = within(dlg).getByRole('checkbox', { name: /한 글자 단축키/ }) as HTMLInputElement;
    expect(cb.checked).toBe(true);
    fireEvent.click(cb);
    expect(localStorage.getItem('neodb-single-keys')).toBe('0');
    expect(cb.checked).toBe(false);
    // Tab은 창 안에서 돈다
    const btns = within(dlg).getAllByRole('button');
    btns[btns.length - 1]!.focus();
    fireEvent.keyDown(dlg, { key: 'Tab' });
    expect(dlg.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(dlg.querySelector('.m-foot') as HTMLElement).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '단축키' })).toBeNull());
  });
});

describe('전역 단축키 · 전체 검색 창', () => {
  it('[BH-_shell-019][BH-_shell-020][BH-_shell-051] 검색 단추 · Ctrl+K = 검색 창(빈 입력에 초점), ? = 단축키 창(입력 칸 안에서는 아님)', async () => {
    renderApp('/', server('tda'));
    await userBtn();
    fireEvent.click(screen.getByRole('button', { name: '전체 검색 (Ctrl+K)' }));
    const s = await screen.findByRole('dialog', { name: '전체 검색' });
    const q = within(s).getByRole('searchbox', { name: '검색어' }) as HTMLInputElement;
    expect(document.activeElement).toBe(q);
    fireEvent.change(q, { target: { value: '고객' } });
    fireEvent.keyDown(q, { key: '?' });
    expect(screen.queryByRole('dialog', { name: '단축키' })).toBeNull();
    fireEvent.keyDown(s, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull());
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    const s2 = await screen.findByRole('dialog', { name: '전체 검색' });
    expect((within(s2).getByRole('searchbox') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(s2, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '전체 검색' })).toBeNull());
    fireEvent.keyDown(document.body, { key: '?' });
    expect(await screen.findByRole('dialog', { name: '단축키' })).toBeTruthy();
  });
});

describe('화면 안내 · 사전 탭 줄 · 돌아가기 배너', () => {
  it('[BH-_shell-053][BH-_shell-054][BH-_shell-055][BH-_shell-056] 사전 화면 — 탭 줄(지금 화면 강조) + 화면 안내(접힘 → 펼침 저장 · ? · Esc)', async () => {
    renderApp('/uploads', server('tda'));
    const nav = await screen.findByRole('navigation', { name: '표준 사전 화면' });
    expect(within(nav).getByRole('link', { name: '사전 엑셀 일괄' }).getAttribute('aria-current')).toBe('page');
    const btn = within(nav).getByRole('button', { name: '화면 안내' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('region', { name: '업로드 이력 화면 안내' });
    expect(panel.hidden).toBe(false);
    expect(JSON.parse(localStorage.getItem('neodb-guide-tda')!)).toEqual({ 'uploads.html': 1 });
    expect(within(panel).getByRole('link', { name: '새 파일 → 사전 엑셀 일괄' }).getAttribute('href')).toBe('/excel-import');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(btn);
    fireEvent.keyDown(document.body, { key: '?' });
    await waitFor(() => expect(panel.hidden).toBe(false));
    expect(screen.queryByRole('dialog', { name: '단축키' }), '안내가 ?를 먼저 받는다').toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: '화면 안내 접기' }));
    expect(panel.hidden).toBe(true);
  });

  it('[BH-_shell-054] 권한에 따른 내용 — 신청 권한이 없으면 다른 단계', async () => {
    renderApp('/dictionary', server('tview'));
    const nav = await screen.findByRole('navigation', { name: '표준 사전 화면' });
    fireEvent.click(within(nav).getByRole('button', { name: '화면 안내' }));
    const panel = screen.getByRole('region', { name: '통합 검색 화면 안내' });
    expect(within(panel).getByText('필요하면 엑셀로 내려받습니다')).toBeTruthy();
  });

  it('[BH-_shell-066] &ret= 배너 — 이 탭에 기억, 닫기면 사라짐, 바깥 주소는 무시', async () => {
    renderApp('/dict-history?ret=%2Fapprovals%3Fbox%3Dmine', server('tda'));
    const link = await screen.findByRole('link', { name: '이전 작업으로 돌아가기' });
    expect(link.getAttribute('href')).toBe('/approvals?box=mine');
    expect(sessionStorage.getItem('neodb-ret:/dict-history')).toBe('/approvals?box=mine');
    fireEvent.click(within(link.closest('.banner') as HTMLElement).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByText('하던 작업이 있습니다.')).toBeNull());
    expect(sessionStorage.getItem('neodb-ret:/dict-history')).toBeNull();
    cleanup();
    renderApp('/dict-history?ret=%2F%2Fevil.example', server('tda'));
    await userBtn();
    expect(screen.queryByText('하던 작업이 있습니다.')).toBeNull();
  });

  it('목업 주소 → 앱 경로(모르는 화면은 홈)', () => {
    expect(appHref('dict-grid.html')).toBe('/dict-grid');
    expect(appHref('dictionary.html?basket=1')).toBe('/dictionary?basket=1');
    expect(appHref('nope.html')).toBe('/');
  });
});

describe('다른 탭 알림', () => {
  it('[BH-_shell-062][BH-_shell-063] 다른 계정 → 오류 토스트, 상태 변경 → 안내 토스트(화면마다 한 번)', async () => {
    renderApp('/', server('tda'));
    await userBtn();
    // 같은 계정이면 아무 일 없음 — 다른 계정이 그려지면 오류 토스트
    const bc = new BroadcastChannel('neodb-cross-tab');
    bc.postMessage({ kind: 'actor', id: 'tda' });
    bc.postMessage({ kind: 'actor', id: 'tmodin' });
    const t = await screen.findByText('다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다');
    expect(t.closest('[role="alert"]')).toBeTruthy();
    bc.postMessage({ kind: 'state' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 불러오세요'), '화면마다 한 번').toBeNull();
    bc.close();
  });

  it('[BH-_shell-062][TP3705-04] 같은 계정 id라도 역할 · 담당 시스템(조회 범위)이 바뀌면 알리고 세션을 다시 확인한다', async () => {
    let meCalls = 0;
    const base = server('tda');
    renderApp('/', (url, init) => {
      if (url.endsWith('/api/v1/auth/me')) meCalls += 1;
      return base(url, init);
    });
    await userBtn();
    const before = meCalls;
    const bc = new BroadcastChannel('neodb-cross-tab');
    // 같은 정체 = 아무 일 없음
    bc.postMessage({ kind: 'actor', id: 'tda', sig: identityOf(meOf('tda')) });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(CROSS_ACTOR)).toBeNull();
    expect(meCalls).toBe(before);
    // 같은 id · 다른 역할 = 오류 토스트 + /auth/me 다시 확인(D-056 정체 비교 경로)
    const other = { ...meOf('tda'), roles: ['modeler'] };
    bc.postMessage({ kind: 'actor', id: 'tda', sig: identityOf(other as Me) });
    const t = await screen.findByText(CROSS_ACTOR);
    expect(t.closest('[role="alert"]')).toBeTruthy();
    await waitFor(() => expect(meCalls).toBeGreaterThan(before));
    bc.close();
  });

  it('[BH-_shell-062][TP3705-R1-01] 다른 계정 id 로그인 알림은 세션을 다시 묻지 않는다 — 새로고침 전까지 쓰기 행위자는 옛 id(서버가 거절)', async () => {
    let meCalls = 0;
    let who = 'tda';
    const base = server('tda');
    const responder: Responder = (url, init) => {
      if (url.endsWith('/api/v1/auth/me')) {
        meCalls += 1;
        // 다른 탭이 로그인한 뒤에는 쿠키가 새 계정 — /auth/me를 다시 물으면 새 계정이 온다
        return { status: 200, body: meOf(who) };
      }
      return base(url, init);
    };
    renderApp('/', responder, undefined, undefined, { appApi: true });
    await userBtn();
    const before = meCalls;
    who = 'tmodin';
    const bc = new BroadcastChannel('neodb-cross-tab');
    bc.postMessage({ kind: 'actor', id: 'tmodin', sig: identityOf(meOf('tmodin')) });
    await screen.findByText(CROSS_ACTOR);
    await new Promise((r) => setTimeout(r, 100));
    expect(meCalls, '다른 id = 세션 재확인 없음').toBe(before);
    expect(currentActor(), '쓰기 행위자 헤더는 옛 id 그대로').toBe('tda');
    bc.close();
  });

  it('[BH-_shell-063][TP3705-03] 공용 클라이언트 밖 업로드(행위자 감싸기)도 성공하면 한 번 알린다, 공용 클라이언트 쓰기도 한 번', async () => {
    const got: unknown[] = [];
    const bc = new BroadcastChannel('neodb-cross-tab');
    bc.onmessage = (e) => got.push(e.data);
    const off = onCrossTab(() => {});
    const up = watchActorFetch(async () => new Response('{}', { status: 201 }));
    await up('/api/v1/systems/SYS1/model-imports', { method: 'POST' });
    await waitFor(() => expect(got).toEqual([{ kind: 'state' }]));
    const api = createAppApi(new QueryClient(), async () => new Response('{}', { status: 200 }));
    await api.call('approvalsApprove', { path: { id: 'REQ-1' }, body: {}, headers: { 'If-Match': '1' } } as never);
    await new Promise((r) => setTimeout(r, 50));
    expect(got, '공용 클라이언트 쓰기는 두 번 알리지 않는다').toEqual([{ kind: 'state' }, { kind: 'state' }]);
    off();
    bc.close();
  });

  it('쓰기 감싸기 — 성공한 상태 쓰기만 다른 탭에 알린다', async () => {
    const got: unknown[] = [];
    const bc = new BroadcastChannel('neodb-cross-tab');
    bc.onmessage = (e) => got.push(e.data);
    const off = onCrossTab(() => {});
    const f = watchStateFetch(async () => new Response(null, { status: 204 }));
    await f('/api/v1/approvals/REQ-1/approve', { method: 'POST' });
    await f('/api/v1/approvals', { method: 'GET' });
    await f(new Request('http://x/api/v1/auth/logout', { method: 'POST' }));
    await f(new URL('http://x/api/v1/dictionary/items/1'), { method: 'DELETE' });
    postCrossTab({ kind: 'actor', id: 'z' });
    await waitFor(() => expect(got).toEqual([{ kind: 'state' }, { kind: 'state' }, { kind: 'actor', id: 'z' }]));
    expect(isStateWrite('PUT', '::bad', 200)).toBe(false);
    off();
    bc.close();
  });
});
