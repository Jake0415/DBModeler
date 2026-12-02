import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESS_REV_CHANNEL, SessRevListener, SessRevTable, decodeSessRev, encodeSessRev,
  type SessRevConn, type SessRevConnect, type SessRevEvent,
} from '../src/common/sess-rev.listener.js';

// T-P1-04 회수 전파 — 수신기 · 메모리 표 · payload (설계 §13.6). DB 없이 가짜 연결로 수명 주기를 본다.
// 실제 PostgreSQL LISTEN/NOTIFY는 통합 시험(test/integration/sess-rev.propagation.test.ts)이 확인한다.

/** 가짜 DB 서버 — 사용자별 rev와 붙어 있는 수신 연결. 끊긴 연결에는 알림이 가지 않는다(실제와 같다) */
class FakeServer {
  revs = new Map<string, number>();
  conns: FakeConn[] = [];
  refuse = false;
  attempts = 0;
  /** 다시 읽기(resync) 응답을 붙잡아 두는 문 */
  resyncGate: Promise<void> | null = null;
  /** 알림 확인(한 명) 응답을 붙잡아 두는 문 — 값은 실행할 때 읽고 응답만 늦는다 */
  confirmGate: Promise<void> | null = null;
  /**
   * true면 실제 pg Client처럼 한 연결의 질의를 보낸 순서대로 처리한다 — 앞 질의의 응답이 와야 다음 질의가 서버에서 실행된다.
   * (기본 false: 확인 질의가 붙잡힌 다시 읽기를 앞질러 답한다 — 실제 연결에는 없는 순서도 견디는지 보는 시험이 쓴다)
   */
  fifo = false;
  /** LISTEN이 걸린 바로 뒤(그 응답이 돌아가기 전)에 한 번 부른다 — LISTEN과 다시 읽기 사이에 커밋된 변경을 흉내 낸다 */
  onListen: (() => void) | null = null;

  connect: SessRevConnect = async () => {
    this.attempts++;
    if (this.refuse) throw new Error('connect ECONNREFUSED');
    const c = new FakeConn(this);
    this.conns.push(c);
    return c;
  };

  /** 커밋된 회수 — rev를 올리고 붙어 있는 연결에만 알린다 */
  revoke(userId: string): number {
    const rev = (this.revs.get(userId) ?? 0) + 1;
    this.revs.set(userId, rev);
    this.notify(SESS_REV_CHANNEL, JSON.stringify({ userId, rev }));
    return rev;
  }
  notify(channel: string, payload: string | undefined) { for (const c of this.conns) c.emit(channel, payload); }
  get live() { return this.conns.filter((c) => !c.closed); }
  get last() { return this.conns[this.conns.length - 1]!; }
}

class FakeConn implements SessRevConn {
  queries: Array<{ text: string; params?: unknown[] }> = [];
  listening = false;
  closed = false;
  /** true면 질의가 영영 돌아오지 않는다(죽은 연결) */
  hang = false;
  /** true면 사용자 한 명 확인 질의가 실패한다 */
  failConfirm = false;
  private notif: Array<(channel: string, payload: string | undefined) => void> = [];
  private closeCbs: Array<(err?: Error) => void> = [];
  constructor(private readonly server: FakeServer) {}

  /** fifo일 때 앞 질의가 끝나기를 기다리는 줄 */
  private tail: Promise<void> = Promise.resolve();

  async query<R = unknown>(text: string, params?: unknown[]): Promise<{ rows: R[] }> {
    if (this.closed) throw new Error('연결이 닫혔습니다');
    this.queries.push({ text, params });
    if (this.hang) return new Promise(() => {});
    if (!this.server.fifo) return this.run<R>(text, params);
    const prev = this.tail;
    let done!: () => void;
    this.tail = new Promise<void>((r) => { done = r; });
    await prev;
    try {
      if (this.closed) throw new Error('연결이 닫혔습니다');
      return await this.run<R>(text, params);
    } finally { done(); }
  }

  /** 서버가 질의 하나를 실행한다 */
  private async run<R>(text: string, params?: unknown[]): Promise<{ rows: R[] }> {
    if (/^LISTEN /i.test(text)) {
      this.listening = true;
      const hook = this.server.onListen;
      this.server.onListen = null;
      hook?.();
      return { rows: [] };
    }
    if (/sess_rev/i.test(text)) {
      const many = Array.isArray(params?.[0]); // 다시 읽기(여러 명) / 알림 확인(한 명)
      if (!many && this.failConfirm) throw new Error('확인 질의 실패');
      const ids = (many ? params![0] : [params![0]]) as string[];
      // 응답은 실행 시점의 값(스냅샷). bigint 열은 pg가 문자열로 준다
      const rows = ids.filter((id) => this.server.revs.has(id)).map((id) => ({ id, rev: String(this.server.revs.get(id)) })) as R[];
      if (many && this.server.resyncGate) await this.server.resyncGate;
      if (!many && this.server.confirmGate) await this.server.confirmGate;
      return { rows };
    }
    return { rows: [] };
  }
  onNotification(cb: (channel: string, payload: string | undefined) => void) { this.notif.push(cb); }
  onClose(cb: (err?: Error) => void) { this.closeCbs.push(cb); }
  async close() { this.closed = true; this.listening = false; }
  emit(channel: string, payload: string | undefined) { if (this.listening && !this.closed) for (const cb of this.notif) cb(channel, payload); }
  /** 서버 · 네트워크가 끊음 */
  drop(err = new Error('server closed the connection unexpectedly')) {
    this.closed = true; this.listening = false;
    for (const cb of this.closeCbs) cb(err);
  }
}

const OPTS = { retryMinMs: 200, retryMaxMs: 1_600, heartbeatMs: 10_000, queryTimeoutMs: 1_000 };

describe('회수 알림 payload', () => {
  it('[ARCH-13.6] 사용자와 rev를 JSON으로 싣고 그대로 읽는다', () => {
    const text = encodeSessRev({ userId: 'kim', rev: 4 });
    expect(JSON.parse(text)).toEqual({ userId: 'kim', rev: 4 });
    expect(decodeSessRev(text)).toEqual({ userId: 'kim', rev: 4 });
  });

  it('[ARCH-13.6] 형식이 맞지 않는 payload는 버린다(null)', () => {
    const bad = [undefined, '', 'revoke:abc', '{', '[]', 'null', '{"userId":"kim"}', '{"rev":3}', '{"userId":"","rev":3}',
      '{"userId":7,"rev":3}', '{"userId":"kim","rev":"3"}', '{"userId":"kim","rev":-1}', '{"userId":"kim","rev":1.5}', '{"userId":"kim","rev":1e400}'];
    for (const p of bad) expect(decodeSessRev(p), String(p)).toBeNull();
  });
});

describe('메모리 표(userId → 최신 rev)', () => {
  it('[ARCH-13.6] 더 큰 rev만 받아들인다 — 뒤로 가지 않는다', () => {
    const t = new SessRevTable();
    expect(t.raise('kim', 3)).toBe(true);
    expect(t.raise('kim', 3)).toBe(false);
    expect(t.raise('kim', 2)).toBe(false);
    expect(t.get('kim')).toBe(3);
    expect(t.raise('kim', 5)).toBe(true);
    expect(t.get('kim')).toBe(5);
    expect(t.get('lee')).toBeUndefined();
  });

  it('[ARCH-13.6] DB에서 다시 읽은 값으로 맞출 때(set)는 낮아질 수도 있다 — raise는 그대로 큰 값만 받는다', () => {
    const t = new SessRevTable();
    t.raise('kim', 9);
    t.set('kim', 3); // 다시 읽은 DB 값이 표보다 작다 = 표가 앞서 있었다
    expect(t.get('kim')).toBe(3);
    expect(t.isRevoked('kim', 3)).toBe(false);
    expect(t.isRevoked('kim', 2)).toBe(true);
    expect(t.raise('kim', 2)).toBe(false);
    expect(t.raise('kim', 4)).toBe(true);
    t.set('lee', 1); // 없던 사용자도 넣는다
    expect(t.get('lee')).toBe(1);
    expect(t.size).toBe(2);
  });

  it('[ARCH-13.6] 거부 판정 — 표의 rev가 세션 rev보다 클 때만 회수로 본다(같음 · 모름 · 표가 뒤처짐은 DB 검사로)', () => {
    const t = new SessRevTable();
    t.raise('kim', 5);
    expect(t.isRevoked('kim', 4)).toBe(true); // 거부: 세션이 만들어진 뒤 회수됨
    expect(t.isRevoked('kim', 0)).toBe(true);
    expect(t.isRevoked('kim', 5)).toBe(false); // 경계: 같으면 회수 아님 — DB 검사가 판정
    expect(t.isRevoked('kim', 6)).toBe(false); // 표가 뒤처짐 — DB 검사가 판정
    expect(t.isRevoked('lee', 0)).toBe(false); // 모르는 사용자 — DB 검사가 판정
  });

  it('[ARCH-13.6] 상한을 넘으면 오래 건드리지 않은 사용자부터 버린다 — 버려진 사용자는 모름(DB 검사)으로 돌아간다', () => {
    const t = new SessRevTable(2);
    t.raise('a', 1); t.raise('b', 1); t.raise('a', 2); t.raise('c', 1);
    expect(t.size).toBe(2);
    expect(t.userIds().sort()).toEqual(['a', 'c']);
    expect(t.isRevoked('b', 0)).toBe(false);
    expect(t.isRevoked('a', 1)).toBe(true);
  });
});

describe('회수 알림 수신기(LISTEN iam_sess_rev)', () => {
  let server: FakeServer;
  let l: SessRevListener;
  /** 알림 처리(확인 질의 포함)가 끝나도록 */
  const flush = () => vi.advanceTimersByTimeAsync(0);
  beforeEach(() => { vi.useFakeTimers(); server = new FakeServer(); l = new SessRevListener(server.connect, OPTS); });
  afterEach(async () => { await l.stop(); vi.useRealTimers(); });

  it('[ARCH-13.6] 시작하면 전용 연결 하나로 LISTEN iam_sess_rev 를 걸고 상태가 listening이 된다', async () => {
    expect(l.status().state).toBe('idle');
    await l.start();
    expect(server.conns).toHaveLength(1);
    expect(server.last.queries[0]!.text).toBe('LISTEN iam_sess_rev');
    expect(l.status()).toMatchObject({ state: 'listening', reconnects: 0, lastError: null });
    await l.start(); // 두 번 불러도 연결은 하나
    expect(server.conns).toHaveLength(1);
  });

  it('[ARCH-13.6] 알림을 받으면 표가 오르고, 그 전에 만든 세션은 DB를 읽지 않고도 회수로 판정한다', async () => {
    await l.start();
    l.observe('kim', 3); // 요청 처리 때 DB에서 읽은 값
    expect(l.isRevoked('kim', 3)).toBe(false);
    server.revs.set('kim', 3);
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 2 })); // 늦게 온 옛 알림 — 표는 큰 쪽(3)을 지킨다
    await flush();
    expect(l.latest('kim')).toBe(3);
    expect(server.revoke('kim')).toBe(4); // 다른 프로세스가 커밋한 회수
    await flush();
    expect(l.latest('kim')).toBe(4);
    expect(l.isRevoked('kim', 3)).toBe(true);
    expect(l.isRevoked('kim', 4)).toBe(false);
    expect(l.isRevoked('lee', 0)).toBe(false);
  });

  it('[ARCH-13.6] 다른 채널 · 깨진 payload는 무시하고 죽지 않는다(버린 수만 센다)', async () => {
    await l.start();
    server.notify('other_channel', JSON.stringify({ userId: 'kim', rev: 9 }));
    server.notify(SESS_REV_CHANNEL, 'revoke:kim');
    server.notify(SESS_REV_CHANNEL, undefined);
    await flush();
    expect(l.latest('kim')).toBeUndefined();
    expect(l.status()).toMatchObject({ state: 'listening', ignored: 2, users: 0 });
    server.revoke('kim');
    await flush();
    expect(l.latest('kim')).toBe(1);
  });

  it('[ARCH-13.6] 지어낸 알림은 멀쩡한 세션을 거부시키지 못한다 — 알림은 신호일 뿐, 표에는 DB에서 확인한 값만 넣는다', async () => {
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 3);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    // NOTIFY는 DB에 붙을 수 있으면 누구나 보낼 수 있다 — 실제 rev는 3인데 999라고 알린다
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 999 }));
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'no-such-user', rev: 5 }));
    await flush();
    expect(server.last.queries.at(-1)!.text).toMatch(/select sess_rev .* from iam\.users where id = \$1/i);
    expect(l.latest('kim')).toBe(3);
    expect(l.isRevoked('kim', 3)).toBe(false);
    expect(l.latest('no-such-user')).toBeUndefined();
    expect(got).toEqual([]);
    expect(l.status().ignored).toBe(2);
    // payload의 rev가 실제보다 작아도 표에는 DB의 값이 들어간다
    server.revs.set('kim', 8);
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 4 }));
    await flush();
    expect(l.latest('kim')).toBe(8);
    expect(got).toEqual([{ userId: 'kim', rev: 8 }]);
  });

  it('[ARCH-13.6] 보던 사용자가 삭제되면(행 없음) 구독자에게 ‘모두 끝남’을 알리고 표에서 잊는다 — 알림으로도, 다시 붙을 때도', async () => {
    await l.start();
    server.revs.set('kim', 3); server.revs.set('lee', 1);
    l.observe('kim', 3); l.observe('lee', 1);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));

    // 1) 알림: 삭제 트랜잭션이 회수(rev 4)를 알리고 행을 지웠다 — 확인 질의에 행이 없다
    server.revs.delete('kim');
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 4 }));
    await flush();
    expect(got).toEqual([{ userId: 'kim', rev: Number.MAX_SAFE_INTEGER, gone: true }]);
    expect(l.latest('kim')).toBeUndefined();
    expect(l.isRevoked('kim', 3)).toBe(false); // 표는 잊는다 — 세션 검사는 DB가(세션 행도 없다)
    expect(l.status().ignored).toBe(0);

    // 2) 끊긴 동안 삭제: 다시 붙어 다시 읽었는데 보던 사용자의 행이 없다
    server.last.drop();
    server.revs.delete('lee');
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(got).toEqual([{ userId: 'kim', rev: Number.MAX_SAFE_INTEGER, gone: true }, { userId: 'lee', rev: Number.MAX_SAFE_INTEGER, gone: true }]);
    expect(l.status().users).toBe(0);
  });

  it('[ARCH-13.6] 확인 질의가 실패하면 알림을 믿지 않는다 — 지어낸 rev가 표 · 구독자에 들어가지 않고, 다시 붙어 DB에서 다시 읽는다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    // 지어낸 알림(실제 rev 3인데 999)과 확인 질의 실패가 겹친다
    server.last.failConfirm = true;
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 999 }));
    await flush();
    expect(l.latest('kim')).toBe(3); // payload의 rev는 표에 들어가지 않는다
    expect(l.isRevoked('kim', 3)).toBe(false); // 멀쩡한 세션은 거부되지 않는다 — 세션 검사는 DB로 간다
    expect(got).toEqual([]);
    // 확인하지 못한 알림은 ‘다시 읽어라’로만 받는다 — 수신 연결을 새로 붙여 추적하던 사용자를 DB에서 다시 읽는다
    expect(l.status().state).toBe('reconnecting');
    expect(l.status().lastError).toContain('확인하지 못했습니다');
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status()).toMatchObject({ state: 'listening', lastError: null });
    expect(server.conns).toHaveLength(2);
    expect(l.latest('kim')).toBe(3); // 다시 붙은 뒤 표 = DB 값
    expect(l.isRevoked('kim', 3)).toBe(false);
    expect(got).toEqual([]);
  });

  it('[ARCH-13.6] 확인 질의가 돌아오지 않아도(시간 초과) 지어낸 알림을 믿지 않는다 — 다시 붙은 뒤 표는 DB 값과 같다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.hang = true; // 확인 질의에 응답이 없다
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 999 }));
    await vi.advanceTimersByTimeAsync(OPTS.queryTimeoutMs);
    expect(l.latest('kim')).toBe(3);
    expect(l.isRevoked('kim', 3)).toBe(false);
    expect(got).toEqual([]);
    expect(l.status().state).toBe('reconnecting'); // 응답 없는 연결은 버리고 다시 붙는다
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(server.conns).toHaveLength(2);
    expect(server.conns[0]!.closed).toBe(true);
    expect(l.latest('kim')).toBe(3);
    expect(got).toEqual([]);
  });

  it('[ARCH-13.6] 확인 질의가 실패한 진짜 회수는 놓치지 않는다 — 알림의 rev를 믿는 대신 다시 붙어 읽은 DB 값으로 반영한다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.failConfirm = true;
    expect(server.revoke('kim')).toBe(4); // 다른 프로세스가 커밋한 진짜 회수 — 확인 질의만 실패한다
    await flush();
    expect(l.latest('kim')).toBe(3); // 확인 전에는 올리지 않는다(그 사이 세션 검사는 DB가 한다 — 통과시키는 창 없음)
    expect(got).toEqual([]);
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4);
    expect(l.isRevoked('kim', 3)).toBe(true);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]);
  });

  it('[ARCH-13.6] 다시 붙으면 표를 DB 값으로 맞춘다 — 표가 DB보다 앞서 있었으면 낮춘다(표는 DB의 사본이지 최댓값이 아니다)', async () => {
    await l.start();
    server.revs.set('kim', 3); server.revs.set('lee', 5);
    l.observe('kim', 999); // 어떤 이유로든 표가 DB보다 앞서 있다(지어낸 값이 들어갔던 경우 · 되돌린 DB)
    l.observe('lee', 5);
    expect(l.isRevoked('kim', 3)).toBe(true); // 이대로면 멀쩡한 세션(rev 3)이 계속 거부된다
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(3); // DB 값으로 되돌아왔다
    expect(l.isRevoked('kim', 3)).toBe(false);
    expect(l.latest('lee')).toBe(5);
    // 낮출 때도 그 DB 값을 구독자에게 알린다(TP104-23) — 표가 앞서 있던 동안에는 진짜 회수 알림을 ‘이미 아는 값’으로 버렸을 수 있다.
    // DB에서 확인한 값을 알리는 것은 언제나 안전하다(그보다 작은 rev의 세션은 DB에서도 끝난 세션). 값이 그대로인 lee는 알리지 않는다
    expect(got).toEqual([{ userId: 'kim', rev: 3 }]);
  });

  it('[ARCH-13.6] 구독자는 표가 오를 때마다 한 번 통지받고, 해지하면 더 받지 않는다 — 구독자 오류가 수신을 막지 않는다', async () => {
    await l.start();
    const got: SessRevEvent[] = [];
    l.subscribe(() => { throw new Error('구독자 오류'); });
    const off = l.subscribe((e) => got.push(e));
    server.revoke('kim');
    await flush();
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 1 })); // 같은 rev 다시 — 오르지 않음
    await flush();
    server.revoke('kim');
    await flush();
    expect(got).toEqual([{ userId: 'kim', rev: 1 }, { userId: 'kim', rev: 2 }]);
    off();
    server.revoke('kim');
    await flush();
    expect(got).toHaveLength(2);
    expect(l.latest('kim')).toBe(3);
  });

  it('[ARCH-13.6] 끊긴 동안 놓친 회수를 유효로 답하지 않는다 — 다시 붙기 전에는 모름(DB 검사), 붙으면 LISTEN 뒤 DB에서 다시 읽어 메운다', async () => {
    await l.start();
    l.observe('kim', 3); l.observe('lee', 1);
    server.revs.set('kim', 3); server.revs.set('lee', 1);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));

    server.last.drop();
    await vi.advanceTimersByTimeAsync(0);
    expect(l.status()).toMatchObject({ state: 'reconnecting', reconnects: 1 });
    expect(l.status().lastError).toContain('server closed the connection');

    // 끊긴 동안 다른 프로세스가 kim을 회수 — 알림은 이 프로세스에 오지 않는다
    expect(server.revoke('kim')).toBe(4);
    expect(l.latest('kim')).toBe(3);
    expect(l.isRevoked('kim', 3)).toBe(false); // ‘회수 아님’이 아니라 ‘모름’ — 세션 검사는 DB로 간다(통과시키는 창 없음)

    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status()).toMatchObject({ state: 'listening', reconnects: 1, lastError: null });
    expect(server.conns).toHaveLength(2);
    // 순서: LISTEN 먼저, 그다음 추적하던 사용자의 rev 다시 읽기(그 사이 커밋은 알림으로 온다 — 빈틈 없음)
    const q = server.last.queries;
    expect(q[0]!.text).toBe('LISTEN iam_sess_rev');
    expect(q[1]!.text).toMatch(/select .*sess_rev.* from iam\.users/i);
    expect([...(q[1]!.params![0] as string[])].sort()).toEqual(['kim', 'lee']);
    expect(l.isRevoked('kim', 3)).toBe(true);
    expect(l.isRevoked('lee', 1)).toBe(false);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]);
  });

  it('[ARCH-13.6] 다시 읽는 도중에 온 알림과 다시 읽은 값 가운데 큰 쪽이 남는다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 다시 붙음 — LISTEN 끝, 다시 읽기는 문 앞에서 대기
    expect(server.last.listening).toBe(true);
    expect(l.status().state).toBe('reconnecting'); // 다시 읽기가 끝나야 listening
    // 다시 읽기(스냅샷 rev 3)가 돌아오기 전에 더 새 회수가 커밋되어 알림이 먼저 반영된다
    server.revs.set('kim', 6);
    expect(server.revoke('kim')).toBe(7);
    await flush();
    expect(l.latest('kim')).toBe(7);
    open(); // 이제 오래된 다시 읽기 결과(3)가 도착한다
    await flush();
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(7);
  });

  it('[ARCH-13.6] 다시 읽는 도중 요청 경로가 읽은 더 새 값(observe)은 지키고, 그 사이 건드리지 않은 사용자만 DB 값으로 맞춘다', async () => {
    await l.start();
    server.revs.set('kim', 3); server.revs.set('lee', 2);
    l.observe('kim', 3);
    l.observe('lee', 9); // lee는 표가 DB보다 앞서 있다
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 다시 읽기(kim 3 · lee 2 스냅샷)는 문 앞에서 대기
    l.observe('kim', 4); // 그 사이 요청 경로가 DB에서 kim의 새 rev를 읽었다 — 다시 읽기보다 새 값
    open();
    await flush();
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4); // 큰 쪽이 남는다
    expect(l.latest('lee')).toBe(2); // 건드리지 않은 사용자는 DB 값으로
  });

  it('[ARCH-13.6] 옛 연결에서 늦게 돌아온 다시 읽기 결과로 표를 덮어쓰지 않는다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 2번째 연결: LISTEN 끝, 다시 읽기(kim 3 스냅샷)는 문 앞에서 대기
    const second = server.last;
    expect(second.listening).toBe(true);
    server.revs.set('kim', 5); // 그 사이 회수가 커밋됐다(2번째 연결이 곧 끊겨 알림은 오지 않는다)
    second.drop(); // 다시 읽기 응답이 오기 전에 2번째 연결도 끊긴다
    server.resyncGate = null; // 3번째 연결의 다시 읽기는 바로 돌아온다
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs * 2);
    expect(server.conns).toHaveLength(3);
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(5);
    open(); // 2번째 연결의 오래된 결과(kim 3)가 이제야 돌아온다
    await flush();
    expect(l.latest('kim')).toBe(5); // 버린다 — 표는 지금 연결이 읽은 값
    expect(l.isRevoked('kim', 3)).toBe(true);
  });

  // ── TP104-23: 다시 붙은 직후의 표 값은 옛 연결 때 것이다 — DB로 다시 확인하기 전에는 알림과 비교하지 않는다 ──
  // 아래 시험 가운데 fifo를 켠 것은 실제 연결처럼 질의를 차례로 처리한다: 다시 읽는 중에 나간 확인 질의의 응답은 스냅샷보다 뒤에 온다.

  it('[ARCH-13.6] (TP104-23) 표가 DB보다 앞선 채 다시 붙어, 다시 읽은 스냅샷을 적용하기 직전에 온 진짜 회수 알림을 버리지 않는다 — 스냅샷 뒤에 DB에서 다시 확인해 표 = 4 · 구독자 통지 1', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9); // 표가 DB보다 앞서 있다(백업 복원 · 장애 조치로 되돌아간 DB)
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 다시 붙음 — LISTEN 끝, 다시 읽기(스냅샷 kim 3)의 응답은 아직 오지 않았다
    expect(server.last.listening).toBe(true);
    expect(server.revoke('kim')).toBe(4); // 그 사이 진짜 회수가 커밋되어 알림이 스냅샷 응답보다 먼저 도착한다
    await flush();
    expect(got).toEqual([]); // 아직 확인 전 — 확인 질의는 스냅샷 응답 뒤에야 실행된다
    open(); // 스냅샷(kim 3) 도착 → 그 뒤 확인 질의(kim 4)
    await flush();
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4); // 옛 값 9도, 스냅샷의 3도 아니다
    expect(l.isRevoked('kim', 3)).toBe(true);
    expect(l.isRevoked('kim', 4)).toBe(false);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]); // 구독자는 그 회수를 한 번 통지받는다
  });

  it('[ARCH-13.6] (TP104-23) 다시 읽은 스냅샷이 그 회수를 이미 담고 있어도(표가 앞서 있어 값이 낮아지는 경우) 구독자는 통지받는다 — 표 = 4 · 구독자 통지 1', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    server.onListen = () => { server.revs.set('kim', 4); }; // LISTEN 뒤 · 스냅샷을 읽기 전에 회수가 커밋됐다(알림은 조금 뒤에 온다)
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 스냅샷은 kim 4를 읽었고 응답은 아직 오지 않았다
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 4 })); // 그 회수의 알림이 스냅샷 응답보다 먼저 도착
    await flush();
    open();
    await flush();
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]); // 표가 9 → 4로 낮아진 것이지만 진짜 회수다
  });

  it('[ARCH-13.6] (TP104-23) LISTEN 직후 · 다시 읽기를 보내기 전에 온 회수 알림도 옛 표 값과 비교해 버리지 않는다', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    server.onListen = () => { server.revoke('kim'); }; // LISTEN이 걸린 바로 뒤에 회수(rev 4)가 커밋된다 — 알림이 다시 읽기보다 먼저 온다
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    const q = server.last.queries;
    expect(q[0]!.text).toBe('LISTEN iam_sess_rev');
    expect(q[1]!.params).toEqual(['kim']); // 확인 질의(한 명)가 다시 읽기(여러 명)보다 먼저 나갔다
    expect(Array.isArray(q[2]!.params![0])).toBe(true);
    expect(l.latest('kim')).toBe(4);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]);
  });

  it('[ARCH-13.6] (TP104-23) 다시 읽기가 끝난 뒤에도, 다시 확인이 끝나지 않은 사용자에게 온 다음 회수 알림은 옛 표 값과 비교하지 않는다', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    let answer!: () => void;
    server.confirmGate = new Promise<void>((r) => { answer = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(server.revoke('kim')).toBe(4); // 다시 읽는 중에 온 회수 — 확인 질의가 줄을 선다
    await flush();
    open(); // 스냅샷 적용 — kim은 뒤따르는 확인 질의에 맡긴다
    await flush();
    expect(l.status().state).toBe('listening');
    expect(server.revoke('kim')).toBe(5); // 확인 질의(kim 4를 읽음)의 응답이 오기 전에 또 회수된다
    await flush();
    answer();
    await flush();
    expect(l.latest('kim')).toBe(5); // 두 번째 회수도 표에 들어온다
    expect(got.at(-1)).toEqual({ userId: 'kim', rev: 5 }); // 구독자도 안다
    for (const e of got) expect([4, 5]).toContain(e.rev); // 알린 값은 모두 DB에서 확인한 값
  });

  it('[ARCH-13.6] (TP104-23) 다시 읽는 중에 온 회수 알림의 확인 질의가 실패해도 놓치지 않는다 — 다시 붙어 읽은 DB 값으로 표를 맞추고 구독자에게 알린다', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs); // 2번째 연결 — 다시 읽기(스냅샷 kim 3)는 문 앞에서 대기
    server.last.failConfirm = true; // 이 연결의 확인 질의는 실패한다
    expect(server.revoke('kim')).toBe(4);
    await flush();
    server.resyncGate = null; // 3번째 연결의 다시 읽기는 바로 돌아온다
    open();
    await flush();
    expect(l.status().state).toBe('reconnecting'); // 확인하지 못했다 — 다시 붙는다
    expect(got).toEqual([]);
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(server.conns).toHaveLength(3);
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]);
  });

  it('[ARCH-13.6] (TP104-23) 끊긴 동안의 회수도 표가 앞서 있었다면 낮추면서 알린다 — 표 9 · DB 3 → 회수 4 · 다시 붙으면 표 = 4 · 구독자 통지 1', async () => {
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 9);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    await flush();
    expect(server.revoke('kim')).toBe(4); // 끊긴 동안의 진짜 회수 — 알림은 이 프로세스에 오지 않는다
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(l.latest('kim')).toBe(4);
    expect(got).toEqual([{ userId: 'kim', rev: 4 }]);
  });

  it('[ARCH-13.6] (TP104-23) 다시 읽는 중에 알림이 온 사용자가 그 사이 삭제됐으면 ‘모두 끝남’을 한 번 알리고, 그 알림을 버린 것으로 세지 않는다', async () => {
    server.fifo = true;
    await l.start();
    server.revs.set('kim', 3);
    l.observe('kim', 3);
    const got: SessRevEvent[] = [];
    l.subscribe((e) => got.push(e));
    server.last.drop();
    let open!: () => void;
    server.resyncGate = new Promise<void>((r) => { open = r; });
    server.onListen = () => { server.revs.delete('kim'); }; // LISTEN 뒤 · 스냅샷을 읽기 전에 삭제가 커밋됐다(회수 알림은 조금 뒤에 온다)
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 4 }));
    await flush();
    open();
    await flush();
    expect(l.status().state).toBe('listening');
    expect(got).toEqual([{ userId: 'kim', rev: Number.MAX_SAFE_INTEGER, gone: true }]);
    expect(l.latest('kim')).toBeUndefined();
    expect(l.status().ignored).toBe(0);
  });

  it('[ARCH-13.6] 다시 붙기가 계속 실패하면 간격을 두 배씩(상한까지) 늘리며 시도하고, 되면 listening으로 돌아온다', async () => {
    await l.start();
    server.refuse = true;
    server.last.drop();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.attempts).toBe(1);
    await vi.advanceTimersByTimeAsync(200); // 200ms 뒤 1번째
    expect(server.attempts).toBe(2);
    expect(l.status()).toMatchObject({ state: 'reconnecting', reconnects: 2, lastError: 'connect ECONNREFUSED' });
    await vi.advanceTimersByTimeAsync(399);
    expect(server.attempts).toBe(2);
    await vi.advanceTimersByTimeAsync(1); // 400ms 뒤 2번째
    expect(server.attempts).toBe(3);
    await vi.advanceTimersByTimeAsync(800); // 800ms 뒤 3번째
    expect(server.attempts).toBe(4);
    await vi.advanceTimersByTimeAsync(1_600); // 1600ms(상한)
    expect(server.attempts).toBe(5);
    await vi.advanceTimersByTimeAsync(1_600); // 상한에서 더 늘지 않는다
    expect(server.attempts).toBe(6);
    server.refuse = false;
    await vi.advanceTimersByTimeAsync(1_600);
    expect(l.status()).toMatchObject({ state: 'listening', lastError: null });
    expect(server.live).toHaveLength(1);
  });

  it('[ARCH-13.6] 처음 연결에 실패해도 시작은 끝나고(프로세스를 막지 않음) 뒤에서 다시 시도한다', async () => {
    server.refuse = true;
    await l.start();
    expect(l.status()).toMatchObject({ state: 'reconnecting', reconnects: 1, lastError: 'connect ECONNREFUSED' });
    expect(l.isRevoked('kim', 0)).toBe(false);
    server.refuse = false;
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
  });

  it('[ARCH-13.6] 하트비트 질의가 돌아오지 않으면 죽은 연결로 보고 닫은 뒤 다시 붙는다', async () => {
    await l.start();
    const first = server.last;
    await vi.advanceTimersByTimeAsync(OPTS.heartbeatMs);
    expect(first.queries.at(-1)!.text).toBe('SELECT 1'); // 살아 있으면 그대로
    expect(l.status().state).toBe('listening');
    first.hang = true;
    await vi.advanceTimersByTimeAsync(OPTS.heartbeatMs + OPTS.queryTimeoutMs);
    expect(first.closed).toBe(true);
    expect(l.status().state).toBe('reconnecting');
    expect(l.status().lastError).toContain('응답 없음');
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l.status().state).toBe('listening');
    expect(server.conns).toHaveLength(2);
  });

  it('[ARCH-13.6] LISTEN이 실패한 연결은 닫고 다시 시도한다(반쯤 붙은 연결을 남기지 않는다)', async () => {
    const real = server.connect;
    let failListen = true;
    const l2 = new SessRevListener(async () => {
      const c = (await real()) as FakeConn;
      if (failListen) c.query = async () => { throw new Error('permission denied'); };
      return c;
    }, OPTS);
    await l2.start();
    expect(l2.status()).toMatchObject({ state: 'reconnecting', lastError: 'permission denied' });
    expect(server.conns[0]!.closed).toBe(true);
    failListen = false;
    await vi.advanceTimersByTimeAsync(OPTS.retryMinMs);
    expect(l2.status().state).toBe('listening');
    await l2.stop();
  });

  it('[ARCH-13.6] 멈춘 뒤에 끝난 확인 질의(시간 초과 · 늦은 응답)는 표를 바꾸지도, 다시 붙게 하지도 않는다', async () => {
    await l.start();
    l.observe('kim', 3);
    server.revs.set('kim', 3);
    server.last.hang = true;
    server.notify(SESS_REV_CHANNEL, JSON.stringify({ userId: 'kim', rev: 999 })); // 확인 질의가 대기 중일 때
    await flush();
    await l.stop(); // 앱이 내려간다
    await vi.advanceTimersByTimeAsync(OPTS.queryTimeoutMs + OPTS.retryMaxMs); // 그 뒤에 확인 질의의 응답 상한이 지난다
    expect(l.status().state).toBe('stopped');
    expect(server.conns).toHaveLength(1);
    expect(l.latest('kim')).toBe(3);
  });

  it('[ARCH-13.6] 멈추면 연결을 닫고 다시 붙지 않는다 — 표는 남아 거부 판정은 계속 된다', async () => {
    await l.start();
    server.revoke('kim');
    await flush();
    await l.stop();
    expect(l.status().state).toBe('stopped');
    expect(server.last.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.conns).toHaveLength(1);
    expect(l.isRevoked('kim', 0)).toBe(true);
  });
});
