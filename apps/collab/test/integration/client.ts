// 시험 클라이언트 — @hocuspocus/provider 4.9.0 + 쿠키 · Origin 머리(브라우저처럼). 알림(ServerNotice) · 닫기 사유 · 인증 거부를 모은다.
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { parseNotice, type ServerNotice } from '@neodb/model-doc';
import { MSG_SYNC, MSG_SYNC_REPLY, outgoingKind } from '../../src/send-gate.js';

export async function waitFor(pred: () => boolean, ms = 10_000, what = '조건'): Promise<void> {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error(`${what}을(를) ${ms}ms 안에 만족하지 못했습니다`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

export interface ClientOptions { url: string; name: string; cookie?: string; origin?: string; doc?: Y.Doc; holdSync?: boolean }

export class TestClient {
  readonly doc: Y.Doc;
  readonly provider: HocuspocusProvider;
  readonly socket: HocuspocusProviderWebsocket;
  readonly notices: ServerNotice[] = [];
  readonly closeReasons: string[] = [];
  authFailure: string | null = null;
  synced = false;
  /** 받은 seq 알림마다 — 그 순간의 문서 상태(encodeStateAsUpdate) · 첫 동기화(SyncStep2)를 받은 뒤였는가 */
  readonly seqSeen: { seq: number; state: Uint8Array; synced: boolean }[] = [];
  /** holdSync — 붙든 동기화 메시지(보내기 함수). null이면 붙들지 않음 */
  heldSync: (() => void)[] | null = null;

  /** 붙든 동기화 메시지를 순서대로 보내고 더는 붙들지 않는다 */
  releaseSync(): void {
    const q = this.heldSync ?? [];
    this.heldSync = null;
    for (const f of q) f();
  }

  private constructor(o: ClientOptions) {
    this.doc = o.doc ?? new Y.Doc();
    const headers: Record<string, string> = {};
    if (o.cookie) headers.cookie = `neodb_sid=${o.cookie}`;
    if (o.origin) headers.origin = o.origin;
    const held = (): (() => void)[] | null => this.heldSync;
    const WS = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, { protocols, headers } as unknown as string[]);
      }
      // holdSync(T-P2-406s 수정 1): 동기화 메시지(Sync · SyncReply — 첫 SyncStep1 포함)를 releaseSync까지 붙든다 — 등록된 뒤 첫 동기화 전 구간을 시험하려고
      override send(data: Parameters<WebSocket['send']>[0]): void {
        const raw = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
        const k = raw ? outgoingKind(raw) : null;
        const q = held();
        if (q !== null && k !== null && (k.type === MSG_SYNC || k.type === MSG_SYNC_REPLY)) {
          q.push(() => super.send(data));
          return;
        }
        super.send(data);
      }
    };
    if (o.holdSync) this.heldSync = [];
    this.socket = new HocuspocusProviderWebsocket({ url: o.url, WebSocketPolyfill: WS, delay: 50, minDelay: 50, maxDelay: 200, jitter: false });
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket,
      name: o.name,
      document: this.doc,
      token: 'cookie', // 인증은 쿠키 — 토큰 값은 쓰지 않는다
      onSynced: () => { this.synced = true; },
      onAuthenticationFailed: ({ reason }) => { this.authFailure = reason; },
      onStateless: ({ payload }) => {
        const n = parseNotice(payload);
        if (!n) return;
        this.notices.push(n);
        // 반영 순번 알림(T-P2-406s) — 받은 순간의 문서 상태 · 첫 동기화를 받았는지를 알림마다 따로 남긴다
        if (n.t === 'seq') this.seqSeen.push({ seq: n.seq, state: Y.encodeStateAsUpdate(this.doc), synced: this.synced });
      },
      onClose: ({ event }) => { this.closeReasons.push(event?.reason ?? ''); this.synced = false; },
    });
    this.provider.attach();
  }

  /** 접속만 시작한다(기다리지 않음) — 인증 중에 소켓을 닫는 시험용 */
  static start(o: ClientOptions): TestClient {
    return new TestClient(o);
  }

  /** 접속 + 첫 동기화. 거부되면 { denied } */
  static async tryOpen(o: ClientOptions, ms = 10_000): Promise<{ client: TestClient; denied: string | null }> {
    const c = new TestClient(o);
    // 성공 = 첫 동기화 + state 알림(등록 직후 재판정 뒤에 온다). 인증 뒤 등록 직후에 닫히는 경우도 끝으로 본다 — 그때 denied = 닫기 사유
    await waitFor(() => (c.synced && c.of('state').length > 0) || c.authFailure !== null || c.closeReasons.some((r) => r !== ''), ms, `접속(${o.name})`);
    return { client: c, denied: c.synced ? null : (c.authFailure ?? c.closeReasons.find((r) => r !== '') ?? null) };
  }

  static async open(o: ClientOptions): Promise<TestClient> {
    const { client, denied } = await TestClient.tryOpen(o);
    if (denied) { client.destroy(); throw new Error(`접속 거부: ${denied}`); }
    return client;
  }

  of<T extends ServerNotice['t']>(t: T): Extract<ServerNotice, { t: T }>[] {
    return this.notices.filter((n) => n.t === t) as Extract<ServerNotice, { t: T }>[];
  }

  /** 받은 저장 ACK의 n 합 · 마지막 seq */
  get acked(): number { return this.of('ack').reduce((s, a) => s + a.n, 0); }
  get lastAckSeq(): number { return this.of('ack').at(-1)?.seq ?? 0; }
  get readOnly(): boolean | null { return this.of('state').at(-1)?.readOnly ?? null; }

  destroy(): void {
    this.provider.destroy();
    this.socket.destroy();
  }
}
