/**
 * 실제 collab 서버 포트(T-P2-406w) — @hocuspocus/provider 4.9.0으로 apps/collab(Hocuspocus)에 붙는다.
 * - 주소: 같은 출처 `ws(s)://<host>/collab`(운영 nginx location /collab · 개발 vite 프록시). 인증은 로그인 쿠키 neodb_sid — 브라우저가 WS 업그레이드에 붙인다.
 *   token 'cookie'는 provider가 인증 메시지를 보내게 하는 자리값일 뿐 서버는 쓰지 않는다(새 토큰 API 없음).
 * - 문서는 빈 Y.Doc으로 열고 서버본을 받는다(로컬에서 메타를 만들지 않음 — 조회 전용 연결이 쓰기를 보내지 않게).
 * - 저장 표시는 소켓으로 실제 나간 쓰기 메시지를 센다(collab messages.ts와 같은 판별) — provider가 끊긴 동안 쌓았다가 보내는 갱신까지.
 * - 재연결 시점은 세션(session.ts)이 갖는다 — provider 자체 재시도는 끈다(maxAttempts 1 · 닫히면 disconnect).
 * - 포트는 collabPort()를 처음 부를 때 만들고, WebSocket은 open 때 연다(가져오기만으로는 열지 않음 — vitest · jsdom).
 */
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { parseDocName, parseNotice, trackAppliedSeq } from '@neodb/model-doc';
import type { CollabPort, OpenLocal, Participant } from '../collabPort';
import { createSession, type Feed, type LinkHandle } from './session';

/** 같은 출처 collab 주소 */
export function collabUrl(loc: { protocol: string; host: string } = window.location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/collab`;
}

/** 접속자 색 — 디자인 토큰(--p-1 · --p-2)을 id로 고른다 */
const PALETTE = ['var(--p-1)', 'var(--p-2)'];
export function colorOf(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

/** 인식 정보 상태 → 나를 뺀 접속자(같은 사람의 다른 탭도 한 명으로) */
export function awarenessOthers(states: Map<number, Record<string, unknown>>, myClient: number, myId: string | null): Participant[] {
  const out = new Map<string, Participant>();
  for (const [client, st] of states) {
    if (client === myClient) continue;
    const u = st.user as { id?: unknown; name?: unknown } | undefined;
    if (!u || typeof u.id !== 'string' || u.id === myId) continue;
    const editing = typeof st.editing === 'string' ? st.editing : null;
    const prev = out.get(u.id);
    const mode = st.mode === 'edit' || prev?.mode === 'edit' ? 'edit' : 'view';
    out.set(u.id, { id: u.id, name: typeof u.name === 'string' ? u.name : u.id, mode, editing: editing ?? prev?.editing ?? null, color: colorOf(u.id) });
  }
  return [...out.values()];
}

/** 연결 하나를 만드는 함수 — 시험은 가짜 provider를 끼운다. 연결마다 자기 문서(wire)를 새로 만든다 */
export interface LinkArgs {
  url: string;
  name: string;
  /** 이 연결 전용 세션 입력 */
  feed: () => Feed;
  me: OpenLocal | null;
  WebSocket?: typeof WebSocket;
}
export type { LinkHandle };
export type LinkFactory = (a: LinkArgs) => LinkHandle;

const toBytes = (data: unknown): Uint8Array | null => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null);

/** 들어온 메시지가 서버의 동기화 1단계면 서버 상태 벡터 — [문서 이름][Sync 0][1단계 0][상태 벡터] */
export function serverStep1(raw: Uint8Array, name: string): Uint8Array | null {
  let i = 0;
  const uint = (): number => {
    let n = 0,
      mult = 1;
    for (;;) {
      if (i >= raw.length) return -1;
      const b = raw[i++]!;
      n += (b & 0x7f) * mult;
      if (b < 0x80) return n;
      mult *= 128;
    }
  };
  const len = uint();
  if (len < 0 || i + len > raw.length || new TextDecoder().decode(raw.subarray(i, i + len)) !== name) return null;
  i += len;
  if (uint() !== 0 || uint() !== 0) return null;
  const n = uint();
  return n >= 0 && i + n <= raw.length ? raw.slice(i, i + n) : null;
}

/** @hocuspocus/provider 연결 */
export const providerLink: LinkFactory = ({ url, name, feed, me, WebSocket: WS }) => {
  const wire = new Y.Doc();
  const Base = (WS ?? globalThis.WebSocket) as typeof WebSocket;
  // 소켓으로 나가려는 메시지를 세션에 묻는다 — 쓰기 메시지는 세션이 막을 수 있다(송신 차단), 보낸 것은 ACK로 셀 수
  class Counting extends Base {
    override send(data: Parameters<WebSocket['send']>[0]): void {
      const b = toBytes(data);
      if (b && !feed().sent(b)) return;
      super.send(data);
      if (b) feed().afterSent();
    }
  }
  const socket = new HocuspocusProviderWebsocket({
    url,
    WebSocketPolyfill: Counting,
    autoConnect: false,
    maxAttempts: 1,
    jitter: false,
    onMaxAttemptsFailed: () => feed().closed(''),
  });
  const provider = new HocuspocusProvider({
    websocketProvider: socket,
    name,
    document: wire,
    token: 'cookie',
    onSynced: ({ state }) => {
      if (state) feed().synced();
    },
    onStatus: ({ status }) => feed().status(status as 'connecting' | 'connected' | 'disconnected'),
    // 서버 1단계(상태 벡터) — provider가 2단계로 답하기 전에 세션에 알린다(이전 연결의 미확인 송신을 가린다)
    onMessage: ({ event }) => {
      const b = toBytes(event.data);
      const sv = b && serverStep1(b, name);
      if (sv) feed().serverSv(sv);
    },
    onStateless: ({ payload }) => {
      const n = parseNotice(payload);
      if (n) feed().notice(n);
    },
    onAuthenticationFailed: ({ reason }) => feed().closed(reason || 'session-invalid'),
    onClose: ({ event }) => feed().closed(event?.reason ?? ''),
  });
  provider.attach();
  // 반영 순번(T-P2-406s seq 알림) — provider(= 이 wire)마다 하나, destroy 때 해제(F-624)
  const applied = trackAppliedSeq(provider, (seq) => feed().applied(seq));
  const aw = provider.awareness;
  if (aw && me) {
    aw.setLocalStateField('user', { id: me.id, name: me.name });
    aw.setLocalStateField('mode', 'view');
    aw.on('change', () => feed().others(awarenessOthers(aw.getStates() as Map<number, Record<string, unknown>>, wire.clientID, me.id)));
  }
  return {
    wire,
    link: {
      connect: () => void socket.connect(),
      disconnect: () => socket.disconnect(),
      destroy: () => {
        applied.dispose();
        provider.destroy();
        socket.destroy();
        wire.destroy();
      },
      setLocal: (l) => {
        if (!aw) return;
        aw.setLocalStateField('selected', l.selected);
        aw.setLocalStateField('editing', l.editing);
      },
      sendRaw: (raw) => socket.send(raw),
    },
    isRemote: (origin) => origin === provider,
    setMode: (mode) => aw?.setLocalStateField('mode', mode),
  };
};

/** 문서 이름이 형식 밖이면 서버에 묻지 않고 not-found(존재 숨김과 같은 답) */
const deadLink: LinkFactory = ({ feed }) => ({
  wire: new Y.Doc(),
  link: {
    connect: () => queueMicrotask(() => feed().closed('not-found')),
    disconnect: () => {},
    destroy: () => {},
    setLocal: () => {},
    sendRaw: () => {},
  },
  isRemote: () => false,
});

export function hocusPort(o: { url?: () => string; link?: LinkFactory; WebSocket?: typeof WebSocket } = {}): CollabPort {
  return {
    open(name, _meta, local) {
      const doc = new Y.Doc();
      const make = parseDocName(name) ? (o.link ?? providerLink) : deadLink;
      let latest: LinkHandle | null = null;
      const r = createSession({
        doc,
        name,
        makeLink: (feed) => (latest = make({ url: (o.url ?? collabUrl)(), name, feed: () => feed, me: local, ...(o.WebSocket ? { WebSocket: o.WebSocket } : {}) })),
        openState: local?.state ?? null,
        ...(local?.touch ? { touch: local.touch } : {}),
      });
      let last: 'edit' | 'view' | null = null;
      let lastHandle: LinkHandle | null = null;
      r.session.subscribe((s) => {
        const h = latest;
        if (!h?.setMode) return;
        const m = s.conn === 'online' && !s.readOnly && !s.lock ? 'edit' : 'view';
        if (m === last && h === lastHandle) return;
        last = m;
        lastHandle = h;
        h.setMode(m);
      });
      return r.session;
    },
  };
}
