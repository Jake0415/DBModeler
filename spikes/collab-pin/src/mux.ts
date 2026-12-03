// 시험용 다중 연결 클라이언트 — 소켓 하나에 같은 문서의 연결(세션)을 여럿 싣고, 여러 프레임을 **한 번의 TCP 쓰기**로 보낸다.
//
// Hocuspocus 4는 메시지 주소를 `문서 이름\0세션`으로 쓰면 한 WebSocket에 같은 문서의 연결을 여럿 둔다(provider의 sessionAwareness).
// 서버의 ws는 한 번에 읽은 TCP 조각에 든 프레임들을 같은 틱에 차례로 내보내므로(allowSynchronousEvents 기본 켜짐),
// 그 프레임들은 같은 틱에 연결별 큐로 들어가고 훅을 기다리는(await) 자리마다 서로 엇갈려 처리된다 —
// ‘한 연결의 판정과 적용 사이에 다른 연결의 판정이 끼어드는’ 바로 그 경로다(연결마다 소켓이 따로면 메시지마다 틱이 달라 생기지 않는다).
// 실제 provider(전역 WebSocket)로는 여러 프레임을 한 조각으로 묶어 보낼 수 없어서 WebSocket 틀(RFC 6455)을 직접 짠다.
//
// 이 클라이언트의 연결은 자기 문서의 편집을 스스로 보내지 않는다 — 쓰기는 frame()으로 만든 프레임뿐이다(서버의 SyncStep1에도 답하지 않는다).
// 받는 쪽은 그대로 따른다: 서버본(SyncStep2) · 방송(Update)을 연결마다의 문서에 적용하고, 판정(SyncStatus) · 알림 · 끊김 사유를 연결별로 모은다.
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { waitFor } from './client.ts';
import type { RejectNotice } from './client.ts';
import type { ProbeReply } from './protocol.ts';

const MSG_SYNC = 0;
const MSG_AUTH = 2;
const MSG_SYNC_REPLY = 4;
const MSG_STATELESS = 5;
const MSG_CLOSE = 7;
const MSG_SYNC_STATUS = 8;
const AUTH_TOKEN = 0;
const AUTH_DENIED = 1;
const AUTH_OK = 2;
const SYNC_STEP1 = 0;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;

const WS_TEXT = 0x1;
const WS_BINARY = 0x2;
const WS_CLOSE = 0x8;
const WS_PING = 0x9;
const WS_PONG = 0xa;

/** 클라이언트 → 서버 WebSocket 프레임 하나(FIN · 마스크) */
function wsFrame(opcode: number, payload: Uint8Array): Buffer {
  const len = payload.byteLength;
  const head = len < 126 ? 2 : len < 65_536 ? 4 : 10;
  const out = Buffer.allocUnsafe(head + 4 + len);
  out[0] = 0x80 | opcode;
  if (len < 126) out[1] = 0x80 | len;
  else if (len < 65_536) {
    out[1] = 0x80 | 126;
    out.writeUInt16BE(len, 2);
  } else {
    out[1] = 0x80 | 127;
    out.writeBigUInt64BE(BigInt(len), 2);
  }
  const mask = randomBytes(4);
  mask.copy(out, head);
  for (let i = 0; i < len; i++) out[head + 4 + i] = payload[i] ^ mask[i & 3];
  return out;
}

/** 소켓 하나에 실린 문서 연결 하나(주소 = 문서 이름\0세션) */
export class MuxSession {
  readonly address: string;
  /** 이 연결이 받은 서버본 + 방송 */
  readonly doc = new Y.Doc();
  /** 서버가 이 연결에 알려 준 연결 id(hello 알림) */
  connId: string | null = null;
  scope: string | null = null;
  denied: string | null = null;
  synced = false;
  /** 이 연결로 보낸 쓰기 메시지의 판정(SyncStatus) — 서버가 답한 순서 = 보낸 순서. statusAt = 그 판정을 받은 때(performance.now()) */
  statuses: boolean[] = [];
  statusAt: number[] = [];
  ackedCount = 0;
  ackedSeq = 0;
  rejectNotices: RejectNotice[] = [];
  /** 서버가 이 문서 연결을 끊으며 보낸 사유(CLOSE 메시지) */
  closeReasons: string[] = [];
  probes: ProbeReply[] = [];

  constructor(doc: string, sessionId: string) {
    this.address = `${doc}\0${sessionId}`;
  }

  /**
   * 이 연결 주소로 된 동기화 프레임. kind에 숫자를 주면 그 값을 Sync 하위형으로 그대로 싣는다(서버가 지원하지 않는 하위형).
   * update는 손으로 만든 갱신이어도 된다 — 이 연결의 문서는 거치지 않는다.
   */
  frame(kind: 'update' | 'step2' | number, update: Uint8Array): Uint8Array {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, this.address);
    encoding.writeVarUint(e, MSG_SYNC);
    encoding.writeVarUint(e, kind === 'update' ? SYNC_UPDATE : kind === 'step2' ? SYNC_STEP2 : kind);
    encoding.writeVarUint8Array(e, update);
    return encoding.toUint8Array(e);
  }

  /** 이 연결을 스스로 닫는 프레임(provider가 destroy 때 보내는 CLOSE 메시지와 같다) — 서버는 받는 대로 이 문서 연결을 떼어 낸다 */
  closeFrame(): Uint8Array {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, this.address);
    encoding.writeVarUint(e, MSG_CLOSE);
    return encoding.toUint8Array(e);
  }

  /**
   * 채움 프레임 — 문서를 바꾸지 않는 메시지. 이 연결의 큐에서 메시지 하나만큼 자리를 차지해, 뒤따르는 프레임의 처리를 그만큼 늦춘다
   * (같은 틱에 도는 다른 연결의 처리와 엇갈리는 자리를 옮길 때 쓴다). 두 종류는 서버에서 처리에 드는 마이크로태스크 수가 다르다 — 섞으면 자리를 촘촘히 옮길 수 있다:
   *  'note' = 서버가 흘려 보내는 stateless(모르는 요청) · 'read' = 읽기(SyncStep1 — beforeSync 훅을 한 번 더 기다린다. 서버는 서버본으로 답한다)
   */
  fillerFrame(kind: 'note' | 'read' = 'note'): Uint8Array {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, this.address);
    if (kind === 'note') {
      encoding.writeVarUint(e, MSG_STATELESS);
      encoding.writeVarString(e, JSON.stringify({ t: 'noop' }));
    } else {
      encoding.writeVarUint(e, MSG_SYNC);
      encoding.writeVarUint(e, SYNC_STEP1);
      encoding.writeVarUint8Array(e, Y.encodeStateVector(new Y.Doc()));
    }
    return encoding.toUint8Array(e);
  }

  hasMark(key: string): boolean {
    return this.doc.getMap('marks').has(key);
  }
}

export class MuxSocket {
  private readonly socket: net.Socket;
  private inbuf: Buffer = Buffer.alloc(0);
  private fragments: Buffer[] = [];
  private readonly sessions = new Map<string, MuxSession>();
  closed = false;
  /** 한 번의 TCP 쓰기로 보낸 묶음 수 · 그 안의 프레임 수 */
  writes = 0;
  framesSent = 0;

  private constructor(socket: net.Socket, rest: Buffer) {
    this.socket = socket;
    socket.on('data', (chunk: Buffer) => this.onData(chunk));
    socket.on('close', () => {
      this.closed = true;
    });
    socket.on('error', () => {
      this.closed = true;
    });
    if (rest.length > 0) this.onData(rest);
  }

  /** WebSocket 악수(HTTP Upgrade)까지 */
  static connect(wsUrl: string, timeoutMs = 5_000): Promise<MuxSocket> {
    const url = new URL(wsUrl);
    return new Promise<MuxSocket>((resolve, reject) => {
      const socket = net.connect({ host: url.hostname, port: Number(url.port) });
      socket.setNoDelay(true);
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error(`WebSocket 악수 시간 초과(${wsUrl})`));
      }, timeoutMs);
      let head: Buffer = Buffer.alloc(0);
      const onHead = (chunk: Buffer): void => {
        head = Buffer.concat([head, chunk]);
        const end = head.indexOf('\r\n\r\n');
        if (end === -1) return;
        socket.off('data', onHead);
        clearTimeout(timer);
        const status = head.subarray(0, head.indexOf('\r\n')).toString('latin1');
        if (!/^HTTP\/1\.1 101\b/.test(status)) {
          socket.destroy();
          reject(new Error(`WebSocket 악수 거부: ${status}`));
          return;
        }
        resolve(new MuxSocket(socket, head.subarray(end + 4)));
      };
      socket.on('data', onHead);
      socket.once('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      socket.once('connect', () => {
        socket.write(
          [
            `GET ${url.pathname || '/'} HTTP/1.1`,
            `Host: ${url.host}`,
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
            'Sec-WebSocket-Version: 13',
            '\r\n',
          ].join('\r\n'),
        );
      });
    });
  }

  private onData(chunk: Buffer): void {
    this.inbuf = this.inbuf.length === 0 ? chunk : Buffer.concat([this.inbuf, chunk]);
    for (;;) {
      const buf = this.inbuf;
      if (buf.length < 2) return;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        off = 10;
      }
      if (buf.length < off + len) return;
      const fin = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const payload = buf.subarray(off, off + len); // 서버 → 클라이언트 프레임은 마스크하지 않는다
      this.inbuf = buf.subarray(off + len);
      if (opcode === WS_PING) this.socket.write(wsFrame(WS_PONG, payload));
      else if (opcode === WS_CLOSE) this.socket.end();
      else if (opcode === WS_BINARY || opcode === WS_TEXT || opcode === 0) {
        this.fragments.push(payload);
        if (!fin) continue;
        const whole = this.fragments.length === 1 ? this.fragments[0] : Buffer.concat(this.fragments);
        this.fragments = [];
        if (opcode !== WS_TEXT) this.onMessage(whole);
      }
    }
  }

  private onMessage(data: Uint8Array): void {
    const d = decoding.createDecoder(data);
    const s = this.sessions.get(decoding.readVarString(d));
    if (!s) return;
    const type = decoding.readVarUint(d);
    if (type === MSG_AUTH) {
      const sub = decoding.readVarUint(d);
      if (sub === AUTH_OK) s.scope = decoding.readVarString(d);
      else if (sub === AUTH_DENIED) s.denied = decoding.readVarString(d);
    } else if (type === MSG_SYNC || type === MSG_SYNC_REPLY) {
      const sub = decoding.readVarUint(d);
      if (sub !== SYNC_STEP2 && sub !== SYNC_UPDATE) return; // 서버의 SyncStep1에는 답하지 않는다(위 설명)
      Y.applyUpdate(s.doc, decoding.readVarUint8Array(d), 'server');
      if (sub === SYNC_STEP2) s.synced = true;
    } else if (type === MSG_SYNC_STATUS) {
      s.statuses.push(decoding.readVarUint(d) === 1);
      s.statusAt.push(performance.now());
    } else if (type === MSG_STATELESS) {
      const m = JSON.parse(decoding.readVarString(d)) as { t: string } & Record<string, unknown>;
      if (m.t === 'hello') s.connId = m.conn as string;
      else if (m.t === 'ack') {
        s.ackedCount += m.n as number;
        s.ackedSeq = Math.max(s.ackedSeq, m.seq as number);
      } else if (m.t === 'reject') s.rejectNotices.push({ reason: m.reason as string, seq: m.seq as number });
      else if (m.t === 'probe') s.probes.push(m as unknown as ProbeReply);
    } else if (type === MSG_CLOSE) {
      s.closeReasons.push(decoding.readVarString(d));
    }
  }

  /** 같은 소켓에 문서 연결(세션)을 하나 더 연다 — 인증 + 서버본 받기(SyncStep1 → SyncStep2)까지 */
  async open(doc: string, token: string, timeoutMs = 5_000): Promise<MuxSession> {
    const s = new MuxSession(doc, randomBytes(6).toString('hex'));
    this.sessions.set(s.address, s);
    const auth = encoding.createEncoder();
    encoding.writeVarString(auth, s.address);
    encoding.writeVarUint(auth, MSG_AUTH);
    encoding.writeVarUint(auth, AUTH_TOKEN);
    encoding.writeVarString(auth, token);
    this.sendTogether([encoding.toUint8Array(auth)]);
    await waitFor(() => s.scope !== null || s.denied !== null || this.closed, timeoutMs, `다중 연결 인증(${doc})`);
    if (s.scope === null) throw new Error(`다중 연결 접속 거부: ${s.denied ?? '소켓 닫힘'}`);
    const step1 = encoding.createEncoder();
    encoding.writeVarString(step1, s.address);
    encoding.writeVarUint(step1, MSG_SYNC);
    encoding.writeVarUint(step1, SYNC_STEP1);
    encoding.writeVarUint8Array(step1, Y.encodeStateVector(s.doc));
    this.sendTogether([encoding.toUint8Array(step1)]);
    await waitFor(() => s.synced || this.closed, timeoutMs, `다중 연결 첫 동기화(${doc})`);
    if (!s.synced) throw new Error('다중 연결: 첫 동기화 전에 소켓이 닫혔다');
    return s;
  }

  /**
   * 여러 Hocuspocus 메시지를 WebSocket 프레임 여러 개로 만들어 **한 번의 TCP 쓰기**로 싣는다.
   * 서버는 이 조각을 한 번에 읽어, 든 프레임들을 같은 틱에 연결별 큐로 나눠 넣는다(64KB를 넘기지 않게 쓴다 — 한 번의 읽기에 다 들어가는 크기).
   * 돌려주는 값은 쓴 때(performance.now()).
   */
  sendTogether(messages: Uint8Array[]): number {
    return this.write(
      messages.map((m) => wsFrame(WS_BINARY, m)),
      messages.length,
    );
  }

  /**
   * sendTogether와 같되 조각 끝에 **WebSocket 닫기 프레임**(1001 — 떠남)을 붙인다: 탭을 닫는 브라우저가 마지막 편집들과 닫기를 잇달아 보낸 경우.
   * 서버는 이 조각의 프레임들을 연결별 큐에 넣은 바로 그 틱에 소켓이 닫히는 중임을 안다 — 큐에 든 메시지는 그 뒤에 처리되고, 답은 나가지 못한다
   * (Hocuspocus는 닫히는 소켓으로 보내려는 순간 그 문서 연결을 떼어 낸다).
   */
  sendTogetherAndClose(messages: Uint8Array[]): number {
    const leaving = Buffer.alloc(2);
    leaving.writeUInt16BE(1001, 0);
    return this.write([...messages.map((m) => wsFrame(WS_BINARY, m)), wsFrame(WS_CLOSE, leaving)], messages.length);
  }

  private write(frames: Buffer[], messages: number): number {
    const bytes = Buffer.concat(frames);
    if (bytes.length > 60_000) throw new Error(`한 조각에 싣기에는 크다(${bytes.length}바이트) — 서버가 한 번에 읽지 못할 수 있다`);
    this.writes++;
    this.framesSent += messages;
    const at = performance.now();
    this.socket.write(bytes);
    return at;
  }

  /** 세션마다 판정(SyncStatus) 수 + 끊김 수가 기대한 만큼 모일 때까지 */
  async judged(expect: Map<MuxSession, number> | [MuxSession, number][], timeoutMs = 10_000): Promise<void> {
    const want = [...expect];
    await waitFor(() => want.every(([s, n]) => s.statuses.length + s.closeReasons.length >= n) || this.closed, timeoutMs, '다중 연결 쓰기 판정');
  }

  /**
   * 보낸 것을 다 내보낸 뒤 소켓을 닫는다(TCP FIN) — 서버는 앞서 쓴 조각을 읽은 **뒤에** 소켓이 닫힌 것을 안다.
   * destroy()는 아직 나가지 않은 조각을 버릴 수 있어서, '보내고 곧바로 끊긴 클라이언트'를 흉내 낼 때는 이것을 쓴다.
   */
  end(): void {
    this.closed = true;
    this.socket.end();
  }

  destroy(): void {
    this.closed = true;
    this.socket.destroy();
  }
}
