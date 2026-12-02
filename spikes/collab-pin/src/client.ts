// 시험용 클라이언트 — 실제 @hocuspocus/provider 4를 쓰고, 선(wire)에서 보낸 쓰기 메시지와
// 서버가 돌려준 판정(SyncStatus) · 저장 ACK · 거부 알림 · 끊김 사유를 센다.
//
// 서버는 연결마다 메시지를 차례로 처리하고(Connection.processMessages) 쓰기 메시지(SyncStep2 · Update)마다
// SyncStatus(반영함 · 반영 안 함)를 하나씩 돌려준다. 그래서 보낸 순서 = 판정 순서(FIFO)로 짝지을 수 있다.
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { stateHash } from './model.ts';

const MSG_SYNC = 0;
const MSG_SYNC_REPLY = 4;
const MSG_SYNC_STATUS = 8;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;

export interface ServerState {
  status: 'edit' | 'pinned' | 'review';
  pinSeq: number | null;
  pinHash: string | null;
}
export interface RejectNotice {
  reason: string;
  seq: number;
  /** 직전에 '반영함'으로 답한 메시지를 뒤집는 알림(서버의 사후 자체 검사) */
  late?: true;
}
interface Pending {
  kind: 'step2' | 'update';
  key: string | null;
}
/** 서버가 받지 않은 편집을 문서에서 떼어 둔 것(설계 §13.1 ‘클라이언트 복구 사본’ 흉내) */
export interface RecoveryCopy {
  keys: string[];
  updates: Uint8Array[];
}
export interface ClientOptions {
  url: string;
  doc: string;
  token: string;
  ydoc?: Y.Doc;
  timeoutMs?: number;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function waitFor(pred: () => boolean, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`기다림 시간 초과(${timeoutMs}ms): ${label}`);
    await sleep(5);
  }
}

export async function waitForAsync(pred: () => Promise<boolean>, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!(await pred())) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`기다림 시간 초과(${timeoutMs}ms): ${label}`);
    await sleep(10);
  }
}

export class SpikeClient {
  readonly doc: Y.Doc;
  readonly provider: HocuspocusProvider;
  readonly socket: HocuspocusProviderWebsocket;

  /** 보냈고 아직 판정(SyncStatus)을 못 받은 쓰기 메시지 */
  private pending: Pending[] = [];
  private nextKey: string | null = null;
  private readonly options: ClientOptions;
  /** 표식마다 그 편집의 갱신(이진) — 서버가 받지 않으면 복구 사본으로 옮길 내용 */
  private readonly localUpdates = new Map<string, Uint8Array>();

  /** 프레임이 선에 실리는 순간의 꼬리표(시나리오가 '고정 요청 전 · 응답 대기 중 · 응답 뒤'를 나눌 때 쓴다) */
  wireTag: (() => string) | null = null;
  sentTags = new Map<string, string>();
  /** 선에 실린 Update 프레임 수(표식 없는 것 포함 — 재접속 때 밀려 나간 대기 메시지도 센다) */
  updateFrames = 0;

  /** 표식(mark) 갱신: 보낸 수 · 서버가 반영했다고 답한 것 · 반영하지 않았다고 답한 것 · 판정 전에 끊긴 것 */
  sentKeys: string[] = [];
  acceptedKeys: string[] = [];
  rejectedKeys: string[] = [];
  unknownKeys: string[] = [];
  /** 서버가 '반영함'으로 답한 뒤 곧바로 뒤집은 것(late 거부) — 저장 ACK가 오지 않는다 */
  revokedKeys: string[] = [];
  /** 쓰기 메시지 전체(동기화 악수 SyncStep2 포함)의 판정 수 */
  statusTrue = 0;
  statusFalse = 0;
  /** 저장 ACK: 내구 저장된 내 쓰기 메시지 수 · 마지막으로 받은 내구 순번 · 내구 저장이 확인된 표식 */
  ackedCount = 0;
  ackedSeq = 0;
  ackedKeys: string[] = [];
  /** 서버가 반영했다고 답했지만 아직 저장 ACK를 못 받은 쓰기 메시지(보낸 순서) — 화면의 '저장 중' */
  private unacked: (string | null)[] = [];
  rejectNotices: RejectNotice[] = [];
  /** 서버가 문서 연결을 끊으며 보낸 사유(CLOSE 메시지) + 소켓 종료 사유 */
  closeReasons: string[] = [];
  /** closeReasons와 같은 차례 — 끊김을 알아챈 시각(performance.now(), 사건이 일어난 그 자리에서 잰다) */
  closeAt: number[] = [];
  authFailure: string | null = null;
  scope: string | null = null;
  state: ServerState | null = null;
  synced = false;
  socketCloses = 0;

  private constructor(o: ClientOptions) {
    this.options = o;
    this.doc = o.ydoc ?? new Y.Doc();
    // mark()가 만든 트랜잭션의 갱신을 표식별로 보관한다(원격 갱신은 mark() 밖에서 오므로 nextKey가 null)
    this.doc.on('update', (update: Uint8Array) => {
      if (this.nextKey !== null) this.localUpdates.set(this.nextKey, update);
    });
    const self = this;
    // 실제로 소켓에 실린 프레임만 센다(재접속 전 큐에 쌓였다 버려진 메시지는 세지 않음).
    const Tap = class extends WebSocket {
      send(data: Parameters<WebSocket['send']>[0]): void {
        self.onWire(data);
        super.send(data);
      }
    };
    this.socket = new HocuspocusProviderWebsocket({
      url: o.url,
      WebSocketPolyfill: Tap,
      delay: 100,
      minDelay: 100,
      maxDelay: 400,
      jitter: false,
    });
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket,
      name: o.doc,
      document: this.doc,
      token: o.token,
      onSynced: () => {
        this.synced = true;
      },
      onAuthenticated: ({ scope }) => {
        this.scope = scope;
        this.authFailure = null;
      },
      onAuthenticationFailed: ({ reason }) => {
        this.authFailure = reason;
      },
      onStateless: ({ payload }) => this.onStateless(payload),
      onClose: ({ event }) => {
        this.closeAt.push(performance.now());
        this.closeReasons.push(event?.reason ?? '');
        this.dropPending();
      },
      onMessage: ({ event }) => this.onMessage(event.data as ArrayBuffer),
      onDisconnect: () => {
        this.socketCloses++;
        this.dropPending();
        this.synced = false;
      },
    });
    this.provider.attach();
  }

  /** 접속 + 첫 동기화까지. 인증이 거부되면 { denied: 사유 }. */
  static async tryOpen(o: ClientOptions): Promise<{ client: SpikeClient; denied: string | null }> {
    const client = new SpikeClient(o);
    const timeoutMs = o.timeoutMs ?? 10_000;
    await waitFor(() => client.synced || client.authFailure !== null, timeoutMs, `접속(${o.doc})`);
    return { client, denied: client.synced ? null : client.authFailure };
  }

  static async open(o: ClientOptions): Promise<SpikeClient> {
    const { client, denied } = await SpikeClient.tryOpen(o);
    if (denied !== null) {
      client.destroy();
      throw new Error(`접속 거부: ${denied}`);
    }
    return client;
  }

  /** 판정을 못 받은 채 끊긴 메시지는 반영 여부를 모른다 — 재접속 동기화가 다시 맞춘다. */
  private dropPending(): void {
    for (const p of this.pending) if (p.key !== null) this.unknownKeys.push(p.key);
    this.pending = [];
    // 반영은 됐지만 ACK 전에 끊긴 것: 저장됐는지 모른다(재접속 동기화가 맞춘다)
    this.unacked = [];
  }

  private onWire(data: unknown): void {
    if (typeof data === 'string') return;
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data as ArrayBuffer);
    try {
      const d = decoding.createDecoder(bytes);
      decoding.readVarString(d);
      const type = decoding.readVarUint(d);
      if (type !== MSG_SYNC && type !== MSG_SYNC_REPLY) return;
      const sub = decoding.readVarUint(d);
      if (sub !== SYNC_STEP2 && sub !== SYNC_UPDATE) return;
      if (sub === SYNC_UPDATE) this.updateFrames++;
      this.pending.push({ kind: sub === SYNC_STEP2 ? 'step2' : 'update', key: this.nextKey });
      if (this.nextKey === null) return;
      this.sentKeys.push(this.nextKey);
      if (this.wireTag !== null) this.sentTags.set(this.nextKey, this.wireTag());
    } catch {
      // 읽을 수 없는 프레임은 세지 않는다
    }
  }

  private onMessage(data: ArrayBuffer): void {
    const d = decoding.createDecoder(new Uint8Array(data));
    decoding.readVarString(d);
    if (decoding.readVarUint(d) !== MSG_SYNC_STATUS) return;
    const applied = decoding.readVarInt(d) === 1;
    if (applied) this.statusTrue++;
    else this.statusFalse++;
    const p = this.pending.shift();
    if (p === undefined) return;
    if (applied) this.unacked.push(p.key);
    if (p.key !== null) (applied ? this.acceptedKeys : this.rejectedKeys).push(p.key);
  }

  private onStateless(payload: string): void {
    const m = JSON.parse(payload) as { t: string } & Record<string, unknown>;
    if (m.t === 'ack') {
      this.ackedCount += m.n as number;
      this.ackedSeq = Math.max(this.ackedSeq, m.seq as number);
      for (const key of this.unacked.splice(0, m.n as number)) if (key !== null) this.ackedKeys.push(key);
    } else if (m.t === 'reject') {
      if (m.late !== true) {
        this.rejectNotices.push({ reason: m.reason as string, seq: m.seq as number });
        return;
      }
      this.rejectNotices.push({ reason: m.reason as string, seq: m.seq as number, late: true });
      // 이 알림은 같은 연결에서 그 메시지의 SyncStatus(true) 바로 뒤에 온다 — 가장 최근에 '저장 중'으로 올린 것이 그 메시지다
      const key = this.unacked.pop();
      if (key === undefined || key === null) return;
      this.acceptedKeys = this.acceptedKeys.filter((k) => k !== key);
      this.revokedKeys.push(key);
    } else if (m.t === 'state') {
      this.state = { status: m.status as ServerState['status'], pinSeq: (m.pinSeq as number | null) ?? null, pinHash: (m.pinHash as string | null) ?? null };
    }
  }

  /** 표식 하나를 쓰는 트랜잭션 하나 = Update 메시지 하나. extra로 같은 트랜잭션에 다른 편집을 넣는다. */
  mark(key: string, extra?: (doc: Y.Doc) => void): void {
    this.nextKey = key;
    try {
      this.doc.transact(() => {
        this.doc.getMap('marks').set(key, 1);
        extra?.(this.doc);
      });
    } finally {
      this.nextKey = null;
    }
  }

  /**
   * 손으로 만든 갱신을 그대로 선에 싣는다(이 클라이언트의 문서는 거치지 않는다).
   * 게이트가 '일부만 반영되는 갱신'처럼 provider가 스스로는 만들지 않는 메시지를 견디는지 볼 때 쓴다.
   */
  sendRaw(kind: 'update' | 'step2', key: string, update: Uint8Array): void {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, this.options.doc);
    encoding.writeVarUint(e, MSG_SYNC);
    encoding.writeVarUint(e, kind === 'update' ? SYNC_UPDATE : SYNC_STEP2);
    encoding.writeVarUint8Array(e, update);
    this.nextKey = key;
    try {
      this.socket.send(encoding.toUint8Array(e));
    } finally {
      this.nextKey = null;
    }
  }

  /** 서버가 받지 않은(거부 · 판정 전에 끊긴) 내 편집을 문서에서 떼어 낸 복구 사본 */
  recoveryCopy(): RecoveryCopy {
    const keys = [...this.rejectedKeys, ...this.unknownKeys];
    return { keys, updates: keys.flatMap((k) => this.localUpdates.get(k) ?? []) };
  }

  /** 같은 세션으로 문서를 새로 받는다(빈 문서 → 서버본). 받지 않은 편집이 섞인 문서를 버리고 다시 받는 참가자 흐름. */
  reopen(): Promise<SpikeClient> {
    return SpikeClient.open({ url: this.options.url, doc: this.options.doc, token: this.options.token, timeoutMs: this.options.timeoutMs });
  }

  /** 보낸 쓰기 메시지가 모두 판정을 받을 때까지 */
  async settled(timeoutMs = 10_000): Promise<void> {
    await waitFor(() => this.pending.length === 0, timeoutMs, '쓰기 판정(SyncStatus)');
  }

  /** 보낸 쓰기 메시지가 판정을 받거나, 서버가 연결을 끊을 때까지 */
  async judged(timeoutMs = 10_000): Promise<void> {
    await waitFor(() => this.pending.length === 0 || this.closeReasons.length > 0, timeoutMs, '쓰기 판정 또는 연결 끊김');
  }

  /** 반영된 쓰기 메시지가 모두 내구 저장 ACK를 받을 때까지 */
  async saved(timeoutMs = 10_000): Promise<void> {
    await this.settled(timeoutMs);
    await waitFor(() => this.unacked.length === 0, timeoutMs, `저장 ACK(남은 ${this.unacked.length}건)`);
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** 반영됐지만 아직 내구 저장 ACK를 못 받은 쓰기 메시지 수 */
  get unackedCount(): number {
    return this.unacked.length;
  }

  hash(): string {
    return stateHash(this.doc);
  }

  hasMark(key: string): boolean {
    return this.doc.getMap('marks').has(key);
  }

  destroy(): void {
    this.provider.destroy();
    this.socket.destroy();
  }
}
