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
import { parseDocName, parseNotice } from '@neodb/model-doc';
import type { CollabPort, OpenLocal, Participant } from '../collabPort';
import { createSession, type Feed, type Link } from './session';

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

/** 연결 하나를 만드는 함수 — 시험은 가짜 provider를 끼운다 */
export interface LinkArgs {
  url: string;
  name: string;
  doc: Y.Doc;
  /** 세션 입력(세션이 만들어진 뒤에 부를 것 — connect는 비동기로 사건을 낸다) */
  feed: () => Feed;
  me: OpenLocal | null;
  WebSocket?: typeof WebSocket;
}
export interface LinkHandle {
  link: Link;
  isRemote(origin: unknown): boolean;
  /** 내 편집 가능 여부(인식 정보 mode) */
  setMode?(mode: 'edit' | 'view'): void;
}
export type LinkFactory = (a: LinkArgs) => LinkHandle;

const toBytes = (data: unknown): Uint8Array | null => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null);

/** @hocuspocus/provider 연결 */
export const providerLink: LinkFactory = ({ url, name, doc, feed, me, WebSocket: WS }) => {
  const Base = (WS ?? globalThis.WebSocket) as typeof WebSocket;
  // 소켓으로 실제 나가는 메시지를 세션에 알린다 — 쓰기 메시지 수 = 서버가 ACK로 셀 수
  class Counting extends Base {
    override send(data: Parameters<WebSocket['send']>[0]): void {
      const b = toBytes(data);
      if (b) feed().sent(b);
      super.send(data);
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
    document: doc,
    token: 'cookie',
    onSynced: ({ state }) => {
      if (state) feed().synced();
    },
    onStatus: ({ status }) => feed().status(status as 'connecting' | 'connected' | 'disconnected'),
    onStateless: ({ payload }) => {
      const n = parseNotice(payload);
      if (n) feed().notice(n);
    },
    onAuthenticationFailed: ({ reason }) => feed().closed(reason || 'session-invalid'),
    onClose: ({ event }) => feed().closed(event?.reason ?? ''),
  });
  provider.attach();
  const aw = provider.awareness;
  if (aw && me) {
    aw.setLocalStateField('user', { id: me.id, name: me.name });
    aw.setLocalStateField('mode', 'view');
    aw.on('change', () => feed().others(awarenessOthers(aw.getStates() as Map<number, Record<string, unknown>>, doc.clientID, me.id)));
  }
  return {
    link: {
      connect: () => void socket.connect(),
      disconnect: () => socket.disconnect(),
      destroy: () => {
        provider.destroy();
        socket.destroy();
      },
      setLocal: (l) => {
        if (!aw) return;
        aw.setLocalStateField('selected', l.selected);
        aw.setLocalStateField('editing', l.editing);
      },
    },
    isRemote: (origin) => origin === provider,
    setMode: (mode) => aw?.setLocalStateField('mode', mode),
  };
};

/** 문서 이름이 형식 밖이면 서버에 묻지 않고 not-found(존재 숨김과 같은 답) */
const deadLink: LinkFactory = ({ feed }) => ({
  link: {
    connect: () => queueMicrotask(() => feed().closed('not-found')),
    disconnect: () => {},
    destroy: () => {},
    setLocal: () => {},
  },
  isRemote: () => false,
});

/** 세션이 아직 만들어지지 않은 아주 짧은 사이(연결 시작 직후 동기 사건) — 버린다 */
const NOOP: Feed = { status() {}, synced() {}, notice() {}, closed() {}, sent() {}, others() {} };

export function hocusPort(o: { url?: () => string; link?: LinkFactory; WebSocket?: typeof WebSocket } = {}): CollabPort {
  return {
    open(name, _meta, local) {
      const doc = new Y.Doc();
      let feed: Feed | null = null;
      const make = parseDocName(name) ? (o.link ?? providerLink) : deadLink;
      const h = make({ url: (o.url ?? collabUrl)(), name, doc, feed: () => feed ?? NOOP, me: local, ...(o.WebSocket ? { WebSocket: o.WebSocket } : {}) });
      const r = createSession({ doc, name, link: h.link, isRemote: h.isRemote, openState: local?.state ?? null, ...(local?.touch ? { touch: local.touch } : {}) });
      feed = r.feed;
      if (h.setMode) {
        const setMode = h.setMode;
        let last: 'edit' | 'view' | null = null;
        const sync = () => {
          const s = r.session.getState();
          const m = s.conn === 'online' && !s.readOnly && !s.lock ? 'edit' : 'view';
          if (m !== last) setMode((last = m));
        };
        r.session.subscribe(sync);
      }
      return r.session;
    },
  };
}
