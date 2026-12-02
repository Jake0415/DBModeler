import { Inject, Injectable, Logger, Optional, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';

/**
 * 세션 회수 전파 (설계 §13.6) — `iam.users.sess_rev`가 오르면 모든 API 프로세스가 안다.
 *
 * - 보내는 쪽: 회수 트랜잭션이 `pg_notify('iam_sess_rev', {userId, rev})`를 같이 실행한다(커밋될 때만 전달 — SessionService).
 * - 받는 쪽(이 파일): 프로세스마다 전용 연결 하나로 LISTEN → 메모리 표(userId → 최신 rev).
 *   알림은 ‘이 사용자를 다시 읽어라’는 신호로만 쓰고, 표에는 **DB에서 확인한(커밋된) rev만** 넣는다 — payload의 rev는 어떤 경우에도 넣지 않는다.
 *
 * 표는 **거부에만** 쓴다. `isRevoked`가 false면 ‘회수 아님’이 아니라 ‘모름’이고, 그때 세션 검사는 DB로 간다(DB가 최종 판정).
 * 그래서 연결이 끊겨 알림을 놓쳐도 회수된 세션을 통과시키는 창이 없다 — 늦어지는 것은 ‘DB를 읽지 않는 빠른 거부’뿐이다.
 * 거꾸로 표가 DB보다 앞서면 멀쩡한 세션이 거부된다. 그래서 확인하지 못한 알림은 버리고(그 사용자는 요청마다 DB 검사),
 * 다시 붙으면 LISTEN을 건 뒤 추적하던 사용자의 rev를 DB에서 다시 읽어 표를 **DB 값으로 맞춘다**(놓친 회수는 올리고, 앞서 있던 값은 낮춘다).
 */
export const SESS_REV_CHANNEL = 'iam_sess_rev';
/** pg_stat_activity에서 수신 연결을 알아보는 이름 */
export const SESS_REV_APP_NAME = 'neodb-api:sess-rev';
export const SESS_REV_CONNECT = Symbol('SESS_REV_CONNECT');
export const SESS_REV_OPTIONS = Symbol('SESS_REV_OPTIONS');

export interface SessRevEvent {
  userId: string;
  rev: number;
  /** 사용자가 삭제됐다 — 그 사람의 세션은 rev와 상관없이 모두 끝났다(rev는 Number.MAX_SAFE_INTEGER). 구독자 통지에만 실린다 */
  gone?: true;
}

export const encodeSessRev = (e: SessRevEvent): string => JSON.stringify({ userId: e.userId, rev: e.rev });

/** 형식이 맞지 않으면 null — 채널에는 DB에 붙을 수 있는 누구나 쓸 수 있으니 그대로 믿지 않는다 */
export function decodeSessRev(payload: string | undefined): SessRevEvent | null {
  if (!payload) return null;
  let v: unknown;
  try { v = JSON.parse(payload); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const { userId, rev } = v as { userId?: unknown; rev?: unknown };
  if (typeof userId !== 'string' || !userId) return null;
  if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 0) return null;
  return { userId, rev };
}

/** 수신 전용 연결 한 개 — 실제는 pg Client(db.provider), 단위 시험은 가짜 */
export interface SessRevConn {
  query<R = unknown>(text: string, params?: unknown[]): Promise<{ rows: R[] }>;
  onNotification(cb: (channel: string, payload: string | undefined) => void): void;
  /** 서버 · 네트워크가 끊었을 때 */
  onClose(cb: (err?: Error) => void): void;
  close(): Promise<void>;
}
export type SessRevConnect = () => Promise<SessRevConn>;

/**
 * 메모리 표: userId → DB에서 확인한 sess_rev. DB의 사본이다(최댓값 모음이 아니다) —
 * 평소에는 더 큰 값만 받고(raise), 다시 붙어 다시 읽을 때는 DB 값으로 맞춘다(set — 낮아질 수 있다).
 */
export class SessRevTable {
  private readonly revs = new Map<string, number>();
  constructor(private readonly max = 50_000) {}

  /** 더 큰 값만 받아들인다. 올랐으면 true */
  raise(userId: string, rev: number): boolean {
    const cur = this.revs.get(userId);
    if (cur !== undefined && cur >= rev) return false;
    this.set(userId, rev);
    return true;
  }
  /** 그 값으로 둔다 — 지금 값보다 작아도. 다시 읽은 DB 값으로 표를 맞출 때 쓴다 */
  set(userId: string, rev: number): void {
    this.revs.delete(userId); // 다시 넣어 맨 뒤로(최근에 건드린 사용자)
    this.revs.set(userId, rev);
    if (this.revs.size > this.max) this.revs.delete(this.revs.keys().next().value as string); // 버려도 그 사용자는 DB 검사로 돌아갈 뿐
  }
  get(userId: string): number | undefined { return this.revs.get(userId); }
  /** 표에서 잊는다(삭제된 사용자). 있었으면 true */
  forget(userId: string): boolean { return this.revs.delete(userId); }
  /** 그 rev로 만든 세션이 회수됐다고 **확실히** 아는가. false = 모름(DB 검사로) */
  isRevoked(userId: string, rev: number): boolean {
    const latest = this.revs.get(userId);
    return latest !== undefined && latest > rev;
  }
  userIds(): string[] { return [...this.revs.keys()]; }
  get size(): number { return this.revs.size; }
}

export type SessRevState = 'idle' | 'connecting' | 'listening' | 'reconnecting' | 'stopped';
export interface SessRevStatus {
  state: SessRevState;
  /** 지금 상태가 된 시각 */
  since: string;
  /** 끊기거나 실패해서 다시 붙으려 한 횟수 */
  reconnects: number;
  lastError: string | null;
  /** 표에 든 사용자 수 */
  users: number;
  /** 버린 알림 수 — 형식이 맞지 않거나 DB의 값과 맞지 않음(없는 사용자 · 실제보다 큰 rev) */
  ignored: number;
}

export interface SessRevOptions {
  /** 다시 붙기 간격 — 처음 값에서 두 배씩 상한까지 */
  retryMinMs?: number;
  retryMaxMs?: number;
  /** 조용한 연결이 죽었는지 확인하는 주기 */
  heartbeatMs?: number;
  /** LISTEN · 다시 읽기 · 하트비트 질의 한 번의 응답 상한 */
  queryTimeoutMs?: number;
  connectTimeoutMs?: number;
}
const DEFAULTS: Required<SessRevOptions> = { retryMinMs: 200, retryMaxMs: 5_000, heartbeatMs: 15_000, queryTimeoutMs: 5_000, connectTimeoutMs: 10_000 };

const toError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

/** 수신 연결 하나의 수명. 연결이 바뀐 뒤 옛 연결에서 늦게 온 응답은 버린다 */
interface Link {
  conn: SessRevConn;
  /** 이 연결을 끊긴 것으로 친다 → 닫고 다시 붙어 다시 읽는다. 이미 끊겼으면 아무 일도 없다 */
  kick(why: Error): void;
  /** 다시 읽기를 보낸 뒤 표의 값이 오른 사용자 — 그 값은 다시 읽은 값보다 새것일 수 있다(다시 읽기 중이 아니면 null) */
  touched: Set<string> | null;
}

@Injectable()
export class SessRevListener implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SessRev');
  private readonly o: Required<SessRevOptions>;
  private readonly table = new SessRevTable();
  private readonly subs = new Set<(e: SessRevEvent) => void>();
  private readonly sleeping = new Set<() => void>();
  /** 지금 쓰는 수신 연결(없으면 null) */
  private link: Link | null = null;
  private state: SessRevState = 'idle';
  private since = new Date();
  private reconnects = 0;
  private lastError: string | null = null;
  private ignored = 0;
  private stopping = false;
  private running: Promise<void> | null = null;
  private firstTry: Promise<void> = Promise.resolve();

  constructor(
    @Inject(SESS_REV_CONNECT) private readonly connect: SessRevConnect,
    @Optional() @Inject(SESS_REV_OPTIONS) options?: SessRevOptions,
  ) {
    this.o = { ...DEFAULTS, ...(options ?? {}) };
  }

  async onModuleInit() { await this.start(); }
  async onApplicationShutdown() { await this.stop(); }

  /** 수신 시작 — 첫 연결 시도가 끝나면(성공이든 실패든) 돌아온다. 실패해도 뒤에서 계속 다시 붙는다 */
  start(): Promise<void> {
    if (this.running) return this.firstTry;
    this.stopping = false;
    let settled!: () => void;
    this.firstTry = new Promise<void>((r) => { settled = r; });
    this.running = this.run(settled);
    return this.firstTry;
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.stopping = true;
    for (const wake of [...this.sleeping]) wake();
    await this.running;
    this.running = null;
  }

  /** 그 rev로 만든 세션이 회수됐다고 확실히 아는가 — false는 ‘모름’이다(호출자는 DB로 확인한다) */
  isRevoked(userId: string, rev: number): boolean { return this.table.isRevoked(userId, rev); }
  latest(userId: string): number | undefined { return this.table.get(userId); }
  /** DB에서 읽은(커밋된) rev를 표에 반영 — 다시 붙을 때 이 사용자들을 다시 읽는다. 커밋 전 값은 넣지 않는다(롤백되면 표가 앞서 간다) */
  observe(userId: string, rev: number): void { this.raise(userId, rev); }
  /**
   * 표가 오를 때마다 불린다(SSE · WS가 그 사용자의 연결을 끊을 때 쓴다 — 자기 세션의 rev가 e.rev보다 작으면 끝난 세션).
   * 보던 사용자가 삭제되면 gone: true로 한 번 불린다. 돌려준 함수로 해지
   */
  subscribe(cb: (e: SessRevEvent) => void): () => void {
    this.subs.add(cb);
    return () => { this.subs.delete(cb); };
  }
  status(): SessRevStatus {
    return { state: this.state, since: this.since.toISOString(), reconnects: this.reconnects, lastError: this.lastError, users: this.table.size, ignored: this.ignored };
  }

  private setState(s: SessRevState) {
    if (this.state === s) return;
    this.state = s;
    this.since = new Date();
  }

  private raise(userId: string, rev: number): boolean {
    if (!this.table.raise(userId, rev)) return false;
    this.link?.touched?.add(userId);
    this.emit({ userId, rev });
    return true;
  }

  /**
   * 다시 읽은 DB 값으로 표를 맞춘다. 표는 DB의 사본이다 — 표가 더 크면(DB보다 앞서 있으면) 낮춘다.
   * 앞선 값을 그대로 두면 그 사용자의 멀쩡한 세션이 계속 거부된다. 오른 경우만 구독자에게 알린다(낮추는 것은 회수가 아니다).
   */
  private align(userId: string, rev: number): void {
    const cur = this.table.get(userId);
    if (cur === rev) return;
    this.table.set(userId, rev);
    if (cur === undefined || rev > cur) this.emit({ userId, rev });
    else this.log.warn(`표의 rev가 DB보다 앞서 있어 DB 값으로 되돌렸습니다(${cur} → ${rev})`);
  }

  /**
   * DB에 그 사용자의 행이 없다 = 삭제됐다. 이 프로세스가 보던 사용자면 구독자에게 ‘모두 끝남’을 알리고 표에서 잊는다
   * (세션 행도 함께 지워졌으니 세션 검사는 DB가 거부한다). 모르는 ID면 아무것도 하지 않는다(false) — 지어낸 ID로 표를 채우지 못한다.
   */
  private dropUser(userId: string): boolean {
    if (!this.table.forget(userId)) return false;
    this.emit({ userId, rev: Number.MAX_SAFE_INTEGER, gone: true });
    return true;
  }

  private emit(e: SessRevEvent) {
    for (const cb of [...this.subs]) {
      try { cb(e); } catch (err) { this.log.warn(`회수 구독자 오류: ${toError(err).message}`); }
    }
  }

  private onNotification(link: Link, channel: string, payload: string | undefined) {
    if (channel !== SESS_REV_CHANNEL || this.link !== link) return;
    const e = decodeSessRev(payload);
    if (!e) { this.ignored++; return; }
    if ((this.table.get(e.userId) ?? -1) >= e.rev) return; // 이미 아는 값(늦게 온 알림)
    void this.confirm(link, e);
  }

  /**
   * 알림을 받으면 그 사용자의 rev를 DB에서 확인해 **그 값**을 표에 넣는다.
   * NOTIFY는 그 DB에 붙을 수 있으면 권한 없이 누구나 보낼 수 있다 — payload의 rev를 그대로 믿으면
   * 지어낸 알림(실제보다 큰 rev)으로 멀쩡한 세션을 계속 거부시킬 수 있다. 확인한 값만 넣으면 표는 언제나 ‘실제 rev 이하’다.
   *
   * 확인 질의가 실패하거나 응답이 없으면 **표도 구독자도 건드리지 않는다**(payload를 받아들이지 않는다) —
   * 그 사용자의 세션 검사는 그대로 DB로 가므로 진짜 회수였어도 통과시키는 창은 없다.
   * 대신 이 연결을 끊긴 것으로 치고 새로 붙어, 추적하던 사용자를 DB에서 다시 읽는다(진짜 회수였다면 거기서 반영된다).
   */
  private async confirm(link: Link, e: SessRevEvent): Promise<void> {
    let rows: Array<{ rev: string | number }>;
    try {
      ({ rows } = await this.timed(link.conn.query<{ rev: string | number }>('SELECT sess_rev AS rev FROM iam.users WHERE id = $1', [e.userId]), '회수 확인', this.o.queryTimeoutMs));
    } catch (err) {
      if (this.link === link) link.kick(new Error(`회수 알림을 확인하지 못했습니다 — 다시 붙어 DB에서 다시 읽습니다(${toError(err).message})`));
      return;
    }
    if (this.link !== link) return; // 연결이 바뀐 뒤에 온 응답 — 새 연결의 다시 읽기가 메운다
    const row = rows[0];
    if (!row) { // 행이 없다 — 보던 사용자면 삭제된 것, 모르는 ID면 버린다
      if (this.dropUser(e.userId)) this.log.log('회수 알림 반영 — 삭제된 사용자');
      else this.ignored++;
      return;
    }
    const rev = Number(row.rev);
    if (!Number.isSafeInteger(rev)) { this.ignored++; return; }
    if (rev < e.rev) this.ignored++; // 실제보다 큰 rev를 알렸다 — DB의 값만 쓴다
    if (this.raise(e.userId, rev)) this.log.log(`회수 알림 반영 — 표 갱신(rev ${rev})`);
  }

  /** 연결 유지 — stop()까지: 붙기 → LISTEN → 다시 읽기 → 지켜보기 → (끊기면) 기다렸다 다시 */
  private async run(firstSettled: () => void): Promise<void> {
    let attempt = 0;
    this.setState('connecting');
    while (!this.stopping) {
      let link: Link | null = null;
      try {
        const c = await this.dial();
        let kick!: (why: Error) => void;
        const lost = new Promise<Error>((res) => { kick = res; });
        const mine: Link = { conn: c, kick, touched: null };
        link = mine;
        this.link = mine;
        c.onClose((e) => kick(e ?? new Error('수신 연결이 닫혔습니다')));
        c.onNotification((ch, p) => this.onNotification(mine, ch, p));
        await this.settle(c.query(`LISTEN ${SESS_REV_CHANNEL}`), lost, 'LISTEN');
        // LISTEN 뒤에 읽는다 — 이 읽기보다 늦게 커밋된 회수는 알림으로 오므로 빈틈이 없다
        await this.settle(this.resync(mine), lost, '다시 읽기');
        if (!this.stopping) {
          attempt = 0;
          this.lastError = null;
          this.setState('listening');
          this.log.log(`회수 알림 수신 중(LISTEN ${SESS_REV_CHANNEL})`);
          firstSettled();
          const why = await this.watch(c, lost);
          if (why) this.lastError = why.message;
        }
      } catch (e) {
        this.lastError = toError(e).message;
      } finally {
        if (link) {
          if (this.link === link) this.link = null; // 이 연결에서 늦게 오는 응답은 버린다
          await link.conn.close().catch(() => {});
        }
      }
      if (this.stopping) break;
      this.reconnects++;
      this.setState('reconnecting');
      this.log.warn(`회수 알림 수신 연결 끊김 — 다시 붙는 중(${this.reconnects}번째): ${this.lastError ?? '원인 모름'}`);
      firstSettled();
      await this.sleep(Math.min(this.o.retryMaxMs, this.o.retryMinMs * 2 ** attempt++)).done;
    }
    this.setState('stopped');
    firstSettled();
  }

  /** 끊김 · 하트비트 실패 · 멈춤까지 기다린다. 끊긴 이유(멈춤이면 null) */
  private async watch(conn: SessRevConn, lost: Promise<Error>): Promise<Error | null> {
    const st: { gone: Error | null; wake: (() => void) | null } = { gone: null, wake: null };
    void lost.then((e) => { st.gone = e; st.wake?.(); });
    while (!this.stopping && !st.gone) {
      const s = this.sleep(this.o.heartbeatMs);
      st.wake = s.wake;
      await s.done;
      st.wake = null;
      if (this.stopping || st.gone) break;
      try { await this.settle(conn.query('SELECT 1'), lost, '하트비트'); } catch (e) { return toError(e); }
    }
    return st.gone;
  }

  /**
   * 추적하던 사용자(표에 있는)의 rev를 DB에서 다시 읽어 표를 **DB 값으로 맞춘다** — 끊긴 동안 놓친 회수는 올리고, DB보다 앞서 있던 값은 낮춘다.
   * 다만 이 읽기를 보낸 뒤에 오른 값(같은 연결의 더 늦은 확인 질의 · 요청 경로가 읽은 값)은 이 읽기보다 새것일 수 있으니 큰 쪽을 남긴다.
   */
  private async resync(link: Link): Promise<void> {
    const ids = this.table.userIds();
    if (!ids.length) return;
    const touched = new Set<string>();
    link.touched = touched;
    try {
      const { rows } = await link.conn.query<{ id: string; rev: string | number }>('SELECT id, sess_rev AS rev FROM iam.users WHERE id = ANY($1::text[])', [ids]);
      if (this.link !== link) return; // 그 사이 연결이 바뀌었다 — 옛 연결의 읽기로 표를 덮어쓰지 않는다
      const found = new Set<string>();
      for (const r of rows) {
        found.add(r.id);
        const rev = Number(r.rev);
        if (!Number.isSafeInteger(rev)) continue;
        if (touched.has(r.id)) this.raise(r.id, rev);
        else this.align(r.id, rev);
      }
      for (const id of ids) if (!found.has(id)) this.dropUser(id); // 끊긴 동안 삭제된 사용자
    } finally {
      if (link.touched === touched) link.touched = null;
    }
  }

  private async dial(): Promise<SessRevConn> {
    const p = this.connect();
    try { return await this.timed(p, '연결', this.o.connectTimeoutMs); }
    catch (e) {
      void p.then((c) => c.close()).catch(() => {}); // 시간 초과 뒤 늦게 붙은 연결은 닫는다
      throw e;
    }
  }

  /** 질의 한 번 — 응답 상한을 넘거나 그 사이 연결이 끊기면 실패 */
  private settle<T>(p: Promise<T>, lost: Promise<Error>, what: string): Promise<T> {
    return this.timed(Promise.race([p, lost.then((e) => { throw e; })]), what, this.o.queryTimeoutMs);
  }

  private timed<T>(p: Promise<T>, what: string, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${what} 응답 없음(${ms}ms)`)), ms);
      (t as { unref?: () => void }).unref?.();
      p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(toError(e)); });
    });
  }

  /** 깨울 수 있는 대기 — stop()이 모두 깨운다 */
  private sleep(ms: number): { done: Promise<void>; wake: () => void } {
    let wake!: () => void;
    const done = new Promise<void>((resolve) => {
      const t = setTimeout(() => wake(), ms);
      (t as { unref?: () => void }).unref?.();
      wake = () => { clearTimeout(t); this.sleeping.delete(wake); resolve(); };
      this.sleeping.add(wake);
    });
    return { done, wake };
  }
}
