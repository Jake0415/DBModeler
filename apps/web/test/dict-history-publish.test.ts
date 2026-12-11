// @vitest-environment jsdom
// 표준 사전 변경 내역(SC-16) — 공표(T-P3-204): 차수 배지 · [공표] · 공표 행 합치기 · ?pub= 강조 · [영구 삭제 로그] · [내려받기]. 응답만 정하는 가짜 서버.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { DictChange, DictChangePage, DictChangePublishRow, PublicationState, PurgeLogEntry } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { mergeRows, nextPageOf, pubOf } from '../src/pages/dict-history/historyRules';

const change = (o: Partial<DictChange> = {}): DictChange => ({
  at: '2026-12-01T05:20:00.000Z',
  item: '고객번호',
  itemId: 'W-0001',
  kind: 'word',
  act: 'change',
  origin: 'approved',
  ver: 2,
  fields: [],
  docId: 'REQ-2026-0001',
  req: 'tmod',
  reqName: '모델러',
  by: 'town',
  byName: '오너',
  pub: null,
  ...o,
});
const pubRow = (o: Partial<DictChangePublishRow> = {}): DictChangePublishRow => ({ pos: 0, round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: '시험 DA' }, why: '정기 <공표>', changes: 2, items: 2, ...o });
const page = (o: Partial<DictChangePage> = {}): DictChangePage => {
  const items = o.items ?? [change()];
  const total = items.length + (o.publishRows?.length ?? 0);
  return { items, total, base: total, since: null, publishRows: [], page: 1, focus: null, ...o };
};
const state = (o: Partial<PublicationState> = {}, changes = 2): PublicationState => ({
  round: 3,
  at: '2026-12-02T01:00:00.000Z',
  by: { id: 'tda', name: '시험 DA' },
  why: '정기',
  pending: { targetHash: 'a'.repeat(64), changes, items: changes, adds: changes, chgs: 0, rets: 0 },
  ...o,
});
const purged = (o: Partial<PurgeLogEntry> = {}): PurgeLogEntry => ({ id: '9', at: '2026-12-02T03:00:00.000Z', kind: 'word', itemId: 'W-0009', name: '<지움>', who: { id: 'tda', name: '시험 DA' }, why: '잘못 "등록"', doc: { id: 'REQ-2026-0007', visible: true }, ...o });

type R = { status: number; body?: unknown } | Response;
function server(id: string, o: { state?: PublicationState | null; list?: (q: URLSearchParams) => R; log?: (q: URLSearchParams) => R; file?: () => R } = {}) {
  const auth = fakeAuth(meOf(id));
  const lists: URLSearchParams[] = [];
  const logs: URLSearchParams[] = [];
  const files: URLSearchParams[] = [];
  const responder: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    const q = u.searchParams;
    if (u.pathname === '/api/v1/publication-state') return o.state === null ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: o.state ?? state() };
    if (u.pathname === '/api/v1/dictionary/changes/export') {
      files.push(q);
      return o.file?.() ?? new Response('csv', { status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('표준사전_변경내역_최근30일_1건.csv')}` } });
    }
    if (u.pathname === '/api/v1/dictionary/purge-log') {
      logs.push(q);
      return o.log?.(q) ?? { status: 200, body: { items: [], nextCursor: null, total: 0 } };
    }
    if (u.pathname === '/api/v1/dictionary/changes') {
      lists.push(q);
      return o.list?.(q) ?? { status: 200, body: page() };
    }
    return auth.responder(url, init);
  };
  return { responder, lists, logs, files };
}
const location = () => (screen.getByTestId('location').textContent ?? '') + (screen.getByTestId('location-hash').textContent ?? '');
const rowsText = () => [...document.querySelectorAll('#cb tr')].map((tr) => tr.textContent ?? '');
const head = () => document.querySelector('#lh')?.textContent ?? '';
const ready = () => waitFor(() => expect(rowsText()[0]).toContain('고객번호'));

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
  it('공표 행(pos)과 변경(items)을 한 쪽 안의 순서로 합친다', () => {
    const a = change({ item: '가' });
    const b = change({ item: '나' });
    const got = mergeRows(page({ items: [a, b], publishRows: [pubRow({ pos: 2, round: 1 }), pubRow({ pos: 0, round: 2 })] })).map((r) => (r.pub ? `공표${r.pub.round}` : r.change.item));
    expect(got).toEqual(['공표2', '가', '공표1', '나']);
    expect(mergeRows(page({ items: [], publishRows: [pubRow({ pos: 0 })] }))).toHaveLength(1);
    expect(mergeRows({ ...page({ items: [a] }), publishRows: undefined })).toHaveLength(1);
  });
  it('이어 받기 — 공표 행도 한 줄로 세고, 가운데 쪽에서 시작했으면 그 쪽부터', () => {
    expect(nextPageOf([page({ items: [change()], publishRows: [pubRow()], total: 2 })], 2)).toEqual({ next: undefined, capped: false });
    expect(nextPageOf([page({ items: [change()], publishRows: [pubRow()], total: 7, page: 3 })], 2)).toEqual({ next: 4, capped: false });
  });
  it('[BH-dict-history-021] 강조할 차수 — ?pub= 또는 #pub-, 1 이상 정수만', () => {
    expect([pubOf('?pub=12', ''), pubOf('', '#pub-7'), pubOf('?pub=2', '#pub-7'), pubOf('?pub=0', ''), pubOf('?pub=abc', ''), pubOf('?pub=1.5', ''), pubOf('?pub=99999999999', ''), pubOf('', '#x')]).toEqual([12, 7, 2, 0, 0, 0, 0, 0]);
  });
});

describe('머리 — 배지 · 공표 · 영구 삭제 로그 단추', () => {
  it('[BH-dict-history-001][BH-dict-history-002] 배지 ‘현재 제정 n차 · 시각 공표’ · dict.publish면 [공표 (미공표 n건)]이 사전 화면 공표 창으로', async () => {
    renderApp('/dict-history', server('tda').responder);
    const a = await screen.findByRole('link', { name: '공표 (미공표 2건)' });
    expect(a.getAttribute('href')).toBe('/dictionary#publish');
    expect(document.querySelector('#pubtag')?.textContent).toBe('현재 제정 3차 · 2026-12-02 10:00 공표');
  });
  it('한 번도 공표하지 않았으면 ‘현재 제정 0차 · 공표 전’, 차수를 못 읽으면 배지 · 단추가 없다', async () => {
    renderApp('/dict-history', server('tda', { state: state({ round: 0, at: null, by: null, why: null }) }).responder);
    await waitFor(() => expect(document.querySelector('#pubtag')?.textContent).toBe('현재 제정 0차 · 공표 전'));
    cleanup();
    renderApp('/dict-history', server('tda', { state: null }).responder);
    await ready();
    expect(document.querySelector('#pubtag')).toBeNull();
    expect(screen.queryByText(/미공표 \d+건/)).toBeNull();
  });
  it('[BH-dict-history-003][BH-dict-history-005][BH-dict-history-006] 권한 — 공표는 dict.publish만, 영구 삭제 로그는 dict.purge · audit.view만', async () => {
    for (const [id, pub, log] of [
      ['tda', true, true],
      ['tmod', false, false],
      ['tview', false, false],
      ['town', false, true],
      ['taud', false, true],
      ['tadm', false, true],
    ] as const) {
      renderApp('/dict-history', server(id).responder);
      await ready();
      await waitFor(() => expect(document.querySelector('#pubtag')).toBeTruthy());
      expect(!!document.querySelector('#b-pub'), `${id} 공표`).toBe(pub);
      expect(!!screen.queryByRole('button', { name: '영구 삭제 로그' }), `${id} 로그`).toBe(log);
      cleanup();
    }
  });
  it('[BH-dict-history-004] 미공표 0건 — 흐리게 · 눌러도 이동하지 않고 알림', async () => {
    renderApp('/dict-history', server('tda', { state: state({}, 0) }).responder);
    const a = await screen.findByText('공표 (미공표 0건)');
    expect(a.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(a);
    expect(await screen.findByText('직전 공표 이후 승인된 변경이 없습니다')).toBeTruthy();
    expect(location()).toBe('/dict-history');
  });
});

describe('공표 행 · ?pub=', () => {
  it('[BH-dict-history-017] 공표 행 — 보라 배지 · 종류 사전 · 반영 구분 공표 · 사유 글자 그대로 · n차, 사용처 수', async () => {
    const s = server('tmod', { list: () => ({ status: 200, body: page({ items: [change({ use: 4, pub: 3 })], publishRows: [pubRow({ pos: 0 })] }) }) });
    renderApp('/dict-history', s.responder);
    await waitFor(() => expect(rowsText()).toHaveLength(2));
    const cells = [...document.querySelectorAll('#pub-3 td')].map((t) => t.textContent);
    expect(cells).toEqual(['2026-12-02 10:00', '제정 3차 공표', '사전', '공표', '공표', '—', '정기 <공표>', '—', '시험 DA', '3차']);
    expect(document.querySelector('#pub-3 .badge')?.className).toBe('badge b-violet');
    expect(rowsText()[1]).toContain('W-0001 · 사용처 4');
    expect(rowsText()[1]).toMatch(/3차$/);
  });
  it('[BH-dict-history-021] ?pub=3 — 전체 기간, 서버가 준 쪽(2)에서 시작 · 공표 행 강조 · 포커스 · 결과 줄 · [앞 변경 더 보기]는 1쪽 · [표시 지우기]', async () => {
    const s = server('tda', {
      list: (q) => {
        const focus = { round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: '<DA>' }, changes: 5, inList: true };
        if (q.get('pub')) return { status: 200, body: page({ items: [change({ item: '고객번호', pub: 3 })], publishRows: [pubRow()], total: 52, page: 2, focus }) };
        return { status: 200, body: page({ items: [change({ item: '앞쪽 고객번호' })], total: 52 }) };
      },
    });
    renderApp('/dict-history?pub=3', s.responder);
    await waitFor(() => expect(document.querySelector('#pub-3')?.className).toBe('sel'));
    expect(Object.fromEntries(s.lists[0]!)).toMatchObject({ pub: '3', per: 'all' });
    expect(document.activeElement?.id).toBe('pub-3');
    expect(document.querySelectorAll('#cb tr.sel')).toHaveLength(1);
    expect(head()).toContain('제정 3차 (2026-12-02 10:00 · <DA>) 공표 행을 표시했습니다 · 이 차수에 실린 변경 5건');
    fireEvent.click(screen.getByRole('button', { name: '앞 변경 더 보기' }));
    await waitFor(() => expect(rowsText().some((t) => t.includes('앞쪽 고객번호'))).toBe(true));
    expect(s.lists[1]!.get('page')).toBe('1');
    expect(s.lists[1]!.get('pub')).toBeNull();
    expect(screen.queryByRole('button', { name: '앞 변경 더 보기' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '표시 지우기' }));
    await waitFor(() => expect(location()).toBe('/dict-history'));
    await waitFor(() => expect(head()).toContain('최근 30일'));
    expect(head()).not.toContain('제정 3차');
  });
  it('[BH-dict-history-021] #pub-으로 열었어도 [표시 지우기]면 해시까지 지워지고 기본 조건으로', async () => {
    const focus = { round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: 'DA' }, changes: 1, inList: true };
    renderApp('/dict-history#pub-3', server('tda', { list: (q) => ({ status: 200, body: page({ publishRows: [pubRow()], focus: q.get('pub') ? focus : null }) }) }).responder);
    fireEvent.click(await screen.findByRole('link', { name: '표시 지우기' }));
    await waitFor(() => expect(head()).not.toContain('제정 3차'));
    await new Promise((r) => setTimeout(r, 50));
    expect(location()).toBe('/dict-history');
    expect(head()).toContain('최근 30일');
  });
  it('[BH-dict-history-021] 공표 행이 목록에 없으면 그 차수의 변경 행을, 둘 다 없으면 안내만', async () => {
    const focus = { round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: 'DA' }, changes: 1, inList: false };
    renderApp('/dict-history#pub-3', server('tda', { list: () => ({ status: 200, body: page({ items: [change({ pub: 3 }), change({ item: '다른 것' })], focus }) }) }).responder);
    await waitFor(() => expect(head()).toContain('이 차수에 실린 변경 1건을 표시했습니다'));
    expect([...document.querySelectorAll('#cb tr')].map((t) => t.className)).toEqual(['sel', '']);
    cleanup();
    renderApp('/dict-history?pub=8', server('tda', { list: () => ({ status: 200, body: page({ focus: null }) }) }).responder);
    await waitFor(() => expect(head()).toContain('제정 8차 이 차수의 기록이 지금 목록에 없습니다(필터 또는 이전 기록)'));
  });
});

describe('영구 삭제 로그', () => {
  it('[BH-dict-history-007][BH-dict-history-008][BH-dict-history-022] 목록이 로그로 바뀌고 [변경 내역으로] 돌아온다 — 이름 · 사유는 글자 그대로, 볼 수 없는 문서는 링크 없이', async () => {
    const s = server('tda', {
      log: (q) =>
        q.get('cursor')
          ? { status: 200, body: { items: [purged({ id: '1', name: '옛것', doc: null })], nextCursor: null, total: 3 } }
          : { status: 200, body: { items: [purged(), purged({ id: '8', name: '둘째', doc: { id: 'REQ-2026-0008', visible: false } })], nextCursor: 'c1', total: 3 } },
    });
    renderApp('/dict-history?a=변경', s.responder);
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제 로그' }));
    await waitFor(() => expect(head()).toContain('영구 삭제 로그 3건 · 수행자·사유·근거 결재 — 항목과 개별 이력은 지워지고 이 기록과 결재 기록만 남습니다'));
    const cells = [...document.querySelectorAll('#cb tr:first-child td')].map((t) => t.textContent);
    expect(cells).toEqual(['2026-12-02 12:00', '<지움>W-0009', '단어', '영구 삭제', 'DA · Admin', '—', '사유: 잘못 "등록"', 'REQ-2026-0007', '시험 DA', '']);
    expect(screen.getByRole('link', { name: 'REQ-2026-0007' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0007');
    expect(screen.queryByRole('link', { name: 'REQ-2026-0008' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(rowsText().some((t) => t.includes('옛것'))).toBe(true));
    expect(s.logs[1]!.get('cursor')).toBe('c1');
    fireEvent.click(screen.getByRole('button', { name: '변경 내역으로' }));
    await ready();
    expect(head()).toContain('종류: 변경');
  });
  it('[BH-dict-history-007] 없으면 ‘영구 삭제 기록이 없습니다’ · 실패면 다시 시도 · 조건을 바꾸면 변경 내역으로', async () => {
    let n = 0;
    const s = server('taud', { log: () => (n++ ? { status: 200, body: { items: [], nextCursor: null, total: 0 } } : { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }) });
    renderApp('/dict-history', s.responder);
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제 로그' }));
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(rowsText()).toEqual(['영구 삭제 기록이 없습니다']));
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    await ready();
  });
  it('[BH-dict-history-007] 권한이 바뀌어 403이면 오류 화면으로 보내지 않고 목록 자리에 서버 문구', async () => {
    const msg = '영구 삭제 로그를 조회하지 않았습니다. 권한이 없습니다. 담당자에게 요청하세요';
    renderApp('/dict-history', server('taud', { log: () => ({ status: 403, body: { code: 'FORBIDDEN', message: msg } }) }).responder);
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제 로그' }));
    await waitFor(() => expect(rowsText()[0]).toContain('권한이 없습니다'));
    expect(location()).toBe('/dict-history');
  });
});

describe('내려받기', () => {
  it('[BH-dict-history-009] 지금 필터로 CSV — 건수 단추 · 알림(파일 · 건수 · 필터 · 감사)', async () => {
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const s = server('tview', { list: () => ({ status: 200, body: page({ base: 4 }) }) });
    renderApp('/dict-history?a=변경&q=고객', s.responder);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '내려받기 (1건)' }));
    expect(await screen.findByText('표준사전_변경내역_최근30일_1건.csv을(를) 내려받았습니다 — 1건 · 필터: 최근 30일 · 종류 변경 · 검색 ‘고객’(파일 첫 줄) · 감사 로그에 기록')).toBeTruthy();
    expect(Object.fromEntries(s.files[0]!)).toEqual({ act: 'change', per: '30', q: '고객' });
    expect(urls).toHaveBeenCalledTimes(1);
  });
  it('[BH-dict-history-009] 0건이면 흐리게 + 이유, 실패면 파일 없이 알림', async () => {
    renderApp('/dict-history', server('tda', { list: () => ({ status: 200, body: page({ items: [] }) }) }).responder);
    const b = (await screen.findByRole('button', { name: '내려받기 (0건)' })) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe('내려받을 변경이 없습니다');
    cleanup();
    renderApp('/dict-history', server('tda', { file: () => ({ status: 500, body: { code: 'SERVER_AUDIT_FAILED', message: 'x' } }) }).responder);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '내려받기 (1건)' }));
    expect((await screen.findByRole('alert')).textContent).toContain('내려받지 못했습니다');
  });
});
