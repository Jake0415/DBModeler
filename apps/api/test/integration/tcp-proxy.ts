import net from 'node:net';
import { SESS_REV_APP_NAME } from '../../src/common/sess-rev.listener.js';

/**
 * 시험용 TCP 중계 — 앱 인스턴스와 Postgres 사이에 끼어 **회수 알림 수신 연결만**(또는 전부) 끊고 다시 붙지 못하게 막는다.
 * 수신 연결은 시작 패킷의 application_name(neodb-api:sess-rev)으로 알아본다. 요청 풀 연결은 그대로 지나간다.
 * 실제 장애(네트워크가 수신 연결만 끊김)를 시점에 기대지 않고 재현하려는 것.
 * trapConfirm은 수신 연결이 알림을 받고 보내는 ‘사용자 한 명 확인 질의’ 한 건만 골라 실패(끊김) · 무응답으로 만든다.
 * holdResync는 수신 연결이 다시 붙어 보내는 ‘다시 읽기’의 응답(과 그 뒤에 서버가 보낸 것)을 붙잡았다가 한 번에 내보낸다 —
 * ‘스냅샷 응답 바로 뒤에 회수 알림이 붙어 도착하는’ 순서를 시점에 기대지 않고 만든다.
 * 붙잡은 바이트는 서버 메시지 단위로 읽는다(hasRow · hasNotification) — ‘PostgreSQL이 그 값을 읽어 보냈다’ · ‘그 회수의 알림이 왔다’를
 * 질의가 지나간 것으로 짐작하지 않고 응답에서 직접 본다(TP104-28).
 */
/** 알림 확인 질의의 문장 조각 — 제품 코드(sess-rev.listener.ts confirm)가 보내는 문장과 같아야 한다 */
const CONFIRM_MARK = Buffer.from('FROM iam.users WHERE id = $1');
/** 다시 읽기 질의의 문장 조각 — 제품 코드(sess-rev.listener.ts resync)가 보내는 문장과 같아야 한다 */
const RESYNC_MARK = Buffer.from('FROM iam.users WHERE id = ANY($1');

/** 서버 → 클라이언트 메시지 종류(첫 바이트) */
const DATA_ROW = 0x44; // 'D'
const NOTIFICATION = 0x41; // 'A'

/** 서버 → 클라이언트 메시지를 차례로: 종류 1바이트 + 길이 4바이트(길이 자신 포함) + 본문. 끝이 잘린 메시지는 아직 오지 않은 것으로 친다 */
function* backendMessages(buf: Buffer): Generator<{ type: number; body: Buffer }> {
  for (let at = 0; at + 5 <= buf.length;) {
    const len = buf.readInt32BE(at + 1);
    if (len < 4 || at + 1 + len > buf.length) return;
    yield { type: buf[at]!, body: buf.subarray(at + 5, at + 1 + len) };
    at += 1 + len;
  }
}
/** DataRow 본문(열 수 2바이트 + 열마다 길이 4바이트 + 값) → 열 값(글자 형식). NULL(길이 -1)은 null */
function rowValues(body: Buffer): Array<string | null> {
  const out: Array<string | null> = [];
  let at = 2;
  for (let left = body.readInt16BE(0); left > 0; left--) {
    const len = body.readInt32BE(at);
    at += 4;
    if (len < 0) { out.push(null); continue; }
    out.push(body.toString('utf8', at, at + len));
    at += len;
  }
  return out;
}
/** NotificationResponse 본문(보낸 프로세스 4바이트 + 채널 + 0바이트 + payload + 0바이트) */
function notificationOf(body: Buffer): { channel: string; payload: string } {
  const channelEnd = body.indexOf(0, 4);
  const payloadEnd = body.indexOf(0, channelEnd + 1);
  return { channel: body.toString('utf8', 4, channelEnd), payload: body.toString('utf8', channelEnd + 1, payloadEnd) };
}

interface Pair { client: net.Socket; upstream: net.Socket; listener: boolean }
interface Hold { pair: Pair | null; chunks: Buffer[]; onData: ((b: Buffer) => void) | null }

/** 붙잡아 둔 다시 읽기 응답 */
export interface HeldReply {
  /** 다시 읽기 질의가 지나갔고, 그 뒤 서버가 보낸 것을 붙잡고 있는가 */
  readonly holding: boolean;
  /**
   * 붙잡아 둔 응답에 앞 열들이 그 값들인 행(DataRow)이 있는가 — 예: hasRow('kim', '3').
   * 질의가 지나간 것(holding)만으로는 서버가 그 값을 읽었다고 할 수 없다 — 행이 응답으로 온 것을 봐야 ‘스냅샷은 그 값이었다’가 된다
   */
  hasRow(...cols: string[]): boolean;
  /** 붙잡아 둔 것에 그 채널의 알림(NotificationResponse)이 있고, payload(JSON)의 값이 want와 같은가 */
  hasNotification(channel: string, want: Record<string, unknown>): boolean;
  /** 붙잡아 둔 것을 한 조각으로 앱에 보내고, 그 뒤는 다시 그대로 흘려보낸다 */
  release(): void;
}

export class PgProxy {
  private readonly pairs = new Set<Pair>();
  private mode: 'open' | 'no-listeners' | 'closed' = 'open';
  private trap: 'cut' | 'swallow' | null = null;
  private trapCount = 0;
  private held: Hold | null = null;
  private constructor(private readonly server: net.Server, readonly port: number) {}

  static async start(targetHost: string, targetPort: number): Promise<PgProxy> {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const self = new PgProxy(server, (server.address() as net.AddressInfo).port);
    server.on('connection', (client) => self.accept(client, targetHost, targetPort));
    return self;
  }

  private accept(client: net.Socket, targetHost: string, targetPort: number) {
    const marker = Buffer.from(SESS_REV_APP_NAME);
    client.on('error', () => {});
    client.once('data', (first: Buffer) => {
      const listener = first.includes(marker);
      if (this.mode === 'closed' || (listener && this.mode === 'no-listeners')) { client.destroy(); return; }
      const upstream = net.connect(targetPort, targetHost);
      const pair: Pair = { client, upstream, listener };
      this.pairs.add(pair);
      const drop = () => { client.destroy(); upstream.destroy(); this.pairs.delete(pair); };
      upstream.on('error', drop); upstream.on('close', drop); client.on('close', drop);
      upstream.write(first);
      upstream.pipe(client);
      if (!listener) { client.pipe(upstream); return; }
      client.on('data', (buf: Buffer) => {
        if (this.trap && buf.includes(CONFIRM_MARK)) {
          const kind = this.trap;
          this.trap = null;
          this.trapCount++;
          if (kind === 'cut') { this.mode = 'no-listeners'; drop(); } // 질의가 서버에 닿기 전에 연결이 끊긴다 → 확인 질의 오류
          return; // swallow: 서버에 전하지 않는다 → 응답이 영영 오지 않는다(시간 초과)
        }
        const h = this.held;
        if (h && !h.pair && buf.includes(RESYNC_MARK)) { // 이 질의의 응답부터 붙잡는다
          h.pair = pair;
          h.onData = (b) => { h.chunks.push(b); };
          upstream.unpipe(client);
          upstream.on('data', h.onData);
          upstream.resume();
        }
        upstream.write(buf);
      });
    });
  }

  /** 접속 문자열의 호스트 · 포트를 이 중계로 바꾼다 */
  urlFor(directUrl: string): string {
    const u = new URL(directUrl);
    u.hostname = '127.0.0.1';
    u.port = String(this.port);
    return u.toString();
  }
  /** 수신 연결을 끊고, 다시 붙는 것도 막는다 */
  cutListeners() {
    this.mode = 'no-listeners';
    for (const p of [...this.pairs]) if (p.listener) { p.client.destroy(); p.upstream.destroy(); }
  }
  /** 모든 연결(요청 풀 포함)을 끊고 막는다 — DB 전체 단절 */
  cutAll() {
    this.mode = 'closed';
    for (const p of [...this.pairs]) { p.client.destroy(); p.upstream.destroy(); }
  }
  /**
   * 수신 연결이 다음에 보내는 알림 확인 질의 한 건에 덫을 놓는다.
   * cut = 그 순간 수신 연결을 끊고 다시 붙지 못하게 막는다(확인 질의 오류) · swallow = 그 질의를 서버에 전하지 않는다(응답 없음)
   */
  trapConfirm(kind: 'cut' | 'swallow') { this.trap = kind; }
  /**
   * 수신 연결이 다음에 보내는 다시 읽기 질의의 응답부터 붙잡는다(질의는 서버에 그대로 간다 — 스냅샷은 그때 읽힌다).
   * release 전까지 서버가 그 연결로 보낸 것(뒤따르는 알림 포함)은 앱에 가지 않는다.
   */
  holdResync(): HeldReply {
    const h: Hold = { pair: null, chunks: [], onData: null };
    this.held = h;
    const messages = () => [...backendMessages(Buffer.concat(h.chunks))];
    return {
      get holding() { return h.pair !== null; },
      hasRow: (...cols) => messages().some((m) => {
        if (m.type !== DATA_ROW) return false;
        const row = rowValues(m.body);
        // 앞 열들(id · rev)이 같은 행 — 뒤에 회수 이유를 정하는 상태 열(status · until — F-1242)이 더 온다
        return row.length >= cols.length && cols.every((v, i) => row[i] === v);
      }),
      hasNotification: (channel, want) => messages().some((m) => {
        if (m.type !== NOTIFICATION) return false;
        const n = notificationOf(m.body);
        if (n.channel !== channel) return false;
        let sent: unknown;
        try { sent = JSON.parse(n.payload); } catch { return false; }
        return !!sent && typeof sent === 'object' && Object.entries(want).every(([k, v]) => (sent as Record<string, unknown>)[k] === v);
      }),
      release: () => {
        if (this.held === h) this.held = null;
        const p = h.pair;
        if (!p) return;
        if (h.onData) p.upstream.off('data', h.onData);
        if (p.client.destroyed || p.upstream.destroyed) return;
        p.client.write(Buffer.concat(h.chunks)); // 한 조각 — 스냅샷 응답과 알림이 같은 읽기에서 차례로 처리된다
        h.chunks = [];
        p.upstream.pipe(p.client);
      },
    };
  }
  /** 덫에 걸린 확인 질의 수 */
  get trapped() { return this.trapCount; }
  allow() { this.mode = 'open'; }
  get listenerCount() { return [...this.pairs].filter((p) => p.listener).length; }
  async close() {
    for (const p of [...this.pairs]) { p.client.destroy(); p.upstream.destroy(); }
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}
