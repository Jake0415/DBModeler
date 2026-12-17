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
  /** ready와 다시 보내기가 끝났다 — 그 전에는 실시간 전달을 하지 않는다 */
  ready: boolean;
  /** ready 전이라 건너뛴 신호가 있다 — ready(resync)로 알린다 */
  missed: boolean;
  /** 이 연결의 ready를 기다리는 일의 이름 */
  greetKey: string;
}

interface Job { fn: () => Promise<void>; done: Promise<void>; settle: () => void }
/** 한 사람의 줄 — jobs는 아직 시작하지 않은 일(선 순서) */
interface Queue { jobs: Map<string, Job>; done: Promise<void>; busy?: boolean }
const first = <V>(m: Map<string, V>): [string, V] | undefined => m.entries().next().value;

/** 한 사람 앞으로 기다리는 일의 상한 — 넘으면 밀린 신호를 버리고 다시 맞춘다 */
const MAX_JOBS = 100;
const RESYNC_KEY = 'resync';
const SIGNAL = 'sig:';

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
 * 순서: 한 사람의 일은 한 줄로 세운다(queues) — 붙을 때의 다시 보내기와 새 알림이 섞이지 않는다. ready 전의 연결에는 실시간 전달을 하지 않고, bye 뒤에는 아무것도 쓰지 않는다.
 * 실패: 처리 중 DB 오류면 아무것도 보내지 않고 연결은 둔 채 5초 뒤 ready(resync)로 다시 맞춘다 — 조용히 잃지 않는다.
 *   끊지 않는 이유: 브라우저가 바로 다시 붙다가 500을 받으면 EventSource는 다시 붙기를 그만둔다.
 */
@Injectable()
export class EventsHub implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Events');
  /** 사용자 → 연결(붙은 순서) */
  private readonly conns = new Map<string, Set<Conn>>();
  private readonly queues = new Map<string, Queue>();
  private seq = 0;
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
      // 이유는 회수 알림을 확인한 DB 읽기가 정한 것(F-1242 — 기한 지남 회수면 SESSION_EXPIRED). 삭제 · 모름은 회수
      for (const c of this.of(e.userId)) if (e.gone || c.rev < e.rev) this.bye(c, e.gone ? 'SESSION_REVOKED' : e.why ?? 'SESSION_REVOKED');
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
    await Promise.allSettled([...this.queues.values()].map((q) => q.done));
  }

  stats() {
    return { connections: this.all().length, users: this.conns.size, timers: this.timers.length + this.resyncs.size, listening: this.listening };
  }

  /* ---------- 연결 ---------- */

  /** 이미 머리글을 보낸 응답을 넘겨받는다 */
  open(o: { userId: string; sessionId: string; rev: number; lastEventId: string | null; out: SseSink }): void {
    const c: Conn = { userId: o.userId, sessionId: o.sessionId, rev: o.rev, out: o.out, peek: null, sent: new Set(), closed: false, ready: false, missed: false, greetKey: `greet:${++this.seq}` };
    o.out.on('close', () => this.drop(c));
    o.out.on('error', () => this.drop(c));
    if (this.stopping) return this.bye(c, 'SHUTDOWN');
    const mine = this.conns.get(o.userId) ?? new Set<Conn>();
    this.conns.set(o.userId, mine);
    mine.add(c);
    for (const old of [...mine].slice(0, Math.max(0, mine.size - SSE_LIMITS.maxPerUser))) this.bye(old, 'TOO_MANY');
    this.startTimers();
    void this.enqueue(o.userId, c.greetKey, () => this.greet(c, o.lastEventId, false));
  }

  private of(userId: string): Conn[] { return [...(this.conns.get(userId) ?? [])]; }
  private all(): Conn[] { return [...this.conns.values()].flatMap((s) => [...s]); }

  /** 장부에서 뺀다 — 그 사람의 마지막 연결이면 남은 일을 버리고, 모두의 마지막이면 타이머도 멈춘다 */
  private drop(c: Conn): void {
    c.closed = true;
    const mine = this.conns.get(c.userId);
    mine?.delete(c);
    const jobs = this.queues.get(c.userId)?.jobs;
    for (const [k, j] of jobs ?? []) if (k === c.greetKey || !mine?.size) { jobs!.delete(k); j.settle(); }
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
    await Promise.all([...this.conns.keys()].map((u) => this.enqueue(u, 'check', () => this.checkUser(u))));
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

  /**
   * 그 사람의 일을 차례로. 기다리는 일 가운데 key가 같은 것이 있으면 합친다 — 일은 시작할 때 DB를 읽으므로 먼저 선 것 하나면 된다.
   * 연결이 없는 사람의 일은 받지 않는다.
   */
  private enqueue(userId: string, key: string, fn: () => Promise<void>): Promise<void> {
    if (!this.conns.has(userId)) return Promise.resolve();
    let q = this.queues.get(userId);
    if (!q) this.queues.set(userId, q = { jobs: new Map(), done: Promise.resolve() });
    const same = q.jobs.get(key);
    if (same) return same.done;
    let settle!: () => void;
    const done = new Promise<void>((r) => { settle = r; });
    const idle = q.jobs.size === 0 && !q.busy;
    q.jobs.set(key, { fn, done, settle });
    if (idle) { q.busy = true; q.done = this.drain(userId, q); }
    return done;
  }

  /** 신호로 생긴 일 — 다시 맞추기가 기다리면 필요 없고, 상한만큼 밀렸으면 밀린 신호를 모두 버리고 다시 맞추기 하나로 바꾼다 */
  private enqueueSignal(userId: string, key: string, fn: () => Promise<void>): void {
    const jobs = this.queues.get(userId)?.jobs;
    if (jobs?.has(RESYNC_KEY)) return;
    if (jobs && !jobs.has(key) && jobs.size >= MAX_JOBS) {
      for (const [k, j] of jobs) if (k.startsWith(SIGNAL)) { jobs.delete(k); j.settle(); }
      this.resync(userId);
      return;
    }
    void this.enqueue(userId, key, fn);
  }

  private async drain(userId: string, q: Queue): Promise<void> {
    for (let head = first(q.jobs); head; head = first(q.jobs)) {
      const [key, job] = head;
      q.jobs.delete(key);
      try { await job.fn(); } catch (e) {
        if (!this.stopping) this.log.warn(`SSE 처리 실패 — 잠시 뒤 다시 맞춥니다: ${errText(e)}`);
        this.resyncLater(userId);
      }
      job.settle();
    }
    q.busy = false;
    this.queues.delete(userId);
  }

  /** 열린 연결을 모두 ready(resync)로 — 아직 인사를 기다리는 새 탭은 제 차례의 첫 ready가 resync가 된다 */
  private resync(userId: string): void {
    void this.enqueue(userId, RESYNC_KEY, async () => {
      for (const c of this.of(userId)) {
        if (this.queues.get(userId)?.jobs.has(c.greetKey)) c.missed = true;
        else await this.greet(c, null, true);
      }
    });
  }

  /** 무언가 보내지 못했다 — 5초 뒤 ready(resync). 또 실패하면 다시 예약한다. 끊은 연결 · 내리는 중이면 하지 않는다 */
  private resyncLater(userId: string): void {
    if (this.stopping || !this.conns.has(userId) || this.resyncs.has(userId)) return;
    this.resyncs.set(userId, setTimeout(() => {
      this.resyncs.delete(userId);
      this.resync(userId);
    }, RESYNC_MS));
  }

  /** ready + 다시 보내기. 조회하는 동안 로그아웃했을 수 있으므로 쓰기 직전에 세션을 다시 본다. 끝나야 실시간 전달을 받는다 */
  private async greet(c: Conn, lastEventId: string | null, resync: boolean): Promise<void> {
    if (!(await this.alive(c))) return;
    const r = await this.notify.replay(c.userId, lastEventId);
    if (!(await this.alive(c))) return;
    this.send(c, 'ready', { userId: c.userId, unread: r.unread, resync: resync || r.more || c.missed });
    for (const item of r.items) {
      c.sent.add(item.id);
      this.send(c, 'notification', { item, unread: r.unread }, item.id);
    }
    c.ready = true;
  }

  /** 그 사람의 ready를 받은 연결마다 — 세션을 보내기 직전에 확인한다. 아직인 연결은 건너뛰고 표시해 첫 ready를 resync로 보낸다 */
  private async toUser(userId: string, put: (c: Conn) => void): Promise<void> {
    for (const c of this.of(userId)) {
      if (!c.ready) c.missed = true;
      else if (await this.alive(c)) put(c);
    }
  }

  /* ---------- 신호 ---------- */

  private onSignal(channel: string, payload: string): void {
    if (this.stopping) return;
    if (channel === NOTIFY_CHANNEL) {
      const s = decodeNotifySignal(payload);
      if (s && this.conns.has(s.userId)) this.enqueueSignal(s.userId, `${SIGNAL}n:${s.id}`, () => this.onNotification(s.userId, s.id));
    } else if (channel === MODEL_VERSION_STATE_CHANNEL) {
      const n = decodeModelVersionStateNotice(payload);
      if (n) this.onChanged('model', n.areaId);
    } else if (channel === EVENTS_CHANNEL) {
      const s = decodeEventsSignal(payload);
      if (!s) return;
      if (s.t === 'changed') this.onChanged(s.what, s.id);
      else if (s.t === 'read') { if (this.conns.has(s.userId)) this.enqueueSignal(s.userId, `${SIGNAL}read`, () => this.onRead(s.userId)); }
      else void this.enqueue(s.userId, 'check', () => this.checkUser(s.userId));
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
        (seers) => {
          for (const u of seers) this.enqueueSignal(u, `${SIGNAL}c:${key}`, () => this.toUser(u, (c) => this.send(c, 'changed', { what, id })));
        },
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
        for (const u of this.conns.keys()) this.resync(u);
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
