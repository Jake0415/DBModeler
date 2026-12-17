// @vitest-environment jsdom
// 감사 로그 내보내기 나눠 받기(F-1421, T-P6-401) — 맞은 행이 한 번 상한(AUDIT_EXPORT_MAX)을 넘으면 서버가 422 AUDIT_EXPORT_TOO_MANY { total, max, parts }.
// 화면은 안내 문구(문구 표 error.audit.exportTooMany) + [n번째 받기](auditExportParts) — 누르면 같은 조건 + part=n으로 다시 받는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AuditEventPage, Me } from '@neodb/api-client';
import { AUDIT_EXPORT_MAX, auditExportParts, formatMessage } from '@neodb/domain';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { auditItem as item, meOf } from './fixtures';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
let urls: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} });
  urls = vi.fn(() => 'blob:x');
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

const TOTAL = 23_456;
const csv = (name: string) => new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
function server(me: Me, file: (q: URLSearchParams) => Response | { status: number; body?: unknown }) {
  const auth = fakeAuth(me);
  const files: Array<Record<string, string>> = [];
  const page: AuditEventPage = { items: [item()], counts: { inPeriod: TOTAL, matched: TOTAL, older: 0 }, nextCursor: null };
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/audit/events/export') {
      files.push(Object.fromEntries(u.searchParams.entries()));
      return file(u.searchParams);
    }
    if (u.pathname === '/api/v1/audit/events') return { status: 200, body: page };
    return auth.responder(url, init);
  };
  return { responder, files };
}
const tooMany = { status: 422, body: { code: 'AUDIT_EXPORT_TOO_MANY', message: 'x', detail: { total: TOTAL, max: AUDIT_EXPORT_MAX, parts: auditExportParts(TOTAL) } } };
const splitter = (q: URLSearchParams) => (q.get('part') ? csv(`감사로그_최근30일_${q.get('part') === '3' ? 3456 : 10000}건.csv`) : tooMany);
const notice = () => document.querySelector<HTMLElement>('#axparts');

describe('[F-1421] 감사 내보내기 상한 — 안내 + [n번째 받기]', () => {
  it('[F-1421] 422 AUDIT_EXPORT_TOO_MANY면 파일 없이 안내 문구(total · max · parts) + [1번째 받기] ~ [3번째 받기]', async () => {
    const s = server(meOf('tda'), splitter);
    renderApp('/audit?q=고객', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` }));
    await waitFor(() => expect(notice()).toBeTruthy());
    expect(notice()!.querySelector('.caption')?.textContent).toBe(formatMessage('error.audit.exportTooMany', { total: TOTAL, max: AUDIT_EXPORT_MAX, parts: 3 }));
    expect(within(notice()!).getAllByRole('button').map((b) => b.textContent)).toEqual(['1번째 받기', '2번째 받기', '3번째 받기']);
    expect(urls).not.toHaveBeenCalled();
    expect(s.files).toEqual([{ q: '고객', period: '30' }]);
  });

  it('[F-1421] [n번째 받기] — 같은 조건 + part=n으로 받아 저장 · 알림, 안내는 남아 다음 조각을 받을 수 있다', async () => {
    const s = server(meOf('tda'), splitter);
    renderApp('/audit?q=고객', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` }));
    fireEvent.click(await screen.findByRole('button', { name: '3번째 받기' }));
    await waitFor(() => expect(urls).toHaveBeenCalledTimes(1));
    expect(s.files[1]).toEqual({ q: '고객', period: '30', part: '3' });
    expect(await screen.findByText(/감사 로그 3456건을 엑셀로 내려받았습니다/)).toBeTruthy();
    fireEvent.click(within(notice()!).getByRole('button', { name: '1번째 받기' }));
    await waitFor(() => expect(urls).toHaveBeenCalledTimes(2));
    expect(s.files[2]).toEqual({ q: '고객', period: '30', part: '1' });
  });

  it('[F-1421] 조건이 바뀌면 안내를 지운다(이전 조건의 조각을 받지 않게)', async () => {
    const s = server(meOf('tda'), splitter);
    renderApp('/audit', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` }));
    await waitFor(() => expect(notice()).toBeTruthy());
    fireEvent.click(within(screen.getByRole('group', { name: '종류' })).getAllByRole('button')[1]!);
    await waitFor(() => expect(notice()).toBeNull());
  });

  it('[F-1821] 조건을 바꿨다가 원래 조건으로 돌아와도 이전 안내(옛 total)가 다시 보이지 않는다', async () => {
    const s = server(meOf('tda'), splitter);
    renderApp('/audit', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` }));
    await waitFor(() => expect(notice()).toBeTruthy());
    const kinds = () => within(screen.getByRole('group', { name: '종류' })).getAllByRole('button');
    fireEvent.click(kinds()[1]!);
    await waitFor(() => expect(notice()).toBeNull());
    fireEvent.click(kinds()[0]!);
    await waitFor(() => expect(kinds()[0]!.getAttribute('aria-pressed')).toBe('true'));
    await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` });
    expect(notice()).toBeNull();
    expect(s.files).toHaveLength(1);
  });

  it('[F-1821] 같은 조건의 일반 내보내기가 성공하면(그 사이 건수가 줄어 한 번에 받음) 나눠 받기 안내를 지운다', async () => {
    let whole = false;
    const s = server(meOf('tda'), (q) => (q.get('part') ? csv('감사로그_최근30일_10000건.csv') : whole ? csv('감사로그_최근30일_9000건.csv') : tooMany));
    renderApp('/audit', s.responder);
    const btn = await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` });
    fireEvent.click(btn);
    await waitFor(() => expect(notice()).toBeTruthy());
    whole = true;
    fireEvent.click(btn);
    await waitFor(() => expect(urls).toHaveBeenCalledTimes(1));
    expect(s.files[1]).toEqual({ period: '30' });
    await waitFor(() => expect(notice()).toBeNull());
  });

  it('[F-1421] detail이 모양과 다르면 일반 실패 알림(조각 버튼 없음)', async () => {
    const s = server(meOf('tda'), () => ({ status: 422, body: { code: 'AUDIT_EXPORT_TOO_MANY', message: '내려받지 않았습니다. 너무 많습니다. 좁혀 주세요', detail: { total: 'x' } } }));
    renderApp('/audit', s.responder);
    fireEvent.click(await screen.findByRole('button', { name: `내려받기 (${TOTAL}건)` }));
    expect((await screen.findByRole('alert')).textContent).toContain('내려받지');
    expect(notice()).toBeNull();
  });
});
