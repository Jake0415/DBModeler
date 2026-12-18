import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SSE_DICT_ID, SSE_LIMITS } from '@neodb/domain';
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

  // ---- 수정 1: 재전송 중 로그아웃 · 두 탭 · 줄 상한
  const DEAD = { reason: 'SESSION_REVOKED' };
  const hold = (m: typeof notify.one, v: unknown) => { let release!: () => void; m.mockImplementationOnce(() => new Promise((r) => { release = () => r(v); })); return () => release(); };
  const tell = (id: string) => signal('neodb_notify', JSON.stringify({ userId: 'u', id }));
  const ev = (o: object) => signal('neodb_events', JSON.stringify(o));

  it('[TP3702-01] 다시 보내기를 읽는 동안 로그아웃하면 알림 본문도 ready도 나가지 않는다', async () => {
    const go = hold(notify.replay, { unread: 1, items: [item('5')], more: false });
    const s = open('u', { last: '4' }); await tick();
    sessions.peek.mockResolvedValue(DEAD);
    ev({ t: 'session', userId: 'u' }); await tick();
    go(); await tick();
    expect([s.names(), s.ended]).toEqual([['bye'], true]);
    expect(s.text).not.toContain('"id":"5"');
  });

  it('[TP3702-01] 알림 한 건을 읽는 동안 로그아웃해도 본문이 나가지 않는다', async () => {
    const s = open(); await tick();
    const go = hold(notify.one, { item: item('9'), unread: 1 });
    tell('9'); await tick();
    sessions.peek.mockResolvedValue(DEAD);
    ev({ t: 'session', userId: 'u' }); await tick();
    go(); await tick();
    expect(s.names()).toEqual(['ready', 'bye']);
  });

  it('[TP3702-02] 앞 일을 기다리는 동안 붙은 새 탭 — ready가 먼저고 같은 알림은 한 번만', async () => {
    const a = open(); await tick();
    const go = hold(notify.one, { item: item('9'), unread: 1 });
    tell('9'); await tick();
    notify.replay.mockResolvedValueOnce({ unread: 1, items: [item('9')], more: false });
    const b = open('u', { last: '8' }); await tick();
    go(); await tick();
    expect(a.names()).toEqual(['ready', 'notification']);
    expect(b.names()).toEqual(['ready', 'notification']);
    tell('10'); await tick();
    expect(b.names()).toEqual(['ready', 'notification', 'notification']);
  });

  it('[TP3702-02] 새 탭이 ready 전에 건너뛴 changed는 ready(resync)로 알린다', async () => {
    open(); await tick();
    const go = hold(notify.one, { item: item('9'), unread: 1 });
    tell('9'); await tick();
    ev({ t: 'changed', what: 'work', id: 'A' }); await tick(1_000);
    const b = open(); await tick();
    go(); await tick();
    expect(b.names()).toEqual(['ready']);
    expect(b.text).toContain('"resync":true');
  });

  it('[TP3702-R1-01] 새 탭이 ready 전에 건너뛴 읽음 · 알림도 ready(resync)로 알린다', async () => {
    for (const skipped of [() => ev({ t: 'read', userId: 'u' }), () => tell('11')]) {
      const a = open(); await tick();
      const go = hold(notify.one, null); // 처리 중인 알림은 볼 것이 없다 — 뒤의 신호만 본다
      tell('9'); await tick();
      skipped();
      const b = open(); await tick();
      go(); await tick();
      expect(b.names()).toEqual(['ready']);
      expect(b.text).toContain('"resync":true');
      a.hangUp(); b.hangUp();
    }
  });

  it('[TP3702-R1-02] 밀린 신호를 버린 다시 맞추기가 인사를 기다리는 새 탭을 건너뛰면 그 탭의 첫 ready가 resync다', async () => {
    const a = open(); await tick();
    const go = hold(notify.one, null); // 처리 중인 알림은 볼 것이 없다 — 다시 맞추기 갈래만 본다
    tell('1'); await tick();
    for (let i = 100; i < 400; i++) tell(String(i));
    const b = open(); await tick();
    go(); await tick();
    expect(a.names()).toEqual(['ready', 'ready']);
    expect(b.names()).toEqual(['ready']);
    expect(b.text).toContain('"resync":true');
  });

  it('[TP3702-03] 기다리는 같은 신호는 합치고, 너무 많이 밀리면 버리고 ready(resync) 한 번으로 바꾼다', async () => {
    const s = open(); await tick();
    let go = hold(notify.one, { item: item('1'), unread: 1 });
    tell('1'); await tick();
    for (let i = 0; i < 20; i++) { ev({ t: 'read', userId: 'u' }); tell('2'); }
    go(); await tick();
    expect([notify.unread.mock.calls.length, notify.one.mock.calls.length]).toEqual([1, 2]);

    go = hold(notify.one, { item: item('3'), unread: 1 });
    tell('3'); await tick();
    const before = s.names().length;
    for (let i = 100; i < 400; i++) tell(String(i));
    go(); await tick();
    expect(notify.one).toHaveBeenCalledTimes(3);
    expect(s.names().slice(before)).toEqual(['notification', 'ready']);
    expect(s.text).toContain('"resync":true');
    tell('500'); await tick();
    expect(s.names().at(-1)).toBe('notification');
  });

  it('[TP3702-03] 마지막 연결이 닫히면 남은 일을 버린다', async () => {
    const s = open(); await tick();
    const go = hold(notify.one, { item: item('1'), unread: 1 });
    tell('1'); await tick();
    for (const id of ['2', '3', '4']) tell(id);
    s.hangUp();
    go(); await tick();
    expect(notify.one).toHaveBeenCalledTimes(1);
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
    // [F-1159] 사전 바뀜은 고정 id만 — 항목 id를 실어 보내는 신호는 모양이 틀린 것으로 버린다(내용 없이 종류만)
    expect(decodeEventsSignal(`{"t":"changed","what":"dict","id":"${SSE_DICT_ID}"}`)).toEqual({ t: 'changed', what: 'dict', id: SSE_DICT_ID });
    for (const bad of ['{"t":"changed","what":"dict","id":"T-00001"}', '{"t":"changed","what":"dict"}']) expect(decodeEventsSignal(bad), bad).toBeNull();
    for (const bad of ['', 'null', '[]', '{"t":"changed","what":"x","id":"1"}', '{"t":"changed","what":"work","id":""}', '{"t":"read"}', '{"t":"session","userId":7}']) expect(decodeEventsSignal(bad), bad).toBeNull();
  });
});
