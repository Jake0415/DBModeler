import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SSE_LIMITS } from '@neodb/domain';
import { EventsHub, type SseSink } from '../../src/notify/events.hub.js';
import { decodeEventsSignal } from '../../src/notify/signal.js';

/*
 * T-P3-702 — SSE 연결 모음의 실패 갈래(DB 오류 · 느린 연결 · 회수 순서). 실제 DB · HTTP 동작은 integration/events.test.ts.
 * 시험 대상은 EventsHub 자체이고, DB를 읽는 두 서비스와 LISTEN 연결만 가짜다.
 */
class Sink implements SseSink {
  text = '';
  ended = false;
  destroyed = false;
  writableLength = 0;
  private cbs: Array<() => void> = [];
  write(s: string) { this.text += s; return true; }
  end() { this.ended = true; }
  destroy() { this.destroyed = true; }
  on(ev: 'close' | 'error', cb: () => void) { if (ev === 'close') this.cbs.push(cb); }
  hangUp() { for (const c of this.cbs) c(); }
  names() { return [...this.text.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]); }
}

const item = (id: string) => ({ id, kind: 'sys', title: 't', body: '', href: '/', at: '2026-12-11T00:00:00.000Z', readAt: null });

describe('[ARCH-13.6] EventsHub — 실패 갈래', () => {
  let revCb: (e: { userId: string; rev: number; gone?: true }) => void;
  let signal: (ch: string, payload: string) => void;
  const notify = { replay: vi.fn(), one: vi.fn(), unread: vi.fn(), whoSees: vi.fn() };
  const sessions = { peek: vi.fn() };
  const closed = vi.fn(async () => {});
  let hub: EventsHub;
  const open = (userId = 'u', o: { rev?: number; last?: string } = {}) => { const out = new Sink(); hub.open({ userId, sessionId: 's', rev: o.rev ?? 1, lastEventId: o.last ?? null, out }); return out; };
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(async () => {
    vi.useFakeTimers();
    notify.replay.mockReset().mockResolvedValue({ unread: 0, items: [], more: false });
    notify.one.mockReset().mockImplementation(async (_u: string, id: string) => ({ item: item(id), unread: 1 }));
    notify.unread.mockReset().mockResolvedValue(0);
    notify.whoSees.mockReset().mockImplementation(async (_w: string, _i: string, us: string[]) => us);
    sessions.peek.mockReset().mockResolvedValue({ expiresAt: 1, lastSeen: 1 });
    hub = new EventsHub(notify as never, sessions as never, { subscribe: (cb: never) => { revCb = cb; return () => {}; } } as never,
      async () => ({ query: async () => ({ rows: [] }), onNotification: (cb: never) => { signal = cb; }, onClose: () => {}, close: closed }) as never);
    hub.onModuleInit();
    await tick();
  });
  afterEach(async () => { await hub.onModuleDestroy(); vi.useRealTimers(); });

  it('처리 중 DB 오류 — 연결을 끊지 않고(EventSource는 500을 만나면 다시 붙지 않는다) 5초 뒤 ready(resync)로 다시 맞춘다', async () => {
    const s = open(); await tick();
    expect(s.names()).toEqual(['ready']);
    notify.one.mockRejectedValueOnce(new Error('DB 끊김'));
    signal('neodb_notify', JSON.stringify({ userId: 'u', id: '7' }));
    await tick();
    expect([s.ended, s.names()]).toEqual([false, ['ready']]);
    notify.replay.mockRejectedValueOnce(new Error('아직'));
    await tick(5_000);
    expect(s.names()).toEqual(['ready']);
    await tick(5_000);
    expect(s.names()).toEqual(['ready', 'ready']);
    expect(s.text).toContain('"resync":true');
    expect(hub.stats().timers).toBe(2);
  });

  it('세션을 확인하지 못하면(DB 오류) 아무것도 보내지 않는다', async () => {
    const s = open(); await tick();
    sessions.peek.mockRejectedValue(new Error('DB 끊김'));
    signal('neodb_notify', JSON.stringify({ userId: 'u', id: '7' }));
    await tick(20_000);
    expect(s.names()).toEqual(['ready']);
  });

  it('changed를 받을 사람을 못 읽어도 다시 맞춘다', async () => {
    const s = open(); await tick();
    notify.whoSees.mockRejectedValueOnce(new Error('DB 끊김'));
    signal('neodb_events', JSON.stringify({ t: 'changed', what: 'work', id: 'A' }));
    await tick(6_500);
    expect(s.names()).toEqual(['ready', 'ready']);
  });

  it('화면이 끊으면 다시 맞추기 예약도 남지 않는다', async () => {
    const s = open(); await tick();
    notify.one.mockRejectedValueOnce(new Error('DB 끊김'));
    signal('neodb_notify', JSON.stringify({ userId: 'u', id: '7' }));
    await tick();
    s.hangUp();
    expect(hub.stats()).toMatchObject({ connections: 0, timers: 0 });
  });

  it('읽지 않아 글이 1MB 쌓인 연결은 끊는다', async () => {
    const s = open(); await tick();
    s.writableLength = 2 << 20;
    hub.beat();
    expect([s.destroyed, hub.stats().connections]).toEqual([true, 0]);
  });

  it('하트비트는 25초 · 세션 확인은 60초마다, DB 확인은 세션 확인 때만', async () => {
    const s = open(); await tick();
    const n = sessions.peek.mock.calls.length;
    await tick(SSE_LIMITS.heartbeatSec * 1000);
    expect([s.text.endsWith(': hb\n\n'), sessions.peek.mock.calls.length - n]).toEqual([true, 0]);
    await tick((SSE_LIMITS.sessionCheckSec - SSE_LIMITS.heartbeatSec) * 1000);
    expect(sessions.peek.mock.calls.length - n).toBe(1);
  });

  it('회수 — 그 rev보다 옛 세션만 끊고, 처리 중이던 알림도 bye 뒤에는 쓰지 않는다', async () => {
    const old = open('u', { rev: 1 }), now = open('u', { rev: 2 }); await tick();
    let release!: () => void;
    notify.one.mockImplementationOnce(() => new Promise((r) => { release = () => r({ item: item('9'), unread: 1 }); }));
    signal('neodb_notify', JSON.stringify({ userId: 'u', id: '9' }));
    await tick();
    revCb({ userId: 'u', rev: 2 });
    release(); await tick();
    expect(old.names()).toEqual(['ready', 'bye']);
    expect(old.ended).toBe(true);
    expect(now.names()).toEqual(['ready', 'notification']);
    revCb({ userId: 'u', rev: 2, gone: true });
    expect(now.names().at(-1)).toBe('bye');
  });

  it('다시 보낸 알림의 신호가 뒤따라와도 두 번 보내지 않는다', async () => {
    notify.replay.mockResolvedValueOnce({ unread: 1, items: [item('5')], more: false });
    const s = open('u', { last: '4' });
    signal('neodb_notify', JSON.stringify({ userId: 'u', id: '5' }));
    await tick();
    expect(s.names()).toEqual(['ready', 'notification']);
  });

  it('내리는 중에 붙으면 바로 SHUTDOWN — 장부에 남기지 않는다', async () => {
    await hub.onModuleDestroy();
    const s = open();
    expect([s.names(), s.ended, hub.stats().connections]).toEqual([['bye'], true, 0]);
    expect(closed).toHaveBeenCalled();
  });
});

describe('신호 해석 — 채널에는 누구나 쓸 수 있다', () => {
  it('모양이 맞는 것만', () => {
    expect(decodeEventsSignal('{"t":"changed","what":"approvals","id":"REQ-1"}')).toEqual({ t: 'changed', what: 'approvals', id: 'REQ-1' });
    expect(decodeEventsSignal('{"t":"read","userId":"u","x":1}')).toEqual({ t: 'read', userId: 'u' });
    for (const bad of ['', 'null', '[]', '{"t":"changed","what":"x","id":"1"}', '{"t":"changed","what":"work","id":""}', '{"t":"read"}', '{"t":"session","userId":7}']) expect(decodeEventsSignal(bad), bad).toBeNull();
  });
});
