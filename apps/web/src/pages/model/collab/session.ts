/**
 * 공동 편집 세션 상태 기계(T-P2-406w) — provider 없이 시험할 수 있는 순수 부분.
 * 입력: 연결 상태 · 첫 동기화 · stateless 알림(ServerNotice) · 닫기 사유 · 나가려는 원시 메시지 · 서버 상태 벡터 · 로컬 편집 · 타이머
 * → 출력: SessionState · SessionEvent · 송신 허용 여부.
 *
 * 문서 셋(수정 1 — ‘서버에 들어가지 못한 편집’과 ‘재연결 때 보낼 문서’를 분리, 리뷰 TP2406w-02 ~ 05):
 * - ui: 화면이 고치는 문서(session.doc). 서버에서 온 갱신도 여기에 반영된다.
 * - wire: provider에 붙은 문서 — 실제로 보내기로 한 것 + 서버에서 온 것만. 끊김 · 잠김 · 저장 실패 · 거부 중의 편집은 wire로 넘기지 않는다
 *   (provider가 끊긴 동안 개별 갱신을 쌓았다가 동기화 응답보다 먼저 보내는 일이 없다 — 02).
 * - base: 서버가 가진 것으로 확인된 상태(서버에서 온 갱신 + ACK된 송신 + 재연결 때 서버 상태 벡터로 확인된 송신). held = ui − base(04).
 *
 * 규칙(설계 §13.1 266 ~ 281 · 02-flows §5.6.1 · 목업 model.html saveData 390 ~ 418 · setOffline 1730 ~ 1740):
 * - 접속 완료 = 첫 동기화 + state 알림 둘 다. 처음 접속 전에는 편집을 막는다.
 * - 저장 표시: ACK를 받을 송신(동기화 2단계 포함)이 하나라도 남거나 확인 안 된 편집이 있으면 ‘저장 중’(01). 조회 전용 연결의 2단계는 보내지 않는다(서버가 ACK하지 않음).
 * - 끊김: 로컬 편집은 허용(ui에만), 재연결 때 서버 상태 벡터 기준으로 한 번만 보낸다 — 2단계 응답(이전 연결의 미확인 송신)을 먼저, 그 뒤 끊긴 동안의 편집을 갱신 하나로.
 * - 송신 차단: 잠김 · 저장 실패 · 거부 · 보관(held) · rate-limited 대기 · 조회 전용 연결이면 쓰기 메시지를 소켓으로 내보내지 않는다(03).
 * - 거부(reject): 서버 상태 벡터로 떼어(held) 두고 끊는다 — 다시 보내지 않는다(D-040 ② · F-105). rate-limited만 새 wire로 서버본을 받고 떼어 둔 갱신을 한 번 적용(05 · D-051).
 * - 저장 실패 → 다시 연결: 이전 연결의 미확인 송신은 새 연결의 서버 상태 벡터에 들어 있고 서버가 복구(state readOnly false)되면 저장된 것으로 본다(06).
 *   서버 상태 벡터에 없으면 서버가 잃은 편집 — 보관(held)하고 편집을 막는다(자동 재전송 없음).
 * - 타이머는 이 세션 하나가 갖는다(F-468).
 */
import * as Y from 'yjs';
import { transactAtomic, type DenyReason, type DocState, type RejectReason, type ServerNotice } from '@neodb/model-doc';
import type { ModelSaveState } from '../../model-confirm/types';
import {
  LOCK_WHY,
  eventHub,
  type ConnState,
  type LockReason,
  type ModelSession,
  type OpenLocal,
  type Participant,
  type ReconnectResult,
  type SaveState,
  type SessionState,
} from '../collabPort';
import { createActivity } from './activity';

/** provider를 감싼 연결 — 재연결 시점은 세션이 정하므로 provider 자체 재시도는 쓰지 않는다 */
export interface Link {
  /** 지금 연결 시도 */
  connect(): void;
  /** 연결을 끊고 자동 재시도를 멈춘다 */
  disconnect(): void;
  destroy(): void;
  /** 인식 정보(내 선택 · 편집 중 엔터티) */
  setLocal(local: { selected: string | null; editing: string | null }): void;
}
/** 연결 하나(provider + 그 문서 wire) */
export interface LinkHandle {
  link: Link;
  /** provider에 붙은 문서 — 처음엔 비어 있고 서버본을 받는다 */
  wire: Y.Doc;
  /** 이 wire 갱신이 서버에서 온 것인가(provider origin) */
  isRemote(origin: unknown): boolean;
  /** 내 편집 가능 여부(인식 정보 mode) */
  setMode?(mode: 'edit' | 'view'): void;
}
/** provider → 세션 입력 */
export interface Feed {
  status(s: 'connecting' | 'connected' | 'disconnected'): void;
  synced(): void;
  notice(n: ServerNotice): void;
  /** 연결 닫힘 · 인증 거부 — 사유 글(DenyReason, 네트워크 끊김이면 빈 글) */
  closed(reason: string): void;
  /** 소켓으로 나가려는 원시 메시지 — false면 내보내지 않는다(송신 차단) */
  sent(raw: Uint8Array): boolean;
  /** 메시지를 소켓으로 내보낸 뒤 */
  afterSent(): void;
  /** 서버의 동기화 1단계 — 서버 상태 벡터(Y.encodeStateVector) */
  serverSv(sv: Uint8Array): void;
  others(list: Participant[]): void;
}
export interface SessionInit {
  /** 화면 문서(ui) */
  doc: Y.Doc;
  name: string;
  /** 연결 하나를 만든다 — 처음 · rate-limited 재시도(새 wire) 때 부른다. feed는 그 연결 전용(이전 연결의 늦은 사건은 버린다) */
  makeLink(feed: Feed): LinkHandle;
  /** 열 때 화면이 받은 버전 상태 */
  openState?: DocState | null;
  touch?: OpenLocal['touch'];
}

/** 재연결 지연(ms) — 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초 */
export const BACKOFF: readonly number[] = [1000, 2000, 4000, 8000, 16000, 30000];

/** 포트 조회 전용 이유 — 흐린 도구 툴팁 끝 · 편집을 막는 토스트(runtimeBlock) 글 */
export const RO = {
  connecting: '서버와 연결하는 중입니다 — 연결되면 편집할 수 있습니다',
  start: '서버가 이 연결을 조회 전용으로 열었습니다 — 편집 권한을 확인하세요',
  changed: '편집 권한이 바뀌었습니다 — 새로고침하세요',
  saveFailed: '서버 저장 실패로 잠시 조회 전용입니다 — 서버가 복구되면 다시 편집할 수 있습니다',
  rateWait: '서버가 잠시 쓰기를 늦추고 있습니다 — 다시 연결해 저장하는 동안 기다려 주세요',
  rejected: '이 탭에서는 더 편집할 수 없습니다 — 새로고침하세요',
} as const;

/** ui에 반영하는 서버 갱신의 origin(화면 되돌리기 · 미저장 수에 들어가지 않음) */
export const FROM_SERVER: { readonly tab: string } = { tab: 'server' };
/** wire로 넘기는 내 편집의 origin(provider가 갱신 메시지로 보낸다) */
const OUT = { tab: 'out' };

const MSG_SYNC = 0;
const MSG_SYNC_REPLY = 4;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;

/** 이 문서의 쓰기 메시지 — collab messages.ts isWriteMessage와 같은 뜻(Sync · SyncReply의 동기화 2단계 · 갱신) + 실린 Yjs 갱신 */
export function parseWrite(raw: Uint8Array, name: string): { kind: 'step2' | 'update'; payload: Uint8Array } | null {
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
  if (len < 0 || i + len > raw.length) return null;
  const doc = new TextDecoder().decode(raw.subarray(i, i + len));
  i += len;
  if (doc !== name) return null;
  const type = uint();
  if (type !== MSG_SYNC && type !== MSG_SYNC_REPLY) return null;
  const sub = uint();
  const kind = sub === SYNC_STEP2 ? 'step2' : sub === SYNC_UPDATE ? 'update' : null;
  if (!kind) return null;
  const n = uint();
  const payload = n >= 0 && i + n <= raw.length ? raw.slice(i, i + n) : new Uint8Array([0, 0]);
  return { kind, payload };
}
/** 쓰기 메시지 종류만 */
export function writeKind(raw: Uint8Array, name: string): 'step2' | 'update' | null {
  return parseWrite(raw, name)?.kind ?? null;
}

const fromB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 서버에 들어가지 못한 편집 — Y.encodeStateAsUpdate(로컬, 서버 상태 벡터(base64)) */
export function heldSince(doc: Y.Doc, sv: string | Uint8Array | null): Uint8Array {
  return sv === null ? Y.encodeStateAsUpdate(doc) : Y.encodeStateAsUpdate(doc, typeof sv === 'string' ? fromB64(sv) : sv);
}

/**
 * 갱신의 새 항목이 모두 서버 상태 벡터 안인가(구조 기준 — 삭제만 담긴 갱신은 상태 벡터로 알 수 없어 들어 있다고 본다).
 * 06: 저장 실패 뒤 새 연결에서 이전 연결의 미확인 송신이 서버에 있는지 본다.
 */
export function coveredBy(sv: Map<number, number>, update: Uint8Array): boolean {
  const { to } = Y.parseUpdateMeta(update);
  for (const [client, clock] of to) if ((sv.get(client) ?? 0) < clock) return false;
  return true;
}

/** 603 꽂는 자리(ModelConfirmHost.save) — ACK 기준 저장 상태(603 509 흐리게 이유의 근거) */
export function confirmSaveOf(s: SessionState): ModelSaveState {
  const waiting = s.unsaved > 0 || (s.pending ?? 0) > 0;
  return {
    serverSeq: s.ackSeq ?? 0,
    unsaved: waiting ? (s.save.why ?? (s.save.kind === 'run' ? '저장 중' : '서버 미저장')) : null,
    localCopies: s.kept ? 1 : 0,
    syncPending: null,
    offline: s.conn !== 'online',
  };
}

const DENY_LOGIN: Partial<Record<DenyReason, 'AUTH_REQUIRED' | 'SESSION_EXPIRED'>> = { 'session-invalid': 'AUTH_REQUIRED', 'session-expired': 'SESSION_EXPIRED' };

/** 보낸 쓰기 하나 — k = 실린 내 편집 수, payload = 실린 Yjs 갱신(ACK · 서버 상태 벡터로 확인되면 base에 넣는다) */
interface Sent {
  k: number;
  payload: Uint8Array;
}

export function createSession(init: SessionInit): { session: ModelSession; feed: Feed } {
  const ui = init.doc;
  const { name } = init;
  const base = new Y.Doc();
  const subs = new Set<(s: SessionState) => void>();
  const events = eventHub();
  let state: SessionState = {
    conn: 'connecting',
    save: { kind: 'idle', at: null, why: null, retry: false },
    readOnly: RO.connecting,
    lock: null,
    kept: false,
    unsaved: 0,
    others: [],
    pending: 0,
    ackSeq: 0,
    held: null,
  };

  /* 내부 값 */
  let closed = false;
  /** 거부 · 로그인 · 문서 없음 · 권한 회수 — 다시 붙지 않는다 */
  let ended = false;
  /** 서버가 잃은 편집이 있어(저장 실패 뒤) 보관하고 편집 · 송신을 막음 */
  let lost = false;
  let online = false;
  let synced = false;
  let stateSeen = false;
  let everOnline = false;
  /** 지금 연결에서 보낸 쓰기(ACK 순서) */
  let queue: Sent[] = [];
  /** 이전 연결에서 보냈지만 ACK를 못 받은 쓰기 — 다음 연결의 서버 상태 벡터로 가린다 */
  let inflight: Sent[] = [];
  /** 지금 연결의 서버 상태 벡터에 들어 있던 이전 송신 — 서버가 쓰기 가능(저장 실패 아님)이면 저장된 것으로 확인 */
  let covered: Sent[] = [];
  /** wire로 넘기지 않은(끊김 · 차단 중) 내 편집 수 */
  let unsent = 0;
  let unsaved = 0;
  /** 다음 갱신 메시지에 실린 내 편집 수 */
  let nextK = 1;
  let serverSv: Map<number, number> | null = null;
  /** 지금 연결에서 2단계 응답을 내보냈(또는 막았)나 — 끊긴 동안의 편집은 그 뒤에 보낸다 */
  let step2Done = false;
  let saveFailed = false;
  /** 저장 실패를 보였다 — 다시 저장되면 ‘저장했습니다’ */
  let announceSaved = false;
  let docState: DocState | null = null;
  let serverRO: boolean | null = null;
  const baseline: DocState | null = init.openState ?? null;
  let roStart = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wasOffline = false;
  /** 재연결 동기화를 시작할 때 확인되지 않은 내 편집 수(재연결 문구의 n) */
  let reconnN: number | null = null;
  let waitN: number | null = null;
  let waiters: Array<(r: ReconnectResult) => void> = [];
  /** rate-limited 재시도: 대기 중(편집 · 송신 막음) · 새 wire에 한 번 적용할 갱신 · 한 번 썼나 */
  let rateWait = false;
  let rateHeld: Uint8Array | null = null;
  let rateRetried = false;
  /** 새 wire의 첫 2단계 응답 — 이전 송신은 rateHeld에 들어 있으므로 여기에 세지 않는다 */
  let fresh = false;
  let others: Participant[] = [];

  const activity = createActivity({
    touch: init.touch,
    now: () => Date.now(),
    onDenied: (code) => {
      if (closed || ended) return;
      events.emit({ t: 'login', code });
    },
  });

  const set = (p: Partial<SessionState>) => {
    if (closed) return;
    state = { ...state, ...p, unsaved, pending: queue.length };
    subs.forEach((f) => f(state));
  };
  const save = (kind: SaveState['kind'], why: string | null = null, retry = false, at: Date | null = state.save.at): SaveState => ({ kind, at, why, retry });
  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  /** ui − base = 서버가 가진 것으로 확인되지 않은 내 편집(04) */
  const heldNow = () => Y.encodeStateAsUpdate(ui, Y.encodeStateVector(base));
  const confirm = (list: Sent[]) => {
    for (const s of list) {
      Y.applyUpdate(base, s.payload);
      unsaved = Math.max(0, unsaved - s.k);
    }
  };

  /** 송신 차단 — 쓰기 메시지를 소켓으로 내보내지 않는다(03) */
  const blocked = () => ended || lost || rateWait || saveFailed || state.lock !== null || serverRO === true;
  /** 지금 내 편집을 wire로 넘겨 보낼 수 있나 */
  const canForward = () => online && step2Done && serverRO === false && !blocked();

  /* ---------- 연결(wire) ---------- */
  let gen = 0;
  let handle: LinkHandle;
  let offWire = () => {};
  const makeLink = () => {
    gen += 1;
    const my = gen;
    const guard =
      <A extends unknown[], R>(f: (...a: A) => R, dflt: R) =>
      (...a: A): R =>
        closed || my !== gen ? dflt : f(...a);
    const f: Feed = {
      status: guard((s: 'connecting' | 'connected' | 'disconnected') => feed.status(s), undefined),
      synced: guard(() => feed.synced(), undefined),
      notice: guard((n: ServerNotice) => feed.notice(n), undefined),
      closed: guard((r: string) => feed.closed(r), undefined),
      sent: guard((raw: Uint8Array) => feed.sent(raw), false),
      afterSent: guard(() => feed.afterSent(), undefined),
      serverSv: guard((sv: Uint8Array) => feed.serverSv(sv), undefined),
      others: guard((l: Participant[]) => feed.others(l), undefined),
    };
    handle = init.makeLink(f);
    const wire = handle.wire;
    const onWire = (u: Uint8Array, origin: unknown) => {
      if (closed || !handle.isRemote(origin)) return;
      // 서버에서 온 것 — 서버가 가진 것이므로 base에도
      Y.applyUpdate(base, u);
      Y.applyUpdate(ui, u, FROM_SERVER);
    };
    wire.on('update', onWire);
    offWire = () => wire.off('update', onWire);
  };
  const dropLink = () => {
    offWire();
    handle.link.destroy();
  };

  /** 끊긴 동안 · 막힌 동안의 편집을 서버 상태 벡터 기준 갱신 하나로 보낸다(2단계 응답 뒤) */
  const flushUnsent = () => {
    if (!canForward()) return;
    if (rateHeld) {
      // 05: 새 wire에 서버본을 받았다 — 거부 때 떼어 둔 갱신만 한 번 적용(transactAtomic)
      const h = rateHeld;
      rateHeld = null;
      // 대기 중 편집(막혀 있지만 생겼다면)은 섞지 않는다 — 아래에서 따로 보낸다
      nextK = Math.max(1, unsaved - unsent);
      transactAtomic(handle.wire, (w) => Y.applyUpdate(w, h), OUT);
      nextK = 1;
    }
    if (unsent > 0) {
      const diff = Y.encodeStateAsUpdate(ui, Y.encodeStateVector(handle.wire));
      nextK = unsent;
      unsent = 0;
      Y.applyUpdate(handle.wire, diff, OUT);
      nextK = 1;
    }
  };

  /** 지금 연결이 쓰기 가능하면 이전 송신 중 서버에 있던 것을 저장된 것으로 확인(06) */
  const confirmCovered = () => {
    if (!online || serverRO !== false || saveFailed || !covered.length) return;
    confirm(covered);
    covered = [];
  };

  /** 저장 실패 뒤 서버가 쓰기 가능(복구)으로 보이면 — 이 연결의 송신은 ACK로, 이전 연결의 송신은 서버 상태 벡터로 확인(06). 서버에 없던 것은 잃은 편집 */
  const tryRecover = () => {
    if (!saveFailed || !online || serverRO !== false || !step2Done) return;
    saveFailed = false;
    if (inflight.length) {
      lost = true;
      inflight = [];
      set({ held: heldNow(), save: save('err', '서버 저장 실패'), readOnly: RO.rejected });
      failWait('서버 저장 실패');
      return;
    }
    confirmCovered();
    flushUnsent();
  };

  const report = (r: ReconnectResult) => {
    waitN = null;
    wasOffline = false;
    const ws = waiters;
    waiters = [];
    ws.forEach((fn) => fn(r));
    events.emit({ t: 'reconnected', ...r });
  };
  const failWait = (why: string) => {
    if (waitN !== null) report({ n: waitN, ok: false, why });
  };

  const roText = (): string | null => {
    if ((ended || lost) && !state.lock) return RO.rejected;
    if (!everOnline) return RO.connecting;
    if (rateWait || rateHeld) return RO.rateWait;
    if (docState && docState !== 'edit') return null; // 잠금(lock) 또는 처음부터 조회 전용 — 화면 판정이 이유를 갖는다
    if (serverRO) return saveFailed ? RO.saveFailed : roStart ? RO.start : RO.changed;
    return null;
  };

  /** 저장 표시 · 저장 완료 전환을 다시 정한다 */
  const refresh = (p: Partial<SessionState> = {}) => {
    if (ended || lost) return set(p);
    if (state.lock) return set(unsaved > 0 ? { save: save('err', LOCK_WHY[state.lock.reason]), ...p } : p);
    if (saveFailed) return set({ save: save('err', '서버 저장 실패', true), readOnly: roText(), ...p });
    // rate-limited 재시도 중 — 다시 연결해 저장하는 중(끊김 아님)
    if (rateWait || rateHeld) return set({ save: save('run'), readOnly: roText(), ...p });
    if (!online) return set(unsaved > 0 ? { save: save('err', state.save.kind === 'err' && state.save.why ? state.save.why : '연결 끊김', state.save.retry), ...p } : p);
    if (rateWait || rateHeld || queue.length > 0 || unsaved > 0) return set({ save: save('run'), readOnly: roText(), ...p });
    // 모두 서버가 가짐
    const wasRun = state.save.kind !== 'ok';
    rateRetried = false;
    set({ save: wasRun ? save('ok', null, false, new Date()) : state.save, held: null, readOnly: roText(), ...p });
    if (announceSaved) {
      announceSaved = false;
      events.emit({ t: 'saved' });
    }
    if (waitN !== null) report({ n: waitN, ok: true });
  };

  const goOnline = () => {
    online = true;
    attempt = 0;
    clearTimer();
    const first = !everOnline;
    everOnline = true;
    // 조회 전용 연결의 2단계 응답은 서버가 ACK하지 않는다 — 편집이 실리지 않은 것은 기다리지 않는다
    if (serverRO) queue = queue.filter((s) => s.k > 0);
    set({ conn: 'online', others, readOnly: roText() });
    tryRecover();
    confirmCovered();
    flushUnsent();
    if (!first && wasOffline) {
      const n = reconnN ?? unsaved;
      reconnN = null;
      if (n === 0) report({ n: 0, ok: true });
      else if (unsaved === 0) report({ n, ok: true });
      else waitN = n;
    }
    refresh();
  };

  const goOffline = (why = '연결 끊김') => {
    const was = online;
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSv = null;
    reconnN = null;
    handle.link.disconnect();
    // 지금 연결에서 ACK를 못 받은 송신 · 확인 못 한 이전 송신은 다음 연결의 서버 상태 벡터로 가린다
    inflight = [...inflight, ...covered, ...queue];
    covered = [];
    queue = [];
    wasOffline = wasOffline || was || waitN !== null;
    failWait(why);
    set({ conn: 'offline', others: [] });
    refresh(unsaved > 0 || why !== '연결 끊김' ? { save: save('err', why, saveFailed) } : {});
    schedule();
  };

  const schedule = (ms?: number, fn?: () => void) => {
    if (closed || ended || timer) return;
    const delay = ms ?? BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
    attempt += 1;
    timer = setTimeout(() => {
      timer = null;
      if (closed || ended) return;
      (fn ?? (() => handle.link.connect()))();
    }, delay);
  };

  const end = (p: Partial<SessionState> = {}) => {
    ended = true;
    online = false;
    clearTimer();
    handle.link.disconnect();
    queue = [];
    set({ others: [], ...p, readOnly: p.lock ? null : RO.rejected });
  };

  const lockNow = (reason: LockReason): Partial<SessionState> => (unsaved > 0 ? { lock: { reason }, held: heldNow(), save: save('err', LOCK_WHY[reason]) } : { lock: { reason } });

  const lockWhy = (): string => (state.lock ? LOCK_WHY[state.lock.reason] : docState && docState !== 'edit' ? '버전 잠김' : saveFailed ? '서버 저장 실패' : '권한 변경');

  const onDeny = (reason: string) => {
    const login = DENY_LOGIN[reason as DenyReason];
    if (login) {
      end();
      events.emit({ t: 'login', code: login });
      return;
    }
    if (reason === 'session-revoked') {
      failWait(LOCK_WHY.revoked);
      end(lockNow('revoked'));
      return;
    }
    if (reason === 'not-found') {
      if (!everOnline) {
        end();
        events.emit({ t: 'gone' });
        return;
      }
      failWait(LOCK_WHY['area-gone']);
      end(lockNow('area-gone'));
      return;
    }
    goOffline(reason === 'unsupported-sync-type' ? '서버 동기화 오류' : '연결 끊김');
  };

  /** 05: 새 wire(새 provider)로 서버본을 받고 떼어 둔 갱신을 한 번 적용 */
  const rateRetry = (held: Uint8Array) => {
    rateRetried = true;
    rateWait = true;
    fresh = true;
    rateHeld = held;
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSv = null;
    inflight = [...inflight, ...covered, ...queue];
    covered = [];
    queue = [];
    unsent = 0;
    wasOffline = false;
    clearTimer();
    dropLink();
    makeLink();
    refresh({ held, readOnly: RO.rateWait });
    schedule(BACKOFF[1], () => {
      rateWait = false; // 새 연결의 2단계 응답 · 확인을 허용 — 편집은 적용이 끝날 때까지 rateHeld로 막는다
      handle.link.connect();
    });
  };

  const onNotice = (n: ServerNotice) => {
    switch (n.t) {
      case 'hello':
        return;
      case 'ack': {
        set({ ackSeq: n.seq });
        confirm(queue.splice(0, n.n));
        refresh();
        return;
      }
      case 'reject': {
        const held = heldSince(ui, n.sv);
        if (n.reason === 'rate-limited' && !rateRetried && online) {
          rateRetry(held);
          return;
        }
        const why = n.reason === 'read-only' ? lockWhy() : '저장 실패';
        failWait(why);
        end({ held, save: save('err', why) });
        events.emit({ t: 'rejected', reason: n.reason as RejectReason, why });
        return;
      }
      case 'save-failed':
        saveFailed = true;
        announceSaved = true;
        failWait('서버 저장 실패');
        refresh({ held: heldNow() });
        return;
      case 'state': {
        const prevRO = serverRO;
        docState = n.state;
        serverRO = n.readOnly;
        if (!everOnline) roStart = n.readOnly;
        else if (prevRO === false && n.readOnly) roStart = false;
        stateSeen = true;
        if (n.state !== 'edit' && (baseline ?? 'edit') === 'edit' && !state.lock && (everOnline || baseline === 'edit')) {
          failWait(LOCK_WHY[n.state]);
          set({ ...lockNow(n.state), readOnly: null });
        } else if (n.state === 'edit' && !n.readOnly && saveFailed && online) {
          tryRecover();
          refresh({ readOnly: roText() });
        } else {
          set({ readOnly: roText() });
        }
        if (!online && synced && stateSeen && !ended) goOnline();
        return;
      }
      case 'fixed':
        events.emit({ t: 'fixed', ids: n.ids, grp: n.grp });
        return;
      case 'batch':
        events.emit({ t: 'batch', kind: n.kind, changeBatchId: n.changeBatchId, seqTo: n.seqTo });
        return;
    }
  };

  const feed: Feed = {
    status(s) {
      if (closed || ended) return;
      if (s === 'connecting' && !everOnline) set({ conn: 'connecting' });
    },
    synced() {
      if (closed || ended) return;
      synced = true;
      if (!online && stateSeen) goOnline();
    },
    notice(n) {
      if (closed || ended) return;
      onNotice(n);
    },
    closed(reason) {
      if (closed || ended) return;
      if (!reason && !online && timer) return;
      onDeny(reason);
    },
    serverSv(sv) {
      if (closed) return;
      serverSv = Y.decodeStateVector(sv);
      if (wasOffline && reconnN === null) reconnN = unsaved;
    },
    sent(raw) {
      if (closed || ended) return false;
      const w = parseWrite(raw, name);
      if (!w) return true; // 인증 · 1단계 · 인식 정보는 그대로
      if (w.kind === 'step2') {
        step2Done = true;
        // 이전 연결의 미확인 송신 — 서버 상태 벡터 안이면 서버가 이미 가짐(확인은 쓰기 가능할 때), 밖이면 이 2단계 응답에 실린다
        let k = 0;
        const out: Sent[] = [];
        for (const s of inflight) {
          if (serverSv && coveredBy(serverSv, s.payload)) covered.push(s);
          else out.push(s);
        }
        inflight = [];
        k = fresh ? 0 : out.reduce((a, s) => a + s.k, 0);
        if (fresh) out.length = 0; // 05: 떼어 둔 갱신(rateHeld)으로 다시 보낸다
        fresh = false;
        if (blocked()) {
          queueMicrotask(() => {
            if (!closed && online) {
              tryRecover();
              refresh();
            }
          });
          // 보내지 않는다 — 실렸을 편집은 다음 연결에서 다시 가린다(잠김 · 거부면 다시 붙지 않거나 계속 막힌다)
          inflight = out;
          set({});
          return false;
        }
        queue.push({ k, payload: w.payload });
        set({});
        return true;
      }
      if (blocked()) return false;
      queue.push({ k: nextK, payload: w.payload });
      set({});
      return true;
    },
    afterSent() {
      if (closed || ended) return;
      // 2단계 응답을 내보낸 뒤 — 끊긴 동안의 편집을 그 뒤에 보낸다(02)
      if (online) {
        tryRecover();
        confirmCovered();
        flushUnsent();
        refresh();
      }
    },
    others(list) {
      if (closed) return;
      others = list;
      if (online) set({ others: list });
    },
  };

  const onUpdate = (u: Uint8Array, origin: unknown) => {
    if (closed || origin === FROM_SERVER) return;
    unsaved += 1;
    activity.poke();
    if (canForward() && !rateHeld) Y.applyUpdate(handle.wire, u, OUT);
    else unsent += 1;
    refresh();
  };
  ui.on('update', onUpdate);

  const connectNow = () => {
    clearTimer();
    attempt = 0;
    online = false;
    synced = false;
    stateSeen = false;
    step2Done = false;
    serverSv = null;
    handle.link.connect();
  };

  const session: ModelSession = {
    doc: ui,
    name,
    getState: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    setLocal(l) {
      if (!closed) handle.link.setLocal(l);
    },
    reconnect() {
      if (closed || ended || lost) return Promise.resolve({ n: unsaved, ok: false, why: state.save.why ?? '서버 미저장' });
      if (online) return Promise.resolve({ n: 0, ok: true });
      return new Promise<ReconnectResult>((res) => {
        waiters.push(res);
        wasOffline = true;
        connectNow();
      });
    },
    retry() {
      if (closed || ended || lost) return false;
      inflight = [...inflight, ...covered, ...queue];
      covered = [];
      queue = [];
      handle.link.disconnect();
      connectNow();
      return false;
    },
    onActivity() {
      if (!closed) activity.poke();
    },
    onEvent: (fn) => events.on(fn),
    close() {
      if (closed) return;
      closed = true;
      clearTimer();
      activity.stop();
      ui.off('update', onUpdate);
      subs.clear();
      events.clear();
      waiters = [];
      dropLink();
      ui.destroy();
      base.destroy();
    },
  };

  makeLink();
  handle!.link.connect();
  return { session, feed };
}

export type { ConnState };
