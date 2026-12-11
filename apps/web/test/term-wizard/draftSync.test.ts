// @vitest-environment jsdom
// 저장한 분석 맞추기(T-P3-603 수정 1 — 리뷰 01 ~ 04): 지우기 전 다시 읽기 · 계정 바뀜 · 409 고르기 · 떠날 때 저장
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@neodb/api-client';
import { defaultTermOptions, type TermDraft } from '@neodb/domain';
import { DraftSync, stashKey, type DraftNotice } from '../../src/pages/term-wizard/draftSync';

const draft = (o: Partial<TermDraft> = {}): TermDraft => ({ v: 2, step: 2, maxStep: 2, ver: 4, options: defaultTermOptions('_'), entities: ['E1'], rows: {}, requests: {}, filter: null, listAll: false, current: null, docIds: [], ...o });
type Req = { method: string; ifMatch: string | undefined; body: unknown };
function setup(rev = 0, saved: TermDraft | null = rev ? draft() : null) {
  const f = { rev, draft: saved, reqs: [] as Req[], fail: [] as Array<number | undefined>, hold: null as null | Array<() => void>, who: true, notices: [] as DraftNotice[] };
  const api = {
    request: async (method: string, _u: string, o: { body?: TermDraft; headers?: Record<string, string> }) => {
      f.reqs.push({ method, ifMatch: o.headers?.['If-Match'], body: o.body });
      if (f.hold) await new Promise<void>((r) => f.hold!.push(r));
      const no = f.fail.shift();
      if (no !== undefined) return { ok: false, status: no, error: { code: 'X', message: 'x' } };
      const body = () => ({ ok: true, status: 200, data: { rev: f.rev, savedAt: '2026-12-11T00:00:00Z', draft: f.draft } });
      if (method === 'GET') return f.draft ? body() : { ok: false, status: 404, error: { code: 'NOT_FOUND', message: 'x' } };
      if (method === 'DELETE') {
        f.draft = null;
        f.rev = 0;
        return { ok: true, status: 204, data: undefined };
      }
      if (o.headers!['If-Match'] !== String(f.rev)) return { ok: false, status: 409, error: { code: 'CONFLICT_STALE_REVISION', message: 'x' } };
      f.rev += 1;
      f.draft = o.body!;
      return body();
    },
  } as unknown as ApiClient;
  const mk = () => new DraftSync(api, 'a1', 'tmod', () => f.who, (n) => f.notices.push(n));
  return { f, sync: mk(), mk, ops: () => f.reqs.map((r) => r.method) };
}
const other = (f: ReturnType<typeof setup>['f'], d: TermDraft | null, rev = 9) => {
  f.draft = d;
  f.rev = d ? rev : 0;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('지우기(리뷰 01)', () => {
  it('다시 읽은 판이 이 탭이 알던 판과 같으면 지운다', async () => {
    const { f, sync, ops } = setup(3);
    await sync.open();
    expect(await sync.drop()).toBe('deleted');
    expect(ops()).toEqual(['GET', 'GET', 'DELETE']);
    expect(f.draft).toBeNull();
  });
  it('다른 탭이 저장해 판이 다르면 지우지 않는다', async () => {
    const { f, sync, ops } = setup(3);
    await sync.open();
    other(f, draft({ step: 5, maxStep: 5 }));
    expect(await sync.drop()).toBe('kept');
    expect(ops()).not.toContain('DELETE');
  });
  it('이 탭은 저장한 것이 없는데 다른 탭이 만들었으면 지우지 않는다 · 읽지 못하면 지우지 않는다', async () => {
    const { f, sync, ops } = setup();
    await sync.open();
    other(f, draft(), 1);
    expect(await sync.drop()).toBe('kept');
    f.fail = [500];
    expect(await sync.drop()).toBe('failed');
    expect(ops()).not.toContain('DELETE');
  });
});

describe('계정이 바뀐 뒤(리뷰 02)', () => {
  it('대기하던 저장 · 지우기를 보내지 않는다', async () => {
    const { f, sync, ops } = setup();
    f.who = false;
    sync.set(draft());
    sync.flush();
    await sync.drop();
    expect(ops()).toEqual([]);
  });
  it('보낸 사이에 바뀌면 응답을 처리하지 않는다(다시 읽기 · 알림 · 지우기 없음)', async () => {
    const { f, sync, ops } = setup();
    f.hold = [];
    f.fail = [409];
    sync.set(draft());
    sync.flush();
    await tick();
    const del = sync.drop();
    f.who = false;
    f.hold[0]!();
    f.hold = null;
    await del;
    expect(ops()).toEqual(['PUT']);
    expect(f.notices).toEqual([]);
  });
  it('떠날 때도 보내거나 남기지 않는다', () => {
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    const { f, sync } = setup();
    sync.set(draft());
    f.who = false;
    sync.leave();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
});

describe('다른 탭이 먼저 저장(리뷰 03)', () => {
  async function conflict() {
    const s = setup(1);
    await s.sync.open();
    other(s.f, draft({ step: 5, maxStep: 5 }));
    s.sync.set(draft({ step: 3, maxStep: 3 }));
    s.sync.flush();
    await s.sync.finish();
    return s;
  }
  it('409면 멈추고 알린다 — 더 고쳐도 보내지 않는다', async () => {
    const { f, sync, ops } = await conflict();
    expect(f.notices).toEqual(['conflict']);
    const n = ops().filter((x) => x === 'PUT').length;
    sync.set(draft({ step: 4, maxStep: 4 }));
    sync.flush();
    await sync.finish();
    expect(ops().filter((x) => x === 'PUT')).toHaveLength(n);
    expect(f.draft!.step).toBe(5);
  });
  it('[최신 분석 불러오기] — 이 탭 것을 버리고 그 판부터 잇는다', async () => {
    const { f, sync } = await conflict();
    expect((await sync.takeLatest())!.draft.step).toBe(5);
    expect(sync.dirty()).toBe(false);
    sync.set(draft({ step: 2 }));
    sync.flush();
    await sync.finish();
    expect(f.rev).toBe(10);
  });
  it('[이 탭 것으로 저장] — 마지막으로 고친 것을 최신 판 위에', async () => {
    const { f, sync } = await conflict();
    sync.set(draft({ step: 4, maxStep: 4 }));
    expect((await sync.keepMine())!.rev).toBe(10);
    expect(f.draft!.step).toBe(4);
  });
  it('다시 읽기가 404면 지워진 분석을 되살리지 않는다 — 새로 분석하면 다시 저장', async () => {
    const { f, sync, ops } = setup(1);
    await sync.open();
    other(f, null);
    sync.set(draft());
    sync.flush();
    await sync.finish();
    expect(f.notices).toEqual(['gone']);
    sync.set(draft({ step: 3, maxStep: 3 }));
    sync.flush();
    await sync.finish();
    expect(ops().filter((x) => x === 'PUT')).toHaveLength(1);
    expect(f.draft).toBeNull();
    sync.renew();
    sync.set(draft());
    sync.flush();
    await sync.finish();
    expect(f.draft).not.toBeNull();
  });
  it('고르는 사이 지워졌으면 [이 탭 것으로 저장]도 되살리지 않는다', async () => {
    const { f, sync } = await conflict();
    other(f, null);
    expect(await sync.keepMine()).toBeNull();
    expect(f.draft).toBeNull();
    expect(f.notices).toEqual(['conflict', 'gone']);
  });
});

describe('떠날 때(리뷰 04)', () => {
  it('64KB 안이면 keepalive로 보낸다(If-Match)', () => {
    const fetchFn = vi.fn(async () => new Response('{"rev":1}', { status: 200 }));
    vi.stubGlobal('fetch', fetchFn);
    const { sync } = setup();
    sync.set(draft());
    sync.leave();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('/api/v1/areas/a1/term-draft');
    expect(init).toMatchObject({ method: 'PUT', keepalive: true, credentials: 'same-origin' });
    expect(init.headers['If-Match']).toBe('0');
  });
  it('고친 것이 없으면 아무것도 하지 않는다', () => {
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    const { sync } = setup();
    sync.leave();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
  it('64KB를 넘으면 세션 저장소에 두고, 다음에 열 때 서버에 이어 저장한다', async () => {
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    const { f, sync, mk } = setup(2);
    await sync.open();
    const big = draft({ step: 4, maxStep: 4, entities: Array.from({ length: 3000 }, (_, i) => `entity-${i}-${'x'.repeat(30)}`) });
    sync.set(big);
    sync.leave();
    expect(fetchFn).not.toHaveBeenCalled();
    const got = await mk().open();
    expect(got!.draft.step).toBe(4);
    expect(f.draft).toEqual(big);
    expect(sessionStorage.length).toBe(0);
  });
  it('그사이 다른 탭이 저장했으면 덮지 않고 고르게 한다 · 지워졌으면 되살리지 않는다 · 남의 것은 쓰지 않는다', async () => {
    const put = () => sessionStorage.setItem(stashKey('tmod', 'a1'), JSON.stringify({ rev: 2, draft: draft({ step: 4, maxStep: 4 }) }));
    const a = setup(5, draft({ step: 5, maxStep: 5 }));
    put();
    expect((await a.sync.open())!.draft.step).toBe(5);
    expect(a.f.notices).toEqual(['conflict']);
    expect((await a.sync.keepMine())!.draft.step).toBe(4);
    const b = setup();
    put();
    expect(await b.sync.open()).toBeNull();
    expect(b.ops()).toEqual(['GET']);
    expect(sessionStorage.length).toBe(0);
    sessionStorage.setItem(stashKey('tda', 'a1'), JSON.stringify({ rev: 0, draft: draft() }));
    const c = setup();
    expect(await c.sync.open()).toBeNull();
    expect(c.ops()).toEqual(['GET']);
  });
  it('이미 서버에 닿았으면(같은 내용) 다시 저장하지 않는다', async () => {
    const { f, sync, ops } = setup(3, draft({ step: 4, maxStep: 4 }));
    sessionStorage.setItem(stashKey('tmod', 'a1'), JSON.stringify({ rev: 2, draft: draft({ step: 4, maxStep: 4 }) }));
    expect((await sync.open())!.rev).toBe(3);
    expect(ops()).toEqual(['GET']);
    expect(f.notices).toEqual([]);
  });
  const put = (rev: number) => sessionStorage.setItem(stashKey('tmod', 'a1'), JSON.stringify({ rev, draft: draft({ step: 4, maxStep: 4 }) }));
  const stashed = () => JSON.parse(sessionStorage.getItem(stashKey('tmod', 'a1'))!) as { rev: number; draft: TermDraft };
  /** 서버본을 이어서 열어 고친 것처럼 — 자동 저장 · 탭 닫기까지 */
  async function edits(sync: DraftSync) {
    sync.set(draft({ step: 3, maxStep: 3 }));
    sync.flush();
    await sync.finish();
    sync.leave();
    sync.stash();
  }
  it('복구 저장이 일시 실패하면 고를 때까지 임시 초안을 지킨다 — 자동 저장이 서버본으로 덮지 않는다', async () => {
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    const { f, sync, ops } = setup(2);
    put(2);
    f.fail = [undefined, 500];
    expect((await sync.open())!.draft.step).toBe(2);
    expect(f.notices).toEqual(['unsaved']);
    expect(sync.recovering).toBe(true);
    await edits(sync);
    expect(ops()).toEqual(['GET', 'PUT']);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(stashed()).toMatchObject({ rev: 2, draft: { step: 4 } });
    // 저장을 골랐는데 또 실패해도 그대로 지킨다
    f.fail = [undefined, 500];
    expect(await sync.keepMine()).toBeNull();
    await edits(sync);
    expect(f.draft!.step).toBe(2);
    expect(stashed()).toMatchObject({ rev: 2, draft: { step: 4 } });
    expect((await sync.keepMine())!.draft.step).toBe(4);
    expect([sync.recovering, sync.dirty(), sessionStorage.length]).toEqual([false, false, 0]);
    sync.set(draft({ step: 5, maxStep: 5 }));
    await sync.finish();
    expect(f.draft!.step).toBe(5);
  });
  it('복구 저장이 실패한 뒤 서버 것을 고르면 임시 초안을 버린다', async () => {
    const { f, sync } = setup(2);
    put(2);
    f.fail = [undefined, 0];
    await sync.open();
    expect((await sync.takeLatest())!.draft.step).toBe(2);
    expect([sync.recovering, sync.dirty(), sessionStorage.length]).toEqual([false, false, 0]);
  });
  it('서버에 저장한 적이 없어도(판 0) 지키고, 다시 저장하거나 버릴 수 있다', async () => {
    for (const mine of [true, false]) {
      const { f, sync } = setup();
      put(0);
      f.fail = [undefined, 500];
      expect(await sync.open()).toBeNull();
      expect(f.notices).toEqual(['unsaved']);
      expect((await (mine ? sync.keepMine() : sync.takeLatest()))?.draft.step).toBe(mine ? 4 : undefined);
      expect(f.draft?.step).toBe(mine ? 4 : undefined);
      expect([sync.recovering, sync.dirty(), sessionStorage.length, f.notices.length]).toEqual([false, false, 0, 1]);
    }
  });
  it('저장한 분석을 읽지 못해도 · 겹쳤어도(409) 임시 초안을 지킨다', async () => {
    const a = setup(2);
    put(2);
    a.f.fail = [500];
    expect(await a.sync.open()).toBeNull();
    expect(a.f.notices).toEqual(['unsaved']);
    await edits(a.sync);
    expect(stashed()).toMatchObject({ rev: 2, draft: { step: 4 } });
    expect((await a.sync.keepMine())!.draft.step).toBe(4);
    const b = setup(5, draft({ step: 5, maxStep: 5 }));
    put(2);
    await b.sync.open();
    await edits(b.sync);
    expect(b.f.notices).toEqual(['conflict']);
    expect(stashed()).toMatchObject({ rev: 2, draft: { step: 4 } });
  });
  it('임시 초안을 고르기 전에는 화면이 저절로 지우지 않는다 — [새로 분석]은 고른 것으로 본다', async () => {
    const { f, sync, ops } = setup(2);
    put(2);
    f.fail = [undefined, 500];
    await sync.open();
    expect(await sync.drop()).toBe('kept');
    expect(stashed().draft.step).toBe(4);
    expect(await sync.drop(true)).toBe('deleted');
    expect([ops().at(-1), sync.recovering, sessionStorage.length]).toEqual(['DELETE', false, 0]);
    sync.set(draft());
    await sync.finish();
    expect(f.draft).not.toBeNull();
  });
  it('저장하지 못한 것(네트워크)은 남겨 두었다가 다음에', async () => {
    const { f, sync } = setup();
    f.fail = [0, 0];
    sync.set(draft());
    sync.flush();
    await sync.finish();
    expect(sync.dirty()).toBe(true);
    sync.stash();
    expect(sessionStorage.length).toBe(1);
  });
});
