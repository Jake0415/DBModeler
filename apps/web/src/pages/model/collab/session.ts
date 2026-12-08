/**
 * 공동 편집 세션 상태 기계(T-P2-406w) — provider 없이 시험할 수 있는 순수 부분.
 * 입력: 연결 상태 · 첫 동기화 · stateless 알림(ServerNotice) · 닫기 사유 · 보낸 원시 메시지 · 로컬 편집 · 타이머 → 출력: SessionState · SessionEvent.
 *
 * 규칙(설계 §13.1 266 ~ 281 · 02-flows §5.6.1 · 목업 model.html saveData 390 ~ 418 · setOffline 1730 ~ 1740):
 * - 접속 완료 = 첫 동기화 + state 알림 둘 다. 처음 접속 전에는 편집을 막는다(빈 로컬 문서에 쓰지 않게).
 * - 저장 표시: 보낸 쓰기 메시지(collab messages.ts와 같은 뜻 — 동기화 2단계 · 갱신)를 세고 ack.n만큼 뺀다. ACK 전에는 절대 ‘저장됨’이 아니다.
 * - 끊김: 로컬 편집은 허용(‘저장 안 됨 · 연결 끊김’), 재연결 시점은 이 세션이 갖는다(1 · 2 · 4 · … 최대 30초 · [다시 연결] = 즉시).
 * - 거부(reject): 서버 상태 벡터로 서버에 없는 편집을 떼어(held) 두고 연결을 끊는다 — 다시 보내지 않는다(D-040 ② · F-105). rate-limited만 한 번 다시 붙는다(확인 필요 2).
 * - 타이머는 이 세션 하나가 갖는다(F-468) — close · 재연결 · 다시 시도에서 모두 지우고, 닫힌 세션의 콜백 · 늦은 알림은 아무것도 하지 않는다.
 */
import * as Y from 'yjs';
import type { DenyReason, DocState, RejectReason, ServerNotice } from '@neodb/model-doc';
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
  /** 연결을 끊고 자동 재시도를 멈춘다(쌓인 메시지도 버림) */
  disconnect(): void;
  destroy(): void;
  /** 인식 정보(내 선택 · 편집 중 엔터티) */
  setLocal(local: { selected: string | null; editing: string | null }): void;
}
/** provider → 세션 입력 */
export interface Feed {
  status(s: 'connecting' | 'connected' | 'disconnected'): void;
  synced(): void;
  notice(n: ServerNotice): void;
  /** 연결 닫힘 · 인증 거부 — 사유 글(DenyReason, 네트워크 끊김이면 빈 글) */
  closed(reason: string): void;
  /** 소켓으로 실제 나간 원시 메시지 */
  sent(raw: Uint8Array): void;
  others(list: Participant[]): void;
}
export interface SessionInit {
  doc: Y.Doc;
  name: string;
  link: Link;
  /** 이 갱신이 서버에서 온 것인가(provider origin) */
  isRemote(origin: unknown): boolean;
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
  rejected: '이 탭에서는 더 편집할 수 없습니다 — 새로고침하세요',
} as const;

const MSG_SYNC = 0;
const MSG_SYNC_REPLY = 4;
const SYNC_STEP2 = 1;
const SYNC_UPDATE = 2;

/** 이 문서의 쓰기 메시지인가 — collab messages.ts isWriteMessage와 같은 뜻(Sync · SyncReply의 동기화 2단계 · 갱신) */
export function writeKind(raw: Uint8Array, name: string): 'step2' | 'update' | null {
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
  return sub === SYNC_STEP2 ? 'step2' : sub === SYNC_UPDATE ? 'update' : null;
}

const fromB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 서버에 들어가지 못한 편집 — Y.encodeStateAsUpdate(로컬, 서버 상태 벡터(base64)) */
export function heldSince(doc: Y.Doc, sv: string | Uint8Array | null): Uint8Array {
  return sv === null ? Y.encodeStateAsUpdate(doc) : Y.encodeStateAsUpdate(doc, typeof sv === 'string' ? fromB64(sv) : sv);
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

export function createSession(init: SessionInit): { session: ModelSession; feed: Feed } {
  const { doc, name, link } = init;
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
  /** 지금 연결이 접속 완료(synced + state)인가 */
  let online = false;
  let synced = false;
  let stateSeen = false;
  let everOnline = false;
  /** 보낸 쓰기 메시지마다 담긴 내 편집 수(ACK가 오면 앞에서부터 뺀다) */
  let queue: number[] = [];
  /** 끊겨 ACK를 못 받은 편집 — 다음 접속 동기화 응답(2단계)에 실려 간다 */
  let carry = 0;
  let unsaved = 0;
  let saveFailed = false;
  let docState: DocState | null = null;
  let serverRO: boolean | null = null;
  const baseline: DocState | null = init.openState ?? null;
  /** 마지막으로 모두 저장된 때의 상태 벡터 — 잠김 · 저장 실패 때 떼어 둘 편집의 기준 */
  let ackedSv: Uint8Array | null = null;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** 끊긴 적이 있음 — 다음 접속 완료 때 재연결 결과를 알린다 */
  let wasOffline = false;
  /** 재연결 뒤 ACK를 기다리는 편집 수(null = 기다리지 않음) */
  let waitN: number | null = null;
  let waiters: Array<(r: ReconnectResult) => void> = [];
  /** rate-limited 거부를 한 번 자동으로 다시 붙였나(모두 저장되면 다시 false) */
  let rateRetried = false;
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

  /** 재연결 결과를 한 번 알린다(사건 + [다시 연결] 기다림) */
  const report = (r: ReconnectResult) => {
    waitN = null;
    wasOffline = false;
    const ws = waiters;
    waiters = [];
    ws.forEach((f) => f(r));
    events.emit({ t: 'reconnected', ...r });
  };
  const failWait = (why: string) => {
    if (waitN !== null) report({ n: waitN, ok: false, why });
  };

  const lockWhy = (): string => (state.lock ? LOCK_WHY[state.lock.reason] : docState && docState !== 'edit' ? '버전 잠김' : saveFailed ? '서버 저장 실패' : '권한 변경');
  const hold = (sv: string | Uint8Array | null) => heldSince(doc, sv);

  /** 모두 저장됨(보낸 쓰기 0 · 미저장 0) */
  const allSaved = () => {
    unsaved = 0;
    carry = 0;
    rateRetried = false;
    ackedSv = Y.encodeStateVector(doc);
    const wasFailed = saveFailed;
    saveFailed = false;
    if (state.lock) {
      set({});
      return;
    }
    set({ save: save('ok', null, false, new Date()), held: null, readOnly: roText() });
    if (wasFailed) events.emit({ t: 'saved' });
    if (waitN !== null) report({ n: waitN, ok: true });
  };

  /** 지금 포트 조회 전용 이유 */
  const roText = (): string | null => {
    if (ended && !state.lock) return RO.rejected;
    if (!everOnline) return RO.connecting;
    if (docState && docState !== 'edit') return null; // 잠금(lock) 또는 처음부터 조회 전용 상태 — 화면 판정이 이유를 갖는다
    if (serverRO) return saveFailed ? RO.saveFailed : roStart ? RO.start : RO.changed;
    return null;
  };
  /** 처음 접속 때 이미 readOnly였나(처음부터 조회 전용) */
  let roStart = false;

  const goOnline = () => {
    online = true;
    attempt = 0;
    clearTimer();
    const first = !everOnline;
    everOnline = true;
    // 조회 전용 연결의 내용 없는 동기화 응답은 ACK도 거부도 오지 않는다 — 편집이 실리지 않은 것은 기다리지 않는다
    if (serverRO) queue = queue.filter((k) => k > 0);
    if (first && unsaved === 0 && queue.length === 0) ackedSv = Y.encodeStateVector(doc);
    const busy = unsaved > 0 || queue.some((k) => k > 0);
    set({
      conn: 'online',
      others,
      readOnly: roText(),
      save: saveFailed ? state.save : busy ? save('run') : first || state.save.kind !== 'ok' ? save('ok', null, false, state.save.at ?? new Date()) : state.save,
    });
    if (first || !wasOffline) return;
    const n = unsaved;
    if (n === 0) report({ n: 0, ok: true });
    else waitN = n;
  };

  const goOffline = (why = '연결 끊김') => {
    const was = online;
    online = false;
    synced = false;
    stateSeen = false;
    link.disconnect();
    carry += queue.reduce((s, k) => s + k, 0);
    queue = [];
    wasOffline = wasOffline || was || waitN !== null;
    failWait(why);
    set({ conn: everOnline ? 'offline' : state.conn === 'connecting' ? 'offline' : state.conn, others: [], save: unsaved > 0 || why !== '연결 끊김' ? save('err', why, saveFailed) : state.save });
    schedule();
  };

  const schedule = (ms?: number) => {
    if (closed || ended || timer) return;
    const delay = ms ?? BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
    attempt += 1;
    timer = setTimeout(() => {
      timer = null;
      if (closed || ended) return;
      link.connect();
    }, delay);
  };

  /** 다시 붙지 않는 끝 */
  const end = (p: Partial<SessionState> = {}) => {
    ended = true;
    online = false;
    clearTimer();
    link.disconnect();
    queue = [];
    set({ others: [], ...p, readOnly: p.lock ? null : RO.rejected });
  };

  const lockNow = (reason: LockReason, sv: Uint8Array | null) => {
    const p: Partial<SessionState> = { lock: { reason } };
    if (unsaved > 0) {
      p.held = hold(sv);
      p.save = save('err', LOCK_WHY[reason]);
    }
    return p;
  };

  const onDeny = (reason: string) => {
    const login = DENY_LOGIN[reason as DenyReason];
    if (login) {
      end();
      events.emit({ t: 'login', code: login });
      return;
    }
    if (reason === 'session-revoked') {
      failWait(LOCK_WHY.revoked);
      end(lockNow('revoked', ackedSv));
      return;
    }
    if (reason === 'not-found') {
      if (!everOnline) {
        end();
        events.emit({ t: 'gone' });
        return;
      }
      failWait(LOCK_WHY['area-gone']);
      end(lockNow('area-gone', ackedSv));
      return;
    }
    // owner-conflict · server-shutdown · rate-limited · load-failed · 네트워크 끊김 → 끊김 + 자동 재연결
    goOffline(reason === 'unsupported-sync-type' ? '서버 동기화 오류' : '연결 끊김');
  };

  const onNotice = (n: ServerNotice) => {
    switch (n.t) {
      case 'hello':
        return;
      case 'ack': {
        set({ ackSeq: n.seq });
        let k = n.n;
        while (k > 0 && queue.length) {
          unsaved = Math.max(0, unsaved - queue.shift()!);
          k -= 1;
        }
        // 접속 중 보낸 쓰기가 모두 ACK되면 그 전 내 편집도 모두 저장된 것(접속 중 편집은 바로 쓰기 메시지가 된다)
        if (online && queue.length === 0) allSaved();
        else set({});
        return;
      }
      case 'reject': {
        const held = hold(n.sv);
        if (n.reason === 'rate-limited' && !rateRetried && online) {
          // 내용 문제가 아닌 일시 거부 — 한 번만 끊고 다시 붙어 서버본에 다시 합친다(접속 동기화 응답이 떼어 둔 편집을 싣는다)
          rateRetried = true;
          online = false;
          synced = false;
          stateSeen = false;
          link.disconnect();
          carry += queue.reduce((s, x) => s + x, 0);
          queue = [];
          wasOffline = false;
          clearTimer();
          set({ held });
          schedule(BACKOFF[1]);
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
        failWait('서버 저장 실패');
        set({ held: hold(ackedSv), save: save('err', '서버 저장 실패', true), readOnly: roText() });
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
          set({ ...lockNow(n.state, ackedSv), readOnly: null });
        } else if (n.state === 'edit' && !n.readOnly && saveFailed && online && queue.length === 0) {
          allSaved();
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
      if (!reason && !online && timer) return; // 이미 끊겨 재연결을 기다리는 중
      onDeny(reason);
    },
    sent(raw) {
      if (closed || ended) return;
      const k = writeKind(raw, name);
      if (!k) return;
      if (k === 'update') queue.push(1);
      else {
        queue.push(carry);
        carry = 0;
      }
      if (online && !saveFailed && !state.lock && state.save.kind !== 'run') set({ save: save('run') });
      else set({});
    },
    others(list) {
      if (closed) return;
      others = list;
      if (online) set({ others: list });
    },
  };

  const onUpdate = (_u: Uint8Array, origin: unknown) => {
    if (closed || init.isRemote(origin)) return;
    unsaved += 1;
    activity.poke();
    if (ended) return set({});
    if (!online) return set({ save: save('err', state.save.why && state.save.kind === 'err' ? state.save.why : '연결 끊김') });
    if (saveFailed || state.lock) return set({});
    set({ save: save('run') });
  };
  doc.on('update', onUpdate);

  const connectNow = () => {
    clearTimer();
    attempt = 0;
    online = false;
    synced = false;
    stateSeen = false;
    link.connect();
  };

  const session: ModelSession = {
    doc,
    name,
    getState: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    setLocal(l) {
      if (!closed) link.setLocal(l);
    },
    reconnect() {
      if (closed || ended) return Promise.resolve({ n: unsaved, ok: false, why: state.save.why ?? '서버 미저장' });
      if (online) return Promise.resolve({ n: 0, ok: true });
      return new Promise<ReconnectResult>((res) => {
        waiters.push(res);
        wasOffline = true;
        connectNow();
      });
    },
    retry() {
      if (closed || ended) return false;
      // 즉시 다시 연결 · 재동기화 — 보낸 것은 끊김과 같이 다음 접속 동기화 응답에 실린다
      carry += queue.reduce((s, k) => s + k, 0);
      queue = [];
      link.disconnect();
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
      doc.off('update', onUpdate);
      subs.clear();
      events.clear();
      waiters = [];
      link.destroy();
      doc.destroy();
    },
  };

  link.connect();
  return { session, feed };
}

export type { ConnState };
