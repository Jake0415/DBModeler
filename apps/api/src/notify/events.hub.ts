import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { MODEL_VERSION_STATE_CHANNEL, NOTIFY_CHANNEL, SSE_BYE, SSE_LIMITS, decodeModelVersionStateNotice, decodeNotifySignal, type SseByeCode, type SseEvent } from '@neodb/domain';
import { SessionService, type PeekState } from '../auth/session.service.js';
import { SessRevListener, type SessRevConnect } from '../common/sess-rev.listener.js';
import { NotifyService } from './notify.service.js';
import { EVENTS_CHANNEL, EVENTS_CONNECT, decodeEventsSignal, type ChangedWhat } from './signal.js';

/** 응답 하나 — 실제는 Node ServerResponse */
export interface SseSink {
  write(chunk: string): boolean;
  end(): unknown;
  destroy(): unknown;
  readonly writableLength: number;
  on(event: 'close' | 'error', cb: () => void): unknown;
}

interface Conn {
  userId: string;
  sessionId: string;
  rev: number;
  out: SseSink;
  /** 마지막으로 확인한 세션 시각 — 세션 행이 사라졌을 때 만료로 지워졌는지 로그아웃인지 가린다 */
  peek: PeekState | null;
  /** 다시 보내기로 이미 보낸 알림 — 같은 알림의 신호가 뒤따라와도 두 번 보내지 않는다 */
  sent: Set<string>;
  closed: boolean;
}

/** 안 읽고 쌓인 글이 이만큼이면 느린 연결로 보고 끊는다(다시 붙어 목록을 읽는다) */
const MAX_BUFFER = 1 << 20;
const CHANGED_MS = 1000;
const RESYNC_MS = 5_000;
const LISTEN_PING_MS = 15_000;
const LISTEN_TIMEOUT_MS = 5_000;
const RETRY_MIN_MS = 200;
const RETRY_MAX_MS = 5_000;

const frame = (event: SseEvent, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * SSE 연결 모음(T-P3-702, 설계 §6 · §13.6) — 프로세스마다 하나. 계약 = 조각 eventsSubscribe · x-sse.
 *
 * 전파: 커밋된 pg_notify → 이 프로세스의 LISTEN 연결 하나 → 그 사람의 연결. 신호의 내용은 믿지 않고 DB에서 다시 읽고 열람을 다시 판정한다.
 * 세션: 보내기 직전마다 · 60초마다 세션을 읽기만 한다(peek — 유휴 시각을 늘리지 않는다). 회수 신호(SessRevListener)는 바로 끊는다.
 * 순서: 한 사람의 일은 한 줄로 세운다(chains) — 붙을 때의 다시 보내기와 새 알림이 섞이지 않는다. bye 뒤에는 아무것도 쓰지 않는다(closed).
 * 실패: 처리 중 DB 오류면 아무것도 보내지 않고 연결은 둔 채 5초 뒤 ready(resync)로 다시 맞춘다 — 조용히 잃지 않는다.
 *   끊지 않는 이유: 브라우저가 바로 다시 붙다가 500을 받으면 EventSource는 다시 붙기를 그만둔다.
 */
@Injectable()
export class EventsHub implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Events');
  /** 사용자 → 연결(붙은 순서) */
  private readonly conns = new Map<string, Set<Conn>>();
  private readonly chains = new Map<string, Promise<void>>();
  private readonly changed = new Map<string, NodeJS.Timeout>();
  /** 다시 맞추기 예약 — 사용자마다 하나 */
  private readonly resyncs = new Map<string, NodeJS.Timeout>();
  private timers: NodeJS.Timeout[] = [];
  private unsubscribe: (() => void) | null = null;
  private stopping = false;
  private listening = false;
  private running: Promise<void> | null = null;
  private wake: (() => void) | null = null;

  constructor(
    private readonly notify: NotifyService,
    private readonly sessions: SessionService,
    @Inject(SessRevListener) private readonly revs: Pick<SessRevListener, 'subscribe'>,
    @Inject(EVENTS_CONNECT) private readonly connect: SessRevConnect,
  ) {}

  onModuleInit() {
    this.unsubscribe = this.revs.subscribe((e) => {
      for (const c of this.of(e.userId)) if (e.gone || c.rev < e.rev) this.bye(c, 'SESSION_REVOKED');
    });
    this.running = this.listen();
  }

  /** 앱을 닫기 전에(HTTP 서버가 열린 응답을 기다리느라 멈추지 않게) 모두 보내고 끊는다 */
  async onModuleDestroy() {
    this.stopping = true;
    this.unsubscribe?.();
    for (const t of this.changed.values()) clearTimeout(t);
    this.changed.clear();
    for (const c of this.all()) this.bye(c, 'SHUTDOWN');
    this.wake?.();
    await this.running;
    await Promise.allSettled([...this.chains.values()]);
  }

  stats() {
    return { connections: this.all().length, users: this.conns.size, timers: this.timers.length + this.resyncs.size, listening: this.listening };
  }

  /* ---------- 연결 ---------- */

  /** 이미 머리글을 보낸 응답을 넘겨받는다 */
  open(o: { userId: string; sessionId: string; rev: number; lastEventId: string | null; out: SseSink }): void {
    const c: Conn = { userId: o.userId, sessionId: o.sessionId, rev: o.rev, out: o.out, peek: null, sent: new Set(), closed: false };
    o.out.on('close', () => this.drop(c));
    o.out.on('error', () => this.drop(c));
    if (this.stopping) return this.bye(c, 'SHUTDOWN');
    const mine = this.conns.get(o.userId) ?? new Set<Conn>();
    this.conns.set(o.userId, mine);
    mine.add(c);
    for (const old of [...mine].slice(0, Math.max(0, mine.size - SSE_LIMITS.maxPerUser))) this.bye(old, 'TOO_MANY');
    this.startTimers();
    void this.enqueue(o.userId, () => this.greet(c, o.lastEventId, false));
  }

  private of(userId: string): Conn[] { return [...(this.conns.get(userId) ?? [])]; }
  private all(): Conn[] { return [...this.conns.values()].flatMap((s) => [...s]); }

  /** 장부에서 뺀다 — 마지막 연결이면 타이머도 멈춘다 */
  private drop(c: Conn): void {
    c.closed = true;
    const mine = this.conns.get(c.userId);
    mine?.delete(c);
    if (mine && mine.size === 0) {
      this.conns.delete(c.userId);
      clearTimeout(this.resyncs.get(c.userId));
      this.resyncs.delete(c.userId);
    }
    if (this.conns.size === 0) { for (const t of this.timers) clearInterval(t); this.timers = []; }
  }

  private bye(c: Conn, code: SseByeCode): void {
    if (c.closed) return;
    this.send(c, 'bye', { code, reconnect: SSE_BYE[code].reconnect });
    this.drop(c);
    c.out.end();
  }

  private send(c: Conn, event: SseEvent, data: unknown, id?: string): void { this.write(c, frame(event, data, id)); }

  private write(c: Conn, text: string): void {
    if (c.closed) return;
    c.out.write(text);
    if (c.out.writableLength > MAX_BUFFER) { this.drop(c); c.out.destroy(); }
  }

  private startTimers(): void {
    if (this.timers.length) return;
    this.timers = [setInterval(() => this.beat(), SSE_LIMITS.heartbeatSec * 1000), setInterval(() => { void this.checkSessions(); }, SSE_LIMITS.sessionCheckSec * 1000)];
    for (const t of this.timers) t.unref();
  }

  /** 하트비트 — 주석 줄. DB를 건드리지 않는다 */
  beat(): void { for (const c of this.all()) this.write(c, ': hb\n\n'); }

  /** 열린 연결의 세션을 모두 다시 본다 */
  async checkSessions(): Promise<void> {
    await Promise.all([...this.conns.keys()].map((u) => this.enqueue(u, () => this.checkUser(u))));
  }
  private async checkUser(userId: string): Promise<void> { for (const c of this.of(userId)) await this.alive(c); }

  /** 세션이 살아 있는가 — 끝났으면 bye를 보내고 끊는다 */
  private async alive(c: Conn): Promise<boolean> {
    if (c.closed) return false;
    const r = await this.sessions.peek(c, c.peek);
    if ('reason' in r) { this.bye(c, r.reason); return false; }
    c.peek = r;
    return !c.closed;
  }

  /** 그 사람의 일을 차례로 */
  private enqueue(userId: string, fn: () => Promise<void>): Promise<void> {
    const next = (this.chains.get(userId) ?? Promise.resolve()).then(fn).catch((e: unknown) => {
      if (!this.stopping) this.log.warn(`SSE 처리 실패 — 잠시 뒤 다시 맞춥니다: ${errText(e)}`);
      this.resyncLater(userId);
    });
    this.chains.set(userId, next);
    void next.then(() => { if (this.chains.get(userId) === next) this.chains.delete(userId); });
    return next;
  }

  /** 무언가 보내지 못했다 — 5초 뒤 ready(resync). 또 실패하면 다시 예약한다. 끊은 연결 · 내리는 중이면 하지 않는다 */
  private resyncLater(userId: string): void {
    if (this.stopping || !this.conns.has(userId) || this.resyncs.has(userId)) return;
    this.resyncs.set(userId, setTimeout(() => {
      this.resyncs.delete(userId);
      void this.enqueue(userId, async () => { for (const c of this.of(userId)) await this.greet(c, null, true); });
    }, RESYNC_MS));
  }

  private async greet(c: Conn, lastEventId: string | null, resync: boolean): Promise<void> {
    if (!(await this.alive(c))) return;
    const r = await this.notify.replay(c.userId, lastEventId);
    if (c.closed) return;
    this.send(c, 'ready', { userId: c.userId, unread: r.unread, resync: resync || r.more });
    for (const item of r.items) {
      c.sent.add(item.id);
      this.send(c, 'notification', { item, unread: r.unread }, item.id);
    }
  }

  /** 그 사람의 살아 있는 연결마다 — 세션을 보내기 직전에 확인한다 */
  private async toUser(userId: string, put: (c: Conn) => void): Promise<void> {
    for (const c of this.of(userId)) if (await this.alive(c)) put(c);
  }

  /* ---------- 신호 ---------- */

  private onSignal(channel: string, payload: string): void {
    if (this.stopping) return;
    if (channel === NOTIFY_CHANNEL) {
      const s = decodeNotifySignal(payload);
      if (s && this.conns.has(s.userId)) void this.enqueue(s.userId, () => this.onNotification(s.userId, s.id));
    } else if (channel === MODEL_VERSION_STATE_CHANNEL) {
      const n = decodeModelVersionStateNotice(payload);
      if (n) this.onChanged('model', n.areaId);
    } else if (channel === EVENTS_CHANNEL) {
      const s = decodeEventsSignal(payload);
      if (!s) return;
      if (s.t === 'changed') this.onChanged(s.what, s.id);
      else if (this.conns.has(s.userId)) void this.enqueue(s.userId, () => (s.t === 'read' ? this.onRead(s.userId) : this.checkUser(s.userId)));
    }
  }

  private async onNotification(userId: string, id: string): Promise<void> {
    const r = await this.notify.one(userId, id);
    if (r) await this.toUser(userId, (c) => { if (!c.sent.delete(id)) this.send(c, 'notification', r, id); });
  }

  private async onRead(userId: string): Promise<void> {
    const unread = await this.notify.unread(userId);
    await this.toUser(userId, (c) => this.send(c, 'read', { unread }));
  }

  /** 같은 대상은 1초로 묶어 한 번 */
  private onChanged(what: ChangedWhat, id: string): void {
    const key = `${what}:${id}`;
    if (this.conns.size === 0 || this.changed.has(key)) return;
    this.changed.set(key, setTimeout(() => {
      this.changed.delete(key);
      const users = [...this.conns.keys()];
      this.notify.whoSees(what, id, users).then(
        (seers) => { for (const u of seers) void this.enqueue(u, () => this.toUser(u, (c) => this.send(c, 'changed', { what, id }))); },
        // 누구에게 보낼지 모르므로 모두 다시 맞춘다(화면이 다시 읽는다)
        (e: unknown) => { this.log.warn(`SSE changed 처리 실패: ${errText(e)}`); for (const u of users) this.resyncLater(u); },
      );
    }, CHANGED_MS));
  }

  /* ---------- LISTEN 연결 ---------- */

  /** 멈출 때까지: 붙기 → LISTEN → 열린 연결에 resync → 지켜보기 → (끊기면) 기다렸다 다시 */
  private async listen(): Promise<void> {
    let attempt = 0;
    while (!this.stopping) {
      let conn: Awaited<ReturnType<SessRevConnect>> | null = null;
      try {
        conn = await this.connect();
        let lost = false;
        conn.onClose(() => { lost = true; this.wake?.(); });
        conn.onNotification((ch, p) => this.onSignal(ch, p ?? ''));
        for (const ch of [NOTIFY_CHANNEL, EVENTS_CHANNEL, MODEL_VERSION_STATE_CHANNEL]) await timed(conn.query(`LISTEN ${ch}`));
        attempt = 0;
        this.listening = true;
        // 끊긴 동안의 신호를 놓쳤다 — 이미 열려 있던 연결은 화면이 다시 읽게 한다
        for (const c of this.all()) void this.enqueue(c.userId, () => this.greet(c, null, true));
        while (!this.stopping && !lost) {
          await this.pause(LISTEN_PING_MS);
          if (!this.stopping && !lost) await timed(conn.query('SELECT 1'));
        }
      } catch (e) {
        if (!this.stopping) this.log.warn(`SSE 신호 수신 연결 실패 — 다시 붙습니다: ${errText(e)}`);
      } finally {
        this.listening = false;
        await conn?.close().catch(() => {});
      }
      if (!this.stopping) await this.pause(Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** attempt++));
    }
  }

  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(t); this.wake = null; resolve(); };
      const t = setTimeout(done, ms);
      t.unref();
      this.wake = done;
    });
  }
}

/** 죽은 연결에서 질의가 돌아오지 않는 경우 — 시간을 넘기면 끊긴 것으로 친다 */
function timed<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('응답 없음')), LISTEN_TIMEOUT_MS);
    t.unref();
    p.then((v) => { clearTimeout(t); resolve(v); }, (e: unknown) => { clearTimeout(t); reject(e instanceof Error ? e : new Error(errText(e))); });
  });
}
