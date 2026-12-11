// @vitest-environment jsdom
// T-P3-204 수정 1 — 계정 · 권한이 바뀌면 공표 · 영구 삭제 입력을 버림(01) · 공표 멱등 키(02) · 영구 삭제 결과를 모를 때(03) · 도메인 참조(04).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { detailOf, fakeDict, searchItem } from './dictServer';
import { ME_QUERY_KEY, applyIdentity } from '../src/session/sessionIdentity';
import { idemOutcome } from '../src/lib/idempotency';
import { delStateOf } from '../src/pages/dictionary/request/delState';
import { delBlock } from '../src/pages/dictionary/rowView';

configure({ asyncUtilTimeout: 4000 });

type R = { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
const ok = (body: unknown, status = 200) => ({ status, body });
const err = (status: number, code: string, detail?: unknown) => ({ status, body: { code, message: '처리하지 않았습니다. 원인. 다음', detail } });
const STATE = { round: 3, at: '2026-12-02T01:00:00.000Z', by: { id: 'tda', name: 'DA' }, why: '정기', pending: { targetHash: 'a'.repeat(64), changes: 2, items: 2, adds: 2, chgs: 0, rets: 0 } };
const PUBLISHED = { round: 4, at: '2026-12-03T00:30:00.000Z', by: { id: 'tda', name: 'x' }, why: '정기', changes: 2, items: 2, adds: 2, chgs: 0, rets: 0 };
const IN_PROGRESS = err(409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_in_progress' });
const ARCH = detailOf('word', { id: 'W-9', name: '결과물품', abbr: 'RSLT', status: 'retired', life: 'archived', ver: 4 });
const rel0 = { items: [], total: 0 };

function server(o: { publish?: () => R; purge?: () => R; check?: () => R } = {}) {
  const auth = fakeAuth(meOf('tda'));
  const base = fakeDict(auth, [searchItem({ id: 'W-9', kind: 'word', name: '결과물품', status: 'retired', life: 'archived' })], [ARCH]);
  const sent: Array<{ key: string | null; body: unknown }> = [];
  const responder: Responder = (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    const method = init.method ?? 'GET';
    if (method !== 'GET') sent.push({ key: new Headers(init.headers).get('idempotency-key'), body: JSON.parse(String(init.body)) as unknown });
    if (path === '/api/v1/publication-state') return ok(STATE);
    if (path === '/api/v1/publications') {
      const r = o.publish!();
      return r;
    }
    if (path.endsWith('/purge')) return method === 'GET' ? (o.check?.() ?? ok({ name: '결과물품', ver: 4, block: null, impact: null, doc: null })) : o.purge!();
    return base.responder(url, init);
  };
  return { responder, sent, auth, base };
}
const dlg = () => screen.queryByRole('dialog', { name: /차 공표$/ });
const box = () => document.querySelector('#pg-box');
const whyOf = () => screen.getByLabelText('공표 사유 *') as HTMLTextAreaElement;
const go = () => within(dlg()!).getByRole('button', { name: '공표' });
async function openPub() {
  fireEvent.click(await screen.findByRole('button', { name: '공표' }));
  await waitFor(() => expect(dlg()).toBeTruthy());
  fireEvent.change(whyOf(), { target: { value: '정기' } });
}
async function openPurge() {
  fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
  fireEvent.change(await screen.findByLabelText(/^확인하려면 이름/), { target: { value: '결과물품' } });
  fireEvent.change(screen.getByLabelText('사유 *'), { target: { value: '정리' } });
}
const runPurge = () => fireEvent.click(document.querySelector('#pg-go')!);
/** 세션 확인이 새 나를 받은 것처럼(SessionGate useMe와 같은 순서) */
function becomes(v: ReturnType<typeof renderApp>, s: ReturnType<typeof server>, me: Me) {
  s.auth.state.me = me;
  act(() => {
    applyIdentity(v.queryClient, me);
    v.queryClient.setQueryData(ME_QUERY_KEY, me);
  });
}
const tda = meOf('tda');
const noRole: Me = { ...tda, roles: ['modeler'] };

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('[01] 계정 · 권한이 바뀌면 입력을 버린다(D-056 · D-077)', () => {
  it.each([
    ['다른 DA', meOf('tmulti')],
    ['같은 사람 · 권한 없어짐', noRole],
  ])('공표 창 — %s: 닫히고, 다시 열면 사유가 비어 있다', async (_n, me) => {
    const s = server();
    const v = renderApp('/dictionary?all=1', s.responder);
    await openPub();
    becomes(v, s, me);
    await waitFor(() => expect(dlg()).toBeNull());
    becomes(v, s, meOf('tda'));
    await screen.findByRole('button', { name: '공표' });
    expect(dlg()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '공표' }));
    await waitFor(() => expect(dlg()).toBeTruthy());
    expect(whyOf().value).toBe('');
    expect(s.sent).toEqual([]);
  });
  it.each([
    ['다른 DA', meOf('tmulti')],
    ['같은 사람 · 권한 없어짐', noRole],
  ])('영구 삭제 상자 — %s: 닫히고, 다시 열면 입력이 비어 있다', async (_n, me) => {
    const s = server();
    const v = renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
    await openPurge();
    becomes(v, s, me);
    await waitFor(() => expect(box()).toBeNull());
    becomes(v, s, meOf('tda'));
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
    expect(((await screen.findByLabelText(/^확인하려면 이름/)) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('사유 *') as HTMLInputElement).value).toBe('');
    expect(s.sent).toEqual([]);
  });
  it('실행 직전 확인 — 서버의 지금 나가 권한을 잃었거나 다른 사람이면 보내지 않고 창을 닫는다', async () => {
    for (const which of ['공표', '영구 삭제'] as const)
      for (const me of [noRole, meOf('tmulti')]) {
        const s = server({ publish: () => ok(PUBLISHED, 201), purge: () => ok({}) });
        renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
        if (which === '공표') await openPub();
        else await openPurge();
        s.auth.state.me = me;
        if (which === '공표') fireEvent.click(go());
        else runPurge();
        await waitFor(() => expect(which === '공표' ? dlg() : box(), `${which} ${me.id}`).toBeNull());
        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(s.sent, `${which} ${me.id}`).toEqual([]);
        cleanup();
      }
  });
  it('실행 직전 확인을 못 하면(일시 오류) 보내지 않고 입력은 남긴다', async () => {
    const s = server({ publish: () => ok(PUBLISHED, 201) });
    renderApp('/dictionary?all=1', s.responder);
    await openPub();
    s.auth.state.meError = { status: 503, body: { code: 'SERVER_INTERNAL', message: 'x' } };
    fireEvent.click(go());
    expect((await screen.findByRole('alert')).textContent).toContain('공표하지 않았습니다');
    expect(whyOf().value).toBe('정기');
    expect(s.sent).toEqual([]);
  });
  it('보낸 뒤 계정이 바뀌면 늦게 온 결과를 새 계정 화면에 알리지 않는다', async () => {
    let free: (r: { status: number; body?: unknown }) => void = () => {};
    const s = server({ publish: () => new Promise((r) => (free = r)) });
    const v = renderApp('/dictionary?all=1', s.responder);
    await openPub();
    fireEvent.click(go());
    await waitFor(() => expect(s.sent).toHaveLength(1));
    becomes(v, s, meOf('tmulti'));
    free(ok(PUBLISHED, 201));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/공표했습니다/)).toBeNull();
  });
});

describe('[02] 공표 멱등 키', () => {
  it('결과 확정 여부 — 같은 키를 처리 중인 409는 불명확, 다른 409는 확정', () => {
    expect(idemOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_in_progress' } } })).toBe('unclear');
    expect(idemOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_key_reused' } } })).toBe('done');
    expect(idemOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_STATE' } })).toBe('done');
  });
  it('응답 유실 → 처리 중 409 → 첫 결과: 세 번 모두 같은 키 · 같은 본문(사유 잠금)', async () => {
    const replies: Array<() => R> = [
      () => {
        throw new TypeError('Failed to fetch');
      },
      () => IN_PROGRESS,
      () => ok(PUBLISHED, 201),
    ];
    let i = 0;
    const s = server({ publish: () => replies[i++]!() });
    renderApp('/dictionary?all=1', s.responder);
    await openPub();
    fireEvent.click(go());
    await screen.findByText(/^공표하지 않았습니다|^공표 결과를 확인하지 못했습니다/);
    expect(whyOf().readOnly).toBe(true);
    await waitFor(() => expect(go().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(go());
    expect(await screen.findByText('공표를 처리하는 중입니다 — 잠시 뒤 [공표]를 다시 누르면 결과를 받습니다')).toBeTruthy();
    await waitFor(() => expect(go().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(go());
    expect(await screen.findByText(/^제정 4차를 공표했습니다/)).toBeTruthy();
    expect(s.sent).toHaveLength(3);
    expect(new Set(s.sent.map((x) => x.key)).size).toBe(1);
    expect(new Set(s.sent.map((x) => JSON.stringify(x.body))).size).toBe(1);
  });
  it('거절이 확정되면 사유를 다시 고칠 수 있고 새 키로 보낸다', async () => {
    let i = 0;
    const s = server({ publish: () => [IN_PROGRESS, err(409, 'CONFLICT_STALE_REVISION', { reason: 'round' }), ok(PUBLISHED, 201)][i++]! });
    renderApp('/dictionary?all=1', s.responder);
    await openPub();
    for (const n of [1, 2, 3]) {
      await waitFor(() => expect(go().getAttribute('aria-disabled')).toBeNull());
      if (n === 3) expect(whyOf().readOnly).toBe(false);
      fireEvent.click(go());
      await waitFor(() => expect(s.sent).toHaveLength(n));
    }
    expect(s.sent[0]!.key).toBe(s.sent[1]!.key);
    expect(s.sent[2]!.key).not.toBe(s.sent[1]!.key);
  });
  /** 첫 POST는 놓아줄 때까지 답하지 않고(응답 유실), 다음부터는 성공 */
  const slow = () => {
    let lose = () => {};
    let n = 0;
    const s = server({ publish: () => (n++ ? ok(PUBLISHED, 201) : new Promise((_r, reject) => (lose = () => reject(new TypeError('Failed to fetch'))))) });
    return { s, lose: () => act(() => lose()) };
  };
  it('보내는 중에는 사유가 잠기고, 바꾸려 해도 응답을 잃은 뒤 처음 본문 · 키로 다시 보낸다', async () => {
    const { s, lose } = slow();
    renderApp('/dictionary?all=1', s.responder);
    await openPub();
    fireEvent.click(go());
    expect(whyOf().readOnly).toBe(true);
    await waitFor(() => expect(s.sent).toHaveLength(1));
    fireEvent.change(whyOf(), { target: { value: '바꾼 사유' } });
    lose();
    await screen.findByText(/^공표 결과를 확인하지 못했습니다/);
    expect(whyOf().value).toBe('정기');
    await waitFor(() => expect(go().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(go());
    await screen.findByText(/^제정 4차를 공표했습니다/);
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]).toEqual(s.sent[0]);
  });
  it.each(['응답을 잃은 뒤', '보내는 중에'])('%s 창을 닫았다 다시 열어도 처음 본문 · 키로만 다시 보낸다', async (when) => {
    const { s, lose } = slow();
    renderApp('/dictionary?all=1', s.responder);
    await openPub();
    fireEvent.click(go());
    await waitFor(() => expect(s.sent).toHaveLength(1));
    if (when === '응답을 잃은 뒤') {
      lose();
      await screen.findByText(/^공표 결과를 확인하지 못했습니다/);
    }
    fireEvent.click(within(dlg()!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(dlg()).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: '공표' }));
    await waitFor(() => expect(dlg()).toBeTruthy());
    expect(whyOf().readOnly).toBe(true);
    expect(whyOf().value).toBe('정기');
    if (when === '보내는 중에') {
      lose();
      await screen.findByText(/^공표 결과를 확인하지 못했습니다/);
    }
    fireEvent.click(go());
    await screen.findByText(/^제정 4차를 공표했습니다/);
    expect(s.sent[1]).toEqual(s.sent[0]);
  });
});

describe('[03] 영구 삭제 — 결과를 모르는 실패', () => {
  const lost = () => {
    throw new TypeError('Failed to fetch');
  };
  const DONE = '‘결과물품’은 이미 영구 삭제되었습니다';
  it('응답 유실인데 항목이 없으면 ‘이미 영구 삭제되었습니다’ — 상세를 닫고 목록을 다시 읽는다', async () => {
    let s: ReturnType<typeof server>;
    for (const fail of [lost, () => err(503, 'SERVER_INTERNAL')]) {
      s = server({
        purge: () => {
          delete s.base.details['word/W-9'];
          return fail();
        },
      });
      renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
      await openPurge();
      const n = s.base.searches.length;
      runPurge();
      expect(await screen.findByText(DONE)).toBeTruthy();
      await waitFor(() => expect(document.querySelector('#pn-detail')).toBeNull());
      await waitFor(() => expect(s.base.searches.length).toBeGreaterThan(n));
      cleanup();
    }
  });
  it('항목이 남아 있으면 입력을 둔 채 다시 시도할 수 있다 → 404면 이미 삭제된 것으로 끝낸다', async () => {
    let n = 0;
    const s = server({ purge: () => (n++ ? err(404, 'NOT_FOUND') : lost()) });
    renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
    await openPurge();
    runPurge();
    expect((await screen.findByRole('alert')).textContent).toContain('영구 삭제하지 않았습니다');
    expect((screen.getByLabelText('사유 *') as HTMLInputElement).value).toBe('정리');
    await new Promise((r) => setTimeout(r, 0));
    runPurge();
    expect(await screen.findByText(DONE)).toBeTruthy();
    expect(screen.queryByText(/상태가 바뀌어/)).toBeNull();
    await waitFor(() => expect(document.querySelector('#pn-detail')).toBeNull());
  });
  it('다시 읽기도 실패하면 결과를 모른다고 알리고 입력은 남긴다', async () => {
    const s = server({
      purge: () => {
        s.base.queue.item = [{ status: 503, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
        return lost();
      },
    });
    renderApp('/dictionary?all=1&sel=word%2FW-9', s.responder);
    await openPurge();
    runPurge();
    expect((await screen.findByRole('alert')).textContent).toContain('영구 삭제 결과를 확인하지 못했습니다');
    expect(box()).toBeTruthy();
  });
  it('[영구 삭제] 확인이 404면 이미 삭제된 것', async () => {
    renderApp('/dictionary?all=1&sel=word%2FW-9', server({ check: () => err(404, 'NOT_FOUND') }).responder);
    fireEvent.click(await screen.findByRole('button', { name: '영구 삭제' }));
    expect(await screen.findByText('‘결과물품’은 이미 영구 삭제되었습니다')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#pn-detail')).toBeNull());
  });
});

describe('[04] 형식단어를 쓰는 도메인', () => {
  it('[BH-dictionary-178][BH-dictionary-189] 도메인만 남아도 삭제 불가 — 용어 · 도메인 · 코드 순', () => {
    const d = (domains: number, terms = 0, codes = 0) => detailOf('word', { relations: { words: rel0, terms: { items: [], total: terms }, domain: null, codes: { items: [], total: codes }, domains: { items: [], total: domains } } });
    expect(delBlock(d(3))).toContain('도메인 3개가 이 단어');
    expect(delBlock(d(3, 2, 1))).toContain('용어 2개 · 도메인 3개 · 코드 1개');
    expect(delStateOf(d(3)).block).toContain('도메인 3개');
    expect(delStateOf(d(0))).toEqual({});
  });
});
